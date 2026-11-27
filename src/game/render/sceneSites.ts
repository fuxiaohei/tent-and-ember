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
  type Scene,
} from 'three/webgpu'
import { tileCenter, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import {
  facingAt,
  facingYaw,
  type PlaceableBuilding,
  type SiteStage,
} from '@src/game/core/construction'
import {
  FIRE_FLAME_TINT,
  FIRE_GLOW,
  campFlicker,
  createBuildingMaterials,
  createFireHaloMaterial,
  mountBuildingParts,
  mountFinishedBuilding,
} from '@src/game/render/buildingMount'
import { BUILDINGS } from '@src/game/models/buildings/registry'
import { buildFoundationGeometry } from '@src/game/models/buildings/foundationModel'
import { createFlagMaterial } from '@src/game/render/flagMaterial'
import type { SiteOnIsland } from '@src/game/render/hexGridScene'
import type { PropLayer } from '@src/game/render/sceneProps'
import type { SceneClock, SceneTint } from '@src/game/render/treeMaterial'
import type { TreeBatch } from '@src/game/models/nature/treeModel'

/** 白天火苗的本色（夜里换成更亮的暖白） */
const DAY_FLAME = new Color('#ffffff')

export interface SiteLayerDeps {
  readonly scene: Scene
  readonly sceneTime: SceneClock
  readonly sceneTint: SceneTint
  readonly drawTrees: PropLayer['drawTrees']
  readonly treeBatches: TreeBatch[]
  /** 工地变了：院子列表交给外面重铺土路、范围与画面 */
  readonly onChanged: (yards: readonly TileCoord[]) => void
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
}

export interface SiteLayer {
  applySites(sites: readonly SiteOnIsland[]): void
  applyNight(nightness: number): void
  animateCamps(): void
  readonly siteViews: Map<string, SiteMount>
  dispose(): void
}

export function createSiteLayer(deps: SiteLayerDeps): SiteLayer {
  const { scene, sceneTime, sceneTint, drawTrees, treeBatches, onChanged } = deps

  // —— 建筑：地基 / 骨架 / 建成三态；营地与伐木场共用一套挂法 ——
  const buildingMaterials = createBuildingMaterials(sceneTime, sceneTint)
  const campFlagMaterial = createFlagMaterial(sceneTime, sceneTint)
  const fireHaloMaterial = createFireHaloMaterial()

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

  /** 挂一座工地：三态各挂各的几何，朝向由格子 + 建筑现算 */
  const mountSite = (site: SiteOnIsland): void => {
    const group = new Group()
    const center = tileCenter(site.coord.col, site.coord.row)
    group.position.set(center.x, 0, center.z)
    group.rotation.y = facingYaw(facingAt(site.coord, site.building))
    const geometries: BufferGeometry[] = []
    const flames: Mesh[] = []
    const halos: { sprite: Sprite; size: number }[] = []
    let treeEntry: TreeBatch | null = null
    let door = false
    const track = <T extends BufferGeometry>(geometry: T): T => {
      geometries.push(geometry)
      return geometry
    }
    if (site.stage === 'finished') {
      const finished = BUILDINGS[site.building].finished()
      const mounted = mountFinishedBuilding(
        group,
        finished,
        buildingMaterials,
        campFlagMaterial,
        fireHaloMaterial,
        { track },
      )
      flames.push(...mounted.flames)
      halos.push(...mounted.halos)
      door = finished.parts.doorGlow !== undefined
      // 栏内那几棵树不在建筑几何里：它们是树，跟着季节变色、跟着风摆
      treeEntry = drawTrees(finished.trees, group, track)
    } else if (site.stage === 'construction') {
      mountBuildingParts(group, BUILDINGS[site.building].construction(), buildingMaterials, {
        track,
      })
    } else {
      mountBuildingParts(
        group,
        BUILDINGS[site.building].foundation?.() ?? buildFoundationGeometry(),
        buildingMaterials,
        { track },
      )
    }
    scene.add(group)
    siteViews.set(tileKey(site.coord), {
      group,
      geometries,
      flames,
      halos,
      building: site.building,
      stage: site.stage,
      trees: treeEntry,
      door,
    })
  }

  let nightness = 0

  /**
   * 火堆的明灭：火焰缩放 / 转动、光晕与地面光池一起跳。
   *
   * 材质是全场共用的一份，所以按「有没有」收：没火的场子不该把门洞灯也一起关掉 ——
   * 伐木场有帐没火，夜里帐门口那盏灯照样亮。
   */
  const animateCamps = (): void => {
    const seconds = Number(sceneTime.value)
    const flicker = campFlicker(seconds)
    let anyFire = false
    let anyDoor = false
    for (const view of siteViews.values()) {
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
    applySites(sites: readonly SiteOnIsland[]): void {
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
          continue
        }
        if (current !== undefined) dropSite(key)
        mountSite(site)
        changed = true
      }
      for (const key of [...siteViews.keys()]) {
        if (live.has(key)) continue
        dropSite(key)
        changed = true
      }
      if (changed) {
        animateCamps()
        onChanged(sites.map((site) => site.coord))
      }
    },
    applyNight(next: number): void {
      nightness = next
      buildingMaterials.flame.color.copy(DAY_FLAME).lerp(FIRE_FLAME_TINT, nightness)
      animateCamps()
    },
    animateCamps,
    siteViews,
    dispose(): void {
      for (const key of [...siteViews.keys()]) dropSite(key)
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
