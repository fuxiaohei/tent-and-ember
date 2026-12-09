import { describe, expect, it } from 'vitest'
import {
  BUILD_SPECS,
  DEFAULT_RESOURCES,
  DAY_GAME_SECONDS,
  DAYS_PER_SEASON,
  CAMP_UPGRADE_POP,
  EXPERIENCE_AGE2_MAX,
  GREAT_CAMP_UPGRADE_COST,
  EXPERIENCE_CAMP_GAIN,
  EXPERIENCE_DAILY_GAIN,
  EXPERIENCE_MAX,
  EXPERIENCE_UNLOCK_CAP,
  EXPERIENCE_UNLOCK_GAIN,
  GAME_SECONDS_PER_REAL_SECOND,
  CART_LOAD,
  CART_DEPART_JITTER,
  GATHER_CAPACITY,
  SAWMILL_FETCH_AMOUNT,
  SMOKEHOUSE_FETCH_AMOUNT,
  START_GAME_SECONDS,
  VILLAGERS_PER_HOME,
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
import { omenOf, omenSeasonOf } from '@src/game/core/omen'
import { efficiencyOf, moodRateOf } from '@src/game/core/efficiency'
import { hexDistance, localKey, neighbors, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { roadPath } from '@src/game/core/hex/roads'
import { accessTileOf } from '@src/game/core/hex/coverage'
import { DEFAULT_SPEED } from '@src/game/core/gameTime'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { tileWoodOf } from '@src/game/core/hex/props'
import { isWalkable, shortestWalk } from '@src/game/core/hex/reach'
import { EMPTY_RESOURCES, FLAT_TREND, storageTotal } from '@src/game/core/resources'
import { parseSave, serializeSave, type GameSave } from '@src/game/core/save'
import { DEFAULT_MEAL_KINDS, type MealKind } from '@src/game/core/consumption'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import { createGameWorld } from '@src/game/world/gameWorld'
import type { SmokehouseWork } from '@src/game/world/schema'
import { advanceTo, freeSpot, placeCamp } from './harness'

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
    // 视图里的时钟按 10 分钟整点向下取
    expect(world.view().clock).toEqual({ hours: 0, minutes: 20 })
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

    // 非法的现实时长不推进时间
    const settled = world.view().seconds
    world.input.realSeconds = Number.NaN
    world.tick()
    expect(world.view().seconds).toBe(settled)
  })

  it('人口按 12 小时吃一餐：食物 / 鱼从仓储扣；冬天另扣柴火，仓储空时只记缺口不出负数', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      startSeconds: START_GAME_SECONDS,
    })
    placeCamp(world)

    const jumpTo = (target: number): void => advanceTo(world, target)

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

    // 一次跨过 18 个餐点推到次日 08:00：每餐各结算一次，不补扣
    jumpTo(START_GAME_SECONDS + DAY_GAME_SECONDS)
    expect(world.view().meal).toMatchObject({
      at: DAY_GAME_SECONDS + START_GAME_SECONDS,
      unfed: 0,
      cold: 0,
    })
    expect(world.view().meal.food).toBeCloseTo(4 / 12)
    expect(world.view().storage.food).toBeCloseTo(DEFAULT_RESOURCES.food - 8)

    {
      const winter = 3 * DAYS_PER_SEASON * DAY_GAME_SECONDS
      // 柴火受冬景（暖冬 / 严冬）影响：挑一个第 1 年年景不落冬天的种子，这条测的是基础消耗
      let seed = 1
      while (omenSeasonOf(omenOf(seed, 1)) === 'winter') seed += 1
      const world = createGameWorld({
        frame: GRID_FRAME,
        seed,
        startSeconds: winter + START_GAME_SECONDS,
      })
      placeCamp(world)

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

      // 仓储空时记缺口：扣到 0 为止，不出现负数
      const empty = createGameWorld({
        frame: GRID_FRAME,
        seed: 77,
        startSeconds: START_GAME_SECONDS,
        resources: EMPTY_RESOURCES,
      })
      const emptyCamp = empty
        .view()
        .grid.cells.find((cell) => buildBlock('base-camp', cell, empty.view().tiles, []) === null)!
      empty.input.place = { building: 'base-camp', coord: emptyCamp }
      empty.tick()
      empty.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
      empty.tick()
      empty.input.realSeconds =
        (12 * 3600 - empty.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      empty.tick()
      expect(empty.view().meal).toMatchObject({ food: 0, fish: 0 })
      expect(empty.view().meal.unfed).toBeCloseTo(4 / 12)
      expect(empty.view().storage).toMatchObject({ wood: 0, stone: 0, food: 0, fish: 0 })
    }
  })


  it('建筑日常维护：每座每天 1 点木柴、每两座向上取整 1 点石头，只算建成的；扣到 0 为止', () => {
    // seed 1：这张图放得下五座仓库（77 那张的营地口袋太小）
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 1,
      resources: { ...EMPTY_RESOURCES, wood: 600, stone: 200, food: 1000, fish: 0 },
    })
    placeCamp(world)

    // 五座仓库：4 个工人各盖一座，第五座没工人，永远停在地基
    for (let at = 0; at < 5; at++) {
      const spot = freeSpot(world.view(), 'warehouse')!

      world.input.place = { building: 'warehouse', coord: spot }
      world.tick()
    }
    const jumpTo = (target: number): void => advanceTo(world, target)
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

    // 扣到 0 为止：石头只有 1 点，归 0 后不再往下扣
    const bare = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      startSeconds: START_GAME_SECONDS,
      resources: { ...EMPTY_RESOURCES, wood: 10, stone: 1, food: 500, fish: 0 },
    })
    const bareCamp = bare
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, bare.view().tiles, []) === null)!
    bare.input.place = { building: 'base-camp', coord: bareCamp }
    bare.tick()
    bare.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    bare.tick()
    const bareBefore = bare.view().storage
    bare.input.realSeconds = (2 * DAY_GAME_SECONDS) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
    bare.tick()
    const bareAfter = bare.view().storage
    expect(bareBefore.wood - bareAfter.wood).toBeCloseTo(2)
    expect(bareAfter.stone).toBeCloseTo(0)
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

  it('市场落下就定商队出现点：贴边那格不许再盖，存档带上、旧档按规则补算', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      resources: { ...EMPTY_RESOURCES, wood: 200, stone: 100, food: 100 },
    })
    placeCamp(world)
    const market = freeSpot(world.view(), 'market')!
    world.input.place = { building: 'market', coord: market }
    world.tick()
    const view = world.view()
    const post = view.caravanPost
    const sitesAfter = view.sites.length

    // 出现点那格再盖仓库：拦「occupied」，工地数不变
    world.input.place = { building: 'warehouse', coord: post! }
    world.tick()
    const blocked = world.view().sites.length === sitesAfter

    // 存档带上（过一遍 JSON 校验也认）；0.2.7-2 的旧档只有格子、或干脆没带，载入都能补回同一个格
    const saved = world.save()
    const roundTripped = parseSave(serializeSave(saved))
    const { caravanPost: _dropped, ...oldSave } = saved
    const restored = createGameWorld({ frame: GRID_FRAME, save: oldSave })
    const legacy = createGameWorld({ frame: GRID_FRAME, save: { ...oldSave, caravanPost: post } })
    // 出现点到市场通一条土路；旧档把路段抹了，读档也会补回来
    const linked = post !== null && roadPath(post, market, world.view().roads).length > 0
    const stripped = createGameWorld({ frame: GRID_FRAME, save: { ...oldSave, roads: [] } })
    const backfilledRoad =
      post !== null && roadPath(post, market, stripped.view().roads).length > 0
    expect({
      picked: post !== null,
      onEdge:
        post !== null &&
        neighbors(post.col, post.row).some((next) => view.tiles.get(next)?.inside !== true),
      blocked,
      linked,
      backfilledRoad,
      saved: roundTripped?.caravanPost,
      backfilled: restored.view().caravanPost,
      legacyShape: legacy.view().caravanPost,
    }).toEqual({
      picked: true,
      onEdge: true,
      blocked: true,
      linked: true,
      backfilledRoad: true,
      saved: expect.objectContaining({ coord: post }),
      backfilled: post,
      legacyShape: post,
    })
  })

  it('旧档的出现点走不到市场：读档重挑一个走得到的，落成时刻不动', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      resources: { ...EMPTY_RESOURCES, wood: 200, stone: 100, food: 100 },
    })
    placeCamp(world)
    const market = freeSpot(world.view(), 'market')!
    world.input.place = { building: 'market', coord: market }
    world.tick()
    const view = world.view()
    // 市场走不到的一格：地图外、六邻也全在图外的死角
    let dead: TileCoord | null = null
    for (let row = 0; row < GRID_FRAME.rows && dead === null; row++) {
      for (let col = 0; col < GRID_FRAME.cols; col++) {
        const cell = { col, row }
        if (view.tiles.get(cell)?.inside === true) continue
        if (neighbors(col, row).some((next) => view.tiles.get(next)?.inside === true)) continue
        dead = cell
        break
      }
    }
    const saved = { ...world.save(), caravanPost: { coord: dead ?? market, placedAt: 987 } }
    const restored = createGameWorld({ frame: GRID_FRAME, save: saved })
    const back = restored.view().caravanPost
    const spot = restored.save().caravanPost ?? null
    expect({
      found: dead !== null,
      moved: back !== null && !sameCoord(back, dead),
      reachable: back !== null && shortestWalk(back, [market], restored.view().tiles).length > 0,
      placedAt: spot !== null && 'placedAt' in spot ? spot.placedAt : null,
    }).toEqual({ found: true, moved: true, reachable: true, placedAt: 987 })
  })

  it('伐木场只能落在林子边上；没有闲人时一直停在地基，也不占别的建筑', () => {
    // 木头给够：后面还要验采石场落不下是地形 / 岗位的原因，而不是钱
    const world = createGameWorld({
      frame: GRID_FRAME,
      resources: { ...EMPTY_RESOURCES, wood: 200, stone: 0, food: 100, fish: 0 },
    })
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

    // 采石场同理：贴石头 + 没闲人停在地基
    const stoneAway = world
      .view()
      .grid.cells.find((cell) => buildBlock('quarry', cell, tiles, []) === 'no-stones')
    expect(stoneAway).toBeDefined()
    world.input.place = { building: 'quarry', coord: stoneAway! }
    world.tick()
    expect(world.view().sites).toHaveLength(1)

    const stony = freeSpot(world.view(), 'quarry')!

    world.input.place = { building: 'quarry', coord: stony }
    world.tick()
    expect(world.view().sites[1]).toMatchObject({
      building: 'quarry',
      stage: 'foundation',
      startedAt: null,
      workers: [],
    })
    world.input.realSeconds = (24 * 3600) / (GAME_SECONDS_PER_REAL_SECOND)
    world.tick()
    expect(world.view().sites[1]?.stage).toBe('foundation')
    expect(world.view().sites[1]?.progress).toBe(0)
  })

  it('伐木场派两个闲人：到岗前停在地基，满员才动工，建成后两人成为工人', () => {
    const world = createGameWorld({ frame: GRID_FRAME, seed: 77 })
    placeCamp(world)
    expect(world.view().villagers).toHaveLength(4)

    const spot = freeSpot(world.view(), 'lumber-camp')!

    world.input.place = { building: 'lumber-camp', coord: spot }
    world.tick()

    const placed = world.view()
    const site = placed.sites.find((candidate) => candidate.building === 'lumber-camp')!
    // 谁先上按「对口先上」（core 有专测）；这里管的是人数、到岗与工作地
    expect(site.workers).toHaveLength(2)
    expect(site.workers.map((worker) => worker.arriveAt)).toEqual([
      site.startedAt,
      site.startedAt,
    ])
    expect(site.startedAt).toBeGreaterThan(placed.seconds)
    expect(site.stage).toBe('foundation')
    expect(site.working).toBe(false)
    expect(placed.population).toEqual({ people: 4, working: 2, jobs: 2 })
    for (const worker of site.workers) {
      expect(placed.villagers.find((villager) => villager.id === worker.id)?.workplace).toEqual(spot)
    }

    /** 推到指定游戏秒；目标必须比现在晚 */
    const jumpTo = (target: number): void => advanceTo(world, target)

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
    placeCamp(world)

    const spot = freeSpot(world.view(), 'lumber-camp')!

    world.input.place = { building: 'lumber-camp', coord: spot }
    world.tick()

    /** 推到指定游戏秒；目标必须比现在晚 */
    const jumpTo = (target: number): void => advanceTo(world, target)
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

    // 白天的下一个游戏小时 1 点 × 这座的效率（特质 × 心情，含在岗工人的特质均值），树还在
    const rate = efficiencyOf(
      'lumber-camp',
      lumberOf(finished).workers,
      finished.villagers,
      finished.seconds,
      (villager) => moodRateOf(villager.mood),
    )
    jumpTo(finished.seconds + 3600)
    const after = world.view()
    expect(lumberOf(after).harvest?.stored).toBeCloseTo(rate)
    expect(lumberOf(after).harvest?.remaining).toBe(Math.floor(targetWood - rate))
    expect(after.props.trees.some((tree) => sameCoord(tree, target))).toBe(true)

    // 趋势把场里还没送走的木头算进来：仓储数字不动，持有量在涨；
    // 连着两个整点采样都在涨，方向翻上来了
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

  it('伐木场攒满一车送营地：到货 +10，门槛没到不发、攒过头立刻发并重抽', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      startSeconds: START_GAME_SECONDS,
    })
    placeCamp(world)

    const spot = freeSpot(world.view(), 'lumber-camp')!

    world.input.place = { building: 'lumber-camp', coord: spot }
    world.tick()

    const jumpTo = (target: number): void => advanceTo(world, target)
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

    {
      const world = createGameWorld({
        frame: GRID_FRAME,
        seed: 77,
        startSeconds: START_GAME_SECONDS,
      })
      placeCamp(world)

      const spot = freeSpot(world.view(), 'lumber-camp')!

      world.input.place = { building: 'lumber-camp', coord: spot }
      world.tick()
      const jumpTo = (target: number): void => advanceTo(world, target)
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
    }
  })


  it('仓储只空出一车的位：两座场只发一辆；到货塞不下时剩下退回场里', () => {
    const world = createGameWorld({ frame: GRID_FRAME, seed: 1, startSeconds: START_GAME_SECONDS })
    placeCamp(world)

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
    const jumpTo = (target: number): void => advanceTo(world, target)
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

    {
      const world = createGameWorld({
        frame: GRID_FRAME,
        seed: 77,
        resources: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 0, fish: 0 },
      })
      const camp = placeCamp(world)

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
      const jumpTo = (target: number): void => advanceTo(world, target)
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
    }
  })

  it('发车跟着各自建筑的工作时段：伐木场改成 20~04 后，夜里照样发车', () => {
    // 临时改这一座的配置，跑完删掉；其余建筑仍是默认 8~18
    const spec = BUILD_SPECS['lumber-camp'] as { workHours?: WorkHours }
    spec.workHours = { start: 20, end: 4 }
    try {
      const world = createGameWorld({ frame: GRID_FRAME, seed: 1, startSeconds: START_GAME_SECONDS })
      placeCamp(world)

      const spot = freeSpot(world.view(), 'lumber-camp')!

      world.input.place = { building: 'lumber-camp', coord: spot }
      world.tick()
      const jumpTo = (target: number): void => advanceTo(world, target)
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
    const camp = placeCamp(world)

    const tiles = world.view().tiles
    const lumberSpot = freeSpot(world.view(), 'lumber-camp')!

    world.input.place = { building: 'lumber-camp', coord: lumberSpot }
    world.tick()

    const jumpTo = (target: number): void => advanceTo(world, target)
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
    placeCamp(world)

    const spot = freeSpot(world.view(), 'quarry')!

    world.input.place = { building: 'quarry', coord: spot }
    world.tick()

    const jumpTo = (target: number): void => advanceTo(world, target)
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

    // 白天每 2 游戏小时 1 点 × 这座的效率（特质 × 心情）
    const rate = efficiencyOf(
      'quarry',
      quarry.workers,
      world.view().villagers,
      world.view().seconds,
      (villager) => moodRateOf(villager.mood),
    )
    const woodBefore = world.view().storage.wood
    const stoneBefore = world.view().storage.stone
    jumpTo(world.view().seconds + 4 * 3600)
    expect(quarryOf(world.view()).harvest!.stored).toBeCloseTo(2 * rate)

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

    const spot = freeSpot(world.view(), 'lumber-camp')!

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
    placeCamp(world)

    for (let index = 0; index < 3; index++) {
      const spot = freeSpot(world.view(), 'lumber-camp')!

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

  it('渔场落在靠岸湖面：路段从岸上接进来；捞鱼攒满一车送进仓储', () => {
    const world = createGameWorld({ frame: GRID_FRAME })
    const tiles = world.view().tiles
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    const lake = freeSpot(world.view(), 'fishery')!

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

    {
      const world = createGameWorld({
        frame: GRID_FRAME,
        startSeconds: START_GAME_SECONDS,
      })
      placeCamp(world)

      const tiles = world.view().tiles
      const lake = freeSpot(world.view(), 'fishery')!

      world.input.place = { building: 'fishery', coord: lake }
      world.tick()

      const jumpTo = (target: number): void => advanceTo(world, target)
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

      // 冬天冻住：目标清空、库存不涨；春天解冻重新挑鱼
      const season = DAYS_PER_SEASON * DAY_GAME_SECONDS
      const winter = 3 * season
      const spring = 4 * season
      const cold = createGameWorld({ frame: GRID_FRAME, startSeconds: winter - 4 * 3600 })
      const coldCamp = cold
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, cold.view().tiles, []) === null)!
      cold.input.place = { building: 'base-camp', coord: coldCamp }
      cold.tick()
      cold.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
      cold.tick()
      const coldLake = cold
      .view()
      .grid.cells.find((cell) => buildBlock('fishery', cell, cold.view().tiles, cold.view().sites) === null)!
      cold.input.place = { building: 'fishery', coord: coldLake }
      cold.tick()
      const jumpCold = (target: number): void => {
      cold.input.realSeconds =
        (target - cold.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      cold.tick()
      }
      const coldFishery = () => cold.view().sites.find((site) => site.building === 'fishery')!
      jumpCold(coldFishery().startedAt! + totalGameSecondsOf('fishery'))
      expect(coldFishery().stage).toBe('finished')

      jumpCold(winter + 8 * 3600)
      const frozen = coldFishery().harvest!
      expect(frozen.target).toBeNull()
      const frozenStored = frozen.stored
      jumpCold(winter + 20 * 3600)
      expect(coldFishery().harvest!.stored).toBe(frozenStored)
      jumpCold(spring + 8 * 3600)
      expect(coldFishery().harvest!.target).not.toBeNull()
      expect(coldFishery().harvest!.stored).toBeGreaterThan(frozenStored)
    }
  })


  it('种植园：扣费、六邻长田，冬天枯萎 / 停产但存货照常发车，春天补种', () => {
    const season = DAYS_PER_SEASON * DAY_GAME_SECONDS
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      resources: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 0, fish: 0 },
    })
    placeCamp(world)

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

    const jumpTo = (target: number): void => advanceTo(world, target)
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

    // 白天开始采摘：攒够一车就发车，送到仓储食物栏
    const foodBefore = world.view().storage.food
    let cart = false
    for (let hour = 0; hour < 72 && !cart; hour++) {
      jumpTo(world.view().seconds + 3600)
      cart = world.view().sites.find((site) => site.building === 'plantation')!.cart !== undefined
    }
    expect(cart).toBe(true)
    jumpTo(world.view().seconds + 8 * 3600)
    expect(world.view().storage.food).toBeGreaterThan(foodBefore)

    {
      const world = createGameWorld({
        frame: GRID_FRAME,
        seed: 77,
        resources: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 0, fish: 0 },
      })
      placeCamp(world)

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
      const jumpTo = (target: number): void => advanceTo(world, target)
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
    }
  })



  it('建造从仓储扣费：不够就不落，两种都够就各扣', () => {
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

    const lumberSpot = freeSpot(world.view(), 'lumber-camp')!

    world.input.place = { building: 'lumber-camp', coord: lumberSpot }
    world.tick()
    // 默认 50 木，伐木场扣 20
    expect(world.view().sites).toHaveLength(2)
    expect(world.view().storage.wood).toBe(30)

    // 采石场 40 木：不够就不落，资源原样
    const quarrySpot = freeSpot(world.view(), 'quarry')!

    world.input.place = { building: 'quarry', coord: quarrySpot }
    world.tick()
    expect(world.view().sites).toHaveLength(2)
    expect(world.view().storage.wood).toBe(30)

    // 费用两种都够才落地：仓库 50 木 + 10 石，各扣到 0
    const rich = createGameWorld({
      frame: GRID_FRAME,
      seed: 1,
      startSeconds: START_GAME_SECONDS,
      resources: { ...EMPTY_RESOURCES, wood: 50, stone: 10, food: 0, fish: 0 },
    })
    const richCamp = rich
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, rich.view().tiles, []) === null)!
    rich.input.place = { building: 'base-camp', coord: richCamp }
    rich.tick()
    const richWarehouse = rich
      .view()
      .grid.cells.find(
        (cell) => buildBlock('warehouse', cell, rich.view().tiles, rich.view().sites) === null,
      )!
    rich.input.place = { building: 'warehouse', coord: richWarehouse }
    rich.tick()
    expect(rich.view().sites).toHaveLength(2)
    expect(rich.view().storage).toMatchObject({ wood: 0, stone: 0 })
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

    const spot = freeSpot(world.view(), 'lumber-camp')!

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

  it('住址建成才长人：营地 4 个、居住营地再 4 个，各住自己那一格，不会重复长', () => {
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
    const grown = world.view()
    expect(grown.villagers).toHaveLength(4)
    for (const villager of grown.villagers) expect(villager.home).toEqual(camp)
    expect(grown.population).toEqual({ people: 4, working: 0, jobs: 0 })
    // 营地周围站得下：空位圈挂在营地名下、不是营地自己
    expect(grown.villageSpots).toHaveLength(1)
    expect(grown.villageSpots[0]?.home).toEqual(camp)
    expect(grown.villageSpots[0]!.spots.length).toBeGreaterThan(0)
    expect(grown.villageSpots[0]!.spots.some((spot) => sameCoord(spot, camp))).toBe(false)

    // 再走一段时间不会重复长人
    world.input.realSeconds = 30
    world.tick()
    expect(world.view().villagers).toHaveLength(4)

    // 居住营地建成再长出 4 个居民：住址是它自己，人口 +4，门口另有一圈空位
    const home = freeSpot(world.view(), 'residence')!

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

  it('放下营地 +20 并交出一条 camp 变动；断粮满 6 小时、维护欠费满 12 小时各扣 1', () => {
    const world = openTown(100, 0, 0)
    expect(world.view().experience.value).toBe(EXPERIENCE_CAMP_GAIN)
    expect(world.view().experience.notices).toEqual([
      expect.objectContaining({ reason: 'camp', delta: EXPERIENCE_CAMP_GAIN }),
    ])
    jump(world, 6)
    expect(world.view().experience.value).toBe(EXPERIENCE_CAMP_GAIN - 1)

    // 木柴清光但石头还在不欠费；两样都清光满 12 小时扣 1
    const broke = openTown(0, 100, 1000)
    jump(broke, 12)
    expect(broke.view().experience.value).toBe(EXPERIENCE_CAMP_GAIN)

    const poor = openTown(0, 0, 1000)
    jump(poor, 12)
    expect(poor.view().experience.value).toBe(EXPERIENCE_CAMP_GAIN - 1)
  })

  it('平安日过凌晨 4 点 +3', () => {
    const world = openTown(100, 0, 1000)
    jump(world, 20)
    expect(world.view().experience.value).toBe(EXPERIENCE_CAMP_GAIN + EXPERIENCE_DAILY_GAIN)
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
        (next) => site.annexes?.some((annex) => sameCoord(next, annex)) ?? false,
      ),
    ).toBe(true)
    expect(after.experience).toMatchObject({ value: 0, age: 2, cap: EXPERIENCE_AGE2_MAX })
    expect(after.storage).toEqual(EMPTY_RESOURCES)
    expect(after.population.people).toBe(before.population.people + CAMP_UPGRADE_POP)
    expect(after.campUpgrade).not.toBeNull()
    // 建造期间：仓储跟 basecamp 同一份规格；住房是大营规格（升级那刻 +4 人已同址迁入）
    expect(housingOf(site.building)).toBe(housingOf('base-camp') + CAMP_UPGRADE_POP)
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
    expect(view.sites[0]!.annexes).toBeUndefined()
    // 存回去也还是 AGE I
    expect(restored.save().experience?.age).toBe(1)
  })
})

