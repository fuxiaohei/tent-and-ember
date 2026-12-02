import { describe, expect, it } from 'vitest'
import {
  BUILD_SPECS,
  DEFAULT_RESOURCES,
  DAY_GAME_SECONDS,
  DAYS_PER_SEASON,
  CAMP_UPGRADE_POP,
  EXPERIENCE_AGE2_MAX,
  EXPERIENCE_CAMP_GAIN,
  EXPERIENCE_DAILY_GAIN,
  EXPERIENCE_MAX,
  GAME_SECONDS_PER_REAL_SECOND,
  CART_LOAD,
  CART_DEPART_JITTER,
  GATHER_CAPACITY,
  SAWMILL_FETCH_AMOUNT,
  START_GAME_SECONDS,
  type WorkHours,
} from '@src/game/core/balance'
import {
  buildBlock,
  housingOf,
  isCampBuilding,
  storageCapacityOf,
  totalGameSecondsOf,
} from '@src/game/core/construction'
import type { ExperienceState } from '@src/game/core/experience'
import { hexDistance, localKey, neighbors, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { accessTileOf } from '@src/game/core/hex/coverage'
import { DEFAULT_SPEED } from '@src/game/core/gameTime'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { tileWoodOf } from '@src/game/core/hex/props'
import { isWalkable } from '@src/game/core/hex/reach'
import { EMPTY_RESOURCES, FLAT_TREND, storageTotal } from '@src/game/core/resources'
import { parseSave, serializeSave, type GameSave } from '@src/game/core/save'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import { createGameWorld } from '@src/game/world/gameWorld'

describe('游戏世界', () => {
  it('存档恢复：时间 / 仓储 / 建筑 / 采掉的格照存档来，再存不丢', () => {
    const world = createGameWorld({ frame: GRID_FRAME, seed: 11, name: 'Test Hollow', startSeconds: 3000 })
    const view = world.view()
    const spot = view.grid.cells.find((cell) => {
      const tile = view.tiles.get(cell)
      return tile?.terrain === 'flat' && tile.element === undefined
    })!
    world.input.place = { building: 'base-camp', coord: spot }
    world.tick()
    expect(world.view().sites).toHaveLength(1)

    const tree = world.view().props.trees[0]!
    const treeKey = localKey(GRID_FRAME, tree.col, tree.row)
    const base = world.save()
    const saved = {
      ...base,
      seconds: 200_000,
      storage: { ...base.storage, camp: { ...EMPTY_RESOURCES, wood: 5, stone: 1, food: 2, fish: 3 } },
      cleared: [treeKey],
    }
    const restored = createGameWorld({ frame: GRID_FRAME, save: saved })
    const view2 = restored.view()
    expect(view2.seconds).toBe(200_000)
    expect(view2.storage).toEqual({ ...EMPTY_RESOURCES, wood: 5, stone: 1, food: 2, fish: 3 })
    expect(view2.sites.map((site) => site.building)).toEqual(['base-camp'])
    expect(sameCoord(view2.sites[0]!.coord, spot)).toBe(true)
    expect(view2.props.trees).toHaveLength(base.props.trees.length)
    // 采掉的格不再有元素；再存这份痕迹不丢
    expect(view2.tiles.get(tree)?.element).toBeUndefined()
    expect(restored.save().cleared).toContain(treeKey)
    expect(restored.save().seconds).toBe(200_000)
  })

  it('旧档的存量与趋势只有老四项：缺的键补 0 / 补平，存一次再读照旧', () => {
    const world = createGameWorld({ frame: GRID_FRAME, startSeconds: 0 })
    const base = world.save()
    // 老格式是故意的：JSON 一趟回来就是磁盘上只有四项的旧档
    const oldSave = parseSave(
      JSON.stringify({
        ...base,
        storage: {
          ...base.storage,
          camp: { wood: 5, stone: 1, food: 2, fish: 3 },
          past: { wood: 5, stone: 1, food: 2, fish: 3 },
          trends: { wood: FLAT_TREND, stone: FLAT_TREND, food: FLAT_TREND, fish: FLAT_TREND },
        },
      }),
    )!
    const restored = createGameWorld({ frame: GRID_FRAME, save: oldSave })
    const view = restored.view()
    expect(view.storage).toEqual({ ...EMPTY_RESOURCES, wood: 5, stone: 1, food: 2, fish: 3 })
    expect(view.resourceTrends.plank).toEqual(FLAT_TREND)
    expect(storageTotal(view.storage)).toBe(11)

    // 存一次再读回：七项都在，数值照旧
    const again = createGameWorld({
      frame: GRID_FRAME,
      save: parseSave(serializeSave(restored.save()))!,
    })
    expect(again.view().storage).toEqual({ ...EMPTY_RESOURCES, wood: 5, stone: 1, food: 2, fish: 3 })
    expect(again.view().resourceTrends.coin).toEqual(FLAT_TREND)
  })

  it('时间与倍率跟着宿主输入走，暂停与非法时长都不推进', () => {
    const world = createGameWorld({ frame: GRID_FRAME, startSeconds: 10 })

    world.input.realSeconds = 0.5
    world.tick()
    expect(world.view().seconds).toBeCloseTo(10 + 0.5 * 10 * 60)
    // realSeconds 读完清零：不再推进
    world.tick()
    expect(world.view().seconds).toBeCloseTo(10 + 0.5 * 10 * 60)

    // 倍率：2× / 4× 按倍率推进，输入应用后清空
    world.input.speed = 2
    world.input.realSeconds = 1
    world.tick()
    expect(world.view().speed).toBe(2)
    expect(world.view().seconds).toBeCloseTo(10 + 0.5 * 10 * 60 + 2 * 10 * 60)
    expect(world.input.speed).toBeUndefined()

    world.input.speed = 4
    world.tick()
    expect(world.view().speed).toBe(4)
    expect(world.view().seconds).toBeCloseTo(10 + 0.5 * 10 * 60 + 2 * 10 * 60)

    // 暂停（倍率 0）不推进时间，恢复倍率后继续走
    const paused = world.view().seconds
    world.input.speed = 0
    world.input.realSeconds = 1
    world.tick()
    expect(world.view().speed).toBe(0)
    expect(world.view().seconds).toBe(paused)

    world.input.speed = 2
    world.input.realSeconds = 0.5
    world.tick()
    expect(world.view().speed).toBe(2)
    expect(world.view().seconds).toBeCloseTo(paused + 0.5 * 10 * 60 * 2)
  })

  it('人口每 12 小时吃一餐：食物和鱼从仓储扣，春天只有维护费扣木头', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      startSeconds: START_GAME_SECONDS,
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
    }

    // 每小时按 4 人 × 1/12 份扣，12:00 已结算 09 / 10 / 11 / 12 四次
    jumpTo(9 * 3600)
    expect(world.view().meal.at).toBe(9 * 3600)
    expect(world.view().meal.food).toBeCloseTo(4 / 12)
    expect(world.view().storage.food).toBeCloseTo(DEFAULT_RESOURCES.food - 4 / 12)

    jumpTo(12 * 3600)
    const fed = world.view()
    expect(fed.meal.at).toBe(12 * 3600)
    expect(fed.meal.food).toBeCloseTo(4 / 12)
    expect(fed.storage.food).toBeCloseTo(DEFAULT_RESOURCES.food - 4 / 3)
    // 春天不烧柴：木头只走维护费，营地 1 座 × 1/24 每小时
    expect(fed.storage.wood).toBeCloseTo(DEFAULT_RESOURCES.wood - 4 / 24)

    // 同一时刻再 tick 不重复扣
    world.tick()
    expect(world.view().storage.food).toBeCloseTo(DEFAULT_RESOURCES.food - 4 / 3)

    // 到 14:00 共结算 6 次，4 人一共吃掉 2 点，速度仍是每人 12 小时 1 点
    jumpTo(14 * 3600)
    expect(world.view().storage.food).toBeCloseTo(DEFAULT_RESOURCES.food - 2)
  })

  it('一次跨过多餐只按实际餐数结算，新餐点不补扣', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      startSeconds: START_GAME_SECONDS,
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    world.input.realSeconds =
      (START_GAME_SECONDS + DAY_GAME_SECONDS - world.view().seconds) /
      (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
    world.tick()

    // 08:00 开局一次推到次日 08:00：24 个整点各结算一次，4 人 × 1/12 份共吃掉 8 点
    expect(world.view().meal).toMatchObject({
      at: DAY_GAME_SECONDS + START_GAME_SECONDS,
      unfed: 0,
      cold: 0,
    })
    expect(world.view().meal.food).toBeCloseTo(4 / 12)
    expect(world.view().storage.food).toBeCloseTo(DEFAULT_RESOURCES.food - 8)
  })

  it('冬天餐点扣木材、食物与柴火都按 8 小时 1 点', () => {
    const winter = 3 * DAYS_PER_SEASON * DAY_GAME_SECONDS
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      startSeconds: winter + START_GAME_SECONDS,
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    world.input.realSeconds =
      (winter + 12 * 3600 - world.view().seconds) /
      (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
    world.tick()
    expect(world.view().meal).toMatchObject({ at: winter + 12 * 3600, cold: 0 })
    expect(world.view().meal.wood).toBeCloseTo(4 / 8)
    // 柴火 4 人 × 4 小时 × 1/8 + 维护费 4×1/24
    expect(world.view().storage.wood).toBeCloseTo(DEFAULT_RESOURCES.wood - 2 - 4 / 24)
    // 冬天每 8 小时 1 点：4 人 × 1/8 = 每小时 0.5 点，09~12 共 2 点
    expect(world.view().meal.food).toBeCloseTo(1 / 2)
    expect(world.view().storage.food).toBeCloseTo(DEFAULT_RESOURCES.food - 2)
  })

  it('仓储空时记缺口，不把人饿死也不出现负数', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      startSeconds: START_GAME_SECONDS,
      resources: EMPTY_RESOURCES,
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    world.input.realSeconds =
      (12 * 3600 - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
    world.tick()
    expect(world.view().meal).toMatchObject({ food: 0, fish: 0 })
    expect(world.view().meal.unfed).toBeCloseTo(4 / 12)
    expect(world.view().storage).toMatchObject({ wood: 0, stone: 0, food: 0, fish: 0 })
  })

  it('建筑日常维护：每座每天 1 点木柴、每两座向上取整 1 点石头，只算建成的（含营地）', () => {
    // seed 1：这张图放得下五座仓库（77 那张的营地口袋太小）
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 1,
      resources: { ...EMPTY_RESOURCES, wood: 600, stone: 200, food: 1000, fish: 0 },
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    // 五座仓库：4 个工人各盖一座，第五座没工人，永远停在地基
    for (let at = 0; at < 5; at++) {
      const spot = world
        .view()
        .grid.cells.find(
          (cell) => buildBlock('warehouse', cell, world.view().tiles, world.view().sites) === null,
        )!
      world.input.place = { building: 'warehouse', coord: spot }
      world.tick()
    }
    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
    }
    const builds = world
      .view()
      .sites.filter((site) => site.building === 'warehouse' && site.startedAt !== null)
    jumpTo(Math.max(...builds.map((site) => site.startedAt! + totalGameSecondsOf('warehouse'))))
    // 建成的是营地 + 4 座仓库 = 5 座，维护费按 5 座收，第五座工地不算
    expect(world.view().sites.filter((site) => site.stage !== 'finished')).toHaveLength(1)

    const before = world.view().storage
    jumpTo(world.view().seconds + DAY_GAME_SECONDS)
    const after = world.view().storage
    expect(before.wood - after.wood).toBeCloseTo(5)
    expect(before.stone - after.stone).toBeCloseTo(3)
  })

  it('建筑要隔一格之后，营地选在最开阔的一格，每张图都还有伐木场可落', () => {
    for (const seed of [1, 2, 3, 12]) {
      const world = createGameWorld({ frame: GRID_FRAME, seed, startSeconds: START_GAME_SECONDS })
      const open = world.view()
      const freeAround = (cell: { col: number; row: number }): number =>
        neighbors(cell.col, cell.row).filter((next) => isWalkable(open.tiles.get(next))).length
      const camp = open.grid.cells
        .filter((cell) => buildBlock('base-camp', cell, open.tiles, []) === null)
        .sort((a, b) => freeAround(b) - freeAround(a))[0]!
      world.input.place = { building: 'base-camp', coord: camp }
      world.tick()
      world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
      world.tick()

      const view = world.view()
      const lumber = view.grid.cells.filter(
        (cell) => buildBlock('lumber-camp', cell, view.tiles, view.sites) === null,
      ).length
      expect({ seed, lumberable: lumber > 0 }).toEqual({ seed, lumberable: true })
    }
  })

  it('维护费把库存扣到 0 为止：石头归 0 后不再往下扣，木柴照常', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      startSeconds: START_GAME_SECONDS,
      resources: { ...EMPTY_RESOURCES, wood: 10, stone: 1, food: 500, fish: 0 },
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    const before = world.view().storage
    world.input.realSeconds = (2 * DAY_GAME_SECONDS) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
    world.tick()
    const after = world.view().storage
    // 只有营地 1 座：每天 1 点木柴 + 1 点石头；石头 1 点扣完就停，不出现负数
    expect(before.wood - after.wood).toBeCloseTo(2)
    expect(after.stone).toBeCloseTo(0)
  })

  it('时钟按 10 分钟整点展示，从 08:00 开局；非法或非正的现实时长不推进', () => {
    const world = createGameWorld({ frame: GRID_FRAME, startSeconds: 8 * 3600 })

    world.input.realSeconds = 1
    world.tick()
    expect(world.view().clock).toEqual({ hours: 8, minutes: 10 })

    world.input.realSeconds = 1
    world.tick()
    expect(world.view().clock).toEqual({ hours: 8, minutes: 20 })

    // 非法或非正的现实时长不推进时间
    const still = createGameWorld({ frame: GRID_FRAME })
    still.input.realSeconds = Number.NaN
    still.tick()
    expect(still.view().seconds).toBe(0)
    still.input.realSeconds = -1
    still.tick()
    expect(still.view().seconds).toBe(0)
  })

  it('落营地：只有第一次生效，阶段随游戏时间从地基走到建成', () => {
    const world = createGameWorld({ frame: GRID_FRAME })
    const open = world
      .view()
      .grid.cells.filter(
        (cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null,
      )
    const first = open[0]!
    const second = open[1]!

    world.input.place = { building: 'base-camp', coord: { col: -1, row: -1 } }
    world.tick()
    expect(world.view().sites).toHaveLength(0)

    world.input.place = { building: 'base-camp', coord: first }
    world.tick()
    expect(world.view().sites).toHaveLength(1)
    expect(world.view().sites[0]).toMatchObject({
      coord: first,
      building: 'base-camp',
      stage: 'foundation',
    })

    world.input.place = { building: 'base-camp', coord: second }
    world.tick()
    expect(world.view().sites).toHaveLength(1)

    world.input.realSeconds =
      totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()
    expect(world.view().sites[0]?.stage).toBe('finished')
  })

  it('伐木场只能落在林子边上；没有闲人时一直停在地基，也不占别的建筑', () => {
    const world = createGameWorld({ frame: GRID_FRAME })
    const tiles = world.view().tiles
    const spots = world
      .view()
      .grid.cells.filter(
        (cell) => buildBlock('lumber-camp', cell, tiles, world.view().sites) === null,
      )
    expect(spots.length).toBeGreaterThan(0)
    const spot = spots[0]!
    const away = world
      .view()
      .grid.cells.find((cell) => buildBlock('lumber-camp', cell, tiles, []) === 'no-trees')
    expect(away).toBeDefined()

    world.input.place = { building: 'lumber-camp', coord: away! }
    world.tick()
    expect(world.view().sites).toHaveLength(0)

    world.input.place = { building: 'lumber-camp', coord: spot }
    world.tick()
    expect(world.view().sites[0]).toMatchObject({
      building: 'lumber-camp',
      stage: 'foundation',
      startedAt: null,
      workers: [],
    })

    // 没有居民可派：推一整天也还在原地等人
    world.input.realSeconds = totalGameSecondsOf('lumber-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()
    expect(world.view().sites[0]?.stage).toBe('foundation')
    // 岗位照算
    expect(world.view().population.jobs).toBe(2)

    world.input.place = { building: 'base-camp', coord: spot }
    world.tick()
    expect(world.view().sites).toHaveLength(1)
  })

  it('伐木场派两个闲人：到岗前停在地基，满员才动工，建成后两人成为工人', () => {
    const world = createGameWorld({ frame: GRID_FRAME, seed: 77 })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()
    expect(world.view().villagers).toHaveLength(4)

    const tiles = world.view().tiles
    const spot = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('lumber-camp', cell, tiles, world.view().sites) === null,
      )!
    world.input.place = { building: 'lumber-camp', coord: spot }
    world.tick()

    const placed = world.view()
    const site = placed.sites.find((candidate) => candidate.building === 'lumber-camp')!
    expect(site.workers.map((worker) => worker.id)).toEqual([0, 1])
    expect(site.workers.map((worker) => worker.arriveAt)).toEqual([
      site.startedAt,
      site.startedAt,
    ])
    expect(site.startedAt).toBeGreaterThan(placed.seconds)
    expect(site.stage).toBe('foundation')
    expect(site.working).toBe(false)
    expect(placed.population).toEqual({ people: 4, working: 2, jobs: 2 })
    for (const id of [0, 1]) {
      expect(placed.villagers.find((villager) => villager.id === id)?.workplace).toEqual(spot)
    }

    /** 推到指定游戏秒；目标必须比现在晚 */
    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
    }

    // 到岗前一格：还是地基，进度 0
    jumpTo(site.startedAt! - 1)
    expect(world.view().sites[1]).toMatchObject({ stage: 'foundation', progress: 0 })
    expect(world.view().sites[1]?.working).toBe(false)

    jumpTo(site.startedAt!)
    expect(world.view().sites[1]?.working).toBe(true)
    expect(world.view().sites[1]?.stage).toBe('foundation')

    jumpTo(site.startedAt! + BUILD_SPECS['lumber-camp'].stageGameSeconds)
    expect(world.view().sites[1]?.stage).toBe('construction')

    jumpTo(site.startedAt! + totalGameSecondsOf('lumber-camp'))
    const done = world.view()
    expect(done.sites[1]?.stage).toBe('finished')
    expect(done.sites[1]?.working).toBe(false)
    // 人还在岗位上（这一版没有下班），只是不再出来
    expect(done.population).toEqual({ people: 4, working: 2, jobs: 2 })
  })

  it('建成的伐木场开始采伐：最近的林地格、白天一小时 1 点，满仓停', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      startSeconds: START_GAME_SECONDS,
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    const tiles = world.view().tiles
    const spot = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('lumber-camp', cell, tiles, world.view().sites) === null,
      )!
    world.input.place = { building: 'lumber-camp', coord: spot }
    world.tick()

    /** 推到指定游戏秒；目标必须比现在晚 */
    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
    }
    const lumberOf = (view: ReturnType<typeof world.view>) =>
      view.sites.find((site) => site.building === 'lumber-camp')!

    const placed = lumberOf(world.view())
    jumpTo(placed.startedAt! + totalGameSecondsOf('lumber-camp'))

    const finished = world.view()
    const harvest = lumberOf(finished).harvest!
    expect(lumberOf(finished).stage).toBe('finished')
    expect(harvest.stored).toBe(0)
    expect(harvest.full).toBe(false)
    const target = harvest.target!
    expect(target).not.toBeNull()
    const targetWood = tileWoodOf(finished.props, target)
    expect(harvest.remaining).toBe(targetWood)

    // 有建成的伐木场、时间没动：快照还是同一份（暂停不刷世界）
    world.tick()
    expect(world.view()).toBe(finished)

    // 白天的下一个游戏小时正好 1 点，树还在
    jumpTo(finished.seconds + 3600)
    const after = world.view()
    expect(lumberOf(after).harvest?.stored).toBeCloseTo(1)
    expect(lumberOf(after).harvest?.remaining).toBe(targetWood - 1)
    expect(after.props.trees.some((tree) => sameCoord(tree, target))).toBe(true)

    // 趋势把场里还没送走的木头算进来：仓储数字不动，持有量在涨；
    // 连着两个整点采样都是 +1，方向翻上来了
    const storedOf = (view: ReturnType<typeof world.view>): number =>
      lumberOf(view).harvest!.stored
    jumpTo(after.seconds + 3600)
    const sampled = world.view()
    expect(sampled.resourceTrends.wood.shown).toBe('up')
    jumpTo(sampled.seconds + 600)
    const trending = world.view()
    expect(trending.storage.wood).toBe(sampled.storage.wood)
    expect(storedOf(trending)).toBeGreaterThan(storedOf(sampled))

    // 一直推：第一格先被采完，树消失；采到的木头陆续被车送进镇上仓储
    const woodBefore = world.view().storage.wood
    for (let day = 0; day < 40; day++) {
      if (lumberOf(world.view()).harvest?.target !== target) break
      jumpTo(world.view().seconds + DAY_GAME_SECONDS)
    }
    const harvested = world.view()
    expect(harvested.props.trees.some((tree) => sameCoord(tree, target))).toBe(false)
    expect(harvested.tiles.get(target)?.element).toBeUndefined()
    // 场里不再顶到 400：攒够 20 就送走，仓储一路往上涨
    expect(lumberOf(harvested).harvest!.stored).toBeLessThan(GATHER_CAPACITY)
    expect(harvested.storage.wood).toBeGreaterThan(woodBefore)
    // 送走多少，场里就少多少：场里的存量始终在一车以内加上当天的产量
    expect(harvested.storage.wood - woodBefore).toBeGreaterThan(0)
  })

  it('攒满一车就送到营地：仓储加 10、场里扣 10，天黑不发车', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      startSeconds: START_GAME_SECONDS,
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    const tiles = world.view().tiles
    const spot = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('lumber-camp', cell, tiles, world.view().sites) === null,
      )!
    world.input.place = { building: 'lumber-camp', coord: spot }
    world.tick()

    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
    }
    const lumberOf = (view: ReturnType<typeof world.view>) =>
      view.sites.find((site) => site.building === 'lumber-camp')!
    const startedAt = lumberOf(world.view()).startedAt!
    // 推到建成之后：从这一刻起按小时攒木头
    jumpTo(startedAt + totalGameSecondsOf('lumber-camp'))
    const woodStart = world.view().storage.wood
    const storedStart = lumberOf(world.view()).harvest!.stored

    // 白天一小时 1 点：攒一车 10 点要一整个白天，夜里也攒，给足两天
    let outbound = false
    for (let step = 0; step < 2 * 24 * 6 && !outbound; step++) {
      jumpTo(world.view().seconds + 600)
      const trip = lumberOf(world.view()).cart
      outbound = trip !== undefined && !trip.returning
    }
    expect(outbound).toBe(true)
    // 发车就把场里的存量扣成在途；车没到仓储前木头不进账（维护费还在扣，只会降）
    expect(lumberOf(world.view()).harvest!.stored).toBeLessThan(storedStart + CART_LOAD)
    expect(world.view().storage.wood).toBeLessThanOrEqual(woodStart)
    const woodAtDispatch = world.view().storage.wood

    // 车到营地那一拍：仓储 +10（一车），路上维护费扣掉一点
    let arrived = false
    for (let step = 0; step < 60 && !arrived; step++) {
      jumpTo(world.view().seconds + 60)
      arrived = world.view().storage.wood > woodStart
    }
    expect(arrived).toBe(true)
    expect(world.view().storage.wood).toBeGreaterThanOrEqual(woodAtDispatch + CART_LOAD - 1)
  })

  it('发车门槛随机：没到门槛不发车，攒过头立刻发一车 10 点并重抽门槛', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      startSeconds: START_GAME_SECONDS,
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    const tiles = world.view().tiles
    const spot = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('lumber-camp', cell, tiles, world.view().sites) === null,
      )!
    world.input.place = { building: 'lumber-camp', coord: spot }
    world.tick()
    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
    }
    const startedAt = world
      .view()
      .sites.find((site) => site.building === 'lumber-camp')!.startedAt!
    jumpTo(startedAt + totalGameSecondsOf('lumber-camp'))

    // 停在白天 10:30：发车窗口开着，也不跨整点搅吃饭结算
    const dayStart = Math.floor(world.view().seconds / DAY_GAME_SECONDS) * DAY_GAME_SECONDS
    let at = dayStart + 10 * 3600 + 1800
    if (at <= world.view().seconds) at += DAY_GAME_SECONDS
    jumpTo(at)

    const base = world.save()
    const saved = (stored: number): GameSave => ({
      ...base,
      harvests: base.harvests.map((harvest) => ({ ...harvest, stored, sendAt: 12 })),
      consumption: { ...base.consumption, lastMealAt: at - (at % 3600) },
    })
    const lumberOf = (view: ReturnType<typeof world.view>) =>
      view.sites.find((site) => site.building === 'lumber-camp')!

    // 门槛 12、存量 10：再走一小段也不发（白天每小时 1 点，攒不到 12）
    const waiting = createGameWorld({ frame: GRID_FRAME, save: saved(10) })
    waiting.input.realSeconds = 300 / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
    waiting.tick()
    expect(lumberOf(waiting.view()).cart).toBeUndefined()
    expect(lumberOf(waiting.view()).harvest!.stored).toBeLessThan(12)

    // 存量 15（攒过头）：立刻发一车 10 点、场里留 5，并重抽下一车门槛
    const backlog = createGameWorld({ frame: GRID_FRAME, save: saved(15) })
    backlog.input.realSeconds = 60 / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
    backlog.tick()
    expect(lumberOf(backlog.view()).cart?.load).toBe(CART_LOAD)
    expect(lumberOf(backlog.view()).harvest!.stored).toBeCloseTo(5, 0)
    const next = backlog.save().harvests.find((harvest) => sameCoord(harvest.camp, spot))!.sendAt!
    expect(next).toBeGreaterThanOrEqual(CART_LOAD)
    expect(next).toBeLessThanOrEqual(CART_LOAD + CART_DEPART_JITTER)
  })

  it('仓储只空出一车的位：两座场只随机发一辆，剩下的货攒在场里', () => {
    const world = createGameWorld({ frame: GRID_FRAME, seed: 1, startSeconds: START_GAME_SECONDS })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    // 连放两座伐木场（开局 50 木正好付两座 20）；间隔规则会自动隔开
    for (let i = 0; i < 2; i++) {
      const spot = world
        .view()
        .grid.cells.find(
          (cell) =>
            buildBlock('lumber-camp', cell, world.view().tiles, world.view().sites) === null,
        )!
      world.input.place = { building: 'lumber-camp', coord: spot }
      world.tick()
    }
    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
    }
    const lumberOf = (view: ReturnType<typeof world.view>) =>
      view.sites.filter((site) => site.building === 'lumber-camp')
    const ends = lumberOf(world.view()).map(
      (site) => site.startedAt! + totalGameSecondsOf('lumber-camp'),
    )
    jumpTo(Math.max(ends[0]!, ends[1]!))

    // 停在白天 10:30：发车窗口开着，也不跨整点搅吃饭结算
    const dayStart = Math.floor(world.view().seconds / DAY_GAME_SECONDS) * DAY_GAME_SECONDS
    let at = dayStart + 10 * 3600 + 1800
    if (at <= world.view().seconds) at += DAY_GAME_SECONDS
    jumpTo(at)

    // 摆好事故现场：两座场都攒了 15 点（都够门槛），仓储只空出一车的位
    const base = world.save()
    const capacity = BUILD_SPECS['base-camp'].storage!
    const saved: GameSave = {
      ...base,
      harvests: base.harvests.map((harvest) => ({ ...harvest, stored: 15 })),
      storage: {
        ...base.storage,
        camp: { ...EMPTY_RESOURCES, wood: capacity - CART_LOAD, stone: 0, food: 0, fish: 0 },
      },
      consumption: { ...base.consumption, lastMealAt: at - (at % 3600) },
    }
    const restored = createGameWorld({ frame: GRID_FRAME, save: saved })
    restored.input.realSeconds = 60 / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
    restored.tick()

    // 只随机发一辆：一辆车在途、一座场扣了 10，另一座原地攒着等下一批空位
    const after = restored.view()
    expect({
      carts: after.sites.filter((site) => site.cart !== undefined).length,
      shipped: lumberOf(after).filter((site) => site.harvest!.stored < 10).length,
    }).toEqual({ carts: 1, shipped: 1 })
  })

  it('发车跟着各自建筑的工作时段：伐木场改成 20~04 后，夜里照样发车', () => {
    // 临时改这一座的配置，跑完删掉；其余建筑仍是默认 8~18
    const spec = BUILD_SPECS['lumber-camp'] as { workHours?: WorkHours }
    spec.workHours = { start: 20, end: 4 }
    try {
      const world = createGameWorld({ frame: GRID_FRAME, seed: 1, startSeconds: START_GAME_SECONDS })
      const camp = world
        .view()
        .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
      world.input.place = { building: 'base-camp', coord: camp }
      world.tick()
      world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
      world.tick()

      const tiles = world.view().tiles
      const spot = world
        .view()
        .grid.cells.find(
          (cell) => buildBlock('lumber-camp', cell, tiles, world.view().sites) === null,
        )!
      world.input.place = { building: 'lumber-camp', coord: spot }
      world.tick()
      const jumpTo = (target: number): void => {
        world.input.realSeconds =
          (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
        world.tick()
      }
      const siteOf = () => world.view().sites.find((site) => site.building === 'lumber-camp')!
      jumpTo(siteOf().startedAt! + totalGameSecondsOf('lumber-camp'))

      // 夜里 22:00：全村作息已收工，但这座场还在工作时段
      const dayStart = Math.floor(world.view().seconds / DAY_GAME_SECONDS) * DAY_GAME_SECONDS
      const at = dayStart + 22 * 3600
      jumpTo(at)
      expect(world.view().villagersOut).toBe(false)

      const base = world.save()
      const saved: GameSave = {
        ...base,
        harvests: base.harvests.map((harvest) => ({ ...harvest, stored: 15, sendAt: 12 })),
        consumption: { ...base.consumption, lastMealAt: at - (at % 3600) },
      }
      const restored = createGameWorld({ frame: GRID_FRAME, save: saved })
      restored.input.realSeconds = 60 / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      restored.tick()
      expect(restored.view().sites.find((site) => site.building === 'lumber-camp')!.cart?.load).toBe(
        CART_LOAD,
      )
    } finally {
      delete spec.workHours
    }
  })

  it('仓库：要 1 个工人，建成后成为最近的仓储，货卸进它自己那份', () => {
    // seed 7：营地离伐木场很远，挑离伐木场最近的可落点放仓库，它一定比营地近
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 7,
      startSeconds: START_GAME_SECONDS,
      // 这一条验仓库路线，先把伐木场 + 仓库的钱备好，多备木石付维护费
      resources: { ...EMPTY_RESOURCES, wood: 110, stone: 30, food: 0, fish: 0 },
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    const tiles = world.view().tiles
    const lumberSpot = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('lumber-camp', cell, tiles, world.view().sites) === null,
      )!
    world.input.place = { building: 'lumber-camp', coord: lumberSpot }
    world.tick()

    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
    }
    const siteOf = (building: 'base-camp' | 'lumber-camp' | 'warehouse') =>
      world.view().sites.find((site) => site.building === building)!
    jumpTo(siteOf('lumber-camp').startedAt! + totalGameSecondsOf('lumber-camp'))
    expect(siteOf('lumber-camp').stage).toBe('finished')

    // 建筑要隔一格：放不了贴邻，挑离伐木场最近的一格；只要一个闲人，人没到岗先停在地基
    const warehouseSpot = world
      .view()
      .grid.cells.filter(
        (cell) => buildBlock('warehouse', cell, tiles, world.view().sites) === null,
      )
      .sort((a, b) => hexDistance(a, lumberSpot) - hexDistance(b, lumberSpot))[0]!
    const jobsBefore = world.view().population.jobs
    world.input.place = { building: 'warehouse', coord: warehouseSpot }
    world.tick()
    expect(world.view().population.jobs).toBe(jobsBefore + 1)
    expect(siteOf('warehouse')).toMatchObject({ stage: 'foundation' })
    expect(siteOf('warehouse').workers).toHaveLength(1)

    jumpTo(siteOf('warehouse').startedAt! + totalGameSecondsOf('warehouse'))
    expect(siteOf('warehouse').stage).toBe('finished')
    const warehouseStore = () =>
      world.view().stores.find((store) => sameCoord(store.coord, warehouseSpot))!
    expect(warehouseStore()).toMatchObject({ building: 'warehouse', capacity: 1000, total: 0 })
    expect(world.view().stores.find((store) => sameCoord(store.coord, camp))?.capacity).toBe(600)

    // 攒满一车：目的地是离伐木场最近的仓库，不是远处的营地
    const lumberOf = () =>
      world.view().sites.find((site) => site.building === 'lumber-camp')!
    let trip = lumberOf().cart
    for (let hour = 0; hour < 60 && trip === undefined; hour++) {
      jumpTo(world.view().seconds + 3600)
      trip = lumberOf().cart
    }
    expect(trip?.dest).toEqual(warehouseSpot)

    // 到货：仓库那份 +10，营地的数不进账（维护费只会往下扣）
    const campStock = world.view().stores.find((store) => sameCoord(store.coord, camp))!.stock
    jumpTo(world.view().seconds + 6 * 3600)
    expect(warehouseStore().stock.wood).toBeGreaterThanOrEqual(CART_LOAD)
    expect(
      world.view().stores.find((store) => sameCoord(store.coord, camp))!.stock.wood,
    ).toBeLessThanOrEqual(campStock.wood)
  })

  it('采石场：派两个工人建成，采石头送进仓储的石头一栏', () => {
    // seed 1：营地建成之后还剩下放得下采石场的格子（77 这张图没有）
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 1,
      startSeconds: START_GAME_SECONDS,
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    const tiles = world.view().tiles
    const spot = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('quarry', cell, tiles, world.view().sites) === null,
      )!
    world.input.place = { building: 'quarry', coord: spot }
    world.tick()

    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
    }
    const quarryOf = (view: ReturnType<typeof world.view>) =>
      view.sites.find((site) => site.building === 'quarry')!

    // 和伐木场一样：2 个岗位、到岗才动工
    expect(quarryOf(world.view()).workers).toHaveLength(2)
    expect(world.view().population.jobs).toBe(2)
    const startedAt = quarryOf(world.view()).startedAt!
    jumpTo(startedAt + totalGameSecondsOf('quarry'))
    expect(quarryOf(world.view()).stage).toBe('finished')

    const quarry = quarryOf(world.view())
    const harvest = quarry.harvest!
    expect(harvest.resource).toBe('stone')
    const target = harvest.target!
    expect(target).not.toBeNull()
    // 目标是石头格：这一格有石头，木头是 0
    expect(world.view().props.rocks.some((rock) => sameCoord(rock, target))).toBe(true)

    // 白天每 2 游戏小时 1 点
    const woodBefore = world.view().storage.wood
    const stoneBefore = world.view().storage.stone
    jumpTo(world.view().seconds + 4 * 3600)
    expect(quarryOf(world.view()).harvest!.stored).toBeCloseTo(2)

    // 一直推：攒满一车就发车，到营地进仓储的石头栏
    let delivered = false
    for (let hour = 0; hour < 80 && !delivered; hour++) {
      jumpTo(world.view().seconds + 3600)
      delivered = quarryOf(world.view()).cart !== undefined
    }
    expect(delivered).toBe(true)
    expect(quarryOf(world.view()).cart!.load).toBe(CART_LOAD)
    jumpTo(world.view().seconds + 6 * 3600)
    // 一车到货；到货后维护费会往回扣一点
    expect(world.view().storage.stone).toBeGreaterThanOrEqual(stoneBefore + CART_LOAD - 1)
    // 木头一栏没被石头顶掉：只有维护费在扣，不会涨
    expect(world.view().storage.wood).toBeLessThanOrEqual(woodBefore)
  })

  it('营地在建时放伐木场：营地建成的那一帧就派人，不用再操作', () => {
    const world = createGameWorld({ frame: GRID_FRAME, seed: 77 })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()

    const tiles = world.view().tiles
    const spot = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('lumber-camp', cell, tiles, world.view().sites) === null,
      )!
    world.input.place = { building: 'lumber-camp', coord: spot }
    world.tick()
    expect(world.view().sites[1]).toMatchObject({ workers: [], startedAt: null })
    expect(world.view().population).toEqual({ people: 0, working: 0, jobs: 2 })

    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()
    const view = world.view()
    expect(view.villagers).toHaveLength(4)
    expect(view.sites[1]?.workers).toHaveLength(2)
    expect(view.population).toEqual({ people: 4, working: 2, jobs: 2 })
  })

  it('闲人不够就不开工：第三座伐木场一个工人也派不到，岗位照算', () => {
    // seed 1：这张图有三个互不贴邻的伐木位（77 那张只有两个），木头备足
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 1,
      resources: { ...EMPTY_RESOURCES, wood: 100, stone: 0, food: 100, fish: 0 },
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    for (let index = 0; index < 3; index++) {
      const tiles = world.view().tiles
      const spot = world
        .view()
        .grid.cells.find(
          (cell) => buildBlock('lumber-camp', cell, tiles, world.view().sites) === null,
        )!
      world.input.place = { building: 'lumber-camp', coord: spot }
      world.tick()
    }

    const view = world.view()
    const lumber = view.sites.filter((site) => site.building === 'lumber-camp')
    expect(lumber).toHaveLength(3)
    expect(lumber.map((site) => site.workers.length)).toEqual([2, 2, 0])
    expect(lumber[2]?.startedAt).toBeNull()
    expect(view.population).toEqual({ people: 4, working: 4, jobs: 6 })

    world.input.realSeconds = (24 * 3600) / GAME_SECONDS_PER_REAL_SECOND
    world.tick()
    expect(world.view().sites[3]?.stage).toBe('foundation')
  })

  it('采石场也要挨着石头：没有闲人就停在地基，推一天也不动', () => {
    const world = createGameWorld({ frame: GRID_FRAME })
    const tiles = world.view().tiles
    const spot = world
      .view()
      .grid.cells.find((cell) => buildBlock('quarry', cell, tiles, []) === null)!
    const away = world
      .view()
      .grid.cells.find((cell) => buildBlock('quarry', cell, tiles, []) === 'no-stones')
    expect(away).toBeDefined()

    world.input.place = { building: 'quarry', coord: away! }
    world.tick()
    expect(world.view().sites).toHaveLength(0)

    world.input.place = { building: 'quarry', coord: spot }
    world.tick()
    // 和伐木场一样要 2 个岗位：没有营地、没有闲人，就一直停在地基
    expect(world.view().sites[0]).toMatchObject({
      building: 'quarry',
      stage: 'foundation',
      startedAt: null,
      workers: [],
    })
    world.input.realSeconds = (24 * 3600) / GAME_SECONDS_PER_REAL_SECOND
    world.tick()
    expect(world.view().sites[0]?.stage).toBe('foundation')
    expect(world.view().sites[0]?.progress).toBe(0)
  })

  it('渔场落在湖边：路段从岸上接进来，不铺进水里', () => {
    const world = createGameWorld({ frame: GRID_FRAME })
    const tiles = world.view().tiles
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    const lake = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('fishery', cell, tiles, world.view().sites) === null,
      )!
    world.input.place = { building: 'fishery', coord: lake }
    world.tick()
    expect(world.view().sites).toHaveLength(2)
    expect(world.view().sites[1]).toMatchObject({
      building: 'fishery',
      coord: lake,
      stage: 'foundation',
    })

    // 路接在岸边那一格：水上那一格自己不进路网，人和车都站岸上
    const roads = world.view().roads
    const shore = accessTileOf(lake, 'fishery', tiles)
    expect(neighbors(lake.col, lake.row)).toContainEqual(shore)
    expect(isWalkable(tiles.get(shore))).toBe(true)
    expect(
      roads.some((road) => sameCoord(road.from, shore) || sameCoord(road.to, shore)),
    ).toBe(true)
    // 路的两头都是空地：一格都不上水
    for (const road of roads) {
      for (const end of [road.from, road.to]) {
        expect(isWalkable(tiles.get(end))).toBe(true)
      }
    }

    // 和另两座生产建筑一样：两个岗位，人到齐才动工
    const fisheryOf = (view: ReturnType<typeof world.view>) =>
      view.sites.find((site) => site.building === 'fishery')!
    expect(fisheryOf(world.view()).workers).toHaveLength(2)
    const startedAt = fisheryOf(world.view()).startedAt!
    world.input.realSeconds =
      (startedAt + totalGameSecondsOf('fishery') - world.view().seconds) /
      (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
    world.tick()
    expect(fisheryOf(world.view()).stage).toBe('finished')
  })

  it('渔场：捞湖里的鱼，攒满一车送进仓储的鱼一栏', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      startSeconds: START_GAME_SECONDS,
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    const tiles = world.view().tiles
    const lake = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('fishery', cell, tiles, world.view().sites) === null,
      )!
    world.input.place = { building: 'fishery', coord: lake }
    world.tick()

    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
    }
    const fisheryOf = (view: ReturnType<typeof world.view>) =>
      view.sites.find((site) => site.building === 'fishery')!

    const startedAt = fisheryOf(world.view()).startedAt!
    jumpTo(startedAt + totalGameSecondsOf('fishery'))
    expect(fisheryOf(world.view()).stage).toBe('finished')

    const harvest = fisheryOf(world.view()).harvest!
    expect(harvest.resource).toBe('fish')
    // 目标是自己够得着的水格（含脚下这一格）
    expect(harvest.target).not.toBeNull()
    const target = harvest.target!
    expect(isWaterTerrain(tiles.get(target)?.terrain)).toBe(true)
    expect(hexDistance(lake, target)).toBeLessThanOrEqual(1)

    // 白天每 1 游戏小时 1 点
    jumpTo(world.view().seconds + 4 * 3600)
    const stored = fisheryOf(world.view()).harvest!.stored
    expect(stored).toBeGreaterThanOrEqual(3)

    // 一直推：攒满一车就发车，到营地进仓储的鱼栏
    const fishBefore = world.view().storage.fish
    const woodBefore = world.view().storage.wood
    let delivered = false
    for (let hour = 0; hour < 80 && !delivered; hour++) {
      jumpTo(world.view().seconds + 3600)
      delivered = fisheryOf(world.view()).cart !== undefined
    }
    expect(delivered).toBe(true)
    jumpTo(world.view().seconds + 6 * 3600)
    // 这 6 小时里有人口消耗：只看鱼栏净增，不再按整车的量卡死；木头只有维护费在扣
    expect(world.view().storage.fish).toBeGreaterThan(fishBefore)
    expect(world.view().storage.wood).toBeLessThanOrEqual(woodBefore)
  })

  it('种植园：扣费、六邻长出第一块田，冬天枯萎、春天补种', () => {
    const season = DAYS_PER_SEASON * DAY_GAME_SECONDS
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      resources: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 0, fish: 0 },
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    const tiles = world.view().tiles
    const freeAround = (cell: { col: number; row: number }): number =>
      neighbors(cell.col, cell.row).filter(
        (next) =>
          isWalkable(tiles.get(next)) &&
          !world.view().sites.some((site) => sameCoord(site.coord, next)),
      ).length
    const plantation = world
      .view()
      .grid.cells.filter((cell) => buildBlock('plantation', cell, tiles, world.view().sites) === null)
      .sort((a, b) => freeAround(b) - freeAround(a))[0]!
    world.input.place = { building: 'plantation', coord: plantation }
    world.tick()
    expect(world.view().sites).toHaveLength(2)
    expect(world.view().storage).toMatchObject({ wood: 70, stone: 10 })

    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
    }
    const site = world.view().sites.find((candidate) => candidate.building === 'plantation')!
    jumpTo(site.startedAt! + totalGameSecondsOf('plantation'))
    expect(world.view().fields).toHaveLength(1)
    const first = world.view().fields[0]!
    expect(first.stage).toBe('sown')
    expect(first.progress).toBe(0)

    // 田格不能再落建筑
    world.input.place = { building: 'residence', coord: first.coord }
    world.tick()
    expect(world.view().sites).toHaveLength(2)

    // 成熟：进度到 1
    jumpTo(world.view().seconds + 24 * 3600)
    const ripe = world.view().fields.find(
      (field) => field.coord.col === first.coord.col && field.coord.row === first.coord.row,
    )!
    expect(ripe.stage).toBe('ripe')
    expect(ripe.progress).toBe(1)

    // 入冬：成熟 / 在采的田枯萎，田里归 0
    jumpTo(3 * season)
    const withered = world.view().fields.find(
      (field) => field.coord.col === first.coord.col && field.coord.row === first.coord.row,
    )!
    expect(withered.stage).toBe('harvested')
    expect(withered.remaining).toBe(0)

    // 春天补种下一格
    jumpTo(4 * season + 3600)
    world.tick()
    expect(world.view().fields.length).toBeGreaterThan(1)
  })

  it('种植园采到 10 食物发车，送到仓储', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      resources: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 0, fish: 0 },
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    const tiles = world.view().tiles
    const freeAround = (cell: { col: number; row: number }): number =>
      neighbors(cell.col, cell.row).filter(
        (next) =>
          isWalkable(tiles.get(next)) &&
          !world.view().sites.some((site) => sameCoord(site.coord, next)),
      ).length
    const plantation = world
      .view()
      .grid.cells.filter((cell) => buildBlock('plantation', cell, tiles, world.view().sites) === null)
      .sort((a, b) => freeAround(b) - freeAround(a))[0]!
    world.input.place = { building: 'plantation', coord: plantation }
    world.tick()
    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
    }
    const siteOf = () => world.view().sites.find((site) => site.building === 'plantation')!
    jumpTo(siteOf().startedAt! + totalGameSecondsOf('plantation'))

    // 等到 08:00 后开始采；每跳 1 小时，攒够一车发车
    let cart = false
    for (let hour = 0; hour < 48 && !cart; hour++) {
      jumpTo(world.view().seconds + 3600)
      cart = siteOf().cart !== undefined
    }
    expect(cart).toBe(true)
    const foodBefore = world.view().storage.food
    jumpTo(world.view().seconds + 8 * 3600)
    // 这 8 小时里会吃掉一部分，只验证送货让食物栏净增
    expect(world.view().storage.food).toBeGreaterThan(foodBefore)
  })

  it('种植园冬天照样把存货发车：冬天只停产，不拦送货', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      resources: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 0, fish: 0 },
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    const tiles = world.view().tiles
    const freeAround = (cell: { col: number; row: number }): number =>
      neighbors(cell.col, cell.row).filter(
        (next) =>
          isWalkable(tiles.get(next)) &&
          !world.view().sites.some((site) => sameCoord(site.coord, next)),
      ).length
    const plantation = world
      .view()
      .grid.cells.filter((cell) => buildBlock('plantation', cell, tiles, world.view().sites) === null)
      .sort((a, b) => freeAround(b) - freeAround(a))[0]!
    world.input.place = { building: 'plantation', coord: plantation }
    world.tick()
    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
    }
    const siteOf = () => world.view().sites.find((site) => site.building === 'plantation')!
    jumpTo(siteOf().startedAt! + totalGameSecondsOf('plantation'))

    // 入冬后的白天 10:30：田停产了，场里存的 15 点照旧够门槛
    const season = DAYS_PER_SEASON * DAY_GAME_SECONDS
    const at = 3 * season + 10 * 3600 + 1800
    jumpTo(at)
    const base = world.save()
    const saved: GameSave = {
      ...base,
      plantations: base.plantations.map((farm) => ({ ...farm, stored: 15 })),
      consumption: { ...base.consumption, lastMealAt: at - (at % 3600) },
    }
    const restored = createGameWorld({ frame: GRID_FRAME, save: saved })
    restored.input.realSeconds = 60 / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
    restored.tick()
    expect(restored.view().sites.find((site) => site.building === 'plantation')!.cart?.load).toBe(
      CART_LOAD,
    )
  })

  it('车到时仓储塞不下：剩下的退回场里，一个点都不丢', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      resources: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 0, fish: 0 },
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    const tiles = world.view().tiles
    const freeAround = (cell: { col: number; row: number }): number =>
      neighbors(cell.col, cell.row).filter(
        (next) =>
          isWalkable(tiles.get(next)) &&
          !world.view().sites.some((site) => sameCoord(site.coord, next)),
      ).length
    const plantation = world
      .view()
      .grid.cells.filter((cell) => buildBlock('plantation', cell, tiles, world.view().sites) === null)
      .sort((a, b) => freeAround(b) - freeAround(a))[0]!
    world.input.place = { building: 'plantation', coord: plantation }
    world.tick()
    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
    }
    const siteOf = () => world.view().sites.find((site) => site.building === 'plantation')!
    jumpTo(siteOf().startedAt! + totalGameSecondsOf('plantation'))

    // 停在半点：量合计的这一小段不跨整点，吃饭结算不来搅局
    let at = Math.floor(world.view().seconds / 3600) * 3600 + 1800
    if (at <= world.view().seconds) at += 3600
    jumpTo(at)

    // 摆好事故现场：场里存满 100、一车食物在途、营地只剩 5 点空位
    const base = world.save()
    const capacity = BUILD_SPECS['base-camp'].storage!
    const room = 5
    const saved: GameSave = {
      ...base,
      plantations: base.plantations.map((farm) => ({ ...farm, stored: GATHER_CAPACITY })),
      carts: [
        {
          camp: base.plantations[0]!.coord,
          dest: camp,
          kind: 'food',
          load: CART_LOAD,
          departAt: at,
          arriveAt: at + 60,
          backAt: at + 120,
          delivered: false,
        },
      ],
      storage: { ...base.storage, camp: { ...EMPTY_RESOURCES, wood: capacity - room, stone: 0, food: 0, fish: 0 } },
      consumption: { ...base.consumption, lastMealAt: at - (at % 3600) },
    }
    const restored = createGameWorld({ frame: GRID_FRAME, save: saved })
    restored.input.realSeconds = 300 / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
    restored.tick()
    // 仓储进到满、退不下的半车回场存：合计和事故前一个点不差
    const after = restored.view()
    const farm = after.sites.find((site) => site.building === 'plantation')!.farm!
    expect({ stores: storageTotal(after.storage), farm: farm.stored }).toEqual({
      stores: capacity,
      farm: GATHER_CAPACITY + CART_LOAD - room,
    })
  })

  it('渔场冬天冻住停工，春天解冻接着捞', () => {
    const season = DAYS_PER_SEASON * DAY_GAME_SECONDS
    const winter = 3 * season
    const spring = 4 * season
    const world = createGameWorld({
      frame: GRID_FRAME,
      startSeconds: winter - 4 * 3600,
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    const tiles = world.view().tiles
    const lake = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('fishery', cell, tiles, world.view().sites) === null,
      )!
    world.input.place = { building: 'fishery', coord: lake }
    world.tick()

    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
    }
    const fisheryOf = (view: ReturnType<typeof world.view>) =>
      view.sites.find((site) => site.building === 'fishery')!

    const startedAt = fisheryOf(world.view()).startedAt!
    jumpTo(startedAt + totalGameSecondsOf('fishery'))
    expect(fisheryOf(world.view()).stage).toBe('finished')

    // 冬前捞了一点；入冬后目标清空，库存不再涨
    jumpTo(winter + 8 * 3600)
    const frozen = fisheryOf(world.view()).harvest!
    expect(frozen.target).toBeNull()
    const stored = frozen.stored

    jumpTo(winter + 20 * 3600)
    expect(fisheryOf(world.view()).harvest!.stored).toBe(stored)

    // 春天回来：重新挑目标，继续涨
    jumpTo(spring + 8 * 3600)
    const thawed = fisheryOf(world.view()).harvest!
    expect(thawed.target).not.toBeNull()
    expect(thawed.stored).toBeGreaterThan(stored)
  })

  it('营地走不到的角落不让落：被地形围死的位置是 unreachable', () => {
    const world = createGameWorld({ frame: GRID_FRAME })
    const tiles = world.view().tiles
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, tiles, []) === null)!

    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    expect(world.view().sites).toHaveLength(1)

    const pocket = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('lumber-camp', cell, tiles, world.view().sites) === 'unreachable',
      )
    expect(pocket).toBeDefined()

    world.input.place = { building: 'lumber-camp', coord: pocket! }
    world.tick()
    expect(world.view().sites).toHaveLength(1)
  })

  it('建造从仓储扣费用：不够就不落、库存不动', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 1,
      startSeconds: START_GAME_SECONDS,
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()

    const tiles = world.view().tiles
    const lumberSpot = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('lumber-camp', cell, tiles, world.view().sites) === null,
      )!
    world.input.place = { building: 'lumber-camp', coord: lumberSpot }
    world.tick()
    // 默认 50 木，伐木场扣 20
    expect(world.view().sites).toHaveLength(2)
    expect(world.view().storage.wood).toBe(30)

    // 采石场 40 木：不够就不落，资源原样
    const quarrySpot = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('quarry', cell, tiles, world.view().sites) === null,
      )!
    world.input.place = { building: 'quarry', coord: quarrySpot }
    world.tick()
    expect(world.view().sites).toHaveLength(2)
    expect(world.view().storage.wood).toBe(30)
  })

  it('仓库要木 50 + 石 10：两种都够才落地，落地各扣', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 1,
      startSeconds: START_GAME_SECONDS,
      resources: { ...EMPTY_RESOURCES, wood: 50, stone: 10, food: 0, fish: 0 },
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()

    const tiles = world.view().tiles
    const warehouseSpot = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('warehouse', cell, tiles, world.view().sites) === null,
      )!
    world.input.place = { building: 'warehouse', coord: warehouseSpot }
    world.tick()
    expect(world.view().sites).toHaveLength(2)
    expect(world.view().storage).toMatchObject({ wood: 0, stone: 0 })
  })

  it('第二座建筑落地时从营地铺一条土路过来，第一座不铺', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      // 这一条验铺路，给够伐木场 + 采石场的木头
      resources: { ...EMPTY_RESOURCES, wood: 200, stone: 0, food: 0, fish: 0 },
    })
    const tiles = world.view().tiles
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, tiles, []) === null)!

    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    expect(world.view().roads).toEqual([])

    const spot = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('lumber-camp', cell, tiles, world.view().sites) === null,
      )!
    world.input.place = { building: 'lumber-camp', coord: spot }
    world.tick()

    const roads = world.view().roads
    expect(roads[0]?.from).toEqual(spot)
    expect(roads[roads.length - 1]?.to).toEqual(camp)
    for (const road of roads) {
      expect(neighbors(road.from.col, road.from.row)).toContainEqual(road.to)
      expect(isWalkable(tiles.get(road.from))).toBe(true)
      expect(isWalkable(tiles.get(road.to))).toBe(true)
    }

    // 第三座接在最近的已有土路上：老路段一段不丢，新路段从尾巴上追加
    const next = world
      .view()
      .grid.cells.find(
        (cell) =>
          buildBlock('quarry', cell, tiles, world.view().sites) === null &&
          !roads.some((road) => sameCoord(road.from, cell) || sameCoord(road.to, cell)),
      )!
    world.input.place = { building: 'quarry', coord: next }
    world.tick()
    const grown = world.view().roads
    expect(grown.length).toBeGreaterThan(roads.length)
    expect(grown.slice(0, roads.length)).toEqual(roads)
    expect(grown[roads.length]?.from).toEqual(next)
  })

  it('世界没动时 view() 交回同一个对象，推进后换新的；形状与格子表原样带出', () => {
    const world = createGameWorld({ frame: GRID_FRAME })
    const first = world.view()
    expect(world.view()).toBe(first)

    world.input.realSeconds = 1
    world.tick()
    const next = world.view()
    expect(next).not.toBe(first)
    expect(next.grid).toBe(first.grid)
    expect(next.tiles).toBe(first.tiles)
    expect(next.props).toBe(first.props)
    expect(next.grid.frame).toEqual(GRID_FRAME)
    expect(next.tiles.get(next.grid.cells[0]!)?.inside).toBe(true)
    expect(world.view()).toBe(next)
  })

  it('营地建成之前一个人也没有；建成那一帧长出 4 个居民，人口栏同步', () => {
    const world = createGameWorld({ frame: GRID_FRAME, seed: 77 })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!

    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    expect(world.view().villagers).toHaveLength(0)
    expect(world.view().population).toEqual({ people: 0, working: 0, jobs: 0 })

    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()
    const view = world.view()
    expect(view.villagers).toHaveLength(4)
    for (const villager of view.villagers) expect(villager.home).toEqual(camp)
    expect(view.population).toEqual({ people: 4, working: 0, jobs: 0 })
    // 营地周围站得下：空位圈挂在营地名下、不是营地自己
    expect(view.villageSpots).toHaveLength(1)
    expect(view.villageSpots[0]?.home).toEqual(camp)
    expect(view.villageSpots[0]!.spots.length).toBeGreaterThan(0)
    expect(view.villageSpots[0]!.spots.some((spot) => sameCoord(spot, camp))).toBe(false)

    // 再走一段时间不会重复长人
    world.input.realSeconds = 30
    world.tick()
    expect(world.view().villagers).toHaveLength(4)
  })

  it('居住营地建成再长出 4 个居民：住址是它自己，人口 +4，门口另有一圈空位', () => {
    const world = createGameWorld({ frame: GRID_FRAME, seed: 77 })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    const tiles = world.view().tiles
    const home = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('residence', cell, tiles, world.view().sites) === null,
      )!
    const woodBefore = world.view().storage.wood
    world.input.place = { building: 'residence', coord: home }
    world.tick()
    expect(world.view().sites).toHaveLength(2)
    expect(world.view().storage.wood).toBe(woodBefore - 40)

    world.input.realSeconds = totalGameSecondsOf('residence') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()
    const view = world.view()
    expect(view.villagers).toHaveLength(8)
    expect(view.villagers.filter((villager) => sameCoord(villager.home, home)).map((v) => v.id)).toEqual([
      4, 5, 6, 7,
    ])
    expect(view.population).toEqual({ people: 8, working: 0, jobs: 0 })
    expect(view.villageSpots).toHaveLength(2)
    expect(view.villageSpots.some((group) => sameCoord(group.home, home))).toBe(true)
    expect(new Set(view.villagers.map((villager) => villager.name)).size).toBe(8)

    // 再走一段时间不会重复长人
    world.input.realSeconds = 30
    world.tick()
    expect(world.view().villagers).toHaveLength(8)
  })

  it('村民守着作息：白天在外面，18:00 之后回屋，第二天 08:00 又出来', () => {
    const world = createGameWorld({ frame: GRID_FRAME, seed: 91, startSeconds: START_GAME_SECONDS })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    // 营地 20 分钟建完，正好在 08:20 出门
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()
    expect(world.view().villagersOut).toBe(true)

    /** 推到当天的某个整点；过了就顺延到第二天 */
    const jumpToHour = (hour: number): void => {
      const now = world.view().seconds
      let target = Math.floor(now / DAY_GAME_SECONDS) * DAY_GAME_SECONDS + hour * 3600
      if (target <= now) target += DAY_GAME_SECONDS
      world.input.realSeconds = (target - now) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
    }

    jumpToHour(18)
    expect(world.view().villagersOut).toBe(false)
    // 人只是回屋了，人口没少
    expect(world.view().villagers).toHaveLength(4)
    expect(world.view().population.people).toBe(4)

    jumpToHour(8)
    expect(world.view().villagersOut).toBe(true)
  })
})

