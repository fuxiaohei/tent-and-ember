/**
 * 工种循环：随身容量、搬回放下才入库、下班截断、换格不回家、
 * 换工 / 召回带货回家、没格挂着等人、长段逐个结清不丢账。
 */
import { describe, expect, it } from 'vitest'
import { VILLAGER_CARRY_POINTS } from '@src/game/core/balance'
import { taskOf, villagersAt, type Villager } from '@src/game/core/villagers'
import { MAX_TIER } from '@src/game/core/hex/expand'
import type { TileInfo } from '@src/game/core/hex/tiles'
import {
  idleWorkers,
  recallWork,
  setWork,
  stepWork,
  type WorkStepped,
  type WorkerState,
} from '@src/game/core/work'
import { at, tree, worldOf } from '@test/core/worldFixtures'

const camp = { col: 0, row: 0 }
const crew: readonly Villager[] = villagersAt(camp, 7)
const idle = idleWorkers(crew)

/** 0 号的循环状态 */
const workerOf = (state: { readonly workers: readonly WorkerState[] }): WorkerState =>
  state.workers.find((item) => item.villagerId === 0)!

describe('工种循环', () => {
  /** home (0,0)：木 2 格 70 点、鱼 3 格 80 点、木 4 格 50 点 */
  const infos: Record<string, TileInfo> = {
    '2,0': { inside: true, terrain: 'forest', element: 'dense-forest' },
    '3,0': { inside: true, terrain: 'lake' },
    '4,0': { inside: true, terrain: 'forest', element: 'sparse-forest' },
  }
  const world = worldOf(
    infos,
    { trees: [tree(2, 0, 30), tree(2, 0, 40), tree(4, 0, 20), tree(4, 0, 30)] },
    { '3,0': { cap: 80, current: 80 } },
  )

  it('装满触发搬运：砍倒先记随身，到家放下库存才涨，回格接着采', () => {
    const change = setWork(crew, idle, [], world, 0, 'wood', MAX_TIER)!
    expect(change.tasks[0]).toMatchObject({
      villagerId: 0,
      target: { col: 2, row: 0 },
      amount: 70,
    })
    // 出工 2 格（2000 秒）走到格上
    let stepped = stepWork(crew, change.workers, change.tasks, world, at(1, 8), at(1, 8) + 2000, MAX_TIER)
    expect(workerOf(stepped)).toMatchObject({ phase: 'work', carry: 0 })
    // 砍满一箱（20 点 = 12000 秒）：随身满、库存没动 —— 砍倒 ≠ 入库
    stepped = stepWork(crew, stepped.workers, stepped.tasks, world, at(1, 8) + 2000, at(1, 8) + 14000, MAX_TIER)
    expect({
      worker: workerOf(stepped),
      stock: stepped.stock.wood,
    }).toMatchObject({
      worker: { phase: 'haul', carry: VILLAGER_CARRY_POINTS, carryResource: 'wood' },
      stock: 0,
    })
    // 走回家（2000 秒）：放下那一刻库存 +20
    stepped = stepWork(crew, stepped.workers, stepped.tasks, world, at(1, 8) + 14000, at(1, 8) + 16000, MAX_TIER)
    expect({
      worker: workerOf(stepped),
      stock: stepped.stock.wood,
    }).toMatchObject({
      worker: { phase: 'commute', carry: 0, carryResource: null },
      stock: 20,
    })
    // 回到格上接着砍
    stepped = stepWork(crew, stepped.workers, stepped.tasks, world, at(1, 8) + 16000, at(1, 8) + 18000, MAX_TIER)
    expect(workerOf(stepped)).toMatchObject({ phase: 'work', carry: 0 })
  })

  it('下班截断：没满也带货回家放下，夜里不动，天亮接着干', () => {
    // 17:00 派钓鱼（(3,0) 离家 3 格 = 3000 秒路）
    const change = setWork(crew, idle, [], world, 0, 'fish', MAX_TIER)!
    // 17:00→19:00：出工 3000 秒 + 钓 4200 秒，19:00 收工转搬运
    let stepped = stepWork(crew, change.workers, change.tasks, world, at(1, 17), at(1, 19), MAX_TIER)
    expect(workerOf(stepped)).toMatchObject({ phase: 'haul', carryResource: 'fish' })
    expect(stepped.stock.fish).toBe(0)
    // 走回家 3000 秒：没满也放下手头的货
    stepped = stepWork(crew, stepped.workers, stepped.tasks, world, at(1, 19), at(1, 19) + 3000, MAX_TIER)
    expect(workerOf(stepped)).toMatchObject({ phase: 'off', carry: 0, carryResource: null })
    expect(stepped.stock.fish).toBeCloseTo(4200 / 720, 10)
    // 夜里到天亮：什么都没发生
    stepped = stepWork(crew, stepped.workers, stepped.tasks, world, at(1, 19) + 3001, at(2, 7), MAX_TIER)
    expect(workerOf(stepped)).toMatchObject({ phase: 'off', carry: 0 })
    expect(stepped.stock.fish).toBe(0)
    // 07:00 后出门接着钓
    stepped = stepWork(crew, stepped.workers, stepped.tasks, world, at(2, 7), at(2, 8), MAX_TIER)
    expect(workerOf(stepped)).toMatchObject({ phase: 'work' })
  })

  it('采完一格换次近的格：带着半箱货直接去，不回家', () => {
    // (2,0) 只有 10 点，采完落次近的 (4,0)
    const small = worldOf(
      {
        '2,0': { inside: true, terrain: 'forest', element: 'dense-forest' },
        '4,0': { inside: true, terrain: 'forest', element: 'sparse-forest' },
      },
      { trees: [tree(2, 0, 10), tree(4, 0, 50)] },
    )
    const change = setWork(crew, idle, [], small, 0, 'wood', MAX_TIER)!
    // 出工 2000 秒 + 砍完 10 点（6000 秒）：格清了带着 10 点直接去下一格
    const stepped = stepWork(crew, change.workers, change.tasks, small, at(1, 8), at(1, 8) + 8000, MAX_TIER)
    expect({
      worker: workerOf(stepped),
      task: taskOf(stepped.tasks, 0),
      stock: stepped.stock.wood,
    }).toMatchObject({
      worker: { phase: 'commute', carry: 10, carryResource: 'wood' },
      task: { target: { col: 4, row: 0 }, amount: 50, taken: 0 },
      stock: 0,
    })
  })

  it('换工先把旧行当的货送回家，再去新格', () => {
    // 0 号钓鱼攒了 5 条（出工 3000 秒 + 钓 3600 秒）
    const change = setWork(crew, idle, [], world, 0, 'fish', MAX_TIER)!
    let stepped = stepWork(crew, change.workers, change.tasks, world, at(1, 8), at(1, 8) + 6600, MAX_TIER)
    expect(workerOf(stepped)).toMatchObject({ carry: 5, carryResource: 'fish' })
    // 换伐木：先回营地放下鱼，再去 (2,0)；鱼格的进度留着
    const swapped = setWork(crew, stepped.workers, stepped.tasks, world, 0, 'wood', MAX_TIER)!
    expect(workerOf(swapped)).toMatchObject({ work: 'wood', phase: 'haul', legLeft: 3000 })
    expect(swapped.tasks.find((task) => task.resource === 'fish')).toMatchObject({
      villagerId: null,
      taken: 5,
    })
    // 走回家放下 5 条鱼（3000 秒），再走到 (2,0)（2000 秒）开砍
    stepped = stepWork(crew, swapped.workers, swapped.tasks, world, at(1, 8) + 6600, at(1, 8) + 11600, MAX_TIER)
    expect({
      stock: stepped.stock.fish,
      worker: workerOf(stepped),
      task: taskOf(stepped.tasks, 0),
    }).toMatchObject({
      stock: 5,
      worker: { phase: 'work', carry: 0 },
      task: { target: { col: 2, row: 0 }, resource: 'wood' },
    })
  })

  it('召回带货回家放下：进度留格、人变闲；再派落回同一格接着采', () => {
    const change = setWork(crew, idle, [], world, 0, 'wood', MAX_TIER)!
    // 出工 2000 秒 + 砍 3600 秒（6 点）
    let stepped = stepWork(crew, change.workers, change.tasks, world, at(1, 8), at(1, 8) + 5600, MAX_TIER)
    expect(workerOf(stepped)).toMatchObject({ carry: 6, carryResource: 'wood' })
    const recalled = recallWork(crew, stepped.workers, stepped.tasks, 0)
    expect({
      worker: workerOf(recalled),
      task: recalled.tasks.find((task) => task.target.col === 2),
    }).toMatchObject({
      worker: { work: null, phase: 'haul' },
      task: { villagerId: null, taken: 6 },
    })
    // 走回家放下 6 点：人闲了
    stepped = stepWork(crew, recalled.workers, recalled.tasks, world, at(1, 8) + 5600, at(1, 8) + 7600, MAX_TIER)
    expect({
      stock: stepped.stock.wood,
      worker: workerOf(stepped),
    }).toMatchObject({
      stock: 6,
      worker: { work: null, phase: 'off', carry: 0 },
    })
    // 再派伐木：落回同一格，taken 接着走
    const again = setWork(crew, stepped.workers, stepped.tasks, world, 0, 'wood', MAX_TIER)!
    expect(again.tasks[0]).toMatchObject({ villagerId: 0, target: { col: 2, row: 0 }, taken: 6 })
  })

  it('没格可采挂着等人：出格自动复工', () => {
    // 只有一片 5 点的小湖：钓完就没了，人挂着（工种留着）
    const pond = worldOf(
      { '3,0': { inside: true, terrain: 'lake' } },
      {},
      { '3,0': { cap: 80, current: 5 } },
    )
    const change = setWork(crew, idle, [], pond, 0, 'fish', MAX_TIER)!
    // 出工 3000 + 钓 5 点 3600 + 回家 3000 = 9600 秒收工挂起
    let stepped = stepWork(crew, change.workers, change.tasks, pond, at(1, 8), at(1, 8) + 10000, MAX_TIER)
    expect({
      worker: workerOf(stepped),
      stock: stepped.stock.fish,
    }).toMatchObject({
      worker: { work: 'fish', phase: 'off', carry: 0 },
      stock: 5,
    })
    // 鱼恢复了（新的一份世界）：自动出门接着钓
    const regrown = worldOf(
      { '3,0': { inside: true, terrain: 'lake' } },
      {},
      { '3,0': { cap: 80, current: 30 } },
    )
    stepped = stepWork(
      crew,
      stepped.workers,
      stepped.tasks,
      regrown,
      at(1, 8) + 10000,
      at(1, 8) + 14000,
      MAX_TIER,
    )
    expect(workerOf(stepped)).toMatchObject({ phase: 'work', carryResource: 'fish' })
    expect(taskOf(stepped.tasks, 0)).toMatchObject({ target: { col: 3, row: 0 }, amount: 30 })
  })

  it('一段长结算逐个结清：砍倒的 = 随身 + 放下的，不丢账', () => {
    const change = setWork(crew, idle, [], world, 0, 'wood', MAX_TIER)!
    const stepped: WorkStepped = stepWork(
      crew,
      change.workers,
      change.tasks,
      world,
      at(1, 8),
      at(1, 18),
      MAX_TIER,
    )
    const worker = workerOf(stepped)
    const task = taskOf(stepped.tasks, 0)!
    expect(task.taken).toBeCloseTo(stepped.stock.wood + worker.carry, 10)
    // 10 小时里出工 2000 秒后走了两整趟（各 16000 秒），手上还剩一箱的一角
    expect(stepped.stock.wood).toBeCloseTo(2 * VILLAGER_CARRY_POINTS, 10)
    expect(worker.carry).toBeGreaterThan(0)
    expect(worker.phase).toBe('work')
  })
})

