/**
 * 工种循环：随身容量、搬回放下才入库、下班截断、换格不回家、
 * 换工 / 召回带货回家、没格挂着等人、长段逐个结清不丢账。
 *
 * 路程按路网步数现算（`walkSteps`）：计时跟路线走，测试不手算绕路。
 */
import { describe, expect, it } from 'vitest'
import { TRAVEL_GAME_SECONDS_PER_TILE, VILLAGER_CARRY_POINTS } from '@src/game/core/balance'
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
import { at, boundsOf, tree, walkSteps, worldOf } from '@test/core/worldFixtures'

const camp = { col: 0, row: 0 }
const crew: readonly Villager[] = villagersAt(camp, 7)
const idle = idleWorkers(crew)
const bounds = boundsOf(camp)

/** 0 号的循环状态 */
const workerOf = (state: { readonly workers: readonly WorkerState[] }): WorkerState =>
  state.workers.find((item) => item.villagerId === 0)!

/** 这两格之间要走多久（游戏秒） */
const walk = (from: { col: number; row: number }, to: { col: number; row: number }, world: Parameters<typeof walkSteps>[2]): number =>
  walkSteps(from, to, world) * TRAVEL_GAME_SECONDS_PER_TILE

describe('工种循环', () => {
  /** home (0,0)：木 2 格 70 点、鱼 4 格 80 点、木 6 格 50 点 */
  const infos: Record<string, TileInfo> = {
    '2,0': { inside: true, terrain: 'forest', element: 'dense-forest' },
    '4,0': { inside: true, terrain: 'lake' },
    '6,0': { inside: true, terrain: 'forest', element: 'sparse-forest' },
  }
  const world = worldOf(
    infos,
    { trees: [tree(2, 0, 30), tree(2, 0, 40), tree(6, 0, 20), tree(6, 0, 30)] },
    { '4,0': { cap: 80, current: 80 } },
  )

  it('装满触发搬运：砍倒先记随身，到家放下库存才涨，回格接着采', () => {
    const change = setWork(crew, idle, [], world, 0, 'wood', MAX_TIER, bounds)!
    expect(change.tasks[0]).toMatchObject({
      villagerId: 0,
      target: { col: 2, row: 0 },
      amount: 70,
    })
    const out = walk(camp, { col: 2, row: 0 }, world)
    // 走到格上
    let stepped = stepWork(crew, change.workers, change.tasks, world, at(1, 8), at(1, 8) + out, MAX_TIER, bounds)
    expect(workerOf(stepped)).toMatchObject({ phase: 'work', carry: 0 })
    // 砍满一箱（20 点 = 12000 秒）：随身满、库存没动 —— 砍倒 ≠ 入库
    stepped = stepWork(crew, stepped.workers, stepped.tasks, world, at(1, 8) + out, at(1, 8) + out + 12000, MAX_TIER, bounds)
    expect({
      worker: workerOf(stepped),
      stock: stepped.stock.wood,
    }).toMatchObject({
      worker: { phase: 'haul', carry: VILLAGER_CARRY_POINTS, carryResource: 'wood' },
      stock: 0,
    })
    // 走回家：放下那一刻库存 +20
    stepped = stepWork(crew, stepped.workers, stepped.tasks, world, at(1, 8) + out + 12000, at(1, 8) + 2 * out + 12000, MAX_TIER, bounds)
    expect({
      worker: workerOf(stepped),
      stock: stepped.stock.wood,
    }).toMatchObject({
      worker: { phase: 'commute', carry: 0, carryResource: null },
      stock: 20,
    })
    // 回到格上接着砍
    stepped = stepWork(crew, stepped.workers, stepped.tasks, world, at(1, 8) + 2 * out + 12000, at(1, 8) + 3 * out + 12000, MAX_TIER, bounds)
    expect(workerOf(stepped)).toMatchObject({ phase: 'work', carry: 0 })
  })

  it('下班截断：没满也带货回家放下，夜里不动，天亮接着干', () => {
    // 17:00 派钓鱼（(4,0)）
    const change = setWork(crew, idle, [], world, 0, 'fish', MAX_TIER, bounds)!
    const out = walk(camp, { col: 4, row: 0 }, world)
    // 17:00→19:00：出工 + 钓到收工，19:00 转搬运
    let stepped = stepWork(crew, change.workers, change.tasks, world, at(1, 17), at(1, 19), MAX_TIER, bounds)
    expect(workerOf(stepped)).toMatchObject({ phase: 'haul', carryResource: 'fish' })
    expect(stepped.stock.fish).toBe(0)
    // 走回家：没满也放下手头的货
    stepped = stepWork(crew, stepped.workers, stepped.tasks, world, at(1, 19), at(1, 19) + out, MAX_TIER, bounds)
    expect(workerOf(stepped)).toMatchObject({ phase: 'off', carry: 0, carryResource: null })
    expect(stepped.stock.fish).toBeCloseTo((7200 - out) / 720, 10)
    // 夜里到天亮：什么都没发生
    stepped = stepWork(crew, stepped.workers, stepped.tasks, world, at(1, 19) + out + 1, at(2, 7), MAX_TIER, bounds)
    expect(workerOf(stepped)).toMatchObject({ phase: 'off', carry: 0 })
    expect(stepped.stock.fish).toBe(0)
    // 07:00 后出门接着钓
    stepped = stepWork(crew, stepped.workers, stepped.tasks, world, at(2, 7), at(2, 7) + out + 3600, MAX_TIER, bounds)
    expect(workerOf(stepped)).toMatchObject({ phase: 'work' })
  })

  it('采完一格换次近的格：带着半箱货直接去，不回家', () => {
    // (2,0) 只有 10 点，采完落次近的 (4,0)
    const small = worldOf(
      {
        '2,0': { inside: true, terrain: 'forest', element: 'dense-forest' },
        '4,0': { inside: true, terrain: 'forest', element: 'sparse-forest' },
      },
      { trees: [tree(2, 0, 10), tree(4, 0, 20), tree(4, 0, 30)] },
    )
    const change = setWork(crew, idle, [], small, 0, 'wood', MAX_TIER, bounds)!
    const out = walk(camp, { col: 2, row: 0 }, small)
    // 出工 + 砍完 10 点（6000 秒）：格清了带着 10 点直接去下一格（格间走路计时）
    const stepped = stepWork(crew, change.workers, change.tasks, small, at(1, 8), at(1, 8) + out + 6000, MAX_TIER, bounds)
    expect({
      worker: workerOf(stepped),
      task: taskOf(stepped.tasks, 0),
      stock: stepped.stock.wood,
    }).toMatchObject({
      worker: {
        phase: 'commute',
        carry: 10,
        carryResource: 'wood',
        legLeft: walk({ col: 2, row: 0 }, { col: 4, row: 0 }, small),
      },
      task: { target: { col: 4, row: 0 }, amount: 50, taken: 0 },
      stock: 0,
    })
  })

  it('换工先把旧行当的货送回家，再去新格', () => {
    // 0 号钓鱼攒了 5 条（出工 + 钓 3600 秒）
    const change = setWork(crew, idle, [], world, 0, 'fish', MAX_TIER, bounds)!
    const out = walk(camp, { col: 4, row: 0 }, world)
    let stepped = stepWork(crew, change.workers, change.tasks, world, at(1, 8), at(1, 8) + out + 3600, MAX_TIER, bounds)
    expect(workerOf(stepped)).toMatchObject({ carry: 5, carryResource: 'fish' })
    // 换伐木：先回营地放下鱼，再去 (2,0)；鱼格的进度留着
    const swapped = setWork(crew, stepped.workers, stepped.tasks, world, 0, 'wood', MAX_TIER, bounds)!
    expect(workerOf(swapped)).toMatchObject({
      work: 'wood',
      phase: 'haul',
      legLeft: walk({ col: 4, row: 0 }, camp, world),
    })
    expect(swapped.tasks.find((task) => task.resource === 'fish')).toMatchObject({
      villagerId: null,
      taken: 5,
    })
    // 走回家放下 5 条鱼，再走到 (2,0) 开砍
    const toWood = walk(camp, { col: 2, row: 0 }, world)
    stepped = stepWork(
      crew,
      swapped.workers,
      swapped.tasks,
      world,
      at(1, 8) + out + 3600,
      at(1, 8) + 2 * out + 3600 + toWood,
      MAX_TIER,
      bounds,
    )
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
    const change = setWork(crew, idle, [], world, 0, 'wood', MAX_TIER, bounds)!
    const out = walk(camp, { col: 2, row: 0 }, world)
    // 出工 + 砍 3600 秒（6 点）
    let stepped = stepWork(crew, change.workers, change.tasks, world, at(1, 8), at(1, 8) + out + 3600, MAX_TIER, bounds)
    expect(workerOf(stepped)).toMatchObject({ carry: 6, carryResource: 'wood' })
    const recalled = recallWork(crew, stepped.workers, stepped.tasks, world, 0, bounds)
    expect({
      worker: workerOf(recalled),
      task: recalled.tasks.find((task) => task.target.col === 2),
    }).toMatchObject({
      worker: { work: null, phase: 'haul' },
      task: { villagerId: null, taken: 6 },
    })
    // 走回家放下 6 点：人闲了
    stepped = stepWork(crew, recalled.workers, recalled.tasks, world, at(1, 8) + out + 3600, at(1, 8) + 2 * out + 3600, MAX_TIER, bounds)
    expect({
      stock: stepped.stock.wood,
      worker: workerOf(stepped),
    }).toMatchObject({
      stock: 6,
      worker: { work: null, phase: 'off', carry: 0 },
    })
    // 再派伐木：落回同一格，taken 接着走
    const again = setWork(crew, stepped.workers, stepped.tasks, world, 0, 'wood', MAX_TIER, bounds)!
    expect(again.tasks[0]).toMatchObject({ villagerId: 0, target: { col: 2, row: 0 }, taken: 6 })
  })

  it('没格可采挂着等人：出格自动复工', () => {
    // 只有一片 5 点的小湖：钓完就没了，人挂着（工种留着）
    const pond = worldOf(
      { '4,0': { inside: true, terrain: 'lake' } },
      {},
      { '4,0': { cap: 80, current: 5 } },
    )
    const change = setWork(crew, idle, [], pond, 0, 'fish', MAX_TIER, bounds)!
    const out = walk(camp, { col: 4, row: 0 }, pond)
    // 出工 + 钓 5 点 3600 + 回家放下收工挂起
    let stepped = stepWork(crew, change.workers, change.tasks, pond, at(1, 8), at(1, 8) + 2 * out + 3600, MAX_TIER, bounds)
    expect({
      worker: workerOf(stepped),
      stock: stepped.stock.fish,
    }).toMatchObject({
      worker: { work: 'fish', phase: 'off', carry: 0 },
      stock: 5,
    })
    // 鱼恢复了（新的一份世界）：自动出门接着钓
    const regrown = worldOf(
      { '4,0': { inside: true, terrain: 'lake' } },
      {},
      { '4,0': { cap: 80, current: 30 } },
    )
    stepped = stepWork(
      crew,
      stepped.workers,
      stepped.tasks,
      regrown,
      at(1, 8) + 2 * out + 3600,
      at(1, 8) + 3 * out + 5600,
      MAX_TIER,
      bounds,
    )
    expect(workerOf(stepped)).toMatchObject({ phase: 'work', carryResource: 'fish' })
    expect(taskOf(stepped.tasks, 0)).toMatchObject({ target: { col: 4, row: 0 }, amount: 30 })
  })

  it('一段长结算逐个结清：砍倒的 = 随身 + 放下的，不丢账', () => {
    const change = setWork(crew, idle, [], world, 0, 'wood', MAX_TIER, bounds)!
    const out = walk(camp, { col: 2, row: 0 }, world)
    // 出工 + 两整趟（砍满 12000 秒 + 往返两段路）+ 再砍 2000 秒
    const end = at(1, 8) + 5 * out + 2 * 12000 + 2000
    const stepped: WorkStepped = stepWork(crew, change.workers, change.tasks, world, at(1, 8), end, MAX_TIER, bounds)
    const worker = workerOf(stepped)
    const task = taskOf(stepped.tasks, 0)!
    expect(task.taken).toBeCloseTo(stepped.stock.wood + worker.carry, 10)
    expect(stepped.stock.wood).toBeCloseTo(2 * VILLAGER_CARRY_POINTS, 10)
    expect(worker.carry).toBeCloseTo(2000 / 600, 10)
    expect(worker.phase).toBe('work')
  })

  it('rateOf 按人生效：同一个 id 的速率只管自己，缺粮的人采得慢', () => {
    const out = walk(camp, { col: 2, row: 0 }, world)
    const slow = setWork(crew, idle, [], world, 0, 'wood', MAX_TIER, bounds)!
    const slowed = stepWork(
      crew,
      slow.workers,
      slow.tasks,
      world,
      at(1, 8),
      at(1, 8) + out + 6000,
      MAX_TIER,
      bounds,
      (villagerId) => (villagerId === 0 ? 0.5 : 1),
    )
    const full = setWork(crew, idle, [], world, 0, 'wood', MAX_TIER, bounds)!
    const plain = stepWork(crew, full.workers, full.tasks, world, at(1, 8), at(1, 8) + out + 6000, MAX_TIER, bounds)
    expect({
      slow: workerOf(slowed).carry,
      full: workerOf(plain).carry,
    }).toEqual({ slow: 5, full: 10 })
  })

  it('冻结打断：冰面放人留进度带货回家挂着，开春回格续采', () => {
    const pond = worldOf(
      { '4,0': { inside: true, terrain: 'lake' } },
      {},
      { '4,0': { cap: 80, current: 80 } },
    )
    const change = setWork(crew, idle, [], pond, 0, 'fish', MAX_TIER, bounds)!
    const out = walk(camp, { col: 4, row: 0 }, pond)
    // 出工 + 钓 3600 秒（5 条）
    let stepped = stepWork(crew, change.workers, change.tasks, pond, at(1, 8), at(1, 8) + out + 3600, MAX_TIER, bounds)
    expect(workerOf(stepped)).toMatchObject({ phase: 'work', carry: 5 })
    // 湖冻上了：放人留进度、带货回家（工种留着）
    const frozen = { ...stepped.world, frozen: true }
    stepped = stepWork(crew, stepped.workers, stepped.tasks, frozen, at(1, 8) + out + 3600, at(1, 8) + out + 3601, MAX_TIER, bounds)
    expect(stepped.tasks.find((task) => task.resource === 'fish')).toMatchObject({
      villagerId: null,
      taken: 5,
    })
    // 走回家放下 5 条鱼：人挂着等开春
    stepped = stepWork(crew, stepped.workers, stepped.tasks, frozen, at(1, 8) + out + 3601, at(1, 8) + 2 * out + 3601, MAX_TIER, bounds)
    expect({
      worker: workerOf(stepped),
      stock: stepped.stock.fish,
    }).toMatchObject({
      worker: { work: 'fish', phase: 'off', carry: 0 },
      stock: 5,
    })
    // 冰化了：自动回格，taken 接着走
    const thawed = { ...stepped.world, frozen: false }
    stepped = stepWork(crew, stepped.workers, stepped.tasks, thawed, at(1, 8) + 2 * out + 3601, at(1, 8) + 2 * out + 3601 + out, MAX_TIER, bounds)
    expect({
      worker: workerOf(stepped),
      task: taskOf(stepped.tasks, 0),
    }).toMatchObject({
      worker: { phase: 'work', carry: 0 },
      task: { villagerId: 0, target: { col: 4, row: 0 }, taken: 5 },
    })
  })
})

