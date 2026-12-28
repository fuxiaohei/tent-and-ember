/**
 * 派工采集的规则：工时段产点、自动选格、格上账（砍倒 ≠ 入库）。
 */
import { describe, expect, it } from 'vitest'
import {
  attachTask,
  chopGather,
  fishOf,
  gatherPointsBetween,
  gatherResourceAt,
  pickWorkTile,
  recallGather,
  type GatherWorld,
} from '@src/game/core/gather'
import { MAX_TIER } from '@src/game/core/hex/expand'
import { tileResourcesOf } from '@src/game/core/hex/props'
import type { TileInfo } from '@src/game/core/hex/tiles'
import type { GatherTask } from '@src/game/core/villagers'
import { at, rock, tree, worldOf } from '@test/core/worldFixtures'

const camp = { col: 0, row: 0 }

describe('工时段产点', () => {
  it('工时内按秒产、工时外不产：夜里 0 点、跨 19:00 只算工时段；rate 等比放大', () => {
    expect({
      day: gatherPointsBetween('wood', at(1, 10), at(1, 11)),
      night: gatherPointsBetween('wood', at(1, 22), at(1, 23)),
      crossed: gatherPointsBetween('stone', at(1, 18), at(1, 20)),
      doubled: gatherPointsBetween('fish', at(1, 10), at(1, 11), 2),
      same: gatherPointsBetween('stone', at(1, 12), at(1, 12)),
      back: gatherPointsBetween('stone', at(1, 12), at(1, 11)),
    }).toEqual({ day: 6, night: 0, crossed: 4, doubled: 10, same: 0, back: 0 })
  })
})

describe('自动选格', () => {
  /** home (0,0) 同一行上按列远近摆开：石 1、木 2、鱼 3、木 4、矿点 5、鱼 6、空地 7 */
  const infos: Record<string, TileInfo> = {
    '1,0': { inside: true, terrain: 'rocky', element: 'many-stones' },
    '2,0': { inside: true, terrain: 'forest', element: 'dense-forest' },
    '3,0': { inside: true, terrain: 'lake' },
    '4,0': { inside: true, terrain: 'forest', element: 'sparse-forest' },
    '5,0': { inside: true, terrain: 'grass', element: 'clay' },
    '6,0': { inside: true, terrain: 'lake' },
    '7,0': { inside: true, terrain: 'grass' },
  }
  const world = worldOf(
    infos,
    {
      trees: [tree(2, 0, 30), tree(2, 0, 40), tree(4, 0, 20), tree(4, 0, 30)],
      rocks: [rock(1, 0, 60)],
    },
    { '3,0': { cap: 80, current: 80 }, '6,0': { cap: 60, current: 60 } },
  )

  it('按格的元素定资源，矿点与没资源的格拒绝', () => {
    expect({
      wood: gatherResourceAt(world, { col: 2, row: 0 }),
      stone: gatherResourceAt(world, { col: 1, row: 0 }),
      fish: gatherResourceAt(world, { col: 3, row: 0 }),
      clay: gatherResourceAt(world, { col: 5, row: 0 }),
      empty: gatherResourceAt(world, { col: 7, row: 0 }),
    }).toEqual({ wood: 'wood', stone: 'stone', fish: 'fish', clay: null, empty: null })
  })

  it('离家最近的可采格先选；有主的格跳过、召回留下的空进度格可选', () => {
    // (6,0) 在营地范围外，(6,0) 上的渔场把它纳进来 —— 这条测排序，不测范围
    const anchors = [camp, { col: 6, row: 0 }]
    expect(pickWorkTile(world, [], 'fish', camp, MAX_TIER, anchors)).toEqual({ col: 3, row: 0 })
    const busy: readonly GatherTask[] = [
      { villagerId: 0, target: { col: 3, row: 0 }, resource: 'fish', amount: 80, taken: 0 },
    ]
    expect(pickWorkTile(world, busy, 'fish', camp, MAX_TIER, anchors)).toEqual({ col: 6, row: 0 })
    expect(pickWorkTile(world, recallGather(busy, 0), 'fish', camp, MAX_TIER, anchors)).toEqual({
      col: 3,
      row: 0,
    })
  })

  it('同距按 row、col 定序：一样近的三片依次落人', () => {
    // (2,0) / (1,1) / (0,2) 离 (0,0) 都是 2 步
    const tied = worldOf(
      {
        '2,0': { inside: true, terrain: 'forest', element: 'dense-forest' },
        '1,1': { inside: true, terrain: 'forest', element: 'dense-forest' },
        '0,2': { inside: true, terrain: 'forest', element: 'dense-forest' },
      },
      { trees: [tree(2, 0, 30), tree(1, 1, 30), tree(0, 2, 30)] },
    )
    const first = pickWorkTile(tied, [], 'wood', camp, MAX_TIER, [camp])!
    const second = pickWorkTile(
      tied,
      [{ villagerId: 0, target: first, resource: 'wood', amount: 30, taken: 0 }],
      'wood',
      camp,
      MAX_TIER,
      [camp],
    )!
    const third = pickWorkTile(
      tied,
      [
        { villagerId: 0, target: first, resource: 'wood', amount: 30, taken: 0 },
        { villagerId: 1, target: second, resource: 'wood', amount: 30, taken: 0 },
      ],
      'wood',
      camp,
      MAX_TIER,
      [camp],
    )!
    expect([first, second, third]).toMatchObject([
      { col: 2, row: 0 },
      { col: 1, row: 1 },
      { col: 0, row: 2 },
    ])
  })

  it('没得采交回 null：鱼归零的格不进候选', () => {
    const dry = worldOf(
      { '3,0': { inside: true, terrain: 'lake' } },
      {},
      { '3,0': { cap: 80, current: 0 } },
    )
    expect(pickWorkTile(dry, [], 'fish', camp, MAX_TIER, [camp])).toBeNull()
  })

  it('被地形围住的近格不选：可达的远格顶上', () => {
    // (2,0) 是湖但被林子围死；(4,0) 是湖，岸边走得到
    const walled = worldOf(
      {
        '1,0': { inside: true, terrain: 'forest', element: 'dense-forest' },
        '2,0': { inside: true, terrain: 'lake' },
        '3,0': { inside: true, terrain: 'forest', element: 'dense-forest' },
        '1,1': { inside: true, terrain: 'forest', element: 'dense-forest' },
        '2,1': { inside: true, terrain: 'forest', element: 'dense-forest' },
        '3,1': { inside: true, terrain: 'forest', element: 'dense-forest' },
        '4,0': { inside: true, terrain: 'lake' },
      },
      {},
      { '2,0': { cap: 80, current: 80 }, '4,0': { cap: 80, current: 80 } },
    )
    expect(pickWorkTile(walled, [], 'fish', camp, MAX_TIER, [camp])).toEqual({ col: 4, row: 0 })
  })
})

