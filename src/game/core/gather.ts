/**
 * 派工采集：任务 = 一格 + 一样；白天快、夜里慢；点数直接入库，树 / 石按棵掉。
 *
 * 全是纯函数：driver 每帧把「任务 / 格子表 / 树石 / 鱼」一起交进来，
 * 变了的那份写回去。时间按工作时段分两档，跨档按各自的秒数分桶。
 */
import {
  GATHER_GAME_SECONDS_WORK,
  GATHER_HOURS,
  GATHER_NIGHT_SLOW,
} from '@src/game/core/balance'
import { workSecondsBetween } from '@src/game/core/gameTime'
import {
  hexDistance,
  sameCoord,
  tileKey,
  type TileCoord,
} from '@src/game/core/hex/coords'
import { tierFrame } from '@src/game/core/hex/expand'
import type { FishStock } from '@src/game/core/hex/fish'
import { withFishCurrent } from '@src/game/core/hex/fish'
import {
  tileStoneOf,
  tileWoodOf,
  withoutLeadingRocks,
  withoutLeadingTrees,
  type MapProps,
} from '@src/game/core/hex/props'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import {
  isForestElement,
  isStoneElement,
  type TileMap,
} from '@src/game/core/hex/tiles'
import {
  addStock,
  EMPTY_RESOURCES,
  type GatherResource,
  type ResourceStock,
} from '@src/game/core/resources'
import { taskAt, taskOf, type GatherTask, type Villager } from '@src/game/core/villagers'

/** 采集能碰到的那份世界：格子表、树石、鱼 */
export interface GatherWorld {
  readonly tiles: TileMap
  readonly props: MapProps
  readonly fish: ReadonlyMap<string, FishStock>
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
 * 这一格能派工采什么：树 → 木、石堆 → 石、水格有鱼 → 鱼；
 * 矿点（黏土 / 铁）与采空的格交回 `null`。
 */
export function gatherResourceAt(world: GatherWorld, coord: TileCoord): GatherResource | null {
  const tile = world.tiles.get(coord)
  if (tile === undefined || !tile.inside) return null
  if (isForestElement(tile.element)) return tileWoodOf(world.props, coord) > 0 ? 'wood' : null
  if (isStoneElement(tile.element)) return tileStoneOf(world.props, coord) > 0 ? 'stone' : null
  if (isWaterTerrain(tile.terrain)) return fishOf(world, coord) > 0 ? 'fish' : null
  return null
}

/**
 * 从 `from` 到 `to` 采到多少点：工作时段按 `GATHER_GAME_SECONDS_WORK`，
 * 其余慢 `GATHER_NIGHT_SLOW` 倍；有效产量乘 `rate`（效率系数，缺省 1）。
 * `to <= from` 回 0。
 */
export function gatherPointsBetween(
  resource: GatherResource,
  from: number,
  to: number,
  rate = 1,
): number {
  if (!(to > from)) return 0
  const work = workSecondsBetween(from, to, GATHER_HOURS)
  const idle = to - from - work
  const secondsPerPoint = GATHER_GAME_SECONDS_WORK[resource]
  return (work / secondsPerPoint + idle / (secondsPerPoint * GATHER_NIGHT_SLOW)) * rate
}

/**
 * 自动选格：这一工种离家最近的可采格 —— 有主的格跳过（一格一人），
 * 召回留下的空进度格可选（接着采）。候选只看当前档位露出的格；
 * 没得采交回 `null`。同距按 row、col 定序。
 */
export function pickWorkTile(
  world: GatherWorld,
  tasks: readonly GatherTask[],
  resource: GatherResource,
  home: TileCoord,
  tier: number,
): TileCoord | null {
  const window = tierFrame(tier)
  let picked: TileCoord | null = null
  let pickedDist = 0
  for (let row = window.y; row < window.y + window.rows; row++) {
    for (let col = window.x; col < window.x + window.cols; col++) {
      const coord = { col, row }
      if (gatherResourceAt(world, coord) !== resource) continue
      const resting = taskAt(tasks, coord)
      if (resting !== undefined && resting.villagerId !== null) continue
      const dist = hexDistance(home, coord)
      const nearer =
        picked === null ||
        dist < pickedDist ||
        (dist === pickedDist && (row < picked.row || (row === picked.row && col < picked.col)))
      if (nearer) {
        picked = coord
        pickedDist = dist
      }
    }
  }
  return picked
}

/**
 * 派工作：按工种自动选格（`pickWorkTile`），不点格。
 * 同工再点原样不动；换工先看新工有没有格（没格整个当没点，人留在原工作）再放旧格；
 * 空进度格接着采（`taken` 留着），新格起任务、`amount` 取当时地上总量。
 * 人不存在 / 没格可派 → `null`。
 */
export function assignWork(
  villagers: readonly Villager[],
  tasks: readonly GatherTask[],
  world: GatherWorld,
  villagerId: number,
  resource: GatherResource,
  tier: number,
  now: number,
): readonly GatherTask[] | null {
  const villager = villagers.find((item) => item.id === villagerId)
  if (villager === undefined) return null
  const current = taskOf(tasks, villagerId)
  if (current?.resource === resource) return tasks
  const target = pickWorkTile(world, tasks, resource, villager.home, tier)
  if (target === null) return null
  const free = current === undefined ? tasks : recallGather(tasks, villagerId)
  const resting = taskAt(free, target)
  if (resting !== undefined) {
    return free.map((task) => (task === resting ? { ...task, villagerId, lastAt: now } : task))
  }
  return [
    ...free,
    {
      villagerId,
      target,
      resource,
      amount: tileAmountOf(world, target, resource),
      taken: 0,
      lastAt: now,
    },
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

/** 结算一段的结果：状态与世界哪份没变就原样交回 */
export interface GatherSettled {
  readonly tasks: readonly GatherTask[]
  readonly world: GatherWorld
  /** 这一段入库的量 */
  readonly stock: ResourceStock
}

/**
 * 结算一段：逐任务把 `lastAt..now` 的点数入库、扣地上、推进 `taken`。
 * 采完一格（`taken >= amount`）地上剩下的整格清、任务结束。
 * 什么都没变就原样交回同一份 `tasks` / `world`，`stock` 是空表。
 */
export function settleGather(
  tasks: readonly GatherTask[],
  world: GatherWorld,
  now: number,
  rate = 1,
): GatherSettled {
  let nextWorld = world
  let stock: ResourceStock = EMPTY_RESOURCES
  const next: GatherTask[] = []
  for (const task of tasks) {
    // 召回后空着的格：不干活，原样留着
    if (task.villagerId === null) {
      next.push(task)
      continue
    }
    const points = gatherPointsBetween(task.resource, task.lastAt, now, rate)
    const gained = Math.min(points, task.amount - task.taken)
    const taken = task.taken + Math.max(0, gained)
    if (gained > 0) {
      stock = addStock(stock, { ...EMPTY_RESOURCES, [task.resource]: gained })
    }
    const settled: GatherTask = taken === task.taken && now === task.lastAt
      ? task
      : { ...task, taken, lastAt: now }
    if (taken < task.amount) {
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
      next.push(settled)
      continue
    }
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
  }
  const tasksSame = next.length === tasks.length && next.every((task, index) => task === tasks[index])
  return {
    tasks: tasksSame ? tasks : next,
    world: nextWorld,
    stock,
  }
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