/** 大营已建成、经验满格、资源正好够建镇：建镇测试的起点 */
function greatCampSave(): { save: GameSave; spot: TileCoord; annex: TileCoord } {
  const upgraded = createGameWorld({ frame: GRID_FRAME, save: fedSave(campSave().save) })
  upgraded.input.upgradeCamp = true
  upgraded.tick()
  upgraded.input.realSeconds = totalGameSecondsOf('grand-camp') / GAME_SECONDS_PER_REAL_SECOND
  upgraded.tick()
  const save = upgraded.save()
  const site = save.sites[0]!
  return {
    save: {
      ...save,
      experience: { ...save.experience!, value: EXPERIENCE_MAX },
      // 结算已对齐当前时刻：这一拍不再补扣小时经验，100 才停得住
      consumption: { ...save.consumption, lastMealAt: save.seconds },
      // 资源 150 木正好压线：先记成已达成，这一拍不再送经验把 100 夹回上限
      chronicle: {
        ...save.chronicle!,
        milestones: [...(save.chronicle?.milestones ?? []), { id: 'wood-stock', at: 0 }],
      },
      storage: {
        ...save.storage,
        camp: { ...EMPTY_RESOURCES, ...GREAT_CAMP_UPGRADE_COST },
      },
    },
    spot: site.coord,
    annex: site.annexes![0]!,
  }
}