describe('就近放下', () => {
  /** home (0,0)：木 2 格 70 点；(3,0) 是空地，当仓库放下点 */
  const infos: Record<string, TileInfo> = {
    '2,0': { inside: true, terrain: 'forest', element: 'dense-forest' },
  }
  const world = worldOf(infos, { trees: [tree(2, 0, 30), tree(2, 0, 40)] })
  const drops = {
    anchors: { wood: [camp], stone: [camp], fish: [camp] },
    drops: [camp, { col: 3, row: 0 }],
    roads: [],
  }

  it('装满送最近的放下点（仓库），账照旧入；工时内放下完接着回格', () => {
    const change = setWork(crew, idle, [], world, 0, 'wood', MAX_TIER, drops)!
    const out = walk(camp, { col: 2, row: 0 }, world)
    // 出工 + 砍满一箱（20 点 = 12000 秒）：送 (3,0) —— 比营地近
    let stepped = stepWork(crew, change.workers, change.tasks, world, at(1, 8), at(1, 8) + out + 12000, MAX_TIER, drops)
    expect(workerOf(stepped)).toMatchObject({
      phase: 'haul',
      legTo: { col: 3, row: 0 },
      carry: VILLAGER_CARRY_POINTS,
    })
    // 走到 (3,0) 放下：库存 +20，接着回格续采
    const dropLeg = walk({ col: 2, row: 0 }, { col: 3, row: 0 }, world)
    stepped = stepWork(crew, stepped.workers, stepped.tasks, world, at(1, 8) + out + 12000, at(1, 8) + out + 12000 + dropLeg, MAX_TIER, drops)
    expect({
      worker: workerOf(stepped),
      stock: stepped.stock.wood,
    }).toMatchObject({
      worker: { phase: 'commute', legTo: { col: 2, row: 0 }, carry: 0 },
      stock: 20,
    })
  })

  it('下班送完货再走回住处：放下点不是家就多一段回家的路', () => {
    const change = setWork(crew, idle, [], world, 0, 'wood', MAX_TIER, drops)!
    const out = walk(camp, { col: 2, row: 0 }, world)
    // 17:00 出工 → 19:00 收工：带手头的货送 (3,0)
    let stepped = stepWork(crew, change.workers, change.tasks, world, at(1, 17), at(1, 19), MAX_TIER, drops)
    expect(workerOf(stepped)).toMatchObject({ phase: 'haul', legTo: { col: 3, row: 0 } })
    // 送到放下点：入账后掉头回住处
    const dropLeg = walk({ col: 2, row: 0 }, { col: 3, row: 0 }, world)
    stepped = stepWork(crew, stepped.workers, stepped.tasks, world, at(1, 19), at(1, 19) + dropLeg, MAX_TIER, drops)
    expect(workerOf(stepped)).toMatchObject({ phase: 'commute', legTo: camp, carry: 0 })
    expect(stepped.stock.wood).toBeCloseTo((7200 - out) / 600, 10)
    // 走回家睡觉
    const homeLeg = walk({ col: 3, row: 0 }, camp, world)
    stepped = stepWork(crew, stepped.workers, stepped.tasks, world, at(1, 19) + dropLeg, at(1, 19) + dropLeg + homeLeg, MAX_TIER, drops)
    expect(workerOf(stepped)).toMatchObject({ phase: 'off', work: 'wood', carry: 0 })
    expect(stepped.stock.wood).toBe(0)
  })
})