describe('采集范围', () => {
  /** home (0,0)：近木 2 格、远木 12 格、远鱼 (10,2) —— 范围内只够得着近的 */
  const infos: Record<string, TileInfo> = {
    '2,0': { inside: true, terrain: 'forest', element: 'dense-forest' },
    '12,0': { inside: true, terrain: 'forest', element: 'dense-forest' },
    '10,2': { inside: true, terrain: 'lake' },
  }
  const world = worldOf(
    infos,
    { trees: [tree(2, 0, 30), tree(12, 0, 30)] },
    { '10,2': { cap: 80, current: 80 } },
  )
  const taken: readonly GatherTask[] = [
    { villagerId: 0, target: { col: 2, row: 0 }, resource: 'wood', amount: 30, taken: 0 },
  ]

  it('范围内才可派；建了工位锚点远处那片才进候选（每种各扩各的）', () => {
    expect({
      near: pickWorkTile(world, [], 'wood', camp, MAX_TIER, [camp])?.col,
      outOfRange: pickWorkTile(world, taken, 'wood', camp, MAX_TIER, [camp]),
      extended: pickWorkTile(world, taken, 'wood', camp, MAX_TIER, [camp, { col: 11, row: 0 }])?.col,
      fish: pickWorkTile(world, [], 'fish', camp, MAX_TIER, [camp]),
      fishByFishery: pickWorkTile(world, [], 'fish', camp, MAX_TIER, [camp, { col: 9, row: 2 }])?.col,
    }).toEqual({ near: 2, outOfRange: null, extended: 12, fish: null, fishByFishery: 10 })
  })
})

describe('湖面结冰', () => {
  /** home (0,0)：木 2 格、鱼 3 格 */
  const infos: Record<string, TileInfo> = {
    '2,0': { inside: true, terrain: 'forest', element: 'dense-forest' },
    '3,0': { inside: true, terrain: 'lake' },
  }
  const props = { trees: [tree(2, 0, 60)] }
  const fish = { '3,0': { cap: 80, current: 80 } }

  it('冻结的鱼格交回 null、不进候选；树石照采、化了照旧', () => {
    const frozen = worldOf(infos, props, fish, true)
    expect({
      fish: gatherResourceAt(frozen, { col: 3, row: 0 }),
      wood: gatherResourceAt(frozen, { col: 2, row: 0 }),
      picked: pickWorkTile(frozen, [], 'fish', camp, MAX_TIER, [camp]),
      thawed: gatherResourceAt(worldOf(infos, props, fish), { col: 3, row: 0 }),
    }).toEqual({ fish: null, wood: 'wood', picked: null, thawed: 'fish' })
  })
})

