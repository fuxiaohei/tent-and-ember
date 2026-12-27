/**
 * 四个村民的走位与姿态：从营地走到工位、站定干活、召回走回去。
 *
 * 位姿跟场景钟（`advance` 的 `scaledSeconds`）走：走路上下颠、干活挥斧、闲站微晃。
 * 世界账（派工 / 产量）在 `game/driver.ts`，这里只管画面。
 */
import {
  Group,
  Mesh,
  Object3D,
  type BufferGeometry,
  type Scene,
} from 'three/webgpu'
import { tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import type { GatherResource } from '@src/game/core/resources'
import { slotOffset, workSpot } from '@src/game/core/villagers'
import {
  VILLAGER_SHOULDER,
  buildVillagerGeometry,
  villagerRecipe,
  type VillagerFigure,
  type VillagerStyle,
} from '@src/game/models/villager/villagerModel'
import {
  createSheepBodyMaterial,
  createSheepShadowMaterial,
} from '@src/game/render/sheepMaterials'
import type { SceneTint } from '@src/game/render/treeMaterial'

/** 一个小人的现状快照：住处 / 干活的格 */
export interface VillagerPose {
  readonly id: number
  readonly seed: number
  readonly home: TileCoord
  /** 干活的格；`null` = 回营地 */
  readonly target: TileCoord | null
  readonly resource: GatherResource | null
}

export interface VillagerLayer {
  /** 同步现状：目标变了就走过去 / 走回来 */
  setVillagers(list: readonly VillagerPose[]): void
  /** 推进走位与姿态；返回这一拍要不要重画 */
  advance(scaledSeconds: number): boolean
  dispose(): void
}

export interface VillagerLayerDeps {
  readonly scene: Scene
  readonly sceneTint: SceneTint
}

/** 走路速度（世界单位 / 场景秒） */
const WALK_SPEED = 2.2
/** 走路步频（弧度 / 场景秒）：摆臂与上下颠共用 */
const WALK_RATE = 6
/** 干活挥斧的频率（弧度 / 场景秒） */
const WORK_RATE = 3.2

interface Actor {
  readonly id: number
  readonly seed: number
  readonly home: TileCoord
  target: TileCoord | null
  resource: GatherResource | null
  readonly root: Group
  readonly armL: Object3D
  readonly armR: Object3D
  /** 当前站位与朝向 */
  x: number
  z: number
  yaw: number
  /** 走的起点 / 终点与已走的时间（场景秒） */
  fromX: number
  fromZ: number
  toX: number
  toZ: number
  toYaw: number
  travel: number
  distance: number
  mode: 'walk' | 'work' | 'idle'
  /** 自己的动画钟（场景秒）：姿态用它，走位进度用 `travel` */
  elapsed: number
  phase: number
}

/** 站位：有工位去工位，没有回营地那一格的站位圈 */
function spotOf(pose: VillagerPose): { x: number; z: number; yaw: number } {
  if (pose.target !== null && pose.resource !== null) {
    return workSpot(pose.target, pose.home, pose.resource)
  }
  const center = tileCenter(pose.home.col, pose.home.row)
  const offset = slotOffset(pose.id % 4, pose.seed)
  return { x: center.x + offset.x, z: center.z + offset.z, yaw: offset.yaw }
}

export function createVillagerLayer(deps: VillagerLayerDeps): VillagerLayer {
  const { scene, sceneTint } = deps
  const root = new Group()
  scene.add(root)

  const geometries: BufferGeometry[] = []
  const figures = new Map<VillagerStyle, VillagerFigure>()
  const figureOf = (style: VillagerStyle): VillagerFigure => {
    const cached = figures.get(style)
    if (cached !== undefined) return cached
    const figure = buildVillagerGeometry(style)
    figures.set(style, figure)
    geometries.push(figure.body, figure.armL, figure.armR, figure.shadow)
    return figure
  }
  const bodyMaterial = createSheepBodyMaterial(sceneTint)
  const shadowMaterial = createSheepShadowMaterial()

  const spawn = (pose: VillagerPose): Actor => {
    const { style, height } = villagerRecipe(pose.seed)
    const figure = figureOf(style)
    const group = new Group()
    group.scale.setScalar(height)
    group.add(new Mesh(figure.body, bodyMaterial))
    const armL = new Object3D()
    armL.position.set(-VILLAGER_SHOULDER.x, VILLAGER_SHOULDER.y, 0)
    armL.add(new Mesh(figure.armL, bodyMaterial))
    const armR = new Object3D()
    armR.position.set(VILLAGER_SHOULDER.x, VILLAGER_SHOULDER.y, 0)
    armR.add(new Mesh(figure.armR, bodyMaterial))
    group.add(armL, armR)
    group.add(new Mesh(figure.shadow, shadowMaterial))
    root.add(group)
    const spot = spotOf(pose)
    group.position.set(spot.x, 0, spot.z)
    group.rotation.y = spot.yaw
    return {
      id: pose.id,
      seed: pose.seed,
      home: pose.home,
      target: pose.target,
      resource: pose.resource,
      root: group,
      armL,
      armR,
      x: spot.x,
      z: spot.z,
      yaw: spot.yaw,
      fromX: spot.x,
      fromZ: spot.z,
      toX: spot.x,
      toZ: spot.z,
      toYaw: spot.yaw,
      travel: 0,
      distance: 0,
      mode: pose.target === null ? 'idle' : 'work',
      elapsed: 0,
      phase: pose.id * 1.7,
    }
  }

  const actors = new Map<number, Actor>()

  const walkTo = (actor: Actor, spot: { x: number; z: number; yaw: number }): void => {
    const dx = spot.x - actor.x
    const dz = spot.z - actor.z
    const distance = Math.hypot(dx, dz)
    if (distance < 0.01) {
      actor.toX = spot.x
      actor.toZ = spot.z
      actor.toYaw = spot.yaw
      actor.yaw = spot.yaw
      actor.root.rotation.y = spot.yaw
      actor.mode = actor.target === null ? 'idle' : 'work'
      return
    }
    actor.fromX = actor.x
    actor.fromZ = actor.z
    actor.toX = spot.x
    actor.toZ = spot.z
    actor.toYaw = spot.yaw
    actor.travel = 0
    actor.distance = distance
    actor.mode = 'walk'
    actor.yaw = Math.atan2(dx, dz)
    actor.root.rotation.y = actor.yaw
  }

  return {
    setVillagers(list: readonly VillagerPose[]): void {
      for (const [id, actor] of [...actors]) {
        if (list.some((pose) => pose.id === id)) continue
        root.remove(actor.root)
        actors.delete(id)
      }
      for (const pose of list) {
        let actor = actors.get(pose.id)
        if (actor === undefined) {
          actor = spawn(pose)
          actors.set(pose.id, actor)
          continue
        }
        const moved =
          pose.target?.col !== actor.target?.col ||
          pose.target?.row !== actor.target?.row ||
          pose.resource !== actor.resource
        actor.target = pose.target
        actor.resource = pose.resource
        if (moved) walkTo(actor, spotOf(pose))
      }
    },
    advance(scaledSeconds: number): boolean {
      if (actors.size === 0) return false
      for (const actor of actors.values()) {
        actor.elapsed += scaledSeconds
        if (actor.mode === 'walk') {
          actor.travel += scaledSeconds * WALK_SPEED
          const t = actor.distance <= 0 ? 1 : Math.min(1, actor.travel / actor.distance)
          actor.x = actor.fromX + (actor.toX - actor.fromX) * t
          actor.z = actor.fromZ + (actor.toZ - actor.fromZ) * t
          actor.root.position.set(actor.x, Math.abs(Math.sin(actor.travel * WALK_RATE)) * 0.016, actor.z)
          if (t >= 1) {
            actor.mode = actor.target === null ? 'idle' : 'work'
            actor.yaw = actor.toYaw
            actor.root.rotation.y = actor.yaw
          }
        }
        const time = actor.elapsed + actor.phase
        if (actor.mode === 'walk') {
          const swing = Math.sin(time * WALK_RATE) * 0.55
          actor.armL.rotation.x = swing
          actor.armR.rotation.x = -swing
          actor.root.rotation.x = 0.06
        } else if (actor.mode === 'work') {
          actor.root.position.y = 0
          actor.root.rotation.x = 0.08
          actor.armL.rotation.x = 0.12
          actor.armR.rotation.x = -0.6 + Math.sin(time * WORK_RATE) * 1.05
        } else {
          actor.root.position.y = 0
          actor.root.rotation.x = 0
          const sway = Math.sin(time * 0.8) * 0.08
          actor.armL.rotation.x = sway
          actor.armR.rotation.x = -sway
        }
      }
      return true
    },
    dispose(): void {
      scene.remove(root)
      for (const actor of actors.values()) root.remove(actor.root)
      actors.clear()
      for (const geometry of geometries) geometry.dispose()
      geometries.length = 0
      figures.clear()
      bodyMaterial.dispose()
      shadowMaterial.dispose()
    },
  }
}
