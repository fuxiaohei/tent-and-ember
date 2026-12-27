/**
 * 派工采集的规则：分段速率、自动选格与换工、结算的账、采完与召回的边界。
 */
import { describe, expect, it } from 'vitest'
import { DAY_GAME_SECONDS, GATHER_GAME_SECONDS_WORK, GATHER_NIGHT_SLOW } from '@src/game/core/balance'
import {
  assignWork,
  fishOf,
  gatherPointsBetween,
  gatherResourceAt,
  recallGather,
  settleGather,
  type GatherWorld,
} from '@src/game/core/gather'
import { tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { MAX_TIER } from '@src/game/core/hex/expand'
import type { FishStock } from '@src/game/core/hex/fish'
import type { MapProps } from '@src/game/core/hex/props'
import { tileResourcesOf } from '@src/game/core/hex/props'
import type { RockPlacement } from '@src/game/core/hex/rocks'
import type { TreePlacement } from '@src/game/core/hex/trees'
import type { TileInfo, TileMap } from '@src/game/core/hex/tiles'
import { villagersAt, type GatherTask } from '@src/game/core/villagers'

/** 第 `day` 天 `hour` 点（1 起）的游戏总秒数 */
const at = (day: number, hour: number): number => (day - 1) * DAY_GAME_SECONDS + hour * 3600

const camp: TileCoord = { col: 0, row: 0 }
const crew = villagersAt(camp, 7)

function tree(col: number, row: number, wood: number): TreePlacement {
  return {
    col, row, cover: 'dense', x: 0, z: 0, scale: 1, yaw: 0,
    tone: 0, variant: 0, bendX: 0, bendZ: 0, swayPhase: 0, swayAmp: 0, swayRate: 0, wood,
  }
}

function rock(col: number, row: number, stone: number): RockPlacement {
  return { col, row, x: 0, z: 0, scale: 1, yaw: 0, colorIndex: 0, variant: 0, stone }
}

/** 一张只装关心格子的格子表：元素的增删照真表的口径 */
function tilesOf(infos: Record<string, TileInfo>): TileMap {
  const map = new Map(Object.entries(infos))
  const get = (coord: TileCoord): TileInfo | undefined => map.get(tileKey(coord))
  return {
    get,
    withoutElement(coord: TileCoord): TileMap {
      const tile = get(coord)
      if (tile === undefined || tile.element === undefined) return this
      const next = new Map(map)
      next.set(tileKey(coord), { inside: tile.inside, terrain: tile.terrain })
      return tilesOf(Object.fromEntries(next))
    },
    withElement(coord: TileCoord, element: TileInfo['element']): TileMap {
      const tile = get(coord)
      if (tile === undefined || tile.element === element) return this
      const next = new Map(map)
      next.set(tileKey(coord), { ...tile, element })
      return tilesOf(Object.fromEntries(next))
    },
  }
}

function worldOf(
  infos: Record<string, TileInfo>,
  props: Partial<MapProps> = {},
  fish: Record<string, FishStock> = {},
): GatherWorld {
  return {
    tiles: tilesOf(infos),
    props: { trees: [], rocks: [], deposits: [], ...props },
    fish: new Map(Object.entries(fish)),
  }
}

describe('采集速率分段', () => {
  it('白天 1 小时是夜里 1 小时的 6 倍；跨工作时段边界两段相加', () => {
    const day = gatherPointsBetween('wood', at(1, 10), at(1, 11))
    const night = gatherPointsBetween('wood', at(1, 22), at(1, 23))
    expect(day / night).toBe(GATHER_NIGHT_SLOW)
    // 18:00→20:00 横跨 19:00 的边界：等于两段各自相加
    const crossed = gatherPointsBetween('wood', at(1, 18), at(1, 20))
    expect(crossed).toBeCloseTo(
      gatherPointsBetween('wood', at(1, 18), at(1, 19)) +
        gatherPointsBetween('wood', at(1, 19), at(1, 20)),
      10,
    )
  })

  it('不走回头路：to <= from 回 0；rate 等比放大', () => {
    expect(gatherPointsBetween('stone', at(1, 12), at(1, 12))).toBe(0)
    expect(gatherPointsBetween('stone', at(1, 12), at(1, 11))).toBe(0)
    expect(gatherPointsBetween('fish', at(1, 10), at(1, 11), 2)).toBeCloseTo(
      gatherPointsBetween('fish', at(1, 10), at(1, 11)) * 2,
      10,
    )
  })
})

describe('自动选格与换工', () => {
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

  it('派工作自动就近选格：一人一片，第二个人落次近的格；amount 取当时地上总量', () => {
    const first = assignWork(crew, [], world, 0, 'fish', MAX_TIER, at(1, 8))!
    const second = assignWork(crew, first, world, 1, 'fish', MAX_TIER, at(1, 8))!
    expect({ first: first[0], second: second[1] }).toMatchObject({
      first: { villagerId: 0, target: { col: 3, row: 0 }, resource: 'fish', amount: 80 },
      second: { villagerId: 1, target: { col: 6, row: 0 }, resource: 'fish', amount: 60 },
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
    let tasks = assignWork(crew, [], tied, 0, 'wood', MAX_TIER, at(1, 8))!
    tasks = assignWork(crew, tasks, tied, 1, 'wood', MAX_TIER, at(1, 8))!
    tasks = assignWork(crew, tasks, tied, 2, 'wood', MAX_TIER, at(1, 8))!
    expect(tasks.map((task) => task.target)).toMatchObject([
      { col: 2, row: 0 },
      { col: 1, row: 1 },
      { col: 0, row: 2 },
    ])
  })

  it('召回留下的进度格接着采：taken 留着、lastAt 接上', () => {
    const waiting: readonly GatherTask[] = [
      {
        villagerId: null,
        target: { col: 2, row: 0 },
        resource: 'wood',
        amount: 70,
        taken: 20,
        lastAt: at(1, 8),
      },
    ]
    const next = assignWork(crew, waiting, world, 1, 'wood', MAX_TIER, at(1, 9))!
    expect(next).toHaveLength(1)
    expect(next[0]).toMatchObject({
      villagerId: 1,
      target: { col: 2, row: 0 },
      taken: 20,
      lastAt: at(1, 9),
    })
  })

  it('同工再点原样交回；没格可派（都占着 / 人不存在）交回 null', () => {
    const first = assignWork(crew, [], world, 0, 'wood', MAX_TIER, at(1, 8))!
    expect(assignWork(crew, first, world, 0, 'wood', MAX_TIER, at(1, 9))).toBe(first)
    const crowded = assignWork(crew, first, world, 1, 'wood', MAX_TIER, at(1, 8))!
    expect(assignWork(crew, crowded, world, 2, 'wood', MAX_TIER, at(1, 8))).toBeNull()
    expect(assignWork(crew, crowded, world, 99, 'wood', MAX_TIER, at(1, 8))).toBeNull()
  })

  it('换工直接换：旧格进度留着；新工没格可派就整个当没点', () => {
    const fishing: readonly GatherTask[] = [
      {
        villagerId: 0,
        target: { col: 3, row: 0 },
        resource: 'fish',
        amount: 80,
        taken: 10,
        lastAt: at(1, 8),
      },
    ]
    // 木有格：放掉鱼格直奔 (2,0)，鱼格的进度留着
    const swapped = assignWork(crew, fishing, world, 0, 'wood', MAX_TIER, at(1, 9))!
    expect({
      left: swapped.find((task) => task.resource === 'fish'),
      next: swapped.find((task) => task.villagerId === 0),
    }).toMatchObject({
      left: { villagerId: null, target: { col: 3, row: 0 }, taken: 10 },
      next: { target: { col: 2, row: 0 }, resource: 'wood' },
    })
    // 木被占光：整个当没点，人留在鱼格上
    const busyWorld = worldOf(
      {
        '2,0': { inside: true, terrain: 'forest', element: 'dense-forest' },
        '3,0': { inside: true, terrain: 'lake' },
      },
      { trees: [tree(2, 0, 30)] },
      { '3,0': { cap: 80, current: 80 } },
    )
    const busy: readonly GatherTask[] = [
      { villagerId: 1, target: { col: 2, row: 0 }, resource: 'wood', amount: 30, taken: 0, lastAt: at(1, 8) },
      fishing[0]!,
    ]
    expect(assignWork(crew, busy, busyWorld, 0, 'wood', MAX_TIER, at(1, 9))).toBeNull()
    expect(busy.find((task) => task.villagerId === 0)).toMatchObject({
      target: { col: 3, row: 0 },
      resource: 'fish',
    })
  })
})

describe('结算：账与地上分开走', () => {
  const infos: Record<string, TileInfo> = {
    '2,2': { inside: true, terrain: 'forest', element: 'dense-forest' },
    '4,4': { inside: true, terrain: 'lake' },
  }

  it('点数入库连续、树按棵掉：采够一棵倒一棵，采完全清、超采作废', () => {
    const world = worldOf(infos, { trees: [tree(2, 2, 60), tree(2, 2, 40)] })
    const tasks = assignWork(crew, [], world, 0, 'wood', MAX_TIER, at(1, 7))!
    // 7:00→17:00 整 10 个工作小时正好 60 点：第一棵倒、第二棵还在
    const first = settleGather(tasks, world, at(1, 17))
    expect(first.stock.wood).toBe(60)
    expect(first.tasks).toHaveLength(1)
    expect(first.tasks[0]!.taken).toBe(60)
    expect(first.world.props.trees).toHaveLength(1)
    expect(tileResourcesOf(first.world.props, first.world.fish, { col: 2, row: 2 }).wood).toBe(40)
    // 第二段给足余量：只剩 40，进多少也只入库 40，采完整格清
    const done = settleGather(first.tasks, first.world, at(3, 7))
    expect(done.stock.wood).toBe(40)
    expect(done.tasks).toHaveLength(0)
    expect(done.world.props.trees).toHaveLength(0)
    expect(done.world.tiles.get({ col: 2, row: 2 })!.element).toBeUndefined()
  })

  it('鱼随账递减、采完归零；同一时刻重复结算不加账', () => {
    const world = worldOf(infos, {}, { '4,4': { cap: 80, current: 80 } })
    const tasks = assignWork(crew, [], world, 0, 'fish', MAX_TIER, at(1, 8))!
    const settle = settleGather(tasks, world, at(1, 12))
    expect(settle.stock.fish).toBeGreaterThan(0)
    expect(fishOf(settle.world, { col: 4, row: 4 })).toBeCloseTo(
      tasks[0]!.amount - settle.tasks[0]!.taken,
      10,
    )
    const again = settleGather(settle.tasks, settle.world, at(1, 12))
    expect(again.tasks).toBe(settle.tasks)
    expect(again.world).toBe(settle.world)
    expect(again.stock.fish).toBe(0)
  })

  it('倒过的不重数：分步结算跨过单棵边界不连环掉', () => {
    const world = worldOf(infos, { trees: [tree(2, 2, 30), tree(2, 2, 30), tree(2, 2, 30)] })
    const tasks = assignWork(crew, [], world, 0, 'wood', MAX_TIER, at(1, 7))!
    const wood = (w: GatherWorld): number =>
      tileResourcesOf(w.props, w.fish, { col: 2, row: 2 }).wood
    // 采够第一棵：掉一棵
    const one = settleGather(tasks, world, at(1, 7) + 30 * GATHER_GAME_SECONDS_WORK.wood)
    expect(wood(one.world)).toBe(60)
    // 刚过第一棵的量：已掉的不重数，第二棵还在
    const two = settleGather(one.tasks, one.world, at(1, 7) + 31 * GATHER_GAME_SECONDS_WORK.wood)
    expect(wood(two.world)).toBe(60)
    // 过了第二棵的累计量才掉第二棵
    const three = settleGather(two.tasks, two.world, at(1, 7) + 60 * GATHER_GAME_SECONDS_WORK.wood)
    expect(wood(three.world)).toBe(30)
    const four = settleGather(three.tasks, three.world, at(1, 7) + 61 * GATHER_GAME_SECONDS_WORK.wood)
    expect(wood(four.world)).toBe(30)
  })

  it('召回只放人：进度留着、已入库不回滚，再派人接着采不重不漏', () => {
    const world = worldOf(infos, { trees: [tree(2, 2, 60)] })
    const tasks = assignWork(crew, [], world, 0, 'wood', MAX_TIER, at(1, 7))!
    const half = settleGather(tasks, world, at(1, 9))
    expect(half.tasks[0]!.taken).toBe(12)
    expect(half.stock.wood).toBe(12)
    // 召回：任务留着、人放走；树没倒（12 < 60），半砍的就地留着
    const recalled = recallGather(half.tasks, half.tasks[0]!.villagerId!)
    expect(recalled[0]!.villagerId).toBeNull()
    expect(recalled[0]!.taken).toBe(12)
    expect(half.world.props.trees).toHaveLength(1)
    // 派不动没资源的格；接上进度的格从 taken 处续采，总量不重不漏
    const resumed = assignWork(crew, recalled, half.world, 0, 'wood', MAX_TIER, at(1, 9))!
    expect(resumed[0]!.villagerId).toBe(0)
    const done = settleGather(resumed, half.world, at(1, 17))
    expect(done.stock.wood).toBe(48)
    expect(done.tasks).toHaveLength(0)
    expect(done.world.props.trees).toHaveLength(0)
  })
})
