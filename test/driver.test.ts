import { describe, expect, it } from 'vitest'
import {
  DAY_GAME_SECONDS,
  DEFAULT_STOCK,
  GATHER_RANGE_TILES,
  GAME_SECONDS_PER_REAL_SECOND,
  SNOW_MAX,
  VILLAGER_CARRY_POINTS,
  VILLAGER_FUEL_WOOD,
  VILLAGER_MEAL_FISH,
  WINTER_FUEL_MULTIPLIER,
} from '@src/game/core/balance'
import { decodeLocalKey, sameCoord } from '@src/game/core/hex/coords'
import { linkKey } from '@src/game/core/hex/roads'
import { MAX_FRAME, inTier, ringCells } from '@src/game/core/hex/expand'
import { buildGrandLand } from '@src/game/core/hex/grandLand'
import { kindsTable, resourceStockOf } from '@src/game/core/resources'
import { createLiteDriver, type LiteEvent } from '@src/game/driver'

/** 某一环里第一个在岛上的格 */
function landCellOf(tier: number, seed: number) {
  const land = buildGrandLand({ seed })
  for (const key of ringCells(tier)) {
    const coord = decodeLocalKey(MAX_FRAME, key)
    if (land.grid.inside.has(key)) return coord
  }
  throw new Error(`ring ${tier} has no land cell`)
}

/** 一游戏小时折多少现实秒（1×） */
const REAL_SECONDS_PER_GAME_HOUR = 3600 / GAME_SECONDS_PER_REAL_SECOND

function driverOf() {
  const events: LiteEvent[] = []
  const driver = createLiteDriver({ seed: 7, onEvent: (event) => events.push(event) })
  return { driver, events }
}

