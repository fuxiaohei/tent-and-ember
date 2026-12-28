/**
 * 派工采集：任务 = 一格 + 一样；点数先进随身，树 / 石按棵掉。
 *
 * 全是纯函数：driver 每帧把「任务 / 格子表 / 树石 / 鱼」一起交进来，
 * 变了的那份写回去。产量只算工作时段（工时外不产）。
 */
import {
  GATHER_GAME_SECONDS_WORK,
  GATHER_HOURS,
  GATHER_RANGE_TILES,
} from '@src/game/core/balance'
import { workSecondsBetween } from '@src/game/core/gameTime'
import {
  hexDistance,
  neighbors,
  sameCoord,
  tileKey,
  type TileCoord,
} from '@src/game/core/hex/coords'
import { tierFrame } from '@src/game/core/hex/expand'
import { walkDistances } from '@src/game/core/hex/reach'
import type { FishStock } from '@src/game/core/hex/fish'
import { withFishCurrent } from '@src/game/core/hex/fish'
import {
  tileStoneOf,
  tileWoodOf,
  withoutLeadingRocks,
  withoutLeadingTrees,
  type MapProps,
} from '@src/game/core/hex/props'
import type { RoadLink } from '@src/game/core/hex/roads'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import {
  isForestElement,
  isStoneElement,
  type TileMap,
} from '@src/game/core/hex/tiles'
import {
  type GatherResource,
} from '@src/game/core/resources'
import { taskAt, type GatherTask } from '@src/game/core/villagers'

/** 采集能碰到的那份世界：格子表、树石、鱼、湖面冻没冻 */
export interface GatherWorld {
  readonly tiles: TileMap
  readonly props: MapProps
  readonly fish: ReadonlyMap<string, FishStock>
  /** 冬天湖面结冰：鱼格不可采 */
  readonly frozen: boolean
}

/**
 * 派工的范围与放下点：每工种的工位锚点（营地 + 对应建筑）+
 * 放下点（营地 + 仓库）。范围见 `GATHER_RANGE_TILES`。
 */
export interface WorkBounds {
  readonly anchors: Readonly<Record<GatherResource, readonly TileCoord[]>>
  readonly drops: readonly TileCoord[]
  /** 路网：走路先走路上，不通再走空地 */
  readonly roads: readonly RoadLink[]
}

/** 这一格的鱼现值：没这一格就是 0 */
export function fishOf(world: GatherWorld, coord: TileCoord): number {
  return world.fish.get(tileKey(coord))?.current ?? 0
}

/** 一格地上还剩多少（按资源） */
export function tileAmountOf(
  world: GatherWorld,
  coord: TileCoord,
  resource: GatherResource,
): number {
  if (resource === 'wood') return tileWoodOf(world.props, coord)
  if (resource === 'stone') return tileStoneOf(world.props, coord)
  return fishOf(world, coord)
}

/**
 * 这一格能派工采什么：树 → 木、石堆 → 石、水格有鱼且湖面没冻 → 鱼；
 * 矿点（黏土 / 铁）与采空的格交回 `null`。
 */
export function gatherResourceAt(world: GatherWorld, coord: TileCoord): GatherResource | null {
  const tile = world.tiles.get(coord)
  if (tile === undefined || !tile.inside) return null
  if (isForestElement(tile.element)) return tileWoodOf(world.props, coord) > 0 ? 'wood' : null
  if (isStoneElement(tile.element)) return tileStoneOf(world.props, coord) > 0 ? 'stone' : null
  if (isWaterTerrain(tile.terrain)) return !world.frozen && fishOf(world, coord) > 0 ? 'fish' : null
  return null
}

/**
 * 从 `from` 到 `to` 采到多少点：只算工作时段的秒数（工时外不产），
 * 产量乘 `rate`（效率系数，缺省 1）。`to <= from` 回 0。
 */
export function gatherPointsBetween(
  resource: GatherResource,
  from: number,
  to: number,
  rate = 1,
): number {
  if (!(to > from)) return 0
  const work = workSecondsBetween(from, to, GATHER_HOURS)
  return (work / GATHER_GAME_SECONDS_WORK[resource]) * rate
}

/**
 * 自动选格：这一工种**走路最近**的可采格 —— 有主的格跳过（一格一人），
 * 召回留下的空进度格可选（接着采），被地形围住、从家走不到的格不选。
 * 候选只看当前档位露出的格、且在某个工位锚点 `GATHER_RANGE_TILES` 格之内；
 * 没得采交回 `null`。同路距按 row、col 定序。
 */
export function pickWorkTile(
  world: GatherWorld,
  tasks: readonly GatherTask[],
  resource: GatherResource,
  home: TileCoord,
  tier: number,
  anchors: readonly TileCoord[],
): TileCoord | null {
  const window = tierFrame(tier)
  const distances = walkDistances(home, world.tiles)
  let picked: TileCoord | null = null
  let pickedDist = 0
  for (let row = window.y; row < window.y + window.rows; row++) {
    for (let col = window.x; col < window.x + window.cols; col++) {
      const coord = { col, row }
      if (gatherResourceAt(world, coord) !== resource) continue
      if (!inRange(anchors, coord)) continue
      const resting = taskAt(tasks, coord)
      if (resting !== undefined && resting.villagerId !== null) continue
      // 可达：工位从家走得到 —— 至少一侧的空地邻格走得到，最后一步踏进工位
      let approach = Infinity
      for (const next of neighbors(coord.col, coord.row)) {
        const distance = distances.get(tileKey(next))
        if (distance !== undefined && distance + 1 < approach) approach = distance + 1
      }
      if (!Number.isFinite(approach)) continue
      const nearer =
        picked === null ||
        approach < pickedDist ||
        (approach === pickedDist && (row < picked.row || (row === picked.row && col < picked.col)))
      if (nearer) {
        picked = coord
        pickedDist = approach
      }
    }
  }
  return picked
}