describe('派工与换工', () => {
  const infos: Record<string, TileInfo> = {
    '2,0': { inside: true, terrain: 'forest', element: 'dense-forest' },
    '3,0': { inside: true, terrain: 'lake' },
    '4,0': { inside: true, terrain: 'forest', element: 'sparse-forest' },
  }
  const world = worldOf(
    infos,
    { trees: [tree(2, 0, 30), tree(2, 0, 40), tree(4, 0, 20), tree(4, 0, 30)] },
    { '3,0': { cap: 80, current: 80 } },
  )

  it('换工先看后放：新工没格可派整个当没点；同工再点原样不动；人不存在交回 null', () => {
    // 0 在钓鱼；两片木格被 1、2 占着
    let state = setWork(crew, idle, [], world, 0, 'fish', MAX_TIER)!
    state = setWork(crew, state.workers, state.tasks, world, 1, 'wood', MAX_TIER)!
    state = setWork(crew, state.workers, state.tasks, world, 2, 'wood', MAX_TIER)!
    expect(setWork(crew, state.workers, state.tasks, world, 0, 'wood', MAX_TIER)).toBeNull()
    expect(taskOf(state.tasks, 0)).toMatchObject({ resource: 'fish' })
    const same = setWork(crew, state.workers, state.tasks, world, 0, 'fish', MAX_TIER)!
    expect(same.workers).toBe(state.workers)
    expect(same.tasks).toBe(state.tasks)
    expect(setWork(crew, state.workers, state.tasks, world, 99, 'fish', MAX_TIER)).toBeNull()
  })

  it('没格可派（矿点 / 采完的格不进候选）交回 null', () => {
    const clayOnly = worldOf({
      '5,5': { inside: true, terrain: 'grass', element: 'clay' },
    })
    expect(setWork(crew, idle, [], clayOnly, 0, 'wood', MAX_TIER)).toBeNull()
    expect(setWork(crew, idle, [], clayOnly, 0, 'stone', MAX_TIER)).toBeNull()
    expect(setWork(crew, idle, [], clayOnly, 0, 'fish', MAX_TIER)).toBeNull()
  })
})