describe('大营建镇', () => {
  it('一键建镇：扣费、进 AGE III、记 foundedAt、三格 12 床 +4 人，目标条改镇志', () => {
    const { save, spot, annex } = greatCampSave()
    const world = createGameWorld({ frame: GRID_FRAME, save })
    const before = world.view()
    expect(before.greatCampUpgrade).toBeNull()
    expect(before.founded).toBeNull()
    world.input.upgradeGreatCamp = true
    world.tick()
    const after = world.view()
    const site = after.sites[0]!
    expect(site.building).toBe('great-camp')
    expect(site.stage).not.toBe('finished')
    // 保住原来的附格，第三格紧贴主格与附格
    expect(site.annexes).toHaveLength(2)
    expect(site.annexes).toContainEqual(annex)
    expect(hexDistance(site.annexes![0]!, site.annexes![1]!)).toBe(1)
    expect(hexDistance(spot, site.annexes![0]!)).toBe(1)
    expect(hexDistance(spot, site.annexes![1]!)).toBe(1)
    expect(after.experience).toMatchObject({ value: 0, age: 3, cap: EXPERIENCE_MAX })
    expect(after.founded).toMatchObject({ at: after.seconds, days: 1 })
    expect(after.population.people).toBe(before.population.people + CAMP_UPGRADE_POP)
    expect(housingOf('great-camp')).toBe(VILLAGERS_PER_HOME * 3)
    expect(after.homes[0]).toMatchObject({ capacity: VILLAGERS_PER_HOME * 3 })
    expect(after.storage).toEqual(EMPTY_RESOURCES)
    expect(after.goal.kind).toBe('founded')
  })

  it('补人从最大 id 续号：离乡后再建镇，id 与名字都不撞', () => {
    const { save } = greatCampSave()
    const without = {
      ...save,
      villagers: save.villagers.filter((villager) => villager.id !== 1),
    }
    const world = createGameWorld({ frame: GRID_FRAME, save: without })
    world.input.upgradeGreatCamp = true
    world.tick()
    const villagers = world.view().villagers
    expect(villagers).toHaveLength(without.villagers.length + CAMP_UPGRADE_POP)
    expect(new Set(villagers.map((villager) => villager.id)).size).toBe(villagers.length)
    expect(new Set(villagers.map((villager) => villager.name)).size).toBe(villagers.length)
  })

  it('四条各自拒：没建完 / 经验 99 / 缺一种资源 / 没有第三格，建筑都不动', () => {
    const { save, spot, annex } = greatCampSave()
    const base = save.sites[0]!
    const cases: readonly { readonly name: string; readonly save: GameSave; readonly block: string }[] = [
      {
        name: '没建完',
        save: { ...save, sites: [{ ...base, startedAt: save.seconds }] },
        block: 'not-finished',
      },
      {
        name: '经验 99',
        save: { ...save, experience: { ...save.experience!, value: EXPERIENCE_MAX - 1 } },
        block: 'experience',
      },
      {
        name: '缺木头',
        save: {
          ...save,
          storage: {
            ...save.storage,
            camp: { ...save.storage.camp, wood: GREAT_CAMP_UPGRADE_COST.wood! - 1 },
          },
        },
        block: 'wood',
      },
      {
        name: '没有第三格',
        save: {
          ...save,
          sites: [
            base,
            ...neighbors(spot.col, spot.row)
              .filter((next) => hexDistance(next, annex) === 1)
              // 用不触发里程碑的建筑占位：这一拍不送经验，经验才停在 100
              .map((coord) => ({
                building: 'market' as const,
                coord,
                startedAt: 0,
                workers: [],
                paused: false,
              })),
          ],
        },
        block: 'no-annex',
      },
    ]
    for (const entry of cases) {
      const world = createGameWorld({ frame: GRID_FRAME, save: entry.save })
      world.input.upgradeGreatCamp = true
      world.tick()
      expect({
        name: entry.name,
        building: world.view().sites[0]!.building,
        block: world.view().greatCampUpgrade,
      }).toEqual({ name: entry.name, building: 'grand-camp', block: entry.block })
    }
  })

  it('旧档单格 annex 读成 annexes 列表，建镇后仍保住那一格', () => {
    const { save, annex } = greatCampSave()
    const site = save.sites[0]!
    const { annexes: _drop, ...rest } = site
    const legacy = {
      ...save,
      sites: [{ ...rest, annex }],
    } as unknown as GameSave
    const world = createGameWorld({ frame: GRID_FRAME, save: legacy })
    expect(world.view().sites[0]!.annexes).toEqual([annex])
    world.input.upgradeGreatCamp = true
    world.tick()
    expect(world.view().sites[0]!.annexes).toContainEqual(annex)
  })
})

