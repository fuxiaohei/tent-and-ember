import { describe, expect, it } from 'vitest'
import {
  BUILD_SPECS,
  DAY_GAME_SECONDS,
  DAYS_PER_SEASON,
  GAME_SECONDS_PER_REAL_SECOND,
  GATHER_CAPACITY,
  START_GAME_SECONDS,
} from '@src/game/core/balance'
import { buildBlock, totalGameSecondsOf } from '@src/game/core/construction'

import { efficiencyOf, moodRateOf } from '@src/game/core/efficiency'
import { hexDistance, neighbors, sameCoord } from '@src/game/core/hex/coords'

import { accessTileOf } from '@src/game/core/hex/coverage'
import { DEFAULT_SPEED } from '@src/game/core/gameTime'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { tileWoodOf } from '@src/game/core/hex/props'
import { isWalkable } from '@src/game/core/hex/reach'
import { EMPTY_RESOURCES } from '@src/game/core/resources'

import { isWaterTerrain } from '@src/game/core/hex/terrain'
import { createGameWorld } from '@src/game/world/gameWorld'

import { advanceTo, freeSpot, placeCamp } from './harness'

describe('采集与渔场', () => {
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
    world.input.realSeconds = (24 * 3600) / GAME_SECONDS_PER_REAL_SECOND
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
    expect(site.workers.map((worker) => worker.arriveAt)).toEqual([site.startedAt, site.startedAt])
    expect(site.startedAt).toBeGreaterThan(placed.seconds)
    expect(site.stage).toBe('foundation')
    expect(site.working).toBe(false)
    expect(placed.population).toEqual({ people: 4, working: 2, jobs: 2 })
    for (const worker of site.workers) {
      expect(placed.villagers.find((villager) => villager.id === worker.id)?.workplace).toEqual(
        spot,
      )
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
    const storedOf = (view: ReturnType<typeof world.view>): number => lumberOf(view).harvest!.stored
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
    expect(roads.some((road) => sameCoord(road.from, shore) || sameCoord(road.to, shore))).toBe(
      true,
    )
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
        .grid.cells.find(
          (cell) => buildBlock('fishery', cell, cold.view().tiles, cold.view().sites) === null,
        )!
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
})
