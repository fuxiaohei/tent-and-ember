/**
 * 村民的挂载与随身物件：建 / 拆一个人，换工具。
 *
 * 只管一棵人怎么挂上去；走位与状态机在 `sceneVillagers`。
 */
import { Group, type BufferGeometry, type Material } from 'three/webgpu'
import { hashUnit, mixSeed, mulberry32 } from '@src/game/core/random'
import {
  VILLAGER_COUNT,
  slotOffset,
  type Villager,
  type VillagerAction,
} from '@src/game/core/villagers'
import type { TileCoord } from '@src/game/core/hex/coords'
import { buildVillagerGeometry } from '@src/game/models/villager/villagerModel'
import { villagerRecipe } from '@src/game/models/villager/villagerRecipe'
import { buildVillagerTool } from '@src/game/models/villager/villagerTool'
import { mountVillager } from '@src/game/render/villagerMount'

/** 走路时往一侧让开的幅度：同一条边上来回的人不叠在一起 */
const LANE = 0.12
/** 走路快慢的个性：同一跳长短不一，不整排同起同停 */
const PACE_MIN = 0.85
const PACE_MAX = 1.15
/** 各自相位的盐：同一批人不同步 */
const LANE_SALT = 8819
const PHASE_SALT = 9901
const PACE_SALT = 4451
const WALK_SALT = 7717

export interface Walker {
  readonly id: number
  readonly seed: number
  readonly home: TileCoord
  /** 站位圈的第几个位置：同一格里的四个人各站一处 */
  readonly slot: number
  /** 走路时往哪边让 */
  readonly lane: number
  /** 姿态相位：四个人不同步 */
  readonly phase: number
  /** 走路快慢的个性 */
  readonly pace: number
  /** 闲逛的随机流：同一个人有自己的走法 */
  readonly rng: () => number
  readonly group: Group
  readonly geometries: BufferGeometry[]
  readonly mounted: ReturnType<typeof mountVillager>
  /** hidden = 在帐篷里；idle = 站着待机；walk = 走路；work = 在工位干活 */
  mode: 'hidden' | 'idle' | 'walk' | 'work'
  /** 闲逛时站在哪一格（营地周围的格子） */
  at: TileCoord | null
  /** 这一站还要待多久（场景秒） */
  wait: number
  /** 这一段路的两头（世界坐标）与已走 / 时长（场景秒） */
  from: { readonly x: number; readonly z: number }
  to: { readonly x: number; readonly z: number }
  /** 到站后的朝向：干活面向工位、闲站面向火 */
  toYaw: number
  timer: number
  duration: number
  yaw: number
  /** 这一帧人在哪儿：改道时从这里接着走 */
  x: number
  z: number
  /** 手里那把家伙：干活挂上、闲下来摘掉 */
  tool: BufferGeometry | null
}

export function placeWalker(walker: Walker, yaw = walker.yaw): void {
  walker.group.position.set(walker.x, 0, walker.z)
  walker.group.rotation.y = yaw
}

export interface WalkerKitDeps {
  readonly root: Group
  readonly bodyMaterial: Material
  readonly shadowMaterial: Material
}

export function createWalkerKit({ root, bodyMaterial, shadowMaterial }: WalkerKitDeps) {
  const drop = (walker: Walker): void => {
    root.remove(walker.group)
    for (const geometry of walker.geometries) geometry.dispose()
  }

  const spawn = (villager: Villager): Walker => {
    const group = new Group()
    group.visible = false
    root.add(group)
    const geometries: BufferGeometry[] = []
    const track = <T extends BufferGeometry>(geometry: T): T => {
      geometries.push(geometry)
      return geometry
    }
    const yaw = slotOffset(villager.id % VILLAGER_COUNT, villager.seed).yaw
    // 朝向只挂在 group 上：逐帧写的 group.rotation 与 mount 的 yaw 会叠成两倍
    const mounted = mountVillager(
      group,
      buildVillagerGeometry(villagerRecipe(villager.seed)),
      bodyMaterial,
      shadowMaterial,
      { track },
    )
    group.rotation.y = yaw
    return {
      id: villager.id,
      seed: villager.seed,
      home: villager.home,
      slot: villager.id % VILLAGER_COUNT,
      lane: (hashUnit(villager.seed, LANE_SALT) - 0.5) * 2 * LANE,
      phase: hashUnit(villager.seed, PHASE_SALT) * Math.PI * 2,
      pace: PACE_MIN + hashUnit(villager.seed, PACE_SALT) * (PACE_MAX - PACE_MIN),
      rng: mulberry32(mixSeed(villager.seed, WALK_SALT)),
      group,
      geometries,
      mounted,
      mode: 'hidden',
      at: null,
      wait: 0,
      from: { x: 0, z: 0 },
      to: { x: 0, z: 0 },
      toYaw: yaw,
      timer: 0,
      duration: 1,
      yaw,
      x: 0,
      z: 0,
      tool: null,
    }
  }

  /** 换手里的家伙：旧的摘下来释放；动作没配家伙就空着手 */
  const swapTool = (walker: Walker, action: VillagerAction): void => {
    if (walker.tool !== null) {
      walker.mounted.setTool(null)
      const index = walker.geometries.indexOf(walker.tool)
      if (index >= 0) walker.geometries.splice(index, 1)
      walker.tool.dispose()
      walker.tool = null
    }
    const geometry = buildVillagerTool(action)
    if (geometry === null) return
    walker.tool = geometry
    walker.geometries.push(geometry)
    walker.mounted.setTool(geometry)
  }

  return { spawn, drop, swapTool }
}