/** 进了 AGE II 的存档：营地升级走完（经验归零、age 2），资源给够建市场与买三张科技；`value` 是读回时的经验 */
function age2Save(value: number): GameSave {
  const upgraded = createGameWorld({ frame: GRID_FRAME, save: fedSave(campSave().save) })
  upgraded.input.upgradeCamp = true
  upgraded.tick()
  const save = upgraded.save()
  return {
    ...save,
    experience: { ...save.experience!, value },
    storage: {
      ...save.storage,
      camp: { ...EMPTY_RESOURCES, wood: 500, stone: 200, food: 500, coin: 500 },
    },
    // 存量已经过 wood-stock / coin-purse 的门槛：这两张按更早达成记，用例只盯解锁送的经验
    chronicle: {
      milestones: [
        { id: 'wood-stock', at: 0 },
        { id: 'coin-purse', at: 0 },
      ],
      deliveries: 0,
      trades: 0,
      tradeValue: 0,
      incidentAt: null,
      festivals: 0,
      petitions: 0,
      orders: 0,
      foundedAt: null,
      events: [],
      departures: 0,
    },
  }
}

describe('AGE II 解锁', () => {
  it('建市场：经验 +10、上限 20 → 40，交出一条 market 变动；经验顶在 20 时再建读数是 30 / 40', () => {
    const world = createGameWorld({ frame: GRID_FRAME, save: age2Save(0) })
    expect(world.view().experience).toMatchObject({ value: 0, age: 2, cap: EXPERIENCE_AGE2_MAX })
    world.input.place = { building: 'market', coord: freeSpot(world.view(), 'market')! }
    world.tick()
    expect(world.view().experience).toMatchObject({
      value: EXPERIENCE_UNLOCK_GAIN,
      cap: EXPERIENCE_AGE2_MAX + EXPERIENCE_UNLOCK_CAP,
    })
    expect(world.view().experience.notices).toEqual([
      expect.objectContaining({ reason: 'market', delta: EXPERIENCE_UNLOCK_GAIN }),
    ])

    // 旧上限已经顶满：先抬上限再给，+10 不被 20 截断
    const full = createGameWorld({ frame: GRID_FRAME, save: age2Save(EXPERIENCE_AGE2_MAX) })
    full.input.place = { building: 'market', coord: freeSpot(full.view(), 'market')! }
    full.tick()
    expect(full.view().experience).toMatchObject({
      value: EXPERIENCE_AGE2_MAX + EXPERIENCE_UNLOCK_GAIN,
      cap: EXPERIENCE_AGE2_MAX + EXPERIENCE_UNLOCK_CAP,
    })
  })

  it('买科技：每张经验 +10、上限 +20，各交一条 tech 变动；三张买齐再建市场，上限到满格', () => {
    const world = createGameWorld({ frame: GRID_FRAME, save: age2Save(0) })
    const caps: number[] = []
    for (const [index, id] of (['tree-planting', 'corn', 'tax'] as const).entries()) {
      world.input.buyTech = id
      world.tick()
      expect(world.view().experience.value).toBe(EXPERIENCE_UNLOCK_GAIN * (index + 1))
      caps.push(world.view().experience.cap)
    }
    expect(caps).toEqual([
      EXPERIENCE_AGE2_MAX + EXPERIENCE_UNLOCK_CAP,
      EXPERIENCE_AGE2_MAX + 2 * EXPERIENCE_UNLOCK_CAP,
      EXPERIENCE_AGE2_MAX + 3 * EXPERIENCE_UNLOCK_CAP,
    ])
    expect(world.view().experience.notices.map((notice) => notice.reason)).toEqual([
      'tech',
      'tech',
      'tech',
    ])

    world.input.place = { building: 'market', coord: freeSpot(world.view(), 'market')! }
    world.tick()
    expect(world.view().experience).toMatchObject({
      value: 4 * EXPERIENCE_UNLOCK_GAIN,
      cap: EXPERIENCE_MAX,
    })
  })

  it('小时结算按派生上限封顶：顶在 20 时买一张科技，平安过 04:00 涨过 20；上限不入档，读回照解锁项算', () => {
    const world = createGameWorld({ frame: GRID_FRAME, save: age2Save(EXPERIENCE_AGE2_MAX) })
    world.input.buyTech = 'corn'
    world.tick()
    // 01:10 往后推 3 小时，跨过 04:00 的日奖励
    world.input.realSeconds = (3 * 3600) / GAME_SECONDS_PER_REAL_SECOND
    world.tick()
    expect(world.view().experience.value).toBe(
      EXPERIENCE_AGE2_MAX + EXPERIENCE_UNLOCK_GAIN + EXPERIENCE_DAILY_GAIN,
    )

    const restored = createGameWorld({ frame: GRID_FRAME, save: world.save() })
    expect(restored.view().experience).toMatchObject({
      value: EXPERIENCE_AGE2_MAX + EXPERIENCE_UNLOCK_GAIN + EXPERIENCE_DAILY_GAIN,
      cap: EXPERIENCE_AGE2_MAX + EXPERIENCE_UNLOCK_CAP,
    })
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
            // 满编 3 人：缺员减产（系数和 ÷ 满编）之后时间断言只在满编时成立
            workers: [
              { id: 1, arriveAt: 0 },
              { id: 2, arriveAt: 0 },
              { id: 3, arriveAt: 0 },
            ],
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
    expect(view.sites.find((site) => site.building === 'sawmill')!.process!.raws[0]!.stored).toBe(15)

    // 营地只剩一车：搬不动，资源栏与原料都不动
    const { save: poor } = millSave(5, SAWMILL_FETCH_AMOUNT)
    const waiting = createGameWorld({ frame: GRID_FRAME, save: poor })
    waiting.input.realSeconds = 1
    waiting.tick()
    expect(waiting.view().storage.wood).toBe(SAWMILL_FETCH_AMOUNT)
    expect(
      waiting.view().sites.find((site) => site.building === 'sawmill')!.process!.raws[0]!.stored,
    ).toBe(5)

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
    expect(idle.view().sites.find((site) => site.building === 'sawmill')!.process!.raws[0]!.stored).toBe(
      5,
    )
  })

  it('锯木厂 3 小时一块板、每块吃 2 木；产品攒够一车送进资源栏', () => {
    const { save } = millSave(10, 50, START_GAME_SECONDS)
    const world = createGameWorld({ frame: GRID_FRAME, save })
    world.input.realSeconds = 21 // 3.5 游戏小时，全在白天（工作时段 8~18）
    world.tick()
    const mill = world.view().sites.find((site) => site.building === 'sawmill')!.process!
    expect({ raw: mill.raws[0]!.stored, stored: mill.stored }).toEqual({ raw: 8, stored: 1 })

    {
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
      const jumpTo = (target: number): void => advanceTo(world, target)
      // 白天发车窗口开着：10 分钟一拍，等到装车出发
      let dispatched = false
      for (let step = 0; step < 24 * 6 && !dispatched; step++) {
        jumpTo(world.view().seconds + 600)
        dispatched = millOf().cart !== undefined && !millOf().cart!.returning
      }
      expect(dispatched).toBe(true)
      expect(millOf().process!.stored).toBe(5)
      // 到货那一拍：资源栏 +10 木板
      let arrived = false
      for (let step = 0; step < 120 && !arrived; step++) {
      jumpTo(world.view().seconds + 60)
      arrived = world.view().storage.plank > 0
      }
      expect(arrived).toBe(true)
      expect(world.view().storage.plank).toBe(10)
    }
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

describe('熏鱼坊', () => {
  /** 营地存档上叠一座建成的熏鱼坊：位置挑离营地最近的普通空地 */
  function shopSave(
    rawWood: number,
    rawFish: number,
    campStock: { wood: number; fish: number } = { wood: 50, fish: 50 },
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
            building: 'smokehouse',
            coord,
            startedAt: 0,
            // 满编 2 人：缺员减产之后时间断言只在满编时成立
            workers: [
              { id: 1, arriveAt: 0 },
              { id: 2, arriveAt: 0 },
            ],
            paused: false,
          },
        ],
        smokehouses: [{ coord, rawWood, rawFish, stored: 0, progress: 0, lastAt: save.seconds }],
        storage: {
          ...save.storage,
          camp: { ...save.storage.camp, wood: campStock.wood, fish: campStock.fish },
        },
      },
    }
  }

  const shopOf = (world: ReturnType<typeof createGameWorld>) =>
    world.view().sites.find((site) => site.building === 'smokehouse')!.process!

  /** 场内原料两栏按木头 / 鱼读 */
  const rawsOf = (world: ReturnType<typeof createGameWorld>): { wood: number; fish: number } => {
    const process = shopOf(world)
    return { wood: process.raws[0]!.stored, fish: process.raws[1]!.stored }
  }

  it('熏鱼坊一趟只补一种、先补存量低的；来源拿不出一车就跳过', () => {
    const { save } = shopSave(5, 5)
    const world = createGameWorld({ frame: GRID_FRAME, save })
    world.input.realSeconds = 1
    world.tick()
    // 平手先木：这一拍只到账木头，鱼与营地鱼都没动
    expect({ raws: rawsOf(world), wood: world.view().storage.wood, fish: world.view().storage.fish }).toEqual({
      raws: { wood: 15, fish: 5 },
      wood: 40,
      fish: 50,
    })
    world.input.realSeconds = 1
    world.tick()
    expect({ raws: rawsOf(world), fish: world.view().storage.fish }).toEqual({
      raws: { wood: 15, fish: 15 },
      fish: 40,
    })

    {
      const { save } = shopSave(3, 8)
      const world = createGameWorld({ frame: GRID_FRAME, save })
      world.input.realSeconds = 1
      world.tick()
      expect(rawsOf(world)).toEqual({ wood: 13, fish: 8 })

      // 木更低，但营地只剩一车（10）不够搬：改补鱼，营地木不动
      const { save: poor } = shopSave(3, 8, { wood: SMOKEHOUSE_FETCH_AMOUNT, fish: 50 })
      const pick = createGameWorld({ frame: GRID_FRAME, save: poor })
      pick.input.realSeconds = 1
      pick.tick()
      expect({ raws: rawsOf(pick), wood: pick.view().storage.wood }).toEqual({
        raws: { wood: 3, fish: 18 },
        wood: SMOKEHOUSE_FETCH_AMOUNT,
      })
    }
  })



  it('熏鱼坊 3 小时一条、每条吃 1 鱼 + 1 木；产品攒够一车送进资源栏', () => {
    const { save } = shopSave(10, 10, { wood: 50, fish: 50 }, START_GAME_SECONDS)
    const world = createGameWorld({ frame: GRID_FRAME, save })
    world.input.realSeconds = 21 // 3.5 游戏小时，全在白天（工作时段 8~18）
    world.tick()
    expect({ raws: rawsOf(world), stored: shopOf(world).stored }).toEqual({
      raws: { wood: 9, fish: 9 },
      stored: 1,
    })

    {
      // 原料与营地都给 0：只有这一车在路上，到货量精确可断言
      const { save, coord } = shopSave(0, 0, { wood: 0, fish: 0 }, START_GAME_SECONDS)
      const world = createGameWorld({
        frame: GRID_FRAME,
        save: {
          ...save,
          smokehouses: [{ coord, rawWood: 0, rawFish: 0, stored: 15, progress: 0, lastAt: save.seconds }],
        },
      })
      const siteOf = () => world.view().sites.find((site) => site.building === 'smokehouse')!
      let dispatched = false
      for (let step = 0; step < 24 * 6 && !dispatched; step++) {
        advanceTo(world, world.view().seconds + 600)
        dispatched = siteOf().cart !== undefined && !siteOf().cart!.returning
      }
      expect(dispatched).toBe(true)
      expect(shopOf(world).stored).toBe(5)
      let arrived = false
      for (let step = 0; step < 120 && !arrived; step++) {
      advanceTo(world, world.view().seconds + 60)
      arrived = world.view().storage['smoked-fish'] > 0
      }
      expect(arrived).toBe(true)
      expect(world.view().storage['smoked-fish']).toBe(CART_LOAD)
    }
  })

  it('熏鱼坊暂停或产品满仓都停下：不进料、原料与仓储不动', () => {
    const { save } = shopSave(5, 5)
    const world = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...save,
        sites: save.sites.map((site) =>
          site.building === 'smokehouse' ? { ...site, paused: true } : site,
        ),
      },
    })
    world.input.realSeconds = 1
    world.tick()
    expect({ raws: rawsOf(world), wood: world.view().storage.wood, fish: world.view().storage.fish }).toEqual({
      raws: { wood: 5, fish: 5 },
      wood: 50,
      fish: 50,
    })

    {
      const { save } = shopSave(9, 15)
      const world = createGameWorld({ frame: GRID_FRAME, save })
      world.input.realSeconds = 1
      world.tick()
      expect({ raws: rawsOf(world), wood: world.view().storage.wood }).toEqual({
        raws: { wood: 19, fish: 15 },
        wood: 40,
      })

      const { save: full, coord } = shopSave(5, 5)
      const idle = createGameWorld({
        frame: GRID_FRAME,
        save: {
          ...full,
          smokehouses: [
            { coord, rawWood: 5, rawFish: 5, stored: GATHER_CAPACITY, progress: 0, lastAt: full.seconds },
          ],
        },
      })
      idle.input.realSeconds = 1
      idle.tick()
      expect({ raws: rawsOf(idle), wood: idle.view().storage.wood, fish: idle.view().storage.fish }).toEqual({
        raws: { wood: 5, fish: 5 },
        wood: 50,
        fish: 50,
      })
    }
  })


  it('车到时仓储塞不下：剩下的退回场里，一个点都不丢', () => {
    const { save, coord } = shopSave(0, 0, { wood: 0, fish: 0 }, START_GAME_SECONDS)
    const camp = save.sites.find((site) => isCampBuilding(site.building))!.coord
    const capacity = BUILD_SPECS['base-camp'].storage!
    const room = 5
    const at = save.seconds
    const saved: GameSave = {
      ...save,
      // 暂停：这一拍不走补料 / 发车，只看到货
      sites: save.sites.map((site) =>
        site.building === 'smokehouse' ? { ...site, paused: true } : site,
      ),
      smokehouses: [
        { coord, rawWood: 0, rawFish: 0, stored: GATHER_CAPACITY, progress: 0, lastAt: at },
      ],
      carts: [
        {
          camp: coord,
          dest: camp,
          kind: 'smoked-fish',
          load: CART_LOAD,
          departAt: at,
          arriveAt: at + 60,
          backAt: at + 120,
          delivered: false,
        },
      ],
      storage: {
        ...save.storage,
        camp: { ...EMPTY_RESOURCES, wood: capacity - room },
      },
      consumption: { ...save.consumption, lastMealAt: at - (at % 3600) },
    }
    const world = createGameWorld({ frame: GRID_FRAME, save: saved })
    world.input.realSeconds = 300 / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
    world.tick()
    const after = world.view()
    expect({
      stores: storageTotal(after.storage),
      shop: shopOf(world).stored,
    }).toEqual({ stores: capacity, shop: GATHER_CAPACITY + CART_LOAD - room })
  })

  it('旧档没有 smokehouses 字段读成空表；有工地就从 0 重建，缺原料字段按 0 补', () => {
    const { save } = campSave()
    const empty = createGameWorld({ frame: GRID_FRAME, save: { ...save, smokehouses: undefined } })
    empty.tick()
    expect(empty.save().smokehouses).toEqual([])

    // 有建成的熏鱼坊但字段没了：从 0 重建一条，当场补一车木头
    const { save: shop, coord } = shopSave(5, 5)
    const rebuilt = createGameWorld({ frame: GRID_FRAME, save: { ...shop, smokehouses: undefined } })
    rebuilt.input.realSeconds = 1
    rebuilt.tick()
    expect(rebuilt.save().smokehouses![0]).toMatchObject({
      coord,
      rawWood: SMOKEHOUSE_FETCH_AMOUNT,
      rawFish: 0,
    })

    // 条目缺原料字段：读成 0，不变成 NaN
    const partial = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...shop,
        smokehouses: [
          { coord, stored: 4, progress: 0, lastAt: shop.seconds } as unknown as SmokehouseWork,
        ],
      },
    })
    expect(partial.save().smokehouses![0]).toMatchObject({ rawWood: 0, rawFish: 0, stored: 4 })
  })
})