/** 这一格在不在某个工位锚点的采集范围里（直线格数） */
function inRange(anchors: readonly TileCoord[], coord: TileCoord): boolean {
  return anchors.some((anchor) => hexDistance(anchor, coord) <= GATHER_RANGE_TILES)
}

/**
 * 挂上一格：空进度格接着采（`taken` 留着），没任务的格起新任务、
 * `amount` 取当时地上总量。
 */
export function attachTask(
  tasks: readonly GatherTask[],
  world: GatherWorld,
  target: TileCoord,
  resource: GatherResource,
  villagerId: number,
): readonly GatherTask[] {
  const resting = taskAt(tasks, target)
  if (resting !== undefined) {
    return tasks.map((task) => (task === resting ? { ...task, villagerId } : task))
  }
  return [
    ...tasks,
    { villagerId, target, resource, amount: tileAmountOf(world, target, resource), taken: 0 },
  ]
}

/**
 * 召回：只放人，格上的进度留着（再派人接着采），已入库的点数不回滚。
 * 没任务的人原样交回同一个数组。
 */
export function recallGather(
  tasks: readonly GatherTask[],
  villagerId: number,
): readonly GatherTask[] {
  const next = tasks.map((task) =>
    task.villagerId === villagerId ? { ...task, villagerId: null } : task,
  )
  return next.every((task, index) => task === tasks[index]) ? tasks : next
}

/** 采一段点数的结果：任务与世界哪份没变就原样交回 */
export interface GatherChopped {
  readonly task: GatherTask
  readonly world: GatherWorld
  /** 这一格采完了（地上整格清） */
  readonly done: boolean
}

/**
 * 采一段点数：推进格上账 —— `taken` 走多少、树 / 石按棵掉、鱼随账递减。
 * 采完一格（`taken >= amount`）地上剩下的整格清、格子元素空出来，`done` 为真。
 * `points` 超出余量的作废（夹在余量上）；采 0 点原样交回。
 */
export function chopGather(
  task: GatherTask,
  world: GatherWorld,
  points: number,
): GatherChopped {
  const gained = Math.min(Math.max(0, points), task.amount - task.taken)
  const taken = task.taken + gained
  let nextWorld = world
  if (taken >= task.amount) {
    // 采完：地上整格清（树石全掉、鱼归零），格子元素空出来，任务结束
    if (task.resource === 'wood') {
      const props = withoutLeadingTrees(nextWorld.props, task.target, Infinity)
      if (props !== nextWorld.props) nextWorld = { ...nextWorld, props }
    } else if (task.resource === 'stone') {
      const props = withoutLeadingRocks(nextWorld.props, task.target, Infinity)
      if (props !== nextWorld.props) nextWorld = { ...nextWorld, props }
    } else {
      const fish = withFishCurrent(nextWorld.fish, task.target, 0)
      if (fish !== nextWorld.fish) nextWorld = { ...nextWorld, fish }
    }
    nextWorld = { ...nextWorld, tiles: nextWorld.tiles.withoutElement(task.target) }
    return { task: { ...task, taken }, world: nextWorld, done: true }
  }
  if (gained <= 0) return { task, world, done: false }
  // 树 / 石按棵掉、鱼随账递减：地上读数跟着走
  if (task.resource === 'wood') {
    const dropped = task.amount - tileWoodOf(nextWorld.props, task.target)
    const fallen = countFallen(nextWorld.props.trees, task.target, taken, dropped, (tree) => tree.wood)
    const props = withoutLeadingTrees(nextWorld.props, task.target, fallen)
    if (props !== nextWorld.props) nextWorld = { ...nextWorld, props }
  } else if (task.resource === 'stone') {
    const dropped = task.amount - tileStoneOf(nextWorld.props, task.target)
    const fallen = countFallen(nextWorld.props.rocks, task.target, taken, dropped, (rock) => rock.stone)
    const props = withoutLeadingRocks(nextWorld.props, task.target, fallen)
    if (props !== nextWorld.props) nextWorld = { ...nextWorld, props }
  } else {
    const fish = withFishCurrent(nextWorld.fish, task.target, task.amount - taken)
    if (fish !== nextWorld.fish) nextWorld = { ...nextWorld, fish }
  }
  return { task: { ...task, taken }, world: nextWorld, done: false }
}

/**
 * 已经掉到第几棵 / 块：累计从「已掉的量」接着数（掉过的树不在列表里，
 * 不能从 0 重数），按摆放顺序累计量 ≤ `taken` 的都掉了。
 */
function countFallen<T extends TileCoord>(
  list: readonly T[],
  coord: TileCoord,
  taken: number,
  dropped: number,
  unit: (item: T) => number,
): number {
  let fallen = 0
  let cumulative = dropped
  for (const item of list) {
    if (!sameCoord(item, coord)) continue
    cumulative += unit(item)
    if (cumulative > taken) break
    fallen++
  }
  return fallen
}
