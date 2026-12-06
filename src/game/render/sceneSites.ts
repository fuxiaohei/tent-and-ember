/**
 * 建筑工地：地基 / 骨架 / 建成三态；营地与伐木场共用一套挂法。
 * 夜里的火苗色与火堆明灭也住这一层。
 */
import {
  Group,
  Vector3,
  type Object3D,
  type Scene,
} from 'three/webgpu'
import { tileCenter, tileKey, type TileCoord, type TileFrame } from '@src/game/core/hex/coords'
import type { BuildingId } from '@src/game/core/hex/specimens'
import type { BuildingParts, FinishedBuilding } from '@src/game/models/types'
import {
  annexYawAt,
  facingAt,
  facingYaw,
  type SiteStage,
} from '@src/game/core/construction'
import { fnv1a, hashUnit, mixSeed } from '@src/game/core/random'
import { createEffectsLayer } from '@src/game/render/confetti'
import {
  HALO_OUTER,
  createBuildingMaterials,
  fireHaloOpacity,
  mountBuildingParts,
  mountFinishedAnchor,
  mountFinishedBuilding,
} from '@src/game/render/buildingMount'
import { createBuildingBatch, type BatchPlacement } from '@src/game/render/buildingBatch'
import { DAY_FLAME, FIRE_FLAME_TINT } from '@src/game/render/fireMaterial'
import { stepSmoke, type MountedSmoke } from '@src/game/render/smokeMaterial'
import { BUILDINGS } from '@src/game/models/buildings/registry'
import { FOUNDATION } from '@src/game/models/buildings/foundationStyle'
import { buildFoundationGeometry } from '@src/game/models/buildings/foundationModel'
import { createFlagMaterial } from '@src/game/render/flagMaterial'
import type { SiteOnIsland } from '@src/game/render/hexGridScene'
import type { YardTrees } from '@src/game/render/sceneProps'
import type { SceneClock, SceneTint } from '@src/game/render/treeMaterial'
import { worldTreesOf } from '@src/game/models/nature/treeModel'
import type { TreeItem } from '@src/game/models/types'

/** 建造中抖动：摆幅（弧度）/ y 弹跳 / 两个频率错开一点；相位按格子 + 建筑定值 */
const SHAKE_ROT = 0.018
const SHAKE_LIFT = 0.02
const SHAKE_WOBBLE = 3.1
const SHAKE_BOUNCE = 4.7
/**
 * 倾角补偿的半径：地基最外圈的贴地件（放线桩）到这里，`倾角 × 半径` 就是它被转下去的量。
 * 地基的夯土面只离地 5mm，不补这一段，倾到最大时会沉到地面以下被草地盖掉。
 */
const SHAKE_FOOTPRINT = FOUNDATION.stakeRing

/**
 * 这一刻工地的扬动：绕 z 轴倾多少、整体轴多少。
 * 倾角把一侧转下去多少，就用轴的抬升补回来 —— 最外圈贴地件始终压在原来的高度上。
 */
export function shakePose(
  seconds: number,
  phase: number,
): { readonly tilt: number; readonly lift: number } {
  const tilt = Math.sin(seconds * SHAKE_WOBBLE + phase) * SHAKE_ROT
  const bounce = Math.abs(Math.sin(seconds * SHAKE_BOUNCE + phase)) * SHAKE_LIFT
  return { tilt, lift: bounce + Math.abs(tilt) * SHAKE_FOOTPRINT }
}

/**
 * 合批区域数：48 座以内一块（当前存档 28 座），192 座以内 2×2，再多 3×3。
 * 阈值按「一个区域一次重建 8~10ms」实测定的，见 `docs/plan/0.2.16-3-drawcalls-regions.md`。
 */
const REGION_LIMIT_LOW = 48
const REGION_LIMIT_HIGH = 192

/** 彩花喷在建筑顶、尘土贴地 */
const BURST_TOP_Y = 1.2
const BURST_DUST_Y = 0.18

export interface SiteLayerDeps {
  readonly scene: Scene
  readonly sceneTime: SceneClock
  readonly sceneTint: SceneTint
  /** 地图格子数：合批区域按它切 */
  readonly frame: TileFrame
  readonly drawYardTrees: (trees: readonly TreeItem[]) => YardTrees
  readonly dropYardTrees: (yard: YardTrees) => void
}