describe('口粮选择', () => {
  it('旧档没有 mealChoices、空数组或未知项都读默认，存回去带上字段', () => {
    const { save } = campSave()
    const world = createGameWorld({ frame: GRID_FRAME, save: { ...save, mealChoices: undefined } })
    expect(world.view().mealChoices).toEqual(DEFAULT_MEAL_KINDS)
    expect(world.save().mealChoices).toEqual(DEFAULT_MEAL_KINDS)

    {
      const { save } = campSave()
      const empty = createGameWorld({ frame: GRID_FRAME, save: { ...save, mealChoices: [] } })
      expect(empty.view().mealChoices).toEqual(DEFAULT_MEAL_KINDS)
      const junk = createGameWorld({
        frame: GRID_FRAME,
        save: { ...save, mealChoices: ['coin'] as unknown as MealKind[] },
      })
      expect(junk.view().mealChoices).toEqual(DEFAULT_MEAL_KINDS)
    }
  })


  it('改选择当拍生效；只吃勾选的种类，只勾熏鱼按份扣、食物与鱼不动', () => {
    const { save } = campSave()
    const world = createGameWorld({ frame: GRID_FRAME, save })
    world.input.mealChoices = ['smoked-fish']
    world.tick()
    expect(world.view().mealChoices).toEqual(['smoked-fish'])
    expect(world.save().mealChoices).toEqual(['smoked-fish'])

    {
      const at = 7200
      const { save } = campSave()
      const fed = (choices: readonly MealKind[], stock: { food: number; fish: number }): GameSave => ({
        ...save,
        seconds: at - 600,
        mealChoices: choices,
        consumption: { ...save.consumption, lastMealAt: 3600 },
        storage: {
          ...save.storage,
          camp: { ...save.storage.camp, food: stock.food, fish: stock.fish },
        },
      })
      const run = (choices: readonly MealKind[], stock: { food: number; fish: number }) => {
        const world = createGameWorld({ frame: GRID_FRAME, save: fed(choices, stock) })
        world.input.realSeconds = 1
        world.tick()
        return world.view()
      }
      // 只勾鱼、鱼是空的：食物 100 一点不动，这一餐记 4/12 份缺口
      const fishOnly = run(['fish'], { food: 100, fish: 0 })
      expect(fishOnly.storage.food).toBe(100)
      expect(fishOnly.meal).toMatchObject({ food: 0, fish: 0 })
      expect(fishOnly.meal.unfed).toBeCloseTo(4 / 12)
      // 只勾食物、食物是空的：鱼 50 一点不动
      const foodOnly = run(['food'], { food: 0, fish: 50 })
      expect(foodOnly.storage.fish).toBe(50)
      expect(foodOnly.meal).toMatchObject({ food: 0, fish: 0 })
      expect(foodOnly.meal.unfed).toBeCloseTo(4 / 12)
      // 默认两种都吃：4 人共扣 4/12 份，没缺口
      const both = run(DEFAULT_MEAL_KINDS, { food: 100, fish: 50 })
      expect(both.meal).toMatchObject({ unfed: 0 })
      expect(both.storage.food + both.storage.fish).toBeCloseTo(150 - 4 / 12)
    }

    {
      const at = 7200
      const { save } = campSave()
      const smoked = createGameWorld({
        frame: GRID_FRAME,
        save: {
          ...save,
          seconds: at - 600,
          mealChoices: ['smoked-fish'],
          consumption: { ...save.consumption, lastMealAt: 3600 },
          storage: {
            ...save.storage,
            camp: { ...save.storage.camp, food: 100, fish: 50, 'smoked-fish': 10 },
          },
        },
      })
      smoked.input.realSeconds = 1
      smoked.tick()
      const view = smoked.view()
      // 4 人 × 1/12 份 = 1/3 份；1 条熏鱼顶 3 份 → 吃掉 1/9 条
      expect(view.meal.smokedFish).toBeCloseTo(1 / 9)
      expect(view.meal.unfed).toBeCloseTo(0)
      expect(view.storage['smoked-fish']).toBeCloseTo(10 - 1 / 9)
      expect(view.storage.food).toBe(100)
      expect(view.storage.fish).toBe(50)
    }
  })



})


