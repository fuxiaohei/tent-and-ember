import { describe, expect, it } from 'vitest'
import {
  GAME_SECONDS_PER_REAL_SECOND,
  START_GAME_SECONDS,
  STONE_ROAD_SPEED,
  VILLAGER_TILE_GAME_SECONDS,
  VILLAGER_WORK_WALK_MULTIPLIER,
  DAY_GAME_SECONDS,
} from '@src/game/core/balance'
import { totalGameSecondsOf } from '@src/game/core/construction'
import { initialExperience } from '@src/game/core/experience'
import { CART_EDGE_GAME_SECONDS } from '@src/game/core/hex/delivery'
import { neighbors, sameCoord } from '@src/game/core/hex/coords'
import { isWalkable } from '@src/game/core/hex/reach'
import { routeBetween, routeTravelSeconds, type RoadLink } from '@src/game/core/hex/roads'
import { accessTileOf } from '@src/game/core/hex/coverage'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import type { GameSave } from '@src/game/core/save'
import { DEFAULT_SPEED } from '@src/game/core/gameTime'
import { createGameWorld } from '@src/game/world/gameWorld'
import { advanceTo, freeSpot, openCamp, placeCamp } from './harness'
import { campSave } from './fixtures'

const WORK_EDGE = VILLAGER_TILE_GAME_SECONDS / VILLAGER_WORK_WALK_MULTIPLIER

/** 在营地存档里补一座邻居仓库并接一段路 */
function warehouseSave(base: GameSave, stone: boolean): GameSave {
  const world = createGameWorld({ save: base })
  const camp = world.view().sites.find((site) => sameCoord(site.coord, base.sites[0]!.coord))!
  const coord =
    neighbors(camp.coord.col, camp.coord.row).find((cell) =>
      isWalkable(world.view().tiles.get(cell)),
    ) ?? camp.coord
  const roads: RoadLink[] = [{ from: camp.coord, to: coord }]
  return {
    ...base,
    // 工具架机制 AGE III 才有：仓库补货测试开到 AGE3
    experience: { ...initialExperience(base.seconds), age: 3 },
    sites: [
      ...base.sites,
      { building: 'warehouse', coord, startedAt: 0, workers: [], paused: false },
    ],
    roads,
    villagers: base.villagers.map((villager) => ({ ...villager, workplace: null })),
    storage: {
      ...base.storage,
      camp: { ...EMPTY_RESOURCES, food: 500, wood: 500 },
      warehouses: [
        { coord, building: 'warehouse', stock: { ...EMPTY_RESOURCES, brick: 10 } },
      ],
    },
    tech: stone ? { ...(base.tech ?? { lastTaxAt: 0 }), owned: ['stone-roads'] } : base.tech,
  }
}

