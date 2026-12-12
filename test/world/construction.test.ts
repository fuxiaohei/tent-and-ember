import { describe, expect, it } from 'vitest'
import {
  DAY_GAME_SECONDS,
  GAME_SECONDS_PER_REAL_SECOND,
  START_GAME_SECONDS,
} from '@src/game/core/balance'
import { buildBlock, totalGameSecondsOf } from '@src/game/core/construction'

import { neighbors, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { roadPath } from '@src/game/core/hex/roads'

import { DEFAULT_SPEED } from '@src/game/core/gameTime'
import { GRID_FRAME } from '@src/game/core/hex/grid'

import { isWalkable, shortestWalk } from '@src/game/core/hex/reach'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { parseSave, serializeSave } from '@src/game/core/save'

import { createGameWorld } from '@src/game/world/gameWorld'

import { freeSpot, placeCamp } from './harness'

describe('建造与住址', () => {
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
      .grid.cells.filter((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)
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

    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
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
    const backfilledRoad = post !== null && roadPath(post, market, stripped.view().roads).length > 0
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
    // 默认 65 木，伐木场扣 20
    expect(world.view().sites).toHaveLength(2)
    expect(world.view().storage.wood).toBe(45)

    // 市场 80 木 + 20 石：不够就不落，资源原样
    const marketSpot = freeSpot(world.view(), 'market')!

    world.input.place = { building: 'market', coord: marketSpot }
    world.tick()
    expect(world.view().sites).toHaveLength(2)
    expect(world.view().storage.wood).toBe(45)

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
    expect(
      view.villagers.filter((villager) => sameCoord(villager.home, home)).map((v) => v.id),
    ).toEqual([4, 5, 6, 7])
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
