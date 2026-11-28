/**
 * 营地周围的居民：挂人、出门 / 闲逛 / 回家、每帧姿态。
 *
 * 走位全在这一层算，不写世界 —— 人口 / 住址 / 工作地那些数据在 `Game/Villagers`，
 * 这里只管「谁现在站在哪个空位、往哪走、朝哪边」。空位一个都没有就不挂人，
 * 人口数据不受影响；作息窗口（08:00~18:00）由世界快照给。
 */
import { Group, type BufferGeometry, type Scene } from 'three/webgpu'
import { sameCoord, tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import { hashUnit, mixSeed, mulberry32 } from '@src/game/core/random'
import {
  campDoor,
  slotOffset,
  VILLAGER_SPOT_SLOTS,
  walkTargets,
  type Villager,
} from '@src/game/core/villagers'
import { buildVillagerGeometry } from '@src/game/models/villager/villagerModel'
import { villagerRecipe } from '@src/game/models/villager/villagerRecipe'
import { createBuildingShadowMaterial } from '@src/game/render/buildingMount'
import { createVillagerBodyMaterial, mountVillager } from '@src/game/render/villagerMount'
import type { SceneTint } from '@src/game/render/treeMaterial'

/** 走路速度（世界单位 / 游戏秒）：相邻两格约 1.73，一跳一秒半左右 */
const WALK_SPEED = 1.2
/** 到站歇多久（游戏秒） */
const IDLE_MIN = 3
const IDLE_MAX = 8
/** 走路时往一侧让开的幅度：同一条边上来回的人不叠在一起 */
const LANE = 0.12
/** 门口并排的间距：四个人从门里出来时各占一条线 */
const DOOR_GAP = 0.15
/** 各自相位的盐：同一批人不同步 */
const WALK_SALT = 7717
const LANE_SALT = 8819
const PHASE_SALT = 9901

export interface VillagerLayer {
  /** 同步人名单、空位与作息：多的人挂上、少的人拆掉，到点出门 / 回家 */
  setVillagers(villagers: readonly Villager[], spots: readonly TileCoord[], out: boolean): void
  /** 推进走位与姿态（游戏秒）；返回这一帧有没有动 */
  advance(seconds: number): boolean
  dispose(): void
}

interface Walker {
  readonly id: number
  readonly seed: number
  /** 圈上的第几个位置：同一格里的四个人各站一处，门口也按它排 */
  readonly slot: number
  /** 走路时往哪边让 */
  readonly lane: number
  /** 姿态相位：四个人不同步 */
  readonly phase: number
  readonly group: Group
  readonly geometries: BufferGeometry[]
  readonly mounted: ReturnType<typeof mountVillager>
  readonly rng: () => number
  /** hidden = 在屋里；idle = 站在空位上；walk = 走向自己的空位或门口 */
  mode: 'hidden' | 'idle' | 'walk'
  /** 站着的格子：在屋里时为 null */
  at: TileCoord | null
  /** 走到空位后站在哪儿；回门口时为 null */
  toSpot: TileCoord | null
  /** 这一段路的两头（世界坐标）与进度、时长 */
  from: { readonly x: number; readonly z: number }
  to: { readonly x: number; readonly z: number }
  /** 待机剩余 / 走路已走（游戏秒） */
  timer: number
  duration: number
  yaw: number
  /** 这一帧人在哪儿：回门口、改道时从这里接着走 */
  x: number
  z: number
}

export interface VillagerLayerDeps {
  readonly scene: Scene
  readonly sceneTint: SceneTint
}

/** 一格里的站位 → 世界坐标 */
function spotPoint(
  coord: TileCoord,
  slot: number,
  seed: number,
): { readonly x: number; readonly z: number } {
  const center = tileCenter(coord.col, coord.row)
  const offset = slotOffset(slot, seed)
  return { x: center.x + offset.x, z: center.z + offset.z }
}

export function createVillagerLayer(deps: VillagerLayerDeps): VillagerLayer {
  const { scene, sceneTint } = deps
  const bodyMaterial = createVillagerBodyMaterial(sceneTint)
  const shadowMaterial = createBuildingShadowMaterial()
  const root = new Group()
  scene.add(root)

  const walkers = new Map<number, Walker>()
  let spots: readonly TileCoord[] = []
  /** 门口：基准点与它的横向（四个人从这里并排出门） */
  let door = { x: 0, z: 0 }
  let doorSide = { x: 1, z: 0 }
  /** 这一刻人该不该在外面：世界给的作息窗口 */
  let out = true
  /** 自己的一根时间轴：跟游戏倍率，暂停不走 */
  let clock = 0

  const idleFor = (walker: Walker): number => IDLE_MIN + walker.rng() * (IDLE_MAX - IDLE_MIN)

  /** 这个人在门口的落点：按站位序号并排，再叠一点自己的车道 */
  const doorPoint = (walker: Walker): { readonly x: number; readonly z: number } => {
    const side = (walker.slot - (VILLAGER_SPOT_SLOTS - 1) / 2) * DOOR_GAP + walker.lane * 0.5
    return { x: door.x + doorSide.x * side, z: door.z + doorSide.z * side }
  }

  /** 从当前位置走到一点；`toSpot` 为 null = 回门口 */
  const beginWalk = (
    walker: Walker,
    to: { readonly x: number; readonly z: number },
    toSpot: TileCoord | null,
  ): void => {
    walker.mode = 'walk'
    walker.at = null
    walker.toSpot = toSpot
    walker.from = { x: walker.x, z: walker.z }
    walker.to = to
    walker.timer = 0
    walker.duration = Math.max(0.4, Math.hypot(to.x - walker.x, to.z - walker.z) / WALK_SPEED)
    walker.mounted.setAction('walk')
    walker.group.visible = true
  }

  /** 站在空位上歇够了：去相邻的另一个空位；没有相邻的就再歇一会儿 */
  const beginWander = (walker: Walker): void => {
    if (walker.at === null) return
    const options = walkTargets(spots, walker.at)
    if (options.length === 0) {
      walker.timer = idleFor(walker)
      return
    }
    const target = options[Math.floor(walker.rng() * options.length)]!
    beginWalk(walker, spotPoint(target, walker.slot, walker.seed), target)
  }

  /** 出门：在门口露面，走向自己的空位 */
  const beginOut = (walker: Walker): void => {
    const spot = spots[walker.id % spots.length]!
    const start = doorPoint(walker)
    walker.x = start.x
    walker.z = start.z
    walker.group.position.set(walker.x, 0, walker.z)
    walker.group.rotation.y = walker.yaw
    beginWalk(walker, spotPoint(spot, walker.slot, walker.seed), spot)
  }

  /** 回家：走回门口，到了就藏起来 */
  const beginHome = (walker: Walker): void => {
    beginWalk(walker, doorPoint(walker), null)
  }

  const settle = (walker: Walker, spot: TileCoord): void => {
    walker.mode = 'idle'
    walker.at = spot
    walker.toSpot = null
    walker.timer = idleFor(walker)
    walker.yaw = slotOffset(walker.slot, walker.seed).yaw
    walker.mounted.setAction('idle')
  }

  const drop = (walker: Walker): void => {
    root.remove(walker.group)
    for (const geometry of walker.geometries) geometry.dispose()
  }

  const spawn = (villager: Villager): Walker => {
    const group = new Group()
    group.position.set(0, 0, 0)
    group.visible = false
    root.add(group)
    const geometries: BufferGeometry[] = []
    const yaw = slotOffset(villager.id, villager.seed).yaw
    const mounted = mountVillager(
      group,
      buildVillagerGeometry(villagerRecipe(villager.seed)),
      bodyMaterial,
      shadowMaterial,
      {
        track: <T extends BufferGeometry>(geometry: T): T => {
          geometries.push(geometry)
          return geometry
        },
        yaw,
      },
    )
    return {
      id: villager.id,
      seed: villager.seed,
      slot: villager.id % VILLAGER_SPOT_SLOTS,
      lane: (hashUnit(villager.seed, LANE_SALT) - 0.5) * 2 * LANE,
      phase: hashUnit(villager.seed, PHASE_SALT) * Math.PI * 2,
      group,
      geometries,
      mounted,
      rng: mulberry32(mixSeed(villager.seed, WALK_SALT)),
      mode: 'hidden',
      at: null,
      toSpot: null,
      from: { x: 0, z: 0 },
      to: { x: 0, z: 0 },
      timer: 0,
      duration: 1,
      yaw,
      x: 0,
      z: 0,
    }
  }

  /** 更新门口：营地格 + 门的方向，横向单位向量跟着算 */
  const placeDoor = (camp: TileCoord): void => {
    const point = campDoor(camp)
    const center = tileCenter(camp.col, camp.row)
    const length = Math.hypot(point.x - center.x, point.z - center.z) || 1
    door = point
    doorSide = { x: (point.z - center.z) / length, z: -(point.x - center.x) / length }
  }

  return {
    setVillagers(villagers, nextSpots, nextOut): void {
      const spotsChanged = nextSpots !== spots
      const outChanged = nextOut !== out
      spots = nextSpots
      out = nextOut
      const camp = villagers[0]?.home
      if (camp !== undefined) placeDoor(camp)

      // 没空位就不挂人：数据还在，只是不出来
      if (spots.length === 0) {
        for (const walker of walkers.values()) drop(walker)
        walkers.clear()
        return
      }

      const wanted = new Set(villagers.map((villager) => villager.id))
      for (const [id, walker] of walkers) {
        if (wanted.has(id)) continue
        drop(walker)
        walkers.delete(id)
      }
      for (const villager of villagers) {
        const walker = walkers.get(villager.id)
        if (walker === undefined) {
          const created = spawn(villager)
          walkers.set(villager.id, created)
          if (out) beginOut(created)
          continue
        }
        // 空位表变了：站着的 / 要去的那一格没了就退回第一格
        if (spotsChanged && walker.mode === 'idle' && walker.at !== null) {
          if (!spots.some((coord) => sameCoord(coord, walker.at!))) settle(walker, spots[0]!)
        }
        if (spotsChanged && walker.toSpot !== null && walker.mode === 'walk') {
          if (!spots.some((coord) => sameCoord(coord, walker.toSpot))) settle(walker, spots[0]!)
        }
        if (!(outChanged || spotsChanged)) continue
        // 到点：出门或者回家，路上的人直接改道
        if (out) {
          if (walker.mode === 'hidden' || (walker.mode === 'walk' && walker.toSpot === null)) {
            beginOut(walker)
          }
        } else if (walker.mode === 'idle' || (walker.mode === 'walk' && walker.toSpot !== null)) {
          beginHome(walker)
        }
      }
    },

    advance(seconds: number): boolean {
      if (seconds <= 0 || walkers.size === 0) return false
      clock += seconds
      let visible = false
      for (const walker of walkers.values()) {
        if (walker.mode === 'hidden') continue
        visible = true
        let yaw = walker.yaw
        if (walker.mode === 'walk') {
          walker.timer += seconds
          const t = Math.min(1, walker.timer / walker.duration)
          const dx = walker.to.x - walker.from.x
          const dz = walker.to.z - walker.from.z
          const length = Math.hypot(dx, dz) || 1
          // 中段往一侧让开：两头仍落在各自的站位 / 门口上
          const side = walker.lane * Math.sin(Math.PI * t)
          walker.x = walker.from.x + dx * t + (-dz / length) * side
          walker.z = walker.from.z + dz * t + (dx / length) * side
          yaw = Math.atan2(dx, dz)
          if (t >= 1) {
            if (walker.toSpot === null) {
              // 到家：进屋，不再占场上的位置
              walker.mode = 'hidden'
              walker.group.visible = false
              continue
            }
            settle(walker, walker.toSpot)
          }
        } else if (walker.at !== null) {
          const point = spotPoint(walker.at, walker.slot, walker.seed)
          walker.x = point.x
          walker.z = point.z
          walker.timer -= seconds
          if (walker.timer <= 0) beginWander(walker)
        }
        walker.group.position.set(walker.x, 0, walker.z)
        walker.group.rotation.y = yaw
        walker.mounted.pose(clock + walker.phase)
      }
      return visible
    },

    dispose(): void {
      for (const walker of walkers.values()) drop(walker)
      walkers.clear()
      scene.remove(root)
      bodyMaterial.dispose()
      shadowMaterial.dispose()
    },
  }
}
