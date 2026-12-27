/**
 * 工种循环：常驻工种反复干 —— 采满随身回营地放下、放下回来接着采，采完一格换下一格。
 * 工时（`GATHER_HOURS`）内干活，下班不管装没装满都带货回家放下、休息。
 *
 * 账分两本：格上的 `taken` 在采的时候推进（砍倒 ≠ 入库），库存在「到家放下」
 * 那一刻才加。走路按格数计时（游戏秒），画面走路跟随 —— 账与画面分开。
 * 湖面结冰的鱼任务自动放人留进度挂回家，开春回格续采。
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
} from '@src/game/core/gather'
import { hexDistance, type TileCoord } from '@src/game/core/hex/coords'
import { shortestWalk } from '@src/game/core/hex/reach'
import type { TileMap } from '@src/game/core/hex/tiles'
import {
  addStock,
  EMPTY_RESOURCES,
  type GatherResource,
  type ResourceStock,
} from '@src/game/core/resources'
import { taskOf, type GatherTask, type Villager } from '@src/game/core/villagers'

/** 工种循环的四态：在格上采 / 搬货回家 / 走向格子 / 在家 */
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
  }))
}

/** 一段路走多久（游戏秒）：按路网步数（绕开林石水）；没路（不该发生）按直线兜底 */
function travelSeconds(from: TileCoord, to: TileCoord, tiles: TileMap): number {
  const steps = shortestWalk(from, [to], tiles).length - 1
  return (steps > 0 ? steps : hexDistance(from, to)) * TRAVEL_GAME_SECONDS_PER_TILE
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
 * 人在外面就先回营地（放下旧行当的货）再去新格，在家直接出发。
 */
export function setWork(
  villagers: readonly Villager[],
  workers: readonly WorkerState[],
  tasks: readonly GatherTask[],
  world: GatherWorld,
  villagerId: number,
  resource: GatherResource,
  tier: number,
): WorkChange | null {
  const villager = villagers.find((item) => item.id === villagerId)
  const worker = workers.find((item) => item.villagerId === villagerId)
  if (villager === undefined || worker === undefined) return null
  if (worker.work === resource) return { workers, tasks }
  const target = pickWorkTile(world, tasks, resource, villager.home, tier)
  if (target === null) return null
  const current = taskOf(tasks, villagerId)
  const free = current === undefined ? tasks : recallGather(tasks, villagerId)
  const nextTasks = attachTask(free, world, target, resource, villagerId)
  const homeFirst = worker.phase !== 'off'
  const next: WorkerState = {
    ...worker,
    work: resource,
    phase: homeFirst ? 'haul' : 'off',
    legLeft:
      worker.phase === 'haul'
        ? worker.legLeft
        : homeFirst && current !== undefined
          ? travelSeconds(current.target, villager.home, world.tiles)
          : 0,
  }
  return { workers: withWorker(workers, villagerId, next), tasks: nextTasks }
}

/**
 * 召回：人变闲、带货回家放下（到家入账）、格上的进度留着（再派人接着采）。
 */
export function recallWork(
  villagers: readonly Villager[],
  workers: readonly WorkerState[],
  tasks: readonly GatherTask[],
  world: GatherWorld,
  villagerId: number,
): WorkChange {
  const villager = villagers.find((item) => item.id === villagerId)
  const worker = workers.find((item) => item.villagerId === villagerId)
  if (villager === undefined || worker === undefined) return { workers, tasks }
  const current = taskOf(tasks, villagerId)
  if (worker.work === null && current === undefined) return { workers, tasks }
  const free = current === undefined ? tasks : recallGather(tasks, villagerId)
  const homing = worker.phase === 'work' || worker.phase === 'commute'
  const next: WorkerState = homing
    ? {
        ...worker,
        work: null,
        phase: 'haul',
        legLeft: current === undefined ? 0 : travelSeconds(current.target, villager.home, world.tiles),
      }
    : { ...worker, work: null }
  return { workers: withWorker(workers, villagerId, next), tasks: free }
}

/**
 * 推进一段游戏秒：逐人结清这一段里的每个转折 ——
 * 采满→回家放下→回格→再采满、采完换格、下班带货回家、天亮出门。
 * 库存在「到家放下」那一刻才加。`rateOf` 按人给采集速率（需求 × 天气）。
 */
export function stepWork(
  villagers: readonly Villager[],
  workers: readonly WorkerState[],
  tasks: readonly GatherTask[],
  world: GatherWorld,
  from: number,
  to: number,
  tier: number,
  rateOf: (villagerId: number) => number = () => 1,
): WorkStepped {
  let nextTasks = tasks
  let nextWorld = world
  let stock: ResourceStock = EMPTY_RESOURCES

  const stepOne = (villager: Villager, start: WorkerState): WorkerState => {
    const rate = rateOf(villager.id)
    let w = start
    let t = from
    for (let guard = 0; guard < 512 && t < to; guard++) {
      // 冻结打断：冰面的鱼任务 = 自动召回（留进度、带货回家），工种留着，开春回格续采
      const frozenFish = taskOf(nextTasks, villager.id)
      if (
        (w.phase === 'work' || w.phase === 'commute') &&
        frozenFish !== undefined &&
        frozenFish.resource === 'fish' &&
        nextWorld.frozen
      ) {
        nextTasks = recallGather(nextTasks, villager.id)
        w = {
          ...w,
          phase: 'haul',
          legLeft: travelSeconds(frozenFish.target, villager.home, nextWorld.tiles),
        }
        continue
      }
      if (w.phase === 'work') {
        const task = taskOf(nextTasks, villager.id)
        if (task === undefined) {
          w = { ...w, phase: 'off', legLeft: 0 }
          continue
        }
        if (!workAt(t)) {
          w = { ...w, phase: 'haul', legLeft: travelSeconds(task.target, villager.home, nextWorld.tiles) }
          continue
        }
        const end = workEndAfter(t)
        const perPoint = GATHER_GAME_SECONDS_WORK[task.resource] / rate
        const room = VILLAGER_CARRY_POINTS - w.carry
        const left = task.amount - task.taken
        const chunk = Math.min(to - t, end - t, room * perPoint, left * perPoint)
        if (chunk <= 0) {
          // 贴边兜底：装满 / 采完的判定归下一轮，人先回家
          w = { ...w, phase: 'haul', legLeft: travelSeconds(task.target, villager.home, nextWorld.tiles) }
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
          // 采完一格：同工换次近的格，带着半箱货直接去；没格就回家挂着
          const next = pickWorkTile(nextWorld, nextTasks, task.resource, villager.home, tier)
          if (next === null) {
            w = { ...w, phase: 'haul', legLeft: travelSeconds(task.target, villager.home, nextWorld.tiles) }
          } else {
            nextTasks = attachTask(nextTasks, nextWorld, next, task.resource, villager.id)
            w = { ...w, phase: 'commute', legLeft: travelSeconds(task.target, next, nextWorld.tiles) }
          }
        } else if (w.carry >= VILLAGER_CARRY_POINTS || t >= end) {
          w = { ...w, phase: 'haul', legLeft: travelSeconds(task.target, villager.home, nextWorld.tiles) }
        }
        continue
      }
      if (w.phase === 'haul') {
        const chunk = Math.min(to - t, w.legLeft)
        w = { ...w, legLeft: w.legLeft - chunk }
        t += chunk
        if (w.legLeft > 0) continue
        // 到家放下：库存此刻才加
        const held = w.carryResource
        const heldPoints = w.carry
        if (heldPoints > 0 && held !== null) {
          stock = addStock(stock, { ...EMPTY_RESOURCES, [held]: heldPoints })
        }
        w = { ...w, carry: 0, carryResource: null }
        if (w.work === null || !workAt(t)) {
          w = { ...w, phase: 'off', legLeft: 0 }
          continue
        }
        const task = taskOf(nextTasks, villager.id)
        const next =
          task === undefined
            ? pickWorkTile(nextWorld, nextTasks, w.work, villager.home, tier)
            : task.target
        if (next === null || next === undefined) {
          w = { ...w, phase: 'off', legLeft: 0 }
          continue
        }
        if (task === undefined) {
          nextTasks = attachTask(nextTasks, nextWorld, next, w.work, villager.id)
        }
        w = { ...w, phase: 'commute', legLeft: travelSeconds(villager.home, next, nextWorld.tiles) }
        continue
      }
      if (w.phase === 'commute') {
        const task = taskOf(nextTasks, villager.id)
        if (task === undefined) {
          w = { ...w, phase: 'off', legLeft: 0 }
          continue
        }
        if (!workAt(t)) {
          w = { ...w, phase: 'haul', legLeft: travelSeconds(task.target, villager.home, nextWorld.tiles) }
          continue
        }
        const end = workEndAfter(t)
        const chunk = Math.min(to - t, end - t, w.legLeft)
        w = { ...w, legLeft: w.legLeft - chunk }
        t += chunk
        if (w.legLeft <= 0) {
          w = { ...w, phase: 'work' }
          continue
        }
        if (t >= end) {
          // 半路收工：掉头回家
          w = { ...w, phase: 'haul', legLeft: travelSeconds(task.target, villager.home, nextWorld.tiles) }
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
        const next = pickWorkTile(nextWorld, nextTasks, w.work, villager.home, tier)
        if (next !== null) {
          nextTasks = attachTask(nextTasks, nextWorld, next, w.work, villager.id)
          task = taskOf(nextTasks, villager.id)
        }
      }
      if (task === undefined) {
        t = to
        continue
      }
      w = { ...w, phase: 'commute', legLeft: travelSeconds(villager.home, task.target, nextWorld.tiles) }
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