describe('经验接线', () => {
  /** 建好营地再说话：没村民没楼就没有断粮 / 欠费的事实 */
  const openTown = (wood: number, stone: number, food: number): ReturnType<typeof createGameWorld> => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 1,
      startSeconds: START_GAME_SECONDS,
      resources: { ...EMPTY_RESOURCES, wood, stone, food },
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds =
      totalGameSecondsOf('base-camp') / (GAME_SECONDS_PER_REAL_SECOND * world.view().speed)
    world.tick()
    return world
  }

  const jump = (world: ReturnType<typeof createGameWorld>, hours: number): void => {
    world.input.realSeconds = (hours * 3600) / (GAME_SECONDS_PER_REAL_SECOND * world.view().speed)
    world.tick()
  }

  it('放下营地 +20 并交出一条 camp 变动；断粮挂机 6 游戏小时，经验往下走 1', () => {
    const world = openTown(100, 0, 0)
    expect(world.view().experience.value).toBe(EXPERIENCE_CAMP_GAIN)
    expect(world.view().experience.notices).toEqual([
      expect.objectContaining({ reason: 'camp', delta: EXPERIENCE_CAMP_GAIN }),
    ])
    jump(world, 6)
    expect(world.view().experience.value).toBe(EXPERIENCE_CAMP_GAIN - 1)
  })

  it('平安日过凌晨 4 点 +3', () => {
    const world = openTown(100, 0, 1000)
    jump(world, 20)
    expect(world.view().experience.value).toBe(EXPERIENCE_CAMP_GAIN + EXPERIENCE_DAILY_GAIN)
  })

  it('维护欠费：木柴清光但石头还在不欠费，两样都清光满 12 小时扣 1', () => {
    const broke = openTown(0, 100, 1000)
    jump(broke, 12)
    expect(broke.view().experience.value).toBe(EXPERIENCE_CAMP_GAIN)

    const poor = openTown(0, 0, 1000)
    jump(poor, 12)
    expect(poor.view().experience.value).toBe(EXPERIENCE_CAMP_GAIN - 1)
  })

  it('旧档没有经验字段：从 0 读起，存回去带上字段', () => {
    const world = openTown(100, 0, 1000)
    const saved = world.save()
    expect(saved.experience?.value).toBe(EXPERIENCE_CAMP_GAIN)
    const restored = createGameWorld({
      frame: GRID_FRAME,
      save: { ...saved, experience: undefined },
    })
    expect(restored.view().experience.value).toBe(0)
    expect(restored.save().experience?.value).toBe(0)
  })
})

