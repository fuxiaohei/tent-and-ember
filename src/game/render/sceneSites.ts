/**
 * 建筑工地：地基 / 骨架 / 建成三态；营地与伐木场共用一套挂法。
 * 夜里的火苗色与火堆明灭也住这一层。
 */
import {
  BufferGeometry,
  Color,
  Group,
  Mesh,
  Sprite,
  Vector3,
  type Scene,
} from 'three/webgpu'
import { tileCenter, tileKey } from '@src/game/core/hex/coords'
import type { BuildingId } from '@src/game/core/hex/specimens'
import type { BuildingParts, FinishedBuilding } from '@src/game/models/types'
import {
  annexYawAt,
  facingAt,
  facingYaw,
  type PlaceableBuilding,
  type SiteStage,
} from '@src/game/core/construction'
import { fnv1a, hashUnit, mixSeed } from '@src/game/core/random'
import { createEffectsLayer } from '@src/game/render/confetti'
import {
  FIRE_FLAME_TINT,
  FIRE_GLOW,
  campFlicker,
  createBuildingMaterials,
  createFireHaloMaterial,
  mountBuildingParts,
  mountFinishedBuilding,
  stepSmoke,
  type MountedSmoke,
} from '@src/game/render/buildingMount'
import { BUILDINGS } from '@src/game/models/buildings/registry'
import { FOUNDATION } from '@src/game/models/buildings/foundationStyle'
import { buildFoundationGeometry } from '@src/game/models/buildings/foundationModel'
import { createFlagMaterial } from '@src/game/render/flagMaterial'
import type { SiteOnIsland } from '@src/game/render/hexGridScene'
import type { PropLayer } from '@src/game/render/sceneProps'
import type { SceneClock, SceneTint } from '@src/game/render/treeMaterial'
import type { TreeBatch } from '@src/game/models/nature/treeModel'

/** 白天火苗的本色（夜里换成更亮的暖白） */
const DAY_FLAME = new Color('#ffffff')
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

/** 彩花喷在建筑顶、尘土贴地 */
const BURST_TOP_Y = 1.2
const BURST_DUST_Y = 0.18

export interface SiteLayerDeps {
  readonly scene: Scene
  readonly sceneTime: SceneClock
  readonly sceneTint: SceneTint
  readonly drawTrees: PropLayer['drawTrees']
  readonly treeBatches: TreeBatch[]
}

export interface SiteMount {
  readonly group: Group
  readonly geometries: BufferGeometry[]
  readonly flames: Mesh[]
  readonly halos: { readonly sprite: Sprite; readonly size: number }[]
  readonly building: PlaceableBuilding
  readonly stage: SiteStage
  /** 栏内那几棵树：拆工地时要从换季名单里摘掉 */
  trees: TreeBatch | null
  /** 这一座有没有门洞暖光：没火但有帐的建筑也该在夜里透出灯 */
  door: boolean
  /** 烟：烧鱼堆那串；停 / 放看 `smokePlaying` */
  readonly smoke: MountedSmoke | null
  /** 烟在不在冒：生产暂停就停烟，重新开工再冒 */
  smokePlaying: boolean
  /** 建造中抖动的相位：按「格子 + 建筑」定值（facingAt 同款哈希），不同建筑不同步 */
  readonly shakePhase: number
}

export interface SiteLayer {
  /** 工地同步：按格 diff，阶段一变就重挂这一格；返回这一趟有没有变 */
  applySites(sites: readonly SiteOnIsland[]): boolean
  /** 夜色：火苗色跟着夜深换暖白 */
  setNightness(nightness: number): void
  animateCamps(): void
  /** 推进瞬时效果（彩花 / 尘土 / 弹跳，现实秒）：返回还有没有在播 */
  advanceEffects(realSeconds: number): boolean
  readonly siteViews: Map<string, SiteMount>
  dispose(): void
}