export interface SiteMount {
  readonly group: Group
  readonly coord: TileCoord
  readonly building: BuildingId
  readonly stage: SiteStage
  /** 烟：烧鱼堆那串；停 / 放看 `smokePlaying` */
  readonly smoke: MountedSmoke | null
  /** 烟在不在冒：生产暂停就停烟，重新开工再冒 */
  smokePlaying: boolean
  /** 建造中抖动的相位：按「格子 + 建筑」定值（facingAt 同款哈希），不同建筑不同步 */
  readonly shakePhase: number
  /** 建成态且建筑件已并进合批：组里只剩烟 / 光晕 / 院内树 */
  batched: boolean
  /** 还在弹跳期的建筑件（本体 / 影 / 门洞光 / 火苗 / 光池 / 旗）：播完从组里摘掉 */
  readonly pieces: Object3D[]
}

export interface SiteLayer {
  /** 工地同步：按格 diff，阶段一变就重挂这一格；返回这一趟有没有变 */
  applySites(sites: readonly SiteOnIsland[]): boolean
  /** 夜色：火苗色跟着夜深换暖白 */
  setNightness(nightness: number): void
  animateCamps(realSeconds?: number): void
  /** 推进瞬时效果（彩花 / 尘土 / 弹跳，现实秒）：返回还有没有在播 */
  advanceEffects(realSeconds: number): boolean
  readonly siteViews: Map<string, SiteMount>
  dispose(): void
}

