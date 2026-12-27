/**
 * 地图展示页的建筑：五种可建的建成件按格摆一份，门洞暖光夜里才点、
 * 居所的火堆跟营地火一个材质系。换季 / 积雪跟羊圈同待遇（暂不盖雪）。
 */
import { Group, Mesh, type BufferGeometry, type Scene } from 'three/webgpu'
import { tileCenter, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import type { BuildingKind } from '@src/game/core/construction'
import { buildBuildingFigure } from '@src/game/models/buildings'
import type { BuildingFigure } from '@src/game/models/types'
import {
  createDoorGlowMaterial,
  createFireNight,
  createFlameMaterial,
  createPoolMaterial,
} from '@src/game/render/fireMaterial'
import { createSheepShadowMaterial } from '@src/game/render/sheepMaterials'
import type { SceneClock, SceneTint } from '@src/game/render/treeMaterial'
import { createVillagerBodyMaterial } from '@src/game/render/villagerMount'

/** 摆上格的一座建筑：哪一种、哪一格 */
export interface BuildingPose {
  readonly kind: BuildingKind
  readonly coord: TileCoord
}

export interface BuildingLayer {
  /** 同步建成件：按格增删，几何每种只建一次 */
  setBuildings(list: readonly BuildingPose[]): void
  /** 夜色 0~1：门洞暖光与火堆一起跟 */
  setNight(nightness: number): void
  dispose(): void
}

export interface BuildingLayerDeps {
  readonly scene: Scene
  readonly sceneTint: SceneTint
  /** 场景动画时钟：火苗明灭与别的摆件共用同一个 uniform */
  readonly sceneTime: SceneClock
}

export function createBuildingLayer(deps: BuildingLayerDeps): BuildingLayer {
  const { scene, sceneTint, sceneTime } = deps
  const root = new Group()
  scene.add(root)

  const geometries: BufferGeometry[] = []
  const track = <T extends BufferGeometry>(geometry: T): T => {
    geometries.push(geometry)
    return geometry
  }
  const bodyMaterial = createVillagerBodyMaterial(sceneTint)
  const shadowMaterial = createSheepShadowMaterial()
  const fireNight = createFireNight()
  const flameMaterial = createFlameMaterial(sceneTime, fireNight)
  const poolMaterial = createPoolMaterial(sceneTime, fireNight)
  const doorGlowMaterial = createDoorGlowMaterial(sceneTime, fireNight)

  /** 每种只建一份几何，格上的实例共用 */
  const figures = new Map<BuildingKind, BuildingFigure>()
  const figureOf = (kind: BuildingKind): BuildingFigure => {
    const found = figures.get(kind)
    if (found !== undefined) return found
    const figure = buildBuildingFigure(kind)
    track(figure.body)
    track(figure.shadow)
    track(figure.doorGlow)
    if (figure.flame !== undefined) track(figure.flame)
    if (figure.glow !== undefined) track(figure.glow)
    figures.set(kind, figure)
    return figure
  }

  /** 每格一组件：本体 / 软影 / 门光（居所另有火） */
  const placed = new Map<string, Group>()
  const placeAt = (pose: BuildingPose): void => {
    const key = tileKey(pose.coord)
    if (placed.has(key)) return
    const figure = figureOf(pose.kind)
    const center = tileCenter(pose.coord.col, pose.coord.row)
    const group = new Group()
    group.position.set(center.x, 0, center.z)
    group.add(
      new Mesh(figure.body, bodyMaterial),
      new Mesh(figure.shadow, shadowMaterial),
      new Mesh(figure.doorGlow, doorGlowMaterial),
    )
    if (figure.flame !== undefined && figure.glow !== undefined && figure.flameAt !== undefined) {
      const flame = new Mesh(figure.flame, flameMaterial)
      flame.position.set(figure.flameAt.x, figure.flameAt.y, figure.flameAt.z)
      group.add(flame, new Mesh(figure.glow, poolMaterial))
    }
    root.add(group)
    placed.set(key, group)
  }

  return {
    setBuildings(list: readonly BuildingPose[]): void {
      const wanted = new Set(list.map((pose) => tileKey(pose.coord)))
      for (const [key, group] of [...placed]) {
        if (wanted.has(key)) continue
        root.remove(group)
        placed.delete(key)
      }
      for (const pose of list) placeAt(pose)
    },
    setNight(nightness: number): void {
      fireNight.value = nightness
    },
    dispose(): void {
      scene.remove(root)
      placed.clear()
      figures.clear()
      for (const geometry of geometries) geometry.dispose()
      geometries.length = 0
      bodyMaterial.dispose()
      shadowMaterial.dispose()
      flameMaterial.dispose()
      poolMaterial.dispose()
      doorGlowMaterial.dispose()
    },
  }
}