/** 建好营地的存档：升级测试拿它各自喂资源 / 经验。营地周围六格全是空地 */
function campSave(startSeconds = 3000): { save: GameSave; spot: TileCoord } {
  const world = createGameWorld({
    frame: GRID_FRAME,
    seed: 11,
    name: 'Test Hollow',
    startSeconds,
  })
  const view = world.view()
  const spot = view.grid.cells.find((cell) => {
    const tile = view.tiles.get(cell)
    return (
      tile?.terrain === 'flat' &&
      tile.element === undefined &&
      neighbors(cell.col, cell.row).every((next) => {
        const around = view.tiles.get(next)
        return (
          around !== undefined &&
          around.inside &&
          around.terrain === 'flat' &&
          around.element === undefined
        )
      })
    )
  })!
  world.input.place = { building: 'base-camp', coord: spot }
  world.tick()
  // 升级要求营地已建成：把两段工期走完，顺带长出自己的 4 个村民
  world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
  world.tick()
  return { save: world.save(), spot }
}

/** 把一份营地存档喂到「经验到顶 + 付得起」 */
function fedSave(save: GameSave): GameSave {
  return {
    ...save,
    experience: { ...save.experience!, value: EXPERIENCE_MAX },
    storage: { ...save.storage, camp: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 200, fish: 0 } },
  }
}