describe('格上账：砍倒 ≠ 入库', () => {
  const infos: Record<string, TileInfo> = {
    '2,2': { inside: true, terrain: 'forest', element: 'dense-forest' },
    '4,4': { inside: true, terrain: 'lake' },
  }
  const woodOf = (world: GatherWorld): number =>
    tileResourcesOf(world.props, world.fish, { col: 2, row: 2 }).wood

  it('树按棵掉、采完全清：超采作废', () => {
    const world = worldOf(infos, { trees: [tree(2, 2, 60), tree(2, 2, 40)] })
    const task: GatherTask = {
      villagerId: 0,
      target: { col: 2, row: 2 },
      resource: 'wood',
      amount: 100,
      taken: 0,
    }
    const one = chopGather(task, world, 60)
    expect({ wood: woodOf(one.world), done: one.done }).toEqual({ wood: 40, done: false })
    const two = chopGather(one.task, one.world, 999)
    expect({
      taken: two.task.taken,
      trees: two.world.props.trees.length,
      element: two.world.tiles.get({ col: 2, row: 2 })!.element,
      done: two.done,
    }).toEqual({ taken: 100, trees: 0, element: undefined, done: true })
  })

  it('倒过的不重数：分步跨过单棵边界不连环掉', () => {
    const world = worldOf(infos, {
      trees: [tree(2, 2, 30), tree(2, 2, 30), tree(2, 2, 30)],
    })
    const task: GatherTask = {
      villagerId: 0,
      target: { col: 2, row: 2 },
      resource: 'wood',
      amount: 90,
      taken: 0,
    }
    // 采够第一棵：掉一棵
    const one = chopGather(task, world, 30)
    expect(woodOf(one.world)).toBe(60)
    // 刚过第一棵的量：已掉的不重数，第二棵还在
    const two = chopGather(one.task, one.world, 1)
    expect(woodOf(two.world)).toBe(60)
    // 过了第二棵的累计量才掉第二棵
    const three = chopGather(two.task, two.world, 29)
    expect(woodOf(three.world)).toBe(30)
    const four = chopGather(three.task, three.world, 1)
    expect(woodOf(four.world)).toBe(30)
  })

  it('鱼随账递减、采完归零；采 0 点原样交回', () => {
    const world = worldOf(infos, {}, { '4,4': { cap: 80, current: 80 } })
    const task: GatherTask = {
      villagerId: 0,
      target: { col: 4, row: 4 },
      resource: 'fish',
      amount: 80,
      taken: 0,
    }
    const none = chopGather(task, world, 0)
    expect(none.world).toBe(world)
    const half = chopGather(task, world, 30)
    expect(fishOf(half.world, { col: 4, row: 4 })).toBe(50)
    const done = chopGather(half.task, half.world, 999)
    expect({
      fish: fishOf(done.world, { col: 4, row: 4 }),
      taken: done.task.taken,
      done: done.done,
    }).toEqual({ fish: 0, taken: 80, done: true })
  })

  it('召回只放人：进度留着，再挂上接着采不重不漏', () => {
    const world = worldOf(infos, { trees: [tree(2, 2, 60)] })
    const task: GatherTask = {
      villagerId: 0,
      target: { col: 2, row: 2 },
      resource: 'wood',
      amount: 60,
      taken: 0,
    }
    const half = chopGather(task, world, 12)
    const recalled = recallGather([half.task], 0)
    expect(recalled[0]).toMatchObject({ villagerId: null, taken: 12 })
    expect(half.world.props.trees).toHaveLength(1)
    // 再挂上同一格：taken 接着走，采完总量不重不漏
    const resumed = attachTask(recalled, half.world, { col: 2, row: 2 }, 'wood', 1)
    expect(resumed[0]).toMatchObject({ villagerId: 1, taken: 12 })
    const done = chopGather(resumed[0]!, half.world, 48)
    expect({
      taken: done.task.taken,
      done: done.done,
      trees: done.world.props.trees.length,
    }).toEqual({ taken: 60, done: true, trees: 0 })
  })
})