describe('派工与换工', () => {
  const infos: Record<string, TileInfo> = {
    '2,0': { inside: true, terrain: 'forest', element: 'dense-forest' },
    '3,0': { inside: true, terrain: 'forest', element: 'sparse-forest' },
    '4,0': { inside: true, terrain: 'lake' },
  }
  const world = worldOf(
    infos,
    { trees: [tree(2, 0, 30), tree(2, 0, 40), tree(3, 0, 20), tree(3, 0, 30)] },
    { '4,0': { cap: 80, current: 80 } },
  )

  it('换工先看后放：新工没格可派整个当没点；同工再点原样不动；人不存在交回 null', () => {
    // 0 在钓鱼；两片木格被 1、2 占着
    let state = setWork(crew, idle, [], world, 0, 'fish', MAX_TIER, bounds)!
    state = setWork(crew, state.workers, state.tasks, world, 1, 'wood', MAX_TIER, bounds)!
    state = setWork(crew, state.workers, state.tasks, world, 2, 'wood', MAX_TIER, bounds)!
    expect(setWork(crew, state.workers, state.tasks, world, 0, 'wood', MAX_TIER, bounds)).toBeNull()
    expect(taskOf(state.tasks, 0)).toMatchObject({ resource: 'fish' })
    const same = setWork(crew, state.workers, state.tasks, world, 0, 'fish', MAX_TIER, bounds)!
    expect(same.workers).toBe(state.workers)
    expect(same.tasks).toBe(state.tasks)
    expect(setWork(crew, state.workers, state.tasks, world, 99, 'fish', MAX_TIER, bounds)).toBeNull()
  })

  it('没格可派（矿点 / 采完的格不进候选）交回 null', () => {
    const clayOnly = worldOf({
      '5,5': { inside: true, terrain: 'grass', element: 'clay' },
    })
    expect(setWork(crew, idle, [], clayOnly, 0, 'wood', MAX_TIER, bounds)).toBeNull()
    expect(setWork(crew, idle, [], clayOnly, 0, 'stone', MAX_TIER, bounds)).toBeNull()
    expect(setWork(crew, idle, [], clayOnly, 0, 'fish', MAX_TIER, bounds)).toBeNull()
  })
})