describe('消耗预估', () => {
  it('消耗预估：营地 + 4 人的每天 / 过冬数字，冬天第三天按剩余天数，建筑加木', () => {
    const { save } = campSave()
    const spring = createGameWorld({ frame: GRID_FRAME, save })
    expect(spring.view().town).toEqual({
      daily: { meals: 8, wood: 1, stone: 1 },
      winterDays: 5,
      winter: { meals: 60, wood: 65, stone: 5 },
    })

    // 加一座建成的仓库：木 +1/天，石两座仍是 1
    const probe = createGameWorld({ frame: GRID_FRAME, save })
    const view = probe.view()
    const camp = view.sites.find((site) => isCampBuilding(site.building))!.coord
    const spot = view.grid.cells
      .filter((cell) => buildBlock('warehouse', cell, view.tiles, view.sites) === null)
      .sort((a, b) => hexDistance(a, camp) - hexDistance(b, camp))[0]!
    const two = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...save,
        sites: [
          ...save.sites,
          { building: 'warehouse', coord: spot, startedAt: 0, workers: [], paused: false },
        ],
      },
    })
    expect(two.view().town.daily).toEqual({ meals: 8, wood: 2, stone: 1 })

    const { save: winterSave } = campSave()
    const winter = createGameWorld({
      frame: GRID_FRAME,
      save: { ...winterSave, seconds: 17 * DAY_GAME_SECONDS + 8 * 3600 },
    })
    expect(winter.view().town).toEqual({
      daily: { meals: 12, wood: 13, stone: 1 },
      winterDays: 3,
      winter: { meals: 36, wood: 39, stone: 3 },
    })
  })
})