describe('石板路科技（世界）', () => {
  it('石头 300 + 石砖 80 + 金币 300 才买得下；写入 owned、读档回认、旧档不生效', () => {
    const rich = createGameWorld({
      resources: { ...EMPTY_RESOURCES, stone: 300, brick: 80, coin: 300 },
    })
    rich.input.buyTech = 'stone-roads'
    rich.tick()
    const after = rich.view()
    const loaded = createGameWorld({ save: rich.save() })

    const poor = createGameWorld({
      resources: { ...EMPTY_RESOURCES, stone: 300, brick: 79, coin: 300 },
    })
    poor.input.buyTech = 'stone-roads'
    poor.tick()
    const old = createGameWorld({ save: campSave(3000).save })
    expect({
      owned: after.trade.tech.owned.includes('stone-roads'),
      left: { stone: after.storage.stone, brick: after.storage.brick, coin: after.storage.coin },
      reloaded: loaded.view().stoneRoads,
      rejected: poor.view().trade.tech.owned.includes('stone-roads'),
      poorStock: { stone: poor.view().storage.stone, brick: poor.view().storage.brick, coin: poor.view().storage.coin },
      oldStoneRoads: old.view().stoneRoads,
    }).toEqual({
      owned: true,
      left: { stone: 0, brick: 0, coin: 0 },
      reloaded: true,
      rejected: false,
      poorStock: { stone: 300, brick: 79, coin: 300 },
      oldStoneRoads: false,
    })
  })

  it('工人到岗：买下后旧路按石板路提速，到岗时间按路网边数除以 STONE_ROAD_SPEED', () => {
    const world = createGameWorld({
      seed: 11,
      startSeconds: START_GAME_SECONDS,
      resources: { ...EMPTY_RESOURCES, wood: 500, stone: 100, food: 500, fish: 200 },
    })
    placeCamp(world, openCamp(world.view()))
    const work = freeSpot(world.view(), 'warehouse')!
    world.input.place = { building: 'warehouse', coord: work }
    world.tick()
    const base = world.save()
    const saved: GameSave = {
      ...base,
      sites: base.sites.map((site) =>
        site.building === 'warehouse' ? { ...site, startedAt: 0, workers: [] } : site,
      ),
      villagers: base.villagers.map((villager) => ({ ...villager, workplace: null })),
      consumption: { ...base.consumption, lastMealAt: base.seconds },
    }
    const stoneSaved: GameSave = {
      ...saved,
      tech: { ...(saved.tech ?? { lastTaxAt: 0 }), owned: ['stone-roads'] },
    }
    const dirt = createGameWorld({ save: saved })
    const stone = createGameWorld({ save: stoneSaved })
    const target = saved.seconds + 60
    advanceTo(dirt, target)
    advanceTo(stone, target)
    const dirtView = dirt.view()
    const stoneView = stone.view()
    const home = stoneView.villagers[0]!.home
    const stand = accessTileOf(work, 'warehouse', stoneView.tiles)
    const route = routeBetween(home, stand, stoneView.roads, stoneView.tiles, false)
    const expectedDirt =
      target + routeTravelSeconds(route, home, stand, dirtView.roads, WORK_EDGE, false)
    const expectedStone =
      target + routeTravelSeconds(route, home, stand, stoneView.roads, WORK_EDGE, true)
    const dirtAt = dirtView.sites.find((site) => sameCoord(site.coord, work))!.workers[0]!.arriveAt
    const stoneAt = stoneView.sites.find((site) => sameCoord(site.coord, work))!.workers[0]!.arriveAt
    expect({
      dirtAt,
      stoneAt,
      faster: stoneAt < dirtAt,
      roads: route.length > 1,
    }).toEqual({
      dirtAt: expectedDirt,
      stoneAt: expectedStone,
      faster: true,
      roads: true,
    })
  })

  it('两类车都按石板路提速：生产建筑去程按倍率缩短，仓库补货每段与回程都按倍率', () => {
    {
      const world = createGameWorld({
        seed: 77,
        startSeconds: START_GAME_SECONDS,
        resources: { ...EMPTY_RESOURCES, wood: 200, stone: 50, food: 100, fish: 0 },
      })
      placeCamp(world)
      const spot = freeSpot(world.view(), 'lumber-camp')!
      world.input.place = { building: 'lumber-camp', coord: spot }
      world.tick()
      const site = world.view().sites.find((entry) => entry.building === 'lumber-camp')!
      advanceTo(world, site.startedAt! + totalGameSecondsOf('lumber-camp'))
      const base = world.save()
      const dayStart = Math.floor(base.seconds / DAY_GAME_SECONDS) * DAY_GAME_SECONDS
      let at = dayStart + 10 * 3600 + 1800
      if (at <= base.seconds) at += DAY_GAME_SECONDS
      const saved: GameSave = {
        ...base,
        seconds: at,
        harvests: base.harvests.map((harvest) => ({ ...harvest, stored: 15, sendAt: 12 })),
        consumption: { ...base.consumption, lastMealAt: at - (at % 3600) },
      }
      const dirt = createGameWorld({ save: saved })
      const stone = createGameWorld({
        save: { ...saved, tech: { ...(saved.tech ?? { lastTaxAt: 0 }), owned: ['stone-roads'] } },
      })
      const tickTravel = (world: ReturnType<typeof createGameWorld>): number => {
        world.input.realSeconds = 60 / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
        world.tick()
        const trip = world.save().carts[0]!
        return trip.arriveAt - trip.departAt
      }
      const dirtTravel = tickTravel(dirt)
      const stoneTravel = tickTravel(stone)
      expect(stoneTravel).toBeLessThan(dirtTravel)
      expect(stoneTravel).toBeCloseTo(dirtTravel / STONE_ROAD_SPEED, 6)
    }
    {
      const base = warehouseSave(campSave(8 * 3600 + 3000).save, false)
      const at = 10 * 3600 + 30 * 60
      const withTime = (stone: boolean): GameSave => {
        const world = createGameWorld({ save: warehouseSave(base, stone) })
        const save = world.save()
        return {
          ...save,
          seconds: at,
          consumption: { ...save.consumption, lastMealAt: at - (at % 3600) },
        }
      }
      const dispatchTrip = (stone: boolean) => {
        const world = createGameWorld({ save: withTime(stone) })
        advanceTo(world, at + 30 * 60)
        return world.save().supplies!.carts[0]!
      }
      const dirtTrip = dispatchTrip(false)
      const stoneTrip = dispatchTrip(true)
      const dirtLeg = dirtTrip.stops[0]!.arriveAt - dirtTrip.departAt
      const stoneLeg = stoneTrip.stops[0]!.arriveAt - stoneTrip.departAt
      const dirtBack = dirtTrip.backAt - dirtTrip.stops[0]!.leaveAt
      const stoneBack = stoneTrip.backAt - stoneTrip.stops[0]!.leaveAt
      expect({
        dirtLeg,
        stoneLeg,
        dirtBack,
        stoneBack,
      }).toEqual({
        dirtLeg: CART_EDGE_GAME_SECONDS,
        stoneLeg: CART_EDGE_GAME_SECONDS / STONE_ROAD_SPEED,
        dirtBack: CART_EDGE_GAME_SECONDS,
        stoneBack: CART_EDGE_GAME_SECONDS / STONE_ROAD_SPEED,
      })
    }
  })
})