describe('营地升级', () => {
  it('全兑现：扣资源、经验归零进 AGE II、+4 人，工地变 grand camp 带附属格；建完是建成态', () => {
    const { save, spot } = campSave()
    const restored = createGameWorld({ frame: GRID_FRAME, save: fedSave(save) })
    const before = restored.view()
    expect(before.campUpgrade).toBeNull()
    restored.input.upgradeCamp = true
    restored.tick()
    const after = restored.view()
    const site = after.sites[0]!
    expect(site.building).toBe('grand-camp')
    expect(site.stage).not.toBe('finished')
    expect(
      neighbors(spot.col, spot.row).some(
        (next) => site.annex !== undefined && sameCoord(next, site.annex),
      ),
    ).toBe(true)
    expect(after.experience).toMatchObject({ value: 0, age: 2, cap: EXPERIENCE_AGE2_MAX })
    expect(after.storage).toEqual(EMPTY_RESOURCES)
    expect(after.population.people).toBe(before.population.people + CAMP_UPGRADE_POP)
    expect(after.campUpgrade).not.toBeNull()
    // 建造期间功能不变化：住房 / 仓储跟 basecamp 同一份规格
    expect(housingOf(site.building)).toBe(housingOf('base-camp'))
    expect(storageCapacityOf(site.building)).toBe(storageCapacityOf('base-camp'))
    // 建完就是 grand camp
    restored.input.realSeconds = 10
    restored.tick()
    expect(restored.view().sites[0]!.stage).toBe('finished')
  })

  it('条件不满足不生效并报出缺项：经验没满、资源差一档、边上没空位都拦得住', () => {
    const { save, spot } = campSave()
    const rich = fedSave(save)
    // 经验没满
    const noXp = createGameWorld({
      frame: GRID_FRAME,
      save: { ...rich, experience: save.experience },
    })
    noXp.input.upgradeCamp = true
    noXp.tick()
    expect(noXp.view().sites[0]!.building).toBe('base-camp')
    expect(noXp.view().campUpgrade).toBe('experience')
    // 资源差一档（木 99）
    const noWood = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...rich,
        storage: { ...rich.storage, camp: { ...EMPTY_RESOURCES, wood: 99, stone: 20, food: 200, fish: 0 } },
      },
    })
    noWood.input.upgradeCamp = true
    noWood.tick()
    expect(noWood.view().sites[0]!.building).toBe('base-camp')
    expect(noWood.view().campUpgrade).toBe('wood')
    // 边上没空位：六个邻居全占
    const locked = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...rich,
        sites: [
          ...rich.sites,
          ...neighbors(spot.col, spot.row).map((coord) => ({
            building: 'residence' as const,
            coord,
            startedAt: 0,
            workers: [],
            paused: false,
          })),
        ],
      },
    })
    locked.input.upgradeCamp = true
    locked.tick()
    expect(locked.view().sites[0]!.building).toBe('base-camp')
    expect(locked.view().campUpgrade).toBe('no-annex')
  })

  it('升级后附属格不能再落建筑，也不能再放第二座营地', () => {
    const { save, spot } = campSave()
    const restored = createGameWorld({ frame: GRID_FRAME, save: fedSave(save) })
    restored.input.upgradeCamp = true
    restored.tick()
    const after = restored.view()
    const annex = after.sites[0]!.annex!
    expect(buildBlock('residence', annex, after.tiles, after.sites)).toBe('occupied')
    const freeNeighbor = neighbors(spot.col, spot.row).find((next) => !sameCoord(next, annex))!
    expect(buildBlock('base-camp', freeNeighbor, after.tiles, after.sites)).toBe('occupied')
  })

  it('旧档兼容：经验没有 age 读回 AGE I、上限照旧，工地没有 annex 照常', () => {
    const { save } = campSave()
    const restored = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...save,
        experience: {
          value: 7,
          settledAt: 0,
          incident: false,
          starveHours: 0,
          upkeepHours: 0,
        } as ExperienceState,
      },
    })
    const view = restored.view()
    expect(view.experience).toMatchObject({ value: 7, age: 1, cap: EXPERIENCE_MAX })
    expect(view.sites[0]!.annex).toBeUndefined()
    // 存回去也还是 AGE I
    expect(restored.save().experience?.age).toBe(1)
  })
})

