/**
 * 营地周围的居民：挂人、闲逛、每帧姿态。
 *
 * 走位全在这一层算，不写世界 —— 人口 / 住址 / 工作地那些数据在 `Game/Villagers`，
 * 这里只管「谁现在站在哪个空位、往哪走、朝哪边」。空位一个都没有就不挂人，
 * 人口数据不受影响。
 */
import { Group, type BufferGeometry, type Scene } from 'three/webgpu'
import { sameCoord, tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import { hashUnit, mixSeed, mulberry32 } from '@src/game/core/random'
import { slotOffset, VILLAGER_SPOT_SLOTS, walkTargets, type Villager } from '@src/game/core/villagers'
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
/** 各自相位的盐：同一批人不同步 */
const WALK_SALT = 7717
const LANE_SALT = 8819
const PHASE_SALT = 9901

export interface VillagerLayer {
  /** 同步人名单与空位：多的人挂上、少的人拆掉 */
  setVillagers(villagers: readonly Villager[], spots: readonly TileCoord[]): void
  /** 推进走位与姿态（游戏秒）；返回这一帧有没有动 */
  advance(seconds: number): boolean
  dispose(): void
}

interface Walker {
  readonly id: number
  readonly seed: number
  /** 圈上的第几个位置：同一格里的四个人各站一处 */
  readonly slot: number
  /** 走路时往哪边让 */
  readonly lane: number
  /** 姿态相位：四个人不同步 */
  readonly phase: number
  readonly group: Group
  readonly geometries: BufferGeometry[]
  readonly mounted: ReturnType<typeof mountVillager>
  readonly rng: () => number
  mode: 'idle' | 'walk'
  /** 站着的格子 */
  at: TileCoord
  /** 要去的格子：待机时为 null */
  to: TileCoord | null
  /** 待机剩余 / 走路已走（游戏秒） */
  timer: number
  duration: number
  yaw: number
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
  /** 自己的一根时间轴：跟游戏倍率，暂停不走 */
  let clock = 0

  const idleFor = (walker: Walker): number => IDLE_MIN + walker.rng() * (IDLE_MAX - IDLE_MIN)

  /** 从当前格挑一个相邻空位走过去；没有相邻的空位就原地歇着 */
  const beginWalk = (walker: Walker): void => {
    const options = walkTargets(spots, walker.at)
    if (options.length === 0) {
      walker.timer = idleFor(walker)
      return
    }
    const target = options[Math.floor(walker.rng() * options.length)]!
    const from = spotPoint(walker.at, walker.slot, walker.seed)
    const to = spotPoint(target, walker.slot, walker.seed)
    walker.to = target
    walker.mode = 'walk'
    walker.timer = 0
    walker.duration = Math.max(0.6, Math.hypot(to.x - from.x, to.z - from.z) / WALK_SPEED)
    walker.mounted.setAction('walk')
  }

  const settle = (walker: Walker): void => {
    walker.mode = 'idle'
    walker.to = null
    walker.timer = idleFor(walker)
    walker.yaw = slotOffset(walker.slot, walker.seed).yaw
    walker.mounted.setAction('idle')
  }

  const drop = (walker: Walker): void => {
    root.remove(walker.group)
    for (const geometry of walker.geometries) geometry.dispose()
  }

  const spawn = (villager: Villager, spot: TileCoord): Walker => {
    const group = new Group()
    group.position.set(0, 0, 0)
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
    const walker: Walker = {
      id: villager.id,
      seed: villager.seed,
      slot: villager.id % VILLAGER_SPOT_SLOTS,
      lane: (hashUnit(villager.seed, LANE_SALT) - 0.5) * 2 * LANE,
      phase: hashUnit(villager.seed, PHASE_SALT) * Math.PI * 2,
      group,
      geometries,
      mounted,
      rng: mulberry32(mixSeed(villager.seed, WALK_SALT)),
      mode: 'idle',
      at: spot,
      to: null,
      timer: 0,
      duration: 0,
      yaw,
    }
    walker.timer = idleFor(walker)
    return walker
  }

  return {
    setVillagers(villagers, nextSpots): void {
      const spotsChanged = nextSpots !== spots
      spots = nextSpots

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
        const existing = walkers.get(villager.id)
        if (existing === undefined) {
          const spot = spots[villager.id % spots.length]!
          walkers.set(villager.id, spawn(villager, spot))
          continue
        }
        if (!spotsChanged) continue
        // 空位表变了：踩着的格子没了就挪到第一格，路上的目标没了就原地歇
        if (!spots.some((coord) => sameCoord(coord, existing.at))) {
          existing.at = spots[0]!
          settle(existing)
        } else if (existing.to !== null && !spots.some((coord) => sameCoord(coord, existing.to))) {
          settle(existing)
        }
      }
    },

    advance(seconds: number): boolean {
      if (seconds <= 0 || walkers.size === 0) return false
      clock += seconds
      for (const walker of walkers.values()) {
        let x: number
        let z: number
        let yaw = walker.yaw
        if (walker.mode === 'walk' && walker.to !== null) {
          walker.timer += seconds
          const t = Math.min(1, walker.timer / walker.duration)
          const from = spotPoint(walker.at, walker.slot, walker.seed)
          const to = spotPoint(walker.to, walker.slot, walker.seed)
          const dx = to.x - from.x
          const dz = to.z - from.z
          const length = Math.hypot(dx, dz) || 1
          // 中段往一侧让开：两头仍落在各自站位上
          const side = walker.lane * Math.sin(Math.PI * t)
          x = from.x + dx * t + (-dz / length) * side
          z = from.z + dz * t + (dx / length) * side
          yaw = Math.atan2(dx, dz)
          if (t >= 1) {
            walker.at = walker.to
            settle(walker)
          }
        } else {
          const point = spotPoint(walker.at, walker.slot, walker.seed)
          x = point.x
          z = point.z
          walker.timer -= seconds
          if (walker.timer <= 0) beginWalk(walker)
        }
        walker.group.position.set(x, 0, z)
        walker.group.rotation.y = yaw
        walker.mounted.pose(clock + walker.phase)
      }
      return true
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