export function createSiteLayer(deps: SiteLayerDeps): SiteLayer {
  const { scene, sceneTime, sceneTint, frame, drawYardTrees, dropYardTrees } = deps

  /** 座数决定切几块：区域号由格子坐标按比例算，地图多大都只在 [0, count²) 里 */
  const regionCountOf = (places: number): number =>
    places <= REGION_LIMIT_LOW ? 1 : places <= REGION_LIMIT_HIGH ? 2 : 3
  const regionOf = (coord: TileCoord, count: number): number => {
    const column = Math.min(count - 1, Math.floor((coord.col * count) / frame.cols))
    const row = Math.min(count - 1, Math.floor((coord.row * count) / frame.rows))
    return column + row * count
  }

  // —— 建筑：地基 / 骨架 / 建成三态；营地与伐木场共用一套挂法 ——
  const buildingMaterials = createBuildingMaterials(sceneTime, sceneTint)
  const campFlagMaterial = createFlagMaterial(sceneTime, sceneTint)
  /** 瞬时效果：彩花 / 尘土 / 完工弹跳 */
  const effects = createEffectsLayer(scene)

  /**
   * 同款建筑的几何是常量：按 (id, stage) 建一份、所有实例共享同一份 `BufferGeometry`，
   * 拆工地只摘挂件不动几何；缓存里的几何在层销毁时统一放。
   */
  const sharedFinished = new Map<BuildingId, FinishedBuilding>()
  const sharedParts = new Map<string, BuildingParts>()
  const finishedOf = (building: BuildingId): FinishedBuilding => {
    const hit = sharedFinished.get(building)
    if (hit !== undefined) return hit
    const built = BUILDINGS[building].finished()
    sharedFinished.set(building, built)
    return built
  }
  const partsOf = (building: BuildingId, stage: 'construction' | 'foundation'): BuildingParts => {
    const key = `${building}:${stage}`
    const hit = sharedParts.get(key)
    if (hit !== undefined) return hit
    const build =
      stage === 'construction' ? BUILDINGS[building].construction : BUILDINGS[building].foundation
    // 没登记的那一态退回夯土台：只有建成态的建筑走到这里（商队出现点不进工地）
    const built = build?.() ?? buildFoundationGeometry()
    sharedParts.set(key, built)
    return built
  }
  const disposeBuildingParts = (parts: BuildingParts): void => {
    parts.body.dispose()
    parts.shadow.dispose()
    parts.doorGlow?.dispose()
    parts.flame?.dispose()
    parts.glow?.dispose()
    parts.smoke?.geometry.dispose()
  }

  const siteViews = new Map<string, SiteMount>()

  // —— 建成建筑合批：按材质通道各合成一块，整场建成建筑固定占「通道数」个 draw call ——
  const batch = createBuildingBatch(scene, buildingMaterials, campFlagMaterial)
  /** 合批内容过期：工地增删 / 完工并入后置脏，一帧里只重建一次 */
  let batchDirty = false
  /** 院子里的树：按区域各一批，工地增删只重建自己那一块 */
  const yardTrees = new Map<number, YardTrees>()
  let yardDirty = new Set<number>()
  /** 上次用的区域数：跨阈值时区域号全变，整场重来 */
  let shownRegions = 1

  /** 重建这几块区域的院树：点位摆到世界，拆掉上一批再挂新的一批（换季名单跟着换） */
  const rebuildYardTrees = (regions: ReadonlySet<number>, count: number): void => {
    for (const region of regions) {
      const items: TreeItem[] = []
      for (const view of siteViews.values()) {
        if (view.stage !== 'finished' || regionOf(view.coord, count) !== region) continue
        const at = view.group.position
        items.push(
          ...worldTreesOf(finishedOf(view.building).trees, at.x, at.z, view.group.rotation.y),
        )
      }
      const current = yardTrees.get(region)
      if (current !== undefined) {
        dropYardTrees(current)
        yardTrees.delete(region)
      }
      if (items.length > 0) yardTrees.set(region, drawYardTrees(items))
    }
  }

  /** 把建筑合批与院树按当前名单重建一遍；真重建了返回 true（场景要重画） */
  const flushBatch = (): boolean => {
    if (!batchDirty && yardDirty.size === 0) return false
    const count = regionCountOf(siteViews.size)
    if (count !== shownRegions) {
      // 区域重新编过号：旧批全拆，新区域全部重建
      for (const yard of yardTrees.values()) dropYardTrees(yard)
      yardTrees.clear()
      shownRegions = count
      yardDirty = new Set(Array.from({ length: count * count }, (_, region) => region))
    }
    if (batchDirty) {
      batchDirty = false
      const placements: BatchPlacement[] = []
      for (const view of siteViews.values()) {
        if (!view.batched) continue
        const at = view.group.position
        placements.push({
          finished: finishedOf(view.building),
          x: at.x,
          z: at.z,
          yaw: view.group.rotation.y,
          region: regionOf(view.coord, count),
        })
      }
      batch.rebuild(placements)
    }
    if (yardDirty.size > 0) {
      rebuildYardTrees(yardDirty, count)
      yardDirty.clear()
    }
    return true
  }

  const dropSite = (key: string): void => {
    const view = siteViews.get(key)
    if (view === undefined) return
    scene.remove(view.group)
    view.smoke?.material.dispose()
    if (view.batched) batchDirty = true
    if (view.stage === 'finished') yardDirty.add(regionOf(view.coord, regionCountOf(siteViews.size)))
    siteViews.delete(key)
  }

  /**
   * 挂一座工地：三态几何按 (id, stage) 共享一份，朝向由格子 + 建筑现算。
   * 建成态的建筑件交给合批；`popping` 是刚完工那一座 —— 先整座挂上弹一下，播完再并批。
   */
  const mountSite = (site: SiteOnIsland, popping: boolean): SiteMount => {
    const group = new Group()
    const center = tileCenter(site.coord.col, site.coord.row)
    group.position.set(center.x, 0, center.z)
    group.rotation.y =
      site.annex === undefined
        ? facingYaw(facingAt(site.coord, site.building))
        : annexYawAt(site.coord, site.annex)
    let smoke: MountedSmoke | null = null
    const pieces: Object3D[] = []
    if (site.stage === 'finished') {
      const finished = finishedOf(site.building)
      if (popping) {
        const mounted = mountFinishedBuilding(
          group,
          finished,
          buildingMaterials,
          campFlagMaterial,
        )
        smoke = mounted.smoke
        pieces.push(...mounted.pieces)
      } else {
        smoke = mountFinishedAnchor(group, finished, buildingMaterials).smoke
        batchDirty = true
      }
      yardDirty.add(regionOf(site.coord, regionCountOf(siteViews.size)))
    } else if (site.stage === 'construction') {
      mountBuildingParts(group, partsOf(site.building, 'construction'), buildingMaterials)
    } else {
      mountBuildingParts(group, partsOf(site.building, 'foundation'), buildingMaterials)
    }
    scene.add(group)
    const view: SiteMount = {
      group,
      coord: site.coord,
      building: site.building,
      stage: site.stage,
      smoke,
      smokePlaying: !site.paused,
      shakePhase:
        hashUnit(mixSeed(site.coord.col, site.coord.row), fnv1a(site.building)) * Math.PI * 2,
      batched: site.stage === 'finished' && !popping,
      pieces,
    }
    siteViews.set(tileKey(site.coord), view)
    return view
  }

  /** 刚完工那一座的弹跳播完：摘掉建筑件、整组回到 1 倍，把它并入合批 */
  const mergeSite = (key: string, view: SiteMount): void => {
    if (siteViews.get(key) !== view || view.batched) return
    for (const piece of view.pieces) piece.removeFromParent()
    view.pieces.length = 0
    view.group.scale.setScalar(1)
    view.batched = true
    batchDirty = true
  }

  /** 进页面时的头一趟 `applySites`：把已有的工地挂上就算，不触发瞬时效果 */
  let primed = false

  /**
   * 每帧的动件：建造中的抖动与烟的浓淡爬升。
   * 火苗 / 光池 / 门洞光的明灭在 shader 里走（`fireMaterial`），这里不动 transform。
   */
  const animateCamps = (realSeconds = 0): void => {
    const seconds = Number(sceneTime.value)
    // 烟的停 / 放缓现实秒：4× 不加速、暂停也淡得完
    const smokeDt = Math.min(Math.max(realSeconds, 0), 0.25)
    for (const view of siteViews.values()) {
      // 建造中一抖一抖（foundation / construction 阶段）：阶段一换就重挂，不用收尾
      const shaking = view.stage !== 'finished'
      const pose = shaking ? shakePose(seconds, view.shakePhase) : null
      view.group.rotation.z = pose?.tilt ?? 0
      view.group.position.y = pose?.lift ?? 0
      if (view.smoke !== null) stepSmoke(view.smoke, smokeDt, view.smokePlaying)
    }
  }

  return {
    /** 工地同步：按格 diff，阶段一变就重挂这一格；别的格不动 */
    applySites(sites: readonly SiteOnIsland[]): boolean {
      let changed = false
      const live = new Set<string>()
      for (const site of sites) {
        const key = tileKey(site.coord)
        live.add(key)
        const current = siteViews.get(key)
        if (
          current !== undefined &&
          current.stage === site.stage &&
          current.building === site.building
        ) {
          // 没重挂也要跟：生产的停 / 放直接改烟的开关
          current.smokePlaying = !site.paused
          continue
        }
        // 瞬时效果：进页面不喷；动工扬尘，建成喷彩花 + 弹一下
        const finished =
          current !== undefined && current.stage !== 'finished' && site.stage === 'finished'
        const placed = primed && current === undefined
        if (current !== undefined) dropSite(key)
        const view = mountSite(site, finished)
        changed = true
        const at = view.group.position
        if (finished) {
          effects.burst(new Vector3(at.x, BURST_TOP_Y, at.z), 'confetti')
          effects.pop(view.group, () => mergeSite(key, view))
        } else if (placed) {
          effects.burst(new Vector3(at.x, BURST_DUST_Y, at.z), 'dust')
        }
      }
      for (const key of [...siteViews.keys()]) {
        if (live.has(key)) continue
        dropSite(key)
        changed = true
      }
      primed = true
      // 增删 / 完工并入都在这儿落一次合批：一趟 applySites 只重建一次
      flushBatch()
      return changed
    },
    setNightness(next: number): void {
      // 夜色一根 uniform 管火的三份材质，光晕是静态贴片只跟夜色两档
      buildingMaterials.nightness.value = next
      buildingMaterials.flameTint.value.copy(DAY_FLAME).lerp(FIRE_FLAME_TINT, next)
      buildingMaterials.halo.opacity = fireHaloOpacity(next)
      buildingMaterials.haloOuter.opacity = fireHaloOpacity(next, HALO_OUTER.dim)
    },
    animateCamps,
    advanceEffects(realSeconds: number): boolean {
      // 弹跳播完的那一帧会并进合批：重建了就是要重画
      const playing = effects.advance(realSeconds)
      return flushBatch() || playing
    },
    siteViews,
    dispose(): void {
      effects.dispose()
      batch.dispose()
      for (const yard of yardTrees.values()) dropYardTrees(yard)
      yardTrees.clear()
      for (const key of [...siteViews.keys()]) dropSite(key)
      for (const building of sharedFinished.values()) {
        disposeBuildingParts(building.parts)
        for (const flag of building.flags) flag.geometry.dispose()
      }
      sharedFinished.clear()
      for (const parts of sharedParts.values()) disposeBuildingParts(parts)
      sharedParts.clear()
      buildingMaterials.body.dispose()
      buildingMaterials.shadow.dispose()
      buildingMaterials.doorGlow.dispose()
      buildingMaterials.flame.dispose()
      buildingMaterials.pool.dispose()
      buildingMaterials.halo.map?.dispose()
      buildingMaterials.halo.dispose()
      buildingMaterials.haloOuter.map?.dispose()
      buildingMaterials.haloOuter.dispose()
      campFlagMaterial.dispose()
    },
  }
}