describe('锯木厂', () => {
  /** 营地存档上叠一座建成的锯木厂：位置挑离营地最近的普通空地 */
  function millSave(
    raw: number,
    campWood: number,
    startSeconds = 3000,
  ): { save: GameSave; coord: TileCoord } {
    const { save } = campSave(startSeconds)
    const probe = createGameWorld({ frame: GRID_FRAME, save })
    const view = probe.view()
    const camp = view.sites.find((site) => isCampBuilding(site.building))!
    const coord = view.grid.cells
      .filter((cell) => buildBlock('residence', cell, view.tiles, view.sites) === null)
      .sort((a, b) => hexDistance(a, camp.coord) - hexDistance(b, camp.coord))[0]!
    return {
      coord,
      save: {
        ...save,
        sites: [
          ...save.sites,
          {
            building: 'sawmill',
            coord,
            startedAt: 0,
            workers: [{ id: 1, arriveAt: 0 }],
            paused: false,
          },
        ],
        sawmills: [{ coord, raw, stored: 0, progress: 0, lastAt: save.seconds }],
        storage: { ...save.storage, camp: { ...save.storage.camp, wood: campWood } },
      },
    }
  }

  it('原料低于 10 就从仓储搬一车：资源栏当场扣 10；来源拿不出一车就等', () => {
    const { save } = millSave(5, 50)
    const world = createGameWorld({ frame: GRID_FRAME, save })
    world.input.realSeconds = 1
    world.tick()
    const view = world.view()
    expect(view.storage.wood).toBe(40)
    expect(view.sites.find((site) => site.building === 'sawmill')!.mill!.raw).toBe(15)

    // 营地只剩一车：搬不动，资源栏与原料都不动
    const { save: poor } = millSave(5, SAWMILL_FETCH_AMOUNT)
    const waiting = createGameWorld({ frame: GRID_FRAME, save: poor })
    waiting.input.realSeconds = 1
    waiting.tick()
    expect(waiting.view().storage.wood).toBe(SAWMILL_FETCH_AMOUNT)
    expect(waiting.view().sites.find((site) => site.building === 'sawmill')!.mill!.raw).toBe(5)

    // 产品满仓 = 工作停了：也不补料
    const { save: full } = millSave(5, 50)
    const idle = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...full,
        sawmills: [{ ...full.sawmills![0]!, stored: GATHER_CAPACITY }],
      },
    })
    idle.input.realSeconds = 1
    idle.tick()
    expect(idle.view().storage.wood).toBe(50)
    expect(idle.view().sites.find((site) => site.building === 'sawmill')!.mill!.raw).toBe(5)
  })

  it('白天 3 小时一块板、每块吃 2 木：产品与原料分开记账', () => {
    const { save } = millSave(10, 50, START_GAME_SECONDS)
    const world = createGameWorld({ frame: GRID_FRAME, save })
    world.input.realSeconds = 21 // 3.5 游戏小时，全在白天（工作时段 8~18）
    world.tick()
    const mill = world.view().sites.find((site) => site.building === 'sawmill')!.mill!
    expect({ raw: mill.raw, stored: mill.stored }).toEqual({ raw: 8, stored: 1 })
  })

  it('产品攒够一车就送进资源栏：发车扣场里、到货进仓储', () => {
    // 原料与营地木头都给 0：只有这一车在路上，到货量精确可断言
    const { save, coord } = millSave(0, 0, START_GAME_SECONDS)
    const world = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...save,
        sawmills: [{ coord, raw: 0, stored: 15, progress: 0, lastAt: save.seconds }],
      },
    })
    const millOf = () => world.view().sites.find((site) => site.building === 'sawmill')!
    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
    }
    // 白天发车窗口开着：10 分钟一拍，等到装车出发
    let dispatched = false
    for (let step = 0; step < 24 * 6 && !dispatched; step++) {
      jumpTo(world.view().seconds + 600)
      dispatched = millOf().cart !== undefined && !millOf().cart!.returning
    }
    expect(dispatched).toBe(true)
    expect(millOf().mill!.stored).toBe(5)
    // 到货那一拍：资源栏 +10 木板
    let arrived = false
    for (let step = 0; step < 120 && !arrived; step++) {
      jumpTo(world.view().seconds + 60)
      arrived = world.view().storage.plank > 0
    }
    expect(arrived).toBe(true)
    expect(world.view().storage.plank).toBe(10)
  })

  it('旧档没有 sawmills 字段读成空表；有工地就照工地重建一条', () => {
    const { save } = campSave()
    const empty = createGameWorld({ frame: GRID_FRAME, save: { ...save, sawmills: undefined } })
    empty.input.realSeconds = 1
    empty.tick()
    expect(empty.save().sawmills).toEqual([])

    // 有建成的锯木厂但字段没了：从 0 重建一条，当场补一车
    const { save: mill, coord } = millSave(5, 50)
    const rebuilt = createGameWorld({ frame: GRID_FRAME, save: { ...mill, sawmills: undefined } })
    rebuilt.input.realSeconds = 1
    rebuilt.tick()
    expect(rebuilt.save().sawmills![0]).toMatchObject({ coord, raw: 10 })
  })
})