describe('lite 驱动', () => {
  it('倍率推进游戏秒：暂停不动，1× / 2× 按倍数走', () => {
    const { driver } = driverOf()
    const start = driver.view().seconds

    driver.setSpeed(0)
    driver.step(10)
    expect(driver.view().seconds).toBe(start)

    driver.setSpeed(1)
    driver.step(2)
    expect(driver.view().seconds).toBe(start + 2 * GAME_SECONDS_PER_REAL_SECOND)

    driver.togglePause()
    driver.step(2)
    expect(driver.view().seconds).toBe(start + 2 * GAME_SECONDS_PER_REAL_SECOND)
    driver.togglePause()
    driver.step(1)
    expect(driver.view().seconds).toBe(start + 3 * GAME_SECONDS_PER_REAL_SECOND)
  })

  it('暂停再继续回到暂停前的倍率：2× 暂停后恢复还是 2×', () => {
    const { driver } = driverOf()
    driver.setSpeed(2)
    driver.togglePause()
    driver.togglePause()
    const from = driver.view().seconds
    driver.step(1)
    expect(driver.view().seconds - from).toBe(2 * GAME_SECONDS_PER_REAL_SECOND)
  })

  it('读数没变不发 state-changed：分针没动的小步推进不长事件表', () => {
    const { driver, events } = driverOf()
    driver.step(3)
    const settled = [...events]
    driver.step(0.01)
    expect(events).toEqual(settled)
  })

  it('跳季落到那一季的 D1 8:00，季节跟着日历走', () => {
    const { driver } = driverOf()
    driver.setSeason('winter')
    const view = driver.view()
    expect({ season: view.calendar.season, day: view.calendar.day, hour: view.clock.hours }).toEqual({
      season: 'winter',
      day: 1,
      hour: 8,
    })
    // 一个冬天走完翻到第二年春天
    driver.setSpeed(1)
    driver.step((5 * DAY_GAME_SECONDS - (view.seconds % DAY_GAME_SECONDS)) / GAME_SECONDS_PER_REAL_SECOND)
    expect(driver.view().calendar).toEqual({ season: 'spring', day: 1, year: 2 })
  })

  it('雪量按游戏整点步进：下雪积到封顶，雪停就化', () => {
    const { driver } = driverOf()
    expect(driver.view().snow.level).toBe(0)

    driver.setWeather('snow')
    driver.step(REAL_SECONDS_PER_GAME_HOUR * 5)
    expect(driver.view().snow.level).toBeCloseTo(0.05, 5)

    // 积雪封顶：再多也停在 SNOW_MAX
    driver.step(REAL_SECONDS_PER_GAME_HOUR * 100)
    expect(driver.view().snow.level).toBe(SNOW_MAX)

    driver.setWeather('sunny')
    driver.step(REAL_SECONDS_PER_GAME_HOUR * 2)
    expect(driver.view().snow.level).toBeCloseTo(SNOW_MAX - 0.06, 5)
    // 雪不会越过零点变成负数
    driver.step(REAL_SECONDS_PER_GAME_HOUR * 100)
    expect(driver.view().snow.level).toBe(0)
  })

  it('点选格：换格选中并读到资源，同一格再点收起；雾里的格点不中', () => {
    const { driver, events } = driverOf()
    const land = driver.view()
    expect(land.tile).toBeNull()

    // 起始窗是 48×60 里居中的 24×30：col 12~35、row 15~44
    const coord = { col: 20, row: 20 }
    driver.select(coord)
    const picked = driver.view().tile
    expect(picked?.coord).toEqual(coord)
    expect(picked?.resources).toBeDefined()
    expect(events.at(-1)).toEqual({ type: 'state-changed' })

    driver.select(coord)
    expect(driver.view().tile).toBeNull()

    driver.select(coord)
    driver.select({ col: 21, row: 20 })
    expect(driver.view().tile?.coord).toEqual({ col: 21, row: 20 })

    // 窗口外的格在雾里：点不中
    driver.select({ col: 5, row: 5 })
    expect(driver.view().tile).toBeNull()
  })

  it('扩大：档位逐级到最大封顶，扩大后雾里的格变得可点', () => {
    const { driver } = driverOf()
    expect(driver.view().tier).toBe(0)

    // 第二环的陆地格：起始档在雾里点不中，扩大后点得中
    const ring1 = landCellOf(1, 7)
    driver.select(ring1)
    expect(driver.view().tile).toBeNull()
    driver.expand()
    expect(driver.view().tier).toBe(1)
    driver.select(ring1)
    expect(driver.view().tile?.coord).toEqual(ring1)

    // 第三环的陆地格：扩到最大点得中，再扩大维持在最大档
    const ring2 = landCellOf(2, 7)
    driver.expand()
    driver.expand()
    driver.expand()
    expect(driver.view().tier).toBe(2)
    driver.select(ring2)
    expect(driver.view().tile?.coord).toEqual(ring2)
  })

  it('开局就在 8:00 的春季 D1', () => {
    const { driver } = driverOf()
    const view = driver.view()
    expect({
      season: view.calendar.season,
      day: view.calendar.day,
      hour: view.clock.hours,
    }).toEqual({ season: 'spring', day: 1, hour: 8 })
  })

  it('库存是世界状态：开局等于开局值、stock 选项覆盖；推进、切季、切天气都不改它', () => {
    const { driver } = driverOf()
    const stocked = createLiteDriver({ seed: 7, stock: resourceStockOf('300') })
    const start = driver.view().stock
    driver.setSpeed(2)
    driver.step(5)
    driver.setSeason('winter')
    driver.setWeather('rain')
    expect({
      start,
      override: stocked.view().stock,
      steady: driver.view().stock === start,
    }).toEqual({
      start: DEFAULT_STOCK,
      override: kindsTable(() => 300),
      steady: true,
    })
  })

  it('两层口径：选中带树的格，地上读数有木头、镇上库存木头不动', () => {
    const { driver } = driverOf()
    const land = buildGrandLand({ seed: 7 })
    const tree = land.props.trees.find((each) => inTier(0, each.col, each.row))!
    driver.select({ col: tree.col, row: tree.row })
    const view = driver.view()
    expect({
      ground: (view.tile?.resources.wood ?? 0) > 0,
      stockWood: view.stock.wood,
    }).toEqual({ ground: true, stockWood: DEFAULT_STOCK.wood })
  })

  it('派工分块入库：砍倒先记随身，装满搬回家放下库存才涨', () => {
    const { driver } = driverOf()
    expect(driver.assignWork(0, 'wood')).toBe(true)
    expect({
      resource: driver.view().villagers[0]!.resource,
      hasTarget: driver.view().villagers[0]!.target !== null,
    }).toEqual({ resource: 'wood', hasTarget: true })
    const before = driver.view().stock.wood
    // 1 游戏小时：出工 + 开砍，最多攒一角随身 —— 一箱都没搬回，库存不动
    driver.step(REAL_SECONDS_PER_GAME_HOUR)
    expect(driver.view().stock.wood).toBe(before)
    // 再 8 游戏小时：至少搬完一箱，按箱 / 按趟涨（精确的箱规在 work.test 钉）
    driver.step(8 * REAL_SECONDS_PER_GAME_HOUR)
    expect(driver.view().stock.wood - before).toBeGreaterThanOrEqual(VILLAGER_CARRY_POINTS)
  })

  it('夜里不产：下班带货回家放下，之后到天亮库存不动', () => {
    const { driver } = driverOf()
    expect(driver.assignWork(0, 'stone')).toBe(true)
    // 8:00→23:00：白天干活搬几趟，19:00 那趟把手头的货也放回家（石场绕路远，给足落点）
    driver.step(15 * REAL_SECONDS_PER_GAME_HOUR)
    const afterWork = driver.view().stock.stone
    expect(afterWork).toBeGreaterThan(0)
    // 21:00→次日 6:00：夜里一动不动
    driver.step(9 * REAL_SECONDS_PER_GAME_HOUR)
    expect(driver.view().stock.stone).toBe(afterWork)
    // 7:00 后又出门干活：石场离营地 4~7 格、一箱要砍 18000 秒，给足上午到傍晚才搬得回
    driver.step(12 * REAL_SECONDS_PER_GAME_HOUR)
    expect(driver.view().stock.stone).toBeGreaterThan(afterWork)
  })

  it('暂停不入账；召回放人后不再产、任务的进度留着', () => {
    const { driver } = driverOf()
    expect(driver.assignWork(0, 'wood')).toBe(true)
    driver.setSpeed(0)
    const before = driver.view().stock.wood
    driver.step(10)
    expect(driver.view().stock.wood).toBe(before)
    driver.setSpeed(1)
    driver.recall(driver.view().villagers[0]!.id)
    expect(driver.view().villagers[0]!.target).toBeNull()
    driver.step(2 * REAL_SECONDS_PER_GAME_HOUR)
    expect(driver.view().stock.wood).toBe(before)
  })

  it('点在干活的格 = 召回：人放掉、卡照常弹、再派落回同一格接着采', () => {
    const { driver } = driverOf()
    expect(driver.assignWork(0, 'wood')).toBe(true)
    const target = driver.view().villagers[0]!.target!
    driver.step(REAL_SECONDS_PER_GAME_HOUR)
    driver.select(target)
    const recalled = driver.view()
    expect({
      worker: recalled.villagers[0]!.target,
      card: recalled.tile?.coord,
      onTile: recalled.tile?.work?.worker,
    }).toEqual({ worker: null, card: target, onTile: null })
    // 进度留格：卡开着再派同一工种，落回同一格，卡上工人读数跟着走
    expect(driver.assignWork(0, 'wood')).toBe(true)
    expect({
      target: driver.view().villagers[0]!.target,
      worker: driver.view().tile?.work?.worker?.name,
    }).toEqual({ target, worker: expect.any(String) })
  })

  it('06:00 结账扣粮柴：按人头扣，断了记到人（fed 跟着掉）', () => {
    const driver = createLiteDriver({ seed: 7, stock: { ...DEFAULT_STOCK, fish: 40, wood: 1000 } })
    // D1 8:00 → D2 6:00：一天的粮柴（4 人 = 32 鱼 16 木）
    driver.step(REAL_SECONDS_PER_GAME_HOUR * 22)
    expect({
      fish: driver.view().stock.fish,
      wood: driver.view().stock.wood,
      fed: driver.view().villagers.map((villager) => villager.fed),
    }).toEqual({
      fish: 40 - 4 * VILLAGER_MEAL_FISH,
      wood: 1000 - 4 * VILLAGER_FUEL_WOOD,
      fed: [1, 1, 1, 1],
    })
    // D3 6:00：只剩 8 条鱼 —— 排头的吃饱，其余挨饿；柴还够人人烤火
    driver.step(REAL_SECONDS_PER_GAME_HOUR * 24)
    const view = driver.view()
    expect({
      fish: view.stock.fish,
      fed: view.villagers.filter((villager) => villager.fed === 1).length,
      hungry: view.villagers.filter((villager) => villager.fed === 0).length,
      warm: view.villagers.map((villager) => villager.warm),
    }).toEqual({ fish: 0, fed: 1, hungry: 3, warm: [1, 1, 1, 1] })
  })

  it('跨天补结算与冬天柴翻倍：一段里跨几个早上补几次账', () => {
    const driver = createLiteDriver({ seed: 7, stock: { ...DEFAULT_STOCK, fish: 1000, wood: 1000 } })
    // D1 8:00 → D4 8:00：跨 D2 / D3 / D4 三个早上
    driver.step((3 * DAY_GAME_SECONDS) / GAME_SECONDS_PER_REAL_SECOND)
    expect({
      fish: driver.view().stock.fish,
      wood: driver.view().stock.wood,
    }).toEqual({
      fish: 1000 - 3 * 4 * VILLAGER_MEAL_FISH,
      wood: 1000 - 3 * 4 * VILLAGER_FUEL_WOOD,
    })
    // 冬天 D1 8:00 → D2 6:00：一结账柴翻倍（跳季不补旧账）
    driver.setSeason('winter')
    driver.step(REAL_SECONDS_PER_GAME_HOUR * 22)
    expect({
      fish: driver.view().stock.fish,
      wood: driver.view().stock.wood,
    }).toEqual({
      fish: 1000 - 3 * 4 * VILLAGER_MEAL_FISH - 4 * VILLAGER_MEAL_FISH,
      wood: 1000 - 3 * 4 * VILLAGER_FUEL_WOOD - 4 * VILLAGER_FUEL_WOOD * WINTER_FUEL_MULTIPLIER,
    })
  })

  it('点格建造：扣料开工、进度推满成形，居所成形当天新人入住补满床位', () => {
    const driver = createLiteDriver({ seed: 7, stock: resourceStockOf('400') })
    // 起始窗里找一格空地：点到能盖为止
    let spot: { col: number; row: number } | null = null
    for (let row = 0; row < 30 && spot === null; row++) {
      for (let col = 0; col < 24; col++) {
        driver.select({ col, row })
        if (driver.view().tile?.buildable) {
          spot = { col, row }
          break
        }
      }
    }
    expect(spot).not.toBeNull()
    expect(driver.build(spot!, 'home')).toBe(true)
    // 一格一座：同一格再盖拒绝
    expect(driver.build(spot!, 'home')).toBe(false)
    expect({
      villagers: driver.view().villagers.length,
      housing: driver.view().housing,
    }).toEqual({ villagers: 4, housing: 4 })
    // 工期 30 游戏分钟：推满成形，新人入住补满床位
    driver.step(1.5 * REAL_SECONDS_PER_GAME_HOUR)
    expect({
      villagers: driver.view().villagers.length,
      housing: driver.view().housing,
    }).toEqual({ villagers: 8, housing: 8 })
    // 还选着那格：卡上读到成形
    expect(driver.view().tile?.building).toMatchObject({ kind: 'home', done: true })
  })

  it('选中锚点露范围读数：营地三种都算、工位只算自己那一种，在建不算', () => {
    const driver = createLiteDriver({ seed: 7, stock: resourceStockOf('400') })
    driver.select(buildGrandLand({ seed: 7 }).camp)
    expect(driver.view().tile?.range).toEqual({
      kinds: ['wood', 'stone', 'fish'],
      tiles: GATHER_RANGE_TILES,
    })
    // 空地盖伐木场：在建没范围，成形只算木
    let spot: { col: number; row: number } | null = null
    for (let row = 0; row < 30 && spot === null; row++) {
      for (let col = 0; col < 24; col++) {
        driver.select({ col, row })
        if (driver.view().tile?.buildable) {
          spot = { col, row }
          break
        }
      }
    }
    expect(spot).not.toBeNull()
    expect(driver.build(spot!, 'wood-camp')).toBe(true)
    expect(driver.view().tile?.range).toBeUndefined()
    driver.step(1.5 * REAL_SECONDS_PER_GAME_HOUR)
    expect(driver.view().tile?.range).toEqual({ kinds: ['wood'], tiles: GATHER_RANGE_TILES })
  })

  it('目标齐了升营亮：点击开窗一圈、进 II 纪，再点不成', () => {
    const driver = createLiteDriver({
      seed: 7,
      stock: { ...DEFAULT_STOCK, wood: 200, stone: 120 },
    })
    expect(driver.view().canPromote).toBe(false)
    expect(driver.assignWork(0, 'wood')).toBe(true)
    expect(driver.assignWork(1, 'stone')).toBe(true)
    expect({
      goals: driver.view().goals,
      canPromote: driver.view().canPromote,
    }).toEqual({
      goals: { wood: true, stone: true, needs: true, crew: true },
      canPromote: true,
    })
    expect({
      era: driver.view().era,
      tier: driver.view().tier,
    }).toEqual({ era: 1, tier: 0 })
    expect(driver.promote()).toBe(true)
    expect({
      era: driver.view().era,
      tier: driver.view().tier,
      again: driver.promote(),
    }).toEqual({ era: 2, tier: 1, again: false })
  })

  it('新建筑落位铺路：接上路网、一路通到营地；再盖一座只加边不删旧路', () => {
    const driver = createLiteDriver({ seed: 7, stock: resourceStockOf('400') })
    expect(driver.view().roads).toEqual([])
    // 起始窗里一头一远端各找一格空地（贴在一起会正好盖在前一段路上）
    let near: { col: number; row: number } | null = null
    let far: { col: number; row: number } | null = null
    for (let row = 0; row < 30; row++) {
      for (let col = 0; col < 24; col++) {
        driver.select({ col, row })
        if (!driver.view().tile?.buildable) continue
        if (near === null) near = { col, row }
        far = { col, row }
      }
    }
    expect(near).not.toBeNull()
    expect(far).not.toBeNull()
    const camp = buildGrandLand({ seed: 7 }).camp
    expect(driver.build(near!, 'home')).toBe(true)
    const first = driver.view().roads
    // 第一座接营地：路段里有踩在营地那格上的
    expect(first.length).toBeGreaterThan(0)
    expect(first.some((link) => sameCoord(link.from, camp) || sameCoord(link.to, camp))).toBe(true)
    // 第二座：旧路段一段不删，新路段接着铺
    expect(driver.build(far!, 'warehouse')).toBe(true)
    const second = driver.view().roads
    expect(second.length).toBeGreaterThan(first.length)
    for (const link of first) {
      expect(second.some((kept) => linkKey(kept) === linkKey(link))).toBe(true)
    }
  })
})
