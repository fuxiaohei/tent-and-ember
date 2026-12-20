import { describe, expect, it } from 'vitest'
import { DAY_GAME_SECONDS, DAYS_PER_SEASON, GATHER_CAPACITY } from '@src/game/core/balance'
import { sameCoord, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import type { FishStock } from '@src/game/core/hex/fish'
import {
  GATHER_SPECS,
  gatherPointsBetween,
  gatherRateAt,
  gatherResource,
  isHarvestExhausted,
  isHarvestFull,
  nextGatherTile,
  stonePitGain,
  stonePitPerHour,
  stonePitTiles,
  type GatherWorld,
  type SiteHarvest,
} from '@src/game/core/hex/harvest'
import { tileDepositOf, type MapProps } from '@src/game/core/hex/props'
import type { TileInfo, TileMap } from '@src/game/core/hex/tiles'

const FOREST: TileInfo = { inside: true, terrain: 'forest', element: 'dense-forest' }
const STONY: TileInfo = { inside: true, terrain: 'rocky', element: 'many-stones' }
const IRONY: TileInfo = { inside: true, terrain: 'rocky', element: 'iron-ore' }
const CLAY_DEPOSIT: TileInfo = { inside: true, terrain: 'flat', element: 'clay' }
const STONY_CLEARED: TileInfo = { inside: true, terrain: 'rocky' }
const FOREST_CLEARED: TileInfo = { inside: true, terrain: 'forest' }
const LAKE: TileInfo = { inside: true, terrain: 'lake' }
const FLAT: TileInfo = { inside: true, terrain: 'flat' }

/** 一张小图：`cells` 里的格是 `mark`，其余平地；采完的格用 `withoutElement` 变回平地 */
function cellMap(cells: readonly TileCoord[], mark: TileInfo, clearedMark: TileInfo): TileMap {
  const marked = new Set(cells.map(tileKey))
  const make = (cleared: ReadonlySet<string>): TileMap => {
    const map: TileMap = {
      get: (coord) => {
        if (Math.abs(coord.col) > 20 || Math.abs(coord.row) > 20) return undefined
        if (marked.has(tileKey(coord))) {
          return cleared.has(tileKey(coord)) ? clearedMark : mark
        }
        return FLAT
      },
      withElement: () => map,
      withoutElement: (coord) => {
        if (!marked.has(tileKey(coord)) || cleared.has(tileKey(coord))) return map
        const next = new Set(cleared)
        next.add(tileKey(coord))
        return make(next)
      },
    }
    return map
  }
  return make(new Set())
}

const forestMap = (cells: readonly TileCoord[]): TileMap => cellMap(cells, FOREST, FOREST_CLEARED)
const stoneMap = (cells: readonly TileCoord[]): TileMap => cellMap(cells, STONY, STONY_CLEARED)
const lakeMap = (cells: readonly TileCoord[]): TileMap => cellMap(cells, LAKE, LAKE)
const ironMap = (cells: readonly TileCoord[]): TileMap => cellMap(cells, IRONY, FLAT)
const clayMap = (cells: readonly TileCoord[]): TileMap => cellMap(cells, CLAY_DEPOSIT, FLAT)

/** 只造采集用得到的字段：位置与木头量 */
function propsOf(
  entries: readonly { readonly coord: TileCoord; readonly wood: number }[],
): MapProps {
  return {
    trees: entries.map(({ coord, wood }) => ({ ...coord, wood })) as unknown as MapProps['trees'],
    rocks: [],
  }
}

function stonesOf(
  entries: readonly { readonly coord: TileCoord; readonly stone: number }[],
): MapProps {
  return {
    trees: [],
    rocks: entries.map(({ coord, stone }) => ({ ...coord, stone })) as unknown as MapProps['rocks'],
  }
}

function depositsOf(
  entries: readonly {
    readonly coord: TileCoord
    readonly amount: number
    readonly kind?: 'clay' | 'iron-ore'
  }[],
): MapProps {
  return {
    trees: [],
    rocks: [],
    deposits: entries.map(({ coord, amount, kind }) => ({
      ...coord,
      kind: kind ?? 'iron-ore',
      x: 0,
      z: 0,
      scale: 1,
      yaw: 0,
      variant: 0,
      amount,
    })) as unknown as MapProps['deposits'],
  }
}

const EMPTY_PROPS: MapProps = { trees: [], rocks: [] }

/** 鱼表：`current` 就是这一格现在有多少鱼，`cap` 默认给 200 */
function fishOf(entries: readonly { readonly coord: TileCoord; readonly current: number }[]) {
  const stocks = new Map<string, FishStock>()
  for (const { coord, current } of entries) {
    stocks.set(tileKey(coord), { cap: 200, current, since: 0 })
  }
  return stocks as ReadonlyMap<string, FishStock>
}

const worldOf = (
  tiles: TileMap,
  props: MapProps = EMPTY_PROPS,
  fish: ReadonlyMap<string, FishStock> = new Map(),
  frozen = false,
): GatherWorld => ({ tiles, props, fish, frozen })

const WOOD = GATHER_SPECS['lumber-camp']!
const STONE = GATHER_SPECS.quarry!
const IRON = GATHER_SPECS['iron-mine']!
const CLAY = GATHER_SPECS['clay-pit']!
const FISH = GATHER_SPECS.fishery!

function harvestOf(over: Partial<SiteHarvest> = {}): SiteHarvest {
  return {
    camp: { col: 0, row: 0 },
    target: null,
    targetAmount: 0,
    taken: 0,
    stored: 0,
    lastAt: 0,
    ...over,
  }
}

const AT: TileCoord = { col: 1, row: 0 }
const NEXT: TileCoord = { col: 2, row: 0 }

describe('伐木场采集', () => {
  it('采集速率按工作时段分档；效率系数乘有效工时，rate 越大采得越多、0 不采', () => {
    expect(gatherRateAt(WOOD, 7.9)).toBeCloseTo(1 / 7200)
    expect(gatherRateAt(WOOD, 8)).toBeCloseTo(1 / 1200)
    expect(gatherRateAt(WOOD, 17.9)).toBeCloseTo(1 / 1200)
    expect(gatherRateAt(WOOD, 18)).toBeCloseTo(1 / 7200)
    expect(gatherRateAt(WOOD, 0)).toBeCloseTo(1 / 7200)
    // 一整天：白天 10×3 + 夜里 14×0.5 = 37 点
    expect(gatherPointsBetween(WOOD, 0, 24 * 3600)).toBeCloseTo(37)
    // 跨 18:00：17:00 → 19:00 是 3 点 + 0.5 点
    expect(gatherPointsBetween(WOOD, 17 * 3600, 19 * 3600)).toBeCloseTo(3.5)
    expect(gatherPointsBetween(WOOD, 100, 100)).toBe(0)
    expect(gatherPointsBetween(WOOD, 200, 100)).toBe(0)

    const night = { ...WOOD, workHours: { start: 20, end: 4 } }
    expect(gatherRateAt(night, 22)).toBeCloseTo(1 / 1200)
    expect(gatherRateAt(night, 3)).toBeCloseTo(1 / 1200)
    expect(gatherRateAt(night, 12)).toBeCloseTo(1 / 7200)
    // 一天 8 小时工作 + 16 小时空闲 = 24 + 8 点
    expect(gatherPointsBetween(night, 0, 24 * 3600)).toBeCloseTo(32)
    // 19:00 → 次日 05:00：工作 20~24 + 0~4 共 24 点，前后各 1 小时空闲共 1 点
    expect(gatherPointsBetween(night, 19 * 3600, 29 * 3600)).toBeCloseTo(25)

    {
      const world = worldOf(forestMap([AT]), propsOf([{ coord: AT, wood: 10 }]))
      const take = (rate: number) =>
        gatherResource(harvestOf(), WOOD, world, 9 * 3600, 4, new Set<string>(), rate).harvest.taken
      // 0 → 9 小时：夜里 8 小时 4 点 + 早班 1 小时 3 点
      expect({ base: take(1), fast: take(1.25), stopped: take(0) }).toEqual({
        base: 7,
        fast: 8.75,
        stopped: 0,
      })
    }
  })

  it('挑最近的一格并按游戏小时累加：同距离按 row、再按 col，没变化就交回原来的世界', () => {
    const tiles = forestMap([
      { col: 1, row: 0 },
      { col: -1, row: 0 },
      { col: 0, row: 1 },
      { col: 5, row: 0 },
    ])
    // 三格都是距离 1：row 先，再 col
    expect(nextGatherTile({ col: 0, row: 0 }, WOOD, worldOf(tiles), 4)).toEqual({ col: -1, row: 0 })

    const cleared = tiles.withoutElement({ col: -1, row: 0 })
    expect(nextGatherTile({ col: 0, row: 0 }, WOOD, worldOf(cleared), 4)).toEqual({
      col: 1,
      row: 0,
    })
    expect(nextGatherTile({ col: 0, row: 0 }, WOOD, worldOf(forestMap([])), 4)).toBeNull()
    // 半径 0 只看自己那一格，自己是平地
    expect(nextGatherTile({ col: 0, row: 0 }, WOOD, worldOf(tiles), 0)).toBeNull()

    // 按游戏小时累加，余数留到下一轮
    const oneTile = forestMap([AT])
    const world = worldOf(oneTile, propsOf([{ coord: AT, wood: 10 }]))
    const first = gatherResource(harvestOf({ lastAt: 8 * 3600 }), WOOD, world, 8 * 3600 + 900, 4)
    expect(first.harvest.target).toEqual(AT)
    expect(first.harvest.targetAmount).toBe(10)
    expect(first.harvest.stored).toBeCloseTo(0.75)
    // 世界没变：交回同一份
    expect(first.world).toBe(world)

    const second = gatherResource(first.harvest, WOOD, first.world, 9 * 3600, 4)
    expect(second.harvest.stored).toBeCloseTo(3)
    expect(second.harvest.taken).toBeCloseTo(3)
    // 夜里两小时 = 1 点
    const night = gatherResource(harvestOf({ lastAt: 18 * 3600 }), WOOD, world, 20 * 3600, 4)
    expect(night.harvest.stored).toBeCloseTo(1)
  })

  it('采满一格立刻换目标；满仓 / 被别处采掉 / 被别座占住时目标与进度续得上', () => {
    const tiles = forestMap([AT, NEXT])
    const props = propsOf([
      { coord: AT, wood: 1 },
      { coord: NEXT, wood: 8 },
    ])
    const step = gatherResource(
      harvestOf({ lastAt: 8 * 3600 }),
      WOOD,
      worldOf(tiles, props),
      9 * 3600,
      4,
    )
    expect(step.harvest.stored).toBeCloseTo(1)
    expect(step.harvest.target).toEqual(NEXT)
    expect(step.harvest.targetAmount).toBe(8)
    expect(step.harvest.taken).toBe(0)
    expect(step.world.tiles.get(AT)).toEqual({ inside: true, terrain: 'forest' })
    expect(step.world.props.trees.some((tree) => sameCoord(tree, AT))).toBe(false)
    expect(step.world.props.trees.some((tree) => sameCoord(tree, NEXT))).toBe(true)

    {
      const tiles = forestMap([AT])
      const world = worldOf(tiles, propsOf([{ coord: AT, wood: 10 }]))
      // 满仓：停采，目标与进度留着，lastAt 照常往前推
      const full = harvestOf({ target: AT, targetAmount: 10, taken: 1, stored: GATHER_CAPACITY })
      const cappedStep = gatherResource(full, WOOD, world, 50 * 3600, 4)
      expect(cappedStep.harvest.stored).toBe(GATHER_CAPACITY)
      expect(cappedStep.harvest.taken).toBe(1)
      expect(cappedStep.harvest.target).toEqual(AT)
      expect(cappedStep.harvest.lastAt).toBe(50 * 3600)
      expect(isHarvestFull(cappedStep.harvest)).toBe(true)

      // 离满仓只差 0.5 点：这一轮只加到 400，多的不补
      const near = harvestOf({
        target: AT,
        targetAmount: 10,
        taken: 0,
        stored: GATHER_CAPACITY - 0.5,
      })
      const capped = gatherResource(near, WOOD, world, 9 * 3600, 4)
      expect(capped.harvest.stored).toBe(GATHER_CAPACITY)
      expect(capped.harvest.taken).toBeCloseTo(0.5)

      // 目标被别处先采掉：丢掉旧进度，重挑最近的一格
      const moved = worldOf(forestMap([NEXT]), propsOf([{ coord: NEXT, wood: 8 }]))
      const stale = gatherResource(
        harvestOf({ target: AT, targetAmount: 10, taken: 5 }),
        WOOD,
        moved,
        0,
        4,
      )
      expect(stale.harvest.target).toEqual(NEXT)
      expect(stale.harvest.targetAmount).toBe(8)
      expect(stale.harvest.taken).toBe(0)

      // 一格只归一座场子：别座占着的格子不进候选，换格也不会采两遍
      const shared = worldOf(
        forestMap([AT, NEXT]),
        propsOf([
          { coord: AT, wood: 10 },
          { coord: NEXT, wood: 8 },
        ]),
      )
      expect(nextGatherTile({ col: 0, row: 0 }, WOOD, shared, 4, new Set([tileKey(AT)]))).toEqual(
        NEXT,
      )

      const claimed = new Set<string>()
      const first = gatherResource(
        harvestOf({ lastAt: 8 * 3600 }),
        WOOD,
        shared,
        9 * 3600,
        4,
        claimed,
      )
      expect(first.harvest.target).toEqual(AT)
      claimed.add(tileKey(AT))
      // 第二座场子在这一帧挑不到 AT，去下一格
      const second = gatherResource(
        harvestOf({ lastAt: 8 * 3600 }),
        WOOD,
        first.world,
        9 * 3600,
        4,
        claimed,
      )
      expect(second.harvest.target).toEqual(NEXT)
      // 目标被别座占住：当它没了，丢掉进度重挑
      const stolen = gatherResource(
        harvestOf({ target: AT, targetAmount: 1, taken: 0.5, lastAt: 9 * 3600 }),
        WOOD,
        second.world,
        10 * 3600,
        4,
        claimed,
      )
      expect(stolen.harvest.target).toEqual(NEXT)
      expect(stolen.harvest.taken).toBeCloseTo(3)
      expect(stolen.world.tiles.get(AT)?.element).toBe('dense-forest')
    }
  })

  it('采集边界：木石采空判定与同一时刻重复结算幂等（暂停不刷快照）', () => {
    expect(isHarvestExhausted(WOOD, harvestOf({ target: null }))).toBe(true)
    expect(isHarvestExhausted(STONE, harvestOf({ target: null }))).toBe(true)
    expect(isHarvestExhausted(WOOD, harvestOf({ target: AT, targetAmount: 10 }))).toBe(false)
    // 冬天湖面冻住时渔场也没有目标，但只是停捞，不算采空
    expect(isHarvestExhausted(FISH, harvestOf({ target: null }))).toBe(false)
    const world = worldOf(forestMap([AT]), propsOf([{ coord: AT, wood: 10 }]))
    const first = gatherResource(harvestOf({ lastAt: 8 * 3600 }), WOOD, world, 9 * 3600, 4)
    const again = gatherResource(first.harvest, WOOD, first.world, 9 * 3600, 4)
    expect(again.harvest).toBe(first.harvest)
    expect(again.world).toBe(first.world)
  })

})

describe('采石场采集', () => {
  it('速率是伐木场的一半：白天每 2 小时 1 点，夜里每 4 小时 1 点', () => {
    expect(gatherRateAt(STONE, 7.9)).toBeCloseTo(1 / 14400)
    expect(gatherRateAt(STONE, 8)).toBeCloseTo(1 / 7200)
    expect(gatherRateAt(STONE, 17.9)).toBeCloseTo(1 / 7200)
    expect(gatherRateAt(STONE, 18)).toBeCloseTo(1 / 14400)
    expect(gatherPointsBetween(STONE, 8 * 3600, 10 * 3600)).toBeCloseTo(1)
    expect(gatherPointsBetween(STONE, 18 * 3600, 22 * 3600)).toBeCloseTo(1)
  })

  it('只挑石头格，一格石头量是这一格所有石头相加；采完石头与元素一起消失', () => {
    const tiles = stoneMap([AT, NEXT])
    const props = stonesOf([
      { coord: AT, stone: 1 },
      { coord: AT, stone: 2 },
      { coord: NEXT, stone: 8 },
    ])
    expect(nextGatherTile({ col: 0, row: 0 }, STONE, worldOf(tiles, props), 4)).toEqual(AT)
    // 林地不算采石场的料
    expect(nextGatherTile({ col: 0, row: 0 }, STONE, worldOf(forestMap([AT])), 4)).toBeNull()

    const step = gatherResource(
      harvestOf({ lastAt: 8 * 3600 }),
      STONE,
      worldOf(tiles, props),
      8 * 3600 + 6 * 3600,
      4,
    )
    // 3 点正好采完：换下一格，这一格的元素与石头都没了
    expect(step.harvest.stored).toBeCloseTo(3)
    expect(step.harvest.target).toEqual(NEXT)
    expect(step.harvest.targetAmount).toBe(8)
    expect(step.world.tiles.get(AT)?.element).toBeUndefined()
    expect(step.world.props.rocks.some((rock) => sameCoord(rock, AT))).toBe(false)
    expect(step.world.props.rocks.some((rock) => sameCoord(rock, NEXT))).toBe(true)
  })
})

describe('采矿场采集', () => {
  it('同采石场速率：白天每 2 小时 1 点、夜里每 4 小时 1 点；只挑铁矿格，采完元素与矿点一起消失', () => {
    expect(gatherRateAt(IRON, 7.9)).toBeCloseTo(1 / 14400)
    expect(gatherRateAt(IRON, 8)).toBeCloseTo(1 / 7200)
    expect(gatherRateAt(IRON, 17.9)).toBeCloseTo(1 / 7200)
    expect(gatherRateAt(IRON, 18)).toBeCloseTo(1 / 14400)
    expect(gatherPointsBetween(IRON, 8 * 3600, 10 * 3600)).toBeCloseTo(1)
    expect(gatherPointsBetween(IRON, 18 * 3600, 22 * 3600)).toBeCloseTo(1)

    const tiles = ironMap([AT, NEXT])
    const props = depositsOf([
      { coord: AT, amount: 2 },
      { coord: NEXT, amount: 8 },
    ])
    expect(nextGatherTile({ col: 0, row: 0 }, IRON, worldOf(tiles, props), 4)).toEqual(AT)
    // 石头格不算采矿场的料
    expect(nextGatherTile({ col: 0, row: 0 }, IRON, worldOf(stoneMap([AT]), props), 4)).toBeNull()

    const step = gatherResource(
      harvestOf({ lastAt: 8 * 3600 }),
      IRON,
      worldOf(tiles, props),
      8 * 3600 + 4 * 3600,
      4,
    )
    // 白天 4 小时采 2 点正好采完：换下一格，这一格的元素与矿点都没了
    expect(step.harvest.stored).toBeCloseTo(2)
    expect(step.harvest.target).toEqual(NEXT)
    expect(step.harvest.targetAmount).toBe(8)
    expect(step.world.tiles.get(AT)?.element).toBeUndefined()
    expect(tileDepositOf(step.world.props, AT)).toBeUndefined()
    expect(tileDepositOf(step.world.props, NEXT)).toBeDefined()
  })
})

describe('采土场采集', () => {
  it('同伐木场速率：白天每小时 1 点、夜里每 2 小时 1 点；只挑黏土格，采完元素与矿点一起消失', () => {
    expect(gatherRateAt(CLAY, 7.9)).toBeCloseTo(1 / 7200)
    expect(gatherRateAt(CLAY, 8)).toBeCloseTo(1 / 3600)
    expect(gatherRateAt(CLAY, 17.9)).toBeCloseTo(1 / 3600)
    expect(gatherRateAt(CLAY, 18)).toBeCloseTo(1 / 7200)
    expect(gatherPointsBetween(CLAY, 8 * 3600, 12 * 3600)).toBeCloseTo(4)
    expect(gatherPointsBetween(CLAY, 0, 24 * 3600)).toBeCloseTo(17)

    const tiles = clayMap([AT, NEXT])
    const props = depositsOf([
      { coord: AT, amount: 2, kind: 'clay' },
      { coord: NEXT, amount: 8, kind: 'clay' },
    ])
    expect(nextGatherTile({ col: 0, row: 0 }, CLAY, worldOf(tiles, props), 4)).toEqual(AT)
    // 石头格不算采土场的料
    expect(nextGatherTile({ col: 0, row: 0 }, CLAY, worldOf(stoneMap([AT]), props), 4)).toBeNull()

    const step = gatherResource(
      harvestOf({ lastAt: 8 * 3600 }),
      CLAY,
      worldOf(tiles, props),
      8 * 3600 + 2 * 3600,
      4,
    )
    // 白天 2 小时采 2 点正好采完：换下一格，这一格的元素与矿点都没了
    expect(step.harvest.stored).toBeCloseTo(2)
    expect(step.harvest.target).toEqual(NEXT)
    expect(step.harvest.targetAmount).toBe(8)
    expect(step.world.tiles.get(AT)?.element).toBeUndefined()
    expect(tileDepositOf(step.world.props, AT)).toBeUndefined()
    expect(tileDepositOf(step.world.props, NEXT)).toBeDefined()
  })
})

describe('采石坑产石', () => {
  const camp: TileCoord = { col: 0, row: 0 }
  const ROCKY: TileInfo = { inside: true, terrain: 'rocky', element: 'many-stones' }
  const ROCKY_OUT: TileInfo = { inside: true, terrain: 'rocky' }
  const GRAVEL: TileInfo = { inside: true, terrain: 'gravel', element: 'few-stones' }

  /** 混着地形的小图：`cells` 里登记的格覆盖默认平地 */
  function tilesOf(cells: Record<string, TileInfo>): TileMap {
    const get = (coord: TileCoord): TileInfo | undefined =>
      Math.abs(coord.col) > 20 || Math.abs(coord.row) > 20
        ? undefined
        : (cells[tileKey(coord)] ?? FLAT)
    const map: TileMap = { get, withElement: () => map, withoutElement: () => map }
    return map
  }

  it('按石头地形格数挖石：每格 1/15 采石场、平地 / 林子 / 范围外不算；满仓封顶，产速折每小时', () => {
    const tiles = tilesOf({
      '1,0': ROCKY,
      '-1,0': ROCKY_OUT,
      '0,1': GRAVEL,
      '0,-1': FOREST,
      '2,0': FLAT,
      '6,0': ROCKY,
    })
    expect(stonePitTiles(tiles, camp, 4)).toBe(3)
    const from = 4 * 3600
    const to = from + 5 * DAY_GAME_SECONDS
    // 同窗口里一座采石场的产量当基准：每格 = 它的 1/15，格数翻倍产量翻倍
    const quarry = gatherPointsBetween(STONE, from, to, 1)
    expect(stonePitGain(tiles, camp, 4, from, to, 0)).toBeCloseTo((3 / 15) * quarry)
    const more = tilesOf({
      '1,0': ROCKY,
      '-1,0': ROCKY_OUT,
      '0,1': GRAVEL,
      '0,-1': ROCKY,
      '2,0': GRAVEL,
      '-2,0': ROCKY,
    })
    expect(stonePitGain(more, camp, 4, from, to, 0)).toBeCloseTo(2 * (3 / 15) * quarry)

    const two = tilesOf({ '1,0': ROCKY, '-1,0': GRAVEL })
    expect(stonePitGain(two, camp, 4, 0, 100 * DAY_GAME_SECONDS, GATHER_CAPACITY - 1)).toBeCloseTo(1)
    expect(stonePitGain(two, camp, 4, 0, 100 * DAY_GAME_SECONDS, GATHER_CAPACITY)).toBe(0)
    expect(stonePitPerHour(two, camp, 4)).toBeCloseTo((2 / 15) * (3600 / STONE.workSeconds))
  })
})

describe('渔场捕捞', () => {
  it('渔场捕捞：按工作时段出鱼、选最稠水格（含自身、并列按距离），冬季冻住春季重挑', () => {
    {
      expect(gatherRateAt(FISH, 7.9)).toBeCloseTo(1 / 7200)
      expect(gatherRateAt(FISH, 8)).toBeCloseTo(1 / 3600)
      expect(gatherRateAt(FISH, 17.9)).toBeCloseTo(1 / 3600)
      expect(gatherRateAt(FISH, 18)).toBeCloseTo(1 / 7200)
      expect(gatherPointsBetween(FISH, 8 * 3600, 12 * 3600)).toBeCloseTo(4)
      // 一整天：白天 10×1 + 夜里 14×0.5 = 17 点
      expect(gatherPointsBetween(FISH, 0, 24 * 3600)).toBeCloseTo(17)
    }
    {
      const tiles = lakeMap([
        { col: 0, row: 0 },
        { col: 1, row: 0 },
        { col: 0, row: 1 },
      ])
      const world = worldOf(
        tiles,
        EMPTY_PROPS,
        fishOf([
          { coord: { col: 0, row: 0 }, current: 12 },
          { coord: { col: 1, row: 0 }, current: 80 },
          { coord: { col: 0, row: 1 }, current: 12 },
        ]),
      )
      // 自己那一格也在候选里（不像木石那样只看周围）
      expect(nextGatherTile({ col: 0, row: 0 }, FISH, world, 1)).toEqual({ col: 1, row: 0 })

      // 鱼一样多时按距离、再按 row / col
      const even = worldOf(
        tiles,
        EMPTY_PROPS,
        fishOf([
          { coord: { col: 0, row: 0 }, current: 5 },
          { coord: { col: 1, row: 0 }, current: 5 },
        ]),
      )
      expect(nextGatherTile({ col: 0, row: 0 }, FISH, even, 1)).toEqual({ col: 0, row: 0 })
      // 陆地格不是渔场的料
      expect(nextGatherTile({ col: 0, row: 0 }, FISH, worldOf(forestMap([AT])), 1)).toBeNull()
    }
    {
      const season = DAYS_PER_SEASON * DAY_GAME_SECONDS
      const winter = 3 * season
      const spring = 4 * season
      const tiles = lakeMap([
        { col: 0, row: 0 },
        { col: 1, row: 0 },
      ])
      const fish = fishOf([
        { coord: { col: 0, row: 0 }, current: 20 },
        { coord: { col: 1, row: 0 }, current: 10 },
      ])
      const frozen = worldOf(tiles, EMPTY_PROPS, fish, true)
      const winterStep = gatherResource(
        harvestOf({
          target: { col: 1, row: 0 },
          targetAmount: 10,
          taken: 2,
          stored: 5,
          lastAt: winter,
        }),
        FISH,
        frozen,
        winter + 8 * 3600,
        1,
      )
      expect(winterStep.harvest.stored).toBe(5)
      expect(winterStep.harvest.target).toBeNull()
      expect(winterStep.harvest.taken).toBe(0)
      expect(winterStep.world).toBe(frozen)

      // 冬天整段过去不涨；春天一解冻就重新有目标，夜里两小时涨 1 点
      const springWorld = worldOf(tiles, EMPTY_PROPS, fish)
      const thawed = gatherResource(winterStep.harvest, FISH, springWorld, spring, 1)
      expect(thawed.harvest.target).not.toBeNull()
      expect(thawed.harvest.stored).toBe(5)
      const later = gatherResource(thawed.harvest, FISH, springWorld, spring + 2 * 3600, 1)
      expect(later.harvest.stored).toBeCloseTo(6)

      // 冻住只停渔场：伐木场照常出木头
      const woodWorld = worldOf(
        forestMap([{ col: 1, row: 0 }]),
        propsOf([{ coord: { col: 1, row: 0 }, wood: 10 }]),
        new Map(),
        true,
      )
      const woodStep = gatherResource(
        harvestOf({ lastAt: winter + 8 * 3600 }),
        WOOD,
        woodWorld,
        winter + 9 * 3600,
        4,
      )
      expect(woodStep.harvest.stored).toBeCloseTo(3)

      // 跨冬结算只算解冻后的时间：冬天那几段不补成产量
      expect(gatherPointsBetween(FISH, winter + 8 * 3600, winter + 20 * 3600)).toBe(0)
      expect(gatherPointsBetween(FISH, winter - 3600, winter + 3600)).toBeCloseTo(0.5)
      expect(gatherPointsBetween(FISH, spring - 3600, spring + 3600)).toBeCloseTo(0.5)
      // 伐木场不受影响
      expect(gatherPointsBetween(WOOD, winter + 8 * 3600, winter + 9 * 3600)).toBeCloseTo(3)

      {
        const tiles = lakeMap([
          { col: 0, row: 0 },
          { col: 1, row: 0 },
        ])
        // 先挑鱼最多的那一格（自己脚下 2 条），白天两小时绰绰有余
        const fish = fishOf([
          { coord: { col: 0, row: 0 }, current: 2 },
          { coord: { col: 1, row: 0 }, current: 1 },
        ])
        const now = 10 * 3600
        const step = gatherResource(
          harvestOf({ lastAt: 8 * 3600 }),
          FISH,
          worldOf(tiles, EMPTY_PROPS, fish),
          now,
          1,
        )
        expect(step.harvest.stored).toBeCloseTo(2)
        // 换到还剩 1 条的那一格
        expect(step.harvest.target).toEqual({ col: 1, row: 0 })
        expect(step.harvest.targetAmount).toBe(1)
        expect(step.world.fish.get(tileKey({ col: 0, row: 0 }))).toEqual({
          cap: 200,
          current: 0,
          since: now,
        })
        // 别的湖不动
        expect(step.world.fish.get(tileKey({ col: 1, row: 0 }))?.current).toBe(1)
        // 湖本身还在（地形不变）
        expect(step.world.tiles.get({ col: 0, row: 0 })?.terrain).toBe('lake')

        // 恢复成最多以后，重新被选中
        const restocked: TileCoord = { col: 0, row: 0 }
        const restockWorld = worldOf(
          lakeMap([restocked, { col: 1, row: 0 }]),
          EMPTY_PROPS,
          fishOf([
            { coord: restocked, current: 30 },
            { coord: { col: 1, row: 0 }, current: 4 },
          ]),
        )
        expect(nextGatherTile({ col: 0, row: 0 }, FISH, restockWorld, 1)).toEqual(restocked)
      }
    }
  })

})