export function createSiteLayer(deps: SiteLayerDeps): SiteLayer {
  const { scene, sceneTime, sceneTint, drawTrees, treeBatches } = deps

  // —— 建筑：地基 / 骨架 / 建成三态；营地与伐木场共用一套挂法 ——
  const buildingMaterials = createBuildingMaterials(sceneTime, sceneTint)
  const campFlagMaterial = createFlagMaterial(sceneTime, sceneTint)
  const fireHaloMaterial = createFireHaloMaterial()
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
    for (const puff of parts.smoke?.puffs ?? []) puff.dispose()
  }

  const siteViews = new Map<string, SiteMount>()

  const dropSite = (key: string): void => {
    const view = siteViews.get(key)
    if (view === undefined) return
    scene.remove(view.group)
    for (const geometry of view.geometries) geometry.dispose()
    if (view.trees !== null) {
      const at = treeBatches.indexOf(view.trees)
      if (at >= 0) treeBatches.splice(at, 1)
    }
    siteViews.delete(key)
  }

  /** 挂一座工地：三态几何按 (id, stage) 共享一份，朝向由格子 + 建筑现算 */
  const mountSite = (site: SiteOnIsland): SiteMount => {
    const group = new Group()
    const center = tileCenter(site.coord.col, site.coord.row)
    group.position.set(center.x, 0, center.z)
    group.rotation.y =
      site.annex === undefined
        ? facingYaw(facingAt(site.coord, site.building))
        : annexYawAt(site.coord, site.annex)
    const geometries: BufferGeometry[] = []
    const flames: Mesh[] = []
    const halos: { sprite: Sprite; size: number }[] = []
    let treeEntry: TreeBatch | null = null
    let door = false
    let smoke: MountedSmoke | null = null
    const track = <T extends BufferGeometry>(geometry: T): T => {
      geometries.push(geometry)
      return geometry
    }
    if (site.stage === 'finished') {
      const finished = finishedOf(site.building)
      const mounted = mountFinishedBuilding(
        group,
        finished,
        buildingMaterials,
        campFlagMaterial,
        fireHaloMaterial,
      )
      flames.push(...mounted.flames)
      halos.push(...mounted.halos)
      smoke = mounted.smoke
      door = finished.parts.doorGlow !== undefined
      // 栏内那几棵树不在建筑几何里：它们是树，跟着季节变色、跟着风摆
      treeEntry = drawTrees(finished.trees, group, track)
    } else if (site.stage === 'construction') {
      mountBuildingParts(group, partsOf(site.building, 'construction'), buildingMaterials)
    } else {
      mountBuildingParts(group, partsOf(site.building, 'foundation'), buildingMaterials)
    }
    scene.add(group)
    const view: SiteMount = {
      group,
      geometries,
      flames,
      halos,
      building: site.building,
      stage: site.stage,
      trees: treeEntry,
      door,
      smoke,
      smokePlaying: !site.paused,
      shakePhase:
        hashUnit(mixSeed(site.coord.col, site.coord.row), fnv1a(site.building)) * Math.PI * 2,
    }
    siteViews.set(tileKey(site.coord), view)
    return view
  }

  /** 进页面时的头一趟 `applySites`：把已有的工地挂上就算，不触发瞬时效果 */
  let primed = false

  let nightness = 0

  /** 上一帧的场景秒：给烟算停 / 放的淡入淡出用 */
  let smokeClock = Number(sceneTime.value)

  /**
   * 火堆的明灭：火焰缩放 / 转动、光晕与地面光池一起跳。
   *
   * 材质是全场共用的一份，所以按「有没有」收：没火的场子不该把门洞灯也一起关掉 ——
   * 伐木场有帐没火，夜里帐门口那盏灯照样亮。
   */
  const animateCamps = (): void => {
    const seconds = Number(sceneTime.value)
    const smokeDt = Math.min(Math.max(seconds - smokeClock, 0), 0.25)
    smokeClock = seconds
    const flicker = campFlicker(seconds)
    let anyFire = false
    let anyDoor = false
    for (const view of siteViews.values()) {
      // 建造中一抖一抖（foundation / construction 阶段）：阶段一换就重挂，不用收尾
      const shaking = view.stage !== 'finished'
      const pose = shaking ? shakePose(seconds, view.shakePhase) : null
      view.group.rotation.z = pose?.tilt ?? 0
      view.group.position.y = pose?.lift ?? 0
      if (view.smoke !== null) stepSmoke(view.smoke, seconds, smokeDt, view.smokePlaying)
      if (view.door) anyDoor = true
      if (view.flames.length === 0) continue
      anyFire = true
      for (const flame of view.flames) {
        flame.scale.set(
          1 + (flicker - 0.5) * 0.14,
          1 + flicker * 0.24,
          1 + (flicker - 0.5) * 0.14,
        )
        flame.rotation.y = seconds * 0.7
      }
      for (const halo of view.halos) {
        halo.sprite.scale.setScalar(
          halo.size * (1 + nightness * 0.15) * (0.94 + flicker * 0.12),
        )
      }
    }
    buildingMaterials.doorGlow.opacity = anyDoor ? nightness * (0.52 + flicker * 0.1) : 0
    if (anyFire) {
      buildingMaterials.pool.opacity =
        FIRE_GLOW.day.pool +
        (FIRE_GLOW.night.pool - FIRE_GLOW.day.pool) * nightness +
        flicker * (0.3 - 0.1 * nightness)
      fireHaloMaterial.opacity =
        FIRE_GLOW.day.halo +
        (FIRE_GLOW.night.halo - FIRE_GLOW.day.halo) * nightness +
        flicker * (0.16 + 0.14 * nightness)
    } else {
      buildingMaterials.pool.opacity = 0
      fireHaloMaterial.opacity = 0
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
        const view = mountSite(site)
        changed = true
        const at = view.group.position
        if (finished) {
          effects.burst(new Vector3(at.x, BURST_TOP_Y, at.z), 'confetti')
          effects.pop(view.group)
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
      return changed
    },
    setNightness(next: number): void {
      nightness = next
      buildingMaterials.flame.color.copy(DAY_FLAME).lerp(FIRE_FLAME_TINT, nightness)
    },
    animateCamps,
    advanceEffects(realSeconds: number): boolean {
      return effects.advance(realSeconds)
    },
    siteViews,
    dispose(): void {
      effects.dispose()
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
      campFlagMaterial.dispose()
      fireHaloMaterial.map?.dispose()
      fireHaloMaterial.dispose()
    },
  }
}
