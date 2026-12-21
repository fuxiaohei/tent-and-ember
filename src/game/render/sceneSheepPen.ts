/**
 * 羊圈挂层：木围栏照 `core/hex/sheepPen` 的边立；羊群按毛色分通道 instanced 合批，
 * draw call 不随羊数涨（身体每毛色一批 + 影一批 + 围栏静态一个）。
 * 走位在 `sheepHerd`，这里每帧只把位姿写进实例矩阵，不重挂几何。
 * 合批羊用绑定姿（中立站姿）+ 整体起伏 / 俯仰示意动作；关节细动作留给素材页单只样张。
 */
import {
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Mesh,
  Object3D,
  type BufferGeometry,
  type Scene,
} from 'three/webgpu'
import type { SheepPen } from '@src/game/core/hex/sheepPen'
import { createBuildingShadowMaterial } from '@src/game/render/buildingMount'
import { buildSkinGeometry } from '@src/game/models/kit/skin'
import {
  buildSheepGeometry,
  sheepRecipe,
  SHEEP_WOOL_TONES,
} from '@src/game/models/villager/sheepModel'
import { buildSheepPenFence } from '@src/game/models/nature/sheepPenModel'
import { createSheepHerd } from '@src/game/render/sheepHerd'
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

/** 同一只羊的起伏错开一点，走路 / 吃草不整圈同步 */
const PHASE_STEP = 1.7
/** 走路起伏幅度 / 吃草俯仰 / 趴着落低与压扁 */
const WALK_BOB = 0.03
const GRAZE_PITCH = 0.3
const REST_DROP = -0.06
const REST_SQUASH = 0.85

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
  const toneOf = pen.sheep.map((sheep) => sheepRecipe(sheep.seed).wool)

  // 身体按毛色分通道 instanced；影几何与毛色无关，全群共用第一批
  const bodyTarget: { readonly mesh: InstancedMesh; readonly slot: number }[] = []
  const meshes: InstancedMesh[] = []
  let shadowGeometry: BufferGeometry | null = null
  for (const tone of SHEEP_WOOL_TONES) {
    const slots: number[] = []
    for (let i = 0; i < pen.sheep.length; i += 1) if (toneOf[i] === tone) slots.push(i)
    if (slots.length === 0) continue
    const figure = buildSheepGeometry(sheepRecipe(pen.sheep[slots[0]!]!.seed))
    const body = track(buildSkinGeometry(figure.bones, figure.parts))
    for (const part of figure.parts) part.geometry.dispose()
    if (shadowGeometry === null) shadowGeometry = track(figure.shadow)
    else figure.shadow.dispose()
    const mesh = new InstancedMesh(body, bodyMaterial, slots.length)
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    root.add(mesh)
    meshes.push(mesh)
    for (let s = 0; s < slots.length; s += 1) bodyTarget[slots[s]!] = { mesh, slot: s }
  }
  const shadowMesh =
    shadowGeometry === null
      ? null
      : new InstancedMesh(shadowGeometry, shadowMaterial, pen.sheep.length)
  if (shadowMesh !== null) {
    shadowMesh.instanceMatrix.setUsage(DynamicDrawUsage)
    root.add(shadowMesh)
    meshes.push(shadowMesh)
  }

  const dummy = new Object3D()
  let elapsed = 0
  const applyPoses = (): void => {
    herd.poses().forEach((pose, index) => {
      const target = bodyTarget[index]
      if (target === undefined) return
      const phase = elapsed * 6 + index * PHASE_STEP
      const bob = pose.action === 'walk' ? Math.abs(Math.sin(phase)) * WALK_BOB : 0
      const drop = pose.action === 'rest' ? REST_DROP : 0
      dummy.position.set(pose.x, bob + drop, pose.z)
      dummy.rotation.set(pose.action === 'graze' ? GRAZE_PITCH : 0, pose.yaw, 0)
      dummy.scale.set(1, pose.action === 'rest' ? REST_SQUASH : 1, 1)
      dummy.updateMatrix()
      target.mesh.setMatrixAt(target.slot, dummy.matrix)
      if (shadowMesh !== null) {
        dummy.position.set(pose.x, 0, pose.z)
        dummy.rotation.set(0, pose.yaw, 0)
        dummy.scale.set(1, 1, 1)
        dummy.updateMatrix()
        shadowMesh.setMatrixAt(index, dummy.matrix)
      }
    })
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true
  }
  applyPoses()

  return {
    advance(seconds: number, awake: boolean): boolean {
      const dt = Number.isFinite(seconds) && seconds > 0 ? seconds : 0
      const changed = herd.advance(dt, awake)
      if (!changed && dt === 0) return false
      elapsed += dt
      applyPoses()
      return pen.sheep.length > 0
    },
    dispose(): void {
      root.removeFromParent()
      for (const mesh of meshes) mesh.dispose()
      for (const geometry of geometries) geometry.dispose()
      bodyMaterial.dispose()
      shadowMaterial.dispose()
    },
  }
}