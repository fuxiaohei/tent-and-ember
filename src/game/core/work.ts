/**
 * 工种循环：常驻工种反复干 —— 采满送最近放下点、放下回来接着采，采完一格换下一格。
 * 工时（`GATHER_HOURS`）内干活，下班不管装没装满都把手头的货送放下点、走回住处休息。
 *
 * 账分两本：格上的 `taken` 在采的时候推进（砍倒 ≠ 入库），库存在「到放下点」
 * 那一刻才加。走路按格数计时（游戏秒），画面走路跟随 —— 账与画面分开。
 * 湖面结冰的鱼任务自动放人留进度送回去挂着，开春回格续采。
 * 全是纯函数，循环状态在 `WorkerState`。
 */
import {
  DAY_GAME_SECONDS,
  GATHER_GAME_SECONDS_WORK,
  GATHER_HOURS,
  TRAVEL_GAME_SECONDS_PER_TILE,
  VILLAGER_CARRY_POINTS,
} from '@src/game/core/balance'
import {
  attachTask,
  chopGather,
  gatherPointsBetween,
  pickWorkTile,
  recallGather,
  type GatherWorld,
  type WorkBounds,
} from '@src/game/core/gather'
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { routeBetween, routeEdges, type RoadLink } from '@src/game/core/hex/roads'
import type { TileMap } from '@src/game/core/hex/tiles'
import {
  addStock,
  EMPTY_RESOURCES,
  type GatherResource,
  type ResourceStock,
} from '@src/game/core/resources'
import { taskOf, type GatherTask, type Villager } from '@src/game/core/villagers'

/** 工种循环的四态：在格上采 / 送放下点 / 在路上 / 在家 */
export type WorkPhase = 'work' | 'haul' | 'commute' | 'off'

/** 一人的循环状态：常驻工种、随身货、当前这程还剩多少游戏秒 */
export interface WorkerState {
  readonly villagerId: number
  /** 常驻工种；`null` = 闲 */
  readonly work: GatherResource | null
  readonly phase: WorkPhase
  /** 随身货点数（`VILLAGER_CARRY_POINTS` 封顶） */
  readonly carry: number
  /** 随身货是哪样（换工后可能是旧行当的货） */
  readonly carryResource: GatherResource | null
  /** 当前这程（路途）还剩多少游戏秒 */
  readonly legLeft: number
  /** 这一程走向哪（放下点 / 工位 / 住处）；不在路上为 `null` */
  readonly legTo: TileCoord | null
}

/** 改工种 / 召回的结果：循环状态与任务表，哪份没变就原样交回 */
export interface WorkChange {
  readonly workers: readonly WorkerState[]
  readonly tasks: readonly GatherTask[]
}

/** 推进一段的结果：另加这一步落到地上的世界变化与放下入的库存 */
export interface WorkStepped extends WorkChange {
  readonly world: GatherWorld
  readonly stock: ResourceStock
}

/** 开局循环状态：人人闲着 */
export function idleWorkers(villagers: readonly Villager[]): readonly WorkerState[] {
  return villagers.map((villager) => ({
    villagerId: villager.id,
    work: null,
    phase: 'off' as const,
    carry: 0,
    carryResource: null,
    legLeft: 0,
    legTo: null,
  }))
}

/** 一段路走多久（游戏秒）：走路先走路上、不通走空地（`routeBetween`）；没路按直线兜底 */
function travelSeconds(from: TileCoord, to: TileCoord, roads: readonly RoadLink[], tiles: TileMap): number {
  return routeEdges(routeBetween(from, to, roads, tiles, false), from, to) * TRAVEL_GAME_SECONDS_PER_TILE
}

/** 最近的放下点：按走路段数（同距按 row、col） */
function nearestDrop(
  from: TileCoord,
  drops: readonly TileCoord[],
  roads: readonly RoadLink[],
  tiles: TileMap,
): TileCoord {
  let picked = drops[0] ?? from
  let pickedDist = Infinity
  for (const drop of drops) {
    const dist = routeEdges(routeBetween(from, drop, roads, tiles, false), from, drop)
    const nearer =
      dist < pickedDist ||
      (dist === pickedDist && (drop.row < picked.row || (drop.row === picked.row && drop.col < picked.col)))
    if (nearer) {
      picked = drop
      pickedDist = dist
    }
  }
  return picked
}

function secondsOfDay(seconds: number): number {
  return ((seconds % DAY_GAME_SECONDS) + DAY_GAME_SECONDS) % DAY_GAME_SECONDS
}

/** 这一刻在不在工时里 */
function workAt(seconds: number): boolean {
  const tod = secondsOfDay(seconds)
  return tod >= GATHER_HOURS.start * 3600 && tod < GATHER_HOURS.end * 3600
}

/** 从这一刻起下一个收工时刻（19:00） */
function workEndAfter(seconds: number): number {
  const tod = secondsOfDay(seconds)
  const end = GATHER_HOURS.end * 3600
  return tod < end ? seconds + (end - tod) : seconds + (DAY_GAME_SECONDS - tod + end)
}

/** 从这一刻起下一个出工时刻（07:00） */
function workStartAfter(seconds: number): number {
  const tod = secondsOfDay(seconds)
  const start = GATHER_HOURS.start * 3600
  return tod < start ? seconds + (start - tod) : seconds + (DAY_GAME_SECONDS - tod + start)
}

function withWorker(
  workers: readonly WorkerState[],
  villagerId: number,
  next: WorkerState,
): readonly WorkerState[] {
  const list = workers.map((item) => (item.villagerId === villagerId ? next : item))
  return list.every((item, index) => item === workers[index]) ? workers : list
}

/**
 * 派工 / 换工：按工种自动选格（`pickWorkTile`），不点格。
 * 同工再点原样不动；换工先看新工有没有格（没格整个当没点，人留在原工作）。
 * 人在外面就先把旧行当的货送最近放下点再去新格，在家直接出发。
 */
export function setWork(
  villagers: readonly Villager[],
  workers: readonly WorkerState[],
  tasks: readonly GatherTask[],
  world: GatherWorld,
  villagerId: number,
  resource: GatherResource,
  tier: number,
  bounds: WorkBounds,
): WorkChange | null {
  const villager = villagers.find((item) => item.id === villagerId)
  const worker = workers.find((item) => item.villagerId === villagerId)
  if (villager === undefined || worker === undefined) return null
  if (worker.work === resource) return { workers, tasks }
  const target = pickWorkTile(world, tasks, resource, villager.home, tier, bounds.anchors[resource])
  if (target === null) return null
  const current = taskOf(tasks, villagerId)
  const free = current === undefined ? tasks : recallGather(tasks, villagerId)
  const nextTasks = attachTask(free, world, target, resource, villagerId)
  const homeFirst = worker.phase !== 'off'
  const hauling = worker.phase === 'haul'
  const drop =
    hauling ? worker.legTo : homeFirst && current !== undefined
      ? nearestDrop(current.target, bounds.drops, bounds.roads, world.tiles)
      : null
  const next: WorkerState = {
    ...worker,
    work: resource,
    phase: homeFirst ? 'haul' : 'off',
    legTo: drop,
    legLeft: hauling
      ? worker.legLeft
      : current !== undefined && drop !== null
        ? travelSeconds(current.target, drop, bounds.roads, world.tiles)
        : 0,
  }
  return { workers: withWorker(workers, villagerId, next), tasks: nextTasks }
}

/**
 * 召回：人变闲、手头的货送最近放下点（到放下点入账）、格上的进度留着（再派人接着采）。
 * 正在走回住处的人原样送到底，不掉头。
 */
export function recallWork(
  villagers: readonly Villager[],
  workers: readonly WorkerState[],
  tasks: readonly GatherTask[],
  world: GatherWorld,
  villagerId: number,
  bounds: WorkBounds,
): WorkChange {
  const villager = villagers.find((item) => item.id === villagerId)
  const worker = workers.find((item) => item.villagerId === villagerId)
  if (villager === undefined || worker === undefined) return { workers, tasks }
  const current = taskOf(tasks, villagerId)
  if (worker.work === null && current === undefined) return { workers, tasks }
  const free = current === undefined ? tasks : recallGather(tasks, villagerId)
  const homeward = worker.phase === 'commute' && worker.legTo !== null && sameCoord(worker.legTo, villager.home)
  const homing = (worker.phase === 'work' || worker.phase === 'commute') && !homeward
  const drop = current === undefined ? villager.home : nearestDrop(current.target, bounds.drops, bounds.roads, world.tiles)
  const next: WorkerState = homing
    ? {
        ...worker,
        work: null,
        phase: 'haul',
        legTo: drop,
        legLeft: current === undefined ? 0 : travelSeconds(current.target, drop, bounds.roads, world.tiles),
      }
    : { ...worker, work: null }
  return { workers: withWorker(workers, villagerId, next), tasks: free }
}

/**
 * 推进一段游戏秒：逐人结清这一段里的每个转折 ——
 * 采满→送放下点→回格→再采满、采完换格、下班送完货走回家、天亮出门。
 * 库存在「到放下点」那一刻才加。`rateOf` 按人给采集速率（需求 × 天气）。
 */
export function stepWork(
  villagers: readonly Villager[],
  workers: readonly WorkerState[],
  tasks: readonly GatherTask[],
  world: GatherWorld,
  from: number,
  to: number,
  tier: number,
  bounds: WorkBounds,
  rateOf: (villagerId: number) => number = () => 1,
): WorkStepped {
  let nextTasks = tasks
  let nextWorld = world
  let stock: ResourceStock = EMPTY_RESOURCES

  /** 送放下点：从这一格带货走最近的放下点 */
  const haulFrom = (w: WorkerState, tile: TileCoord): WorkerState => {
    const drop = nearestDrop(tile, bounds.drops, bounds.roads, nextWorld.tiles)
    return {
      ...w,
      phase: 'haul',
      legTo: drop,
      legLeft: travelSeconds(tile, drop, bounds.roads, nextWorld.tiles),
    }
  }

  const stepOne = (villager: Villager, start: WorkerState): WorkerState => {
    const rate = rateOf(villager.id)
    let w = start
    let t = from
    for (let guard = 0; guard < 512 && t < to; guard++) {
      // 冻结打断：冰面的鱼任务 = 自动召回（留进度、带货送回去），工种留着，开春回格续采；
      // 正在走回住处的人不打断
      const frozenFish = taskOf(nextTasks, villager.id)
      const homewardLeg = w.phase === 'commute' && w.legTo !== null && sameCoord(w.legTo, villager.home)
      if (
        (w.phase === 'work' || w.phase === 'commute') &&
        !homewardLeg &&
        frozenFish !== undefined &&
        frozenFish.resource === 'fish' &&
        nextWorld.frozen
      ) {
        nextTasks = recallGather(nextTasks, villager.id)
        w = haulFrom(w, frozenFish.target)
        continue
      }
      if (w.phase === 'work') {
        const task = taskOf(nextTasks, villager.id)
        if (task === undefined) {
          w = { ...w, phase: 'off', legLeft: 0, legTo: null }
          continue
        }
        if (!workAt(t)) {
          w = haulFrom(w, task.target)
          continue
        }
        const end = workEndAfter(t)
        const perPoint = GATHER_GAME_SECONDS_WORK[task.resource] / rate
        const room = VILLAGER_CARRY_POINTS - w.carry
        const left = task.amount - task.taken
        const chunk = Math.min(to - t, end - t, room * perPoint, left * perPoint)
        if (chunk <= 0) {
          // 贴边兜底：装满 / 采完的判定归下一轮，人先送回去
          w = haulFrom(w, task.target)
          continue
        }
        const points = Math.min(gatherPointsBetween(task.resource, t, t + chunk, rate), room, left)
        const chopped = chopGather(task, nextWorld, points)
        nextWorld = chopped.world
        nextTasks = chopped.done
          ? nextTasks.filter((item) => item !== task)
          : nextTasks.map((item) => (item === task ? chopped.task : item))
        w = {
          ...w,
          carry: w.carry + points,
          carryResource: points > 0 ? task.resource : w.carryResource,
        }
        t += chunk
        if (chopped.done) {
          // 采完一格：同工换次近的格，带着半箱货直接去；没格就送回去挂着
          const next = pickWorkTile(
            nextWorld,
            nextTasks,
            task.resource,
            villager.home,
            tier,
            bounds.anchors[task.resource],
          )
          if (next === null) {
            w = haulFrom(w, task.target)
          } else {
            nextTasks = attachTask(nextTasks, nextWorld, next, task.resource, villager.id)
            w = {
              ...w,
              phase: 'commute',
              legTo: next,
              legLeft: travelSeconds(task.target, next, bounds.roads, nextWorld.tiles),
            }
          }
        } else if (w.carry >= VILLAGER_CARRY_POINTS || t >= end) {
          w = haulFrom(w, task.target)
        }
        continue
      }
      if (w.phase === 'haul') {
        const chunk = Math.min(to - t, w.legLeft)
        w = { ...w, legLeft: w.legLeft - chunk }
        t += chunk
        if (w.legLeft > 0) continue
        // 到放下点：库存此刻才加
        const dropAt = w.legTo ?? villager.home
        const held = w.carryResource
        const heldPoints = w.carry
        if (heldPoints > 0 && held !== null) {
          stock = addStock(stock, { ...EMPTY_RESOURCES, [held]: heldPoints })
        }
        w = { ...w, carry: 0, carryResource: null, legTo: null }
        if (w.work !== null && workAt(t)) {
          let task = taskOf(nextTasks, villager.id)
          if (task === undefined) {
            const next = pickWorkTile(
              nextWorld,
              nextTasks,
              w.work,
              villager.home,
              tier,
              bounds.anchors[w.work],
            )
            if (next !== null) {
              nextTasks = attachTask(nextTasks, nextWorld, next, w.work, villager.id)
              task = taskOf(nextTasks, villager.id)
            }
          }
          if (task !== undefined) {
            w = {
              ...w,
              phase: 'commute',
              legTo: task.target,
              legLeft: travelSeconds(dropAt, task.target, bounds.roads, nextWorld.tiles),
            }
            continue
          }
        }
        // 收工 / 没格挂着：送完货走回住处再歇
        if (!sameCoord(dropAt, villager.home)) {
          w = {
            ...w,
            phase: 'commute',
            legTo: villager.home,
            legLeft: travelSeconds(dropAt, villager.home, bounds.roads, nextWorld.tiles),
          }
          continue
        }
        w = { ...w, phase: 'off', legLeft: 0, legTo: null }
        continue
      }
      if (w.phase === 'commute') {
        const homeward = w.legTo !== null && sameCoord(w.legTo, villager.home)
        const task = taskOf(nextTasks, villager.id)
        if (!homeward && (task === undefined || !workAt(t))) {
          // 没活了 / 半路收工：掉头送最近放下点
          w = haulFrom(w, task?.target ?? w.legTo ?? villager.home)
          continue
        }
        const end = workEndAfter(t)
        const chunk = homeward
          ? Math.min(to - t, w.legLeft)
          : Math.min(to - t, end - t, w.legLeft)
        w = { ...w, legLeft: w.legLeft - chunk }
        t += chunk
        if (w.legLeft <= 0) {
          w = homeward
            ? { ...w, phase: 'off', legLeft: 0, legTo: null }
            : { ...w, phase: 'work', legTo: null }
          continue
        }
        if (!homeward && t >= end) {
          w = haulFrom(w, task?.target ?? villager.home)
        }
        continue
      }
      // phase === 'off'：在家。工时内有工有格就出门，没格挂着等
      if (w.work === null) {
        t = to
        continue
      }
      // 冻结里挂着的人把冰面的鱼任务放掉（留进度），开春自动回格续采
      const resting = taskOf(nextTasks, villager.id)
      if (resting !== undefined && resting.resource === 'fish' && nextWorld.frozen) {
        nextTasks = recallGather(nextTasks, villager.id)
      }
      if (!workAt(t)) {
        const start = workStartAfter(t)
        t = start >= to ? to : start
        continue
      }
      let task = taskOf(nextTasks, villager.id)
      if (task === undefined) {
        const next = pickWorkTile(
          nextWorld,
          nextTasks,
          w.work,
          villager.home,
          tier,
          bounds.anchors[w.work],
        )
        if (next !== null) {
          nextTasks = attachTask(nextTasks, nextWorld, next, w.work, villager.id)
          task = taskOf(nextTasks, villager.id)
        }
      }
      if (task === undefined) {
        t = to
        continue
      }
      w = {
        ...w,
        phase: 'commute',
        legTo: task.target,
        legLeft: travelSeconds(villager.home, task.target, bounds.roads, nextWorld.tiles),
      }
    }
    return w
  }

  const nextWorkers = workers.map((worker) => {
    const villager = villagers.find((item) => item.id === worker.villagerId)
    return villager === undefined ? worker : stepOne(villager, worker)
  })
  return {
    workers: nextWorkers.every((item, index) => item === workers[index]) ? workers : nextWorkers,
    tasks:
      nextTasks.length === tasks.length && nextTasks.every((item, index) => item === tasks[index])
        ? tasks
        : nextTasks,
    world: nextWorld,
    stock,
  }
}
