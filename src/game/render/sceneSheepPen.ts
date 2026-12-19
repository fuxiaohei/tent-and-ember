/**
 * 地图展示页的羊圈：木围栏照 `core/hex/sheepPen` 的边立，羊挂在圈里按白天 / 夜晚摆动作。
 * 走位在 `sheepHerd`，这里只把每只羊的位姿落到一组场景节点上。
 */
import {
  Group,
  Mesh,
  type BufferGeometry,
  type Scene,
} from 'three/webgpu'
import type { SheepPen } from '@src/game/core/hex/sheepPen'
import { createBuildingShadowMaterial } from '@src/game/render/buildingMount'
import { buildSheepGeometry, sheepRecipe } from '@src/game/models/villager/sheepModel'
import { buildSheepPenFence } from '@src/game/models/nature/sheepPenModel'
import { createSheepHerd } from '@src/game/render/sheepHerd'
import { mountSheep, type MountedSheep } from '@src/game/render/sheepMount'
import type { SceneTint } from '@src/game/render/treeMaterial'
import { createVillagerBodyMaterial } from '@src/game/render/villagerMount'

export interface SheepPenLayer {
  /** 推进羊群；`awake` 为假 = 夜里原地休息。返回这一拍要不要重画 */
  advance(seconds: number, awake: boolean): boolean
  dispose(): void
}

export interface SheepPenLayerDeps {
  readonly scene: Scene
  readonly sceneTint: SceneTint
  readonly pen: SheepPen
}

interface MountedSheepGroup {
  readonly group: Group
  readonly sheep: MountedSheep
  readonly phase: number
}

/** 同一只羊的姿态错开一点，走路 / 吃草的起伏不整圈同步 */
const PHASE_STEP = 1.7

export function createSheepPenLayer(deps: SheepPenLayerDeps): SheepPenLayer {
  const { scene, sceneTint, pen } = deps
  const root = new Group()
  scene.add(root)

  const geometries: BufferGeometry[] = []
  const track = <T extends BufferGeometry>(geometry: T): T => {
    geometries.push(geometry)
    return geometry
  }
  const bodyMaterial = createVillagerBodyMaterial(sceneTint)
  const shadowMaterial = createBuildingShadowMaterial()

  const fence = new Mesh(track(buildSheepPenFence(pen.fenceEdges)), bodyMaterial)
  root.add(fence)

  const herd = createSheepHerd(pen)
  const mounted: MountedSheepGroup[] = pen.sheep.map((sheep, index) => {
    const pose = herd.poses()[index]!
    const group = new Group()
    group.position.set(pose.x, 0, pose.z)
    group.rotation.y = pose.yaw
    const mount = mountSheep(group, buildSheepGeometry(sheepRecipe(sheep.seed)), bodyMaterial, shadowMaterial, {
      track,
      action: pose.action,
    })
    root.add(group)
    return { group, sheep: mount, phase: index * PHASE_STEP }
  })

  let elapsed = 0
  const applyPoses = (): void => {
    herd.poses().forEach((pose, index) => {
      const entry = mounted[index]
      if (entry === undefined) return
      entry.group.position.set(pose.x, 0, pose.z)
      entry.group.rotation.y = pose.yaw
      entry.sheep.setAction(pose.action)
      entry.sheep.pose(elapsed + entry.phase)
    })
  }
  applyPoses()

  return {
    advance(seconds: number, awake: boolean): boolean {
      const dt = Number.isFinite(seconds) && seconds > 0 ? seconds : 0
      const changed = herd.advance(dt, awake)
      if (!changed && dt === 0) return false
      elapsed += dt
      applyPoses()
      return mounted.length > 0
    },
    dispose(): void {
      root.removeFromParent()
      for (const geometry of geometries) geometry.dispose()
      bodyMaterial.dispose()
      shadowMaterial.dispose()
    },
  }
}
