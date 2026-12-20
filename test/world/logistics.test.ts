import { describe, expect, it } from 'vitest'
import {
  BUILD_SPECS,
  ROAD_SHORTCUT_MIN_SAVED,
  ROAD_SHORTCUT_RATIO,
  DAY_GAME_SECONDS,
  GAME_SECONDS_PER_REAL_SECOND,
  CART_LOAD,
  CART_DEPART_JITTER,
  GATHER_CAPACITY,
  START_GAME_SECONDS,
  type WorkHours,
} from '@src/game/core/balance'
import { buildBlock, storageCapacityOf, totalGameSecondsOf } from '@src/game/core/construction'

import { efficiencyOf, moodRateOf } from '@src/game/core/efficiency'
import { hexDistance, neighbors, sameCoord } from '@src/game/core/hex/coords'

import { DEFAULT_SPEED } from '@src/game/core/gameTime'

import { isWalkable, shortestWalk } from '@src/game/core/hex/reach'
import { cartTravelSeconds } from '@src/game/core/hex/delivery'
import { linkKey } from '@src/game/core/hex/roads'
import { EMPTY_RESOURCES, storageTotal } from '@src/game/core/resources'
import { type GameSave } from '@src/game/core/save'

import { createGameWorld } from '@src/game/world/gameWorld'

import { advanceTo, freeSpot, openCamp, placeCamp } from './harness'

describe('运输与仓储', () => {
  it('仓储节点：迁移者营地建成即登记（容量同 basecamp）；旧档节点缺建筑字段按仓库读', () => {
    const world = createGameWorld({
      seed: 3,
      resources: { ...EMPTY_RESOURCES, coin: 400, wood: 200, stone: 20 },
    })
    placeCamp(world, openCamp(world.view()))
    world.input.place = { building: 'market', coord: freeSpot(world.view(), 'market')! }
    world.tick()
    world.input.buyTech = 'land1'
    world.tick()
    const spot = freeSpot(world.view(), 'migrant-camp')!
    world.input.place = { building: 'migrant-camp', coord: spot }
    world.tick()
    const node = world.view().stores.find((entry) => entry.building === 'migrant-camp')
    expect({
      registered: node !== undefined && sameCoord(node.coord, spot),
      sameAsCamp: node?.capacity === storageCapacityOf('base-camp'),
    }).toEqual({ registered: true, sameAsCamp: true })

    {
      const world = createGameWorld({ seed: 77, startSeconds: START_GAME_SECONDS })
      placeCamp(world)
      const save = world.save()
      const loaded = createGameWorld({
        save: {
          ...save,
          storage: {
            ...save.storage,
            // 旧档的节点只有格子与存量，没有建筑字段
            warehouses: [
              { coord: { col: 5, row: 5 }, stock: { ...EMPTY_RESOURCES, wood: 30 } },
            ] as unknown as GameSave['storage']['warehouses'],
          },
        },
      })
      const node = loaded.view().stores.find((entry) => sameCoord(entry.coord, { col: 5, row: 5 }))
      expect(node?.building).toBe('warehouse')
    }
  })

  it('伐木场攒满一车送营地：到货 +10，门槛没到不发、攒过头立刻发并重抽', () => {
    const world = createGameWorld({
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
      const waiting = createGameWorld({ save: saved(10) })
      waiting.input.realSeconds = 300 / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      waiting.tick()
      expect(lumberOf(waiting.view()).cart).toBeUndefined()
      expect(lumberOf(waiting.view()).harvest!.stored).toBeLessThan(12)

      // 存量 15（攒过头）：立刻发一车 10 点、场里留 5，并重抽下一车门槛
      const backlog = createGameWorld({ save: saved(15) })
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
    const world = createGameWorld({ seed: 1, startSeconds: START_GAME_SECONDS })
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
    const restored = createGameWorld({ save: saved })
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
        .grid.cells.filter(
          (cell) => buildBlock('plantation', cell, tiles, world.view().sites) === null,
        )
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
        storage: {
          ...base.storage,
          camp: { ...EMPTY_RESOURCES, wood: capacity - room, stone: 0, food: 0, fish: 0 },
        },
        consumption: { ...base.consumption, lastMealAt: at - (at % 3600) },
      }
      const restored = createGameWorld({ save: saved })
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
      const world = createGameWorld({
        seed: 1,
        startSeconds: START_GAME_SECONDS,
      })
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
      const restored = createGameWorld({ save: saved })
      restored.input.realSeconds = 60 / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      restored.tick()
      expect(
        restored.view().sites.find((site) => site.building === 'lumber-camp')!.cart?.load,
      ).toBe(CART_LOAD)
    } finally {
      delete spec.workHours
    }
  })

  it('仓库：要 1 个工人，建成后成为最近的仓储，货卸进它自己那份', () => {
    // seed 7：营地离伐木场很远，挑离伐木场最近的可落点放仓库，它一定比营地近
    const world = createGameWorld({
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
    expect(warehouseStore()).toMatchObject({ building: 'warehouse', capacity: 1200, total: 0 })
    expect(world.view().stores.find((store) => sameCoord(store.coord, camp))?.capacity).toBe(600)

    // 攒满一车：目的地是离伐木场最近的仓库，不是远处的营地
    const lumberOf = () => world.view().sites.find((site) => site.building === 'lumber-camp')!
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
    const world = createGameWorld({ seed: 77 })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()

    const spot = freeSpot(world.view(), 'lumber-camp')!

    world.input.place = { building: 'lumber-camp', coord: spot }
    world.tick()
    expect(world.view().sites[1]).toMatchObject({ workers: [], startedAt: null })
    expect(world.view().population).toEqual({ people: 0, capacity: 0, working: 0, jobs: 2 })

    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()
    const view = world.view()
    expect(view.villagers).toHaveLength(4)
    expect(view.sites[1]?.workers).toHaveLength(2)
    expect(view.population).toEqual({ people: 4, capacity: 4, working: 2, jobs: 2 })
  })

  it('闲人不够就不开工：第三座伐木场一个工人也派不到，岗位照算', () => {
    // seed 1：这张图有三个互不贴邻的伐木位（77 那张只有两个），木头备足
    const world = createGameWorld({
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
    expect(view.population).toEqual({ people: 4, capacity: 4, working: 4, jobs: 6 })

    world.input.realSeconds = (24 * 3600) / GAME_SECONDS_PER_REAL_SECOND
    world.tick()
    expect(world.view().sites[3]?.stage).toBe('foundation')
  })

  it('发车时踩近道：路网绕远就顺带拉直，这一趟按拉直后的路算时长', () => {
    const world = createGameWorld({
      seed: 77,
      startSeconds: START_GAME_SECONDS,
      mapSize: 'medium',
    })
    const camp = placeCamp(world)
    const spot = freeSpot(world.view(), 'lumber-camp')!

    world.input.place = { building: 'lumber-camp', coord: spot }
    world.tick()
    const jumpTo = (target: number): void => advanceTo(world, target)
    const lumberOf = () => world.view().sites.find((site) => site.building === 'lumber-camp')!
    jumpTo(lumberOf().startedAt! + totalGameSecondsOf('lumber-camp'))

    // 停在白天 10:30：发车窗口开着
    const dayStart = Math.floor(world.view().seconds / DAY_GAME_SECONDS) * DAY_GAME_SECONDS
    let at = dayStart + 10 * 3600 + 1800
    if (at <= world.view().seconds) at += DAY_GAME_SECONDS
    jumpTo(at)

    const tiles = world.view().tiles
    const direct = shortestWalk(spot, [camp], tiles)
    // 挑一格走得到、又绕得最远的路点：铺出来的路网一定比直走绕出一半以上
    const waypoint = world
      .view()
      .grid.cells.filter((cell) => isWalkable(tiles.get(cell)) && shortestWalk(spot, [cell], tiles).length > 1)
      .sort(
        (a, b) =>
          hexDistance(b, spot) +
          hexDistance(b, camp) -
          (hexDistance(a, spot) + hexDistance(a, camp)),
      )[0]!
    const detour = [
      ...shortestWalk(spot, [waypoint], tiles),
      ...shortestWalk(waypoint, [camp], tiles).slice(1),
    ]
    const detourEdges = detour.length - 1
    // 前提：这条绕行够得上踩近道的门槛（绕出一半以上、省 3 段）
    expect(detourEdges).toBeGreaterThanOrEqual((direct.length - 1) * ROAD_SHORTCUT_RATIO)
    expect(detourEdges - (direct.length - 1)).toBeGreaterThanOrEqual(ROAD_SHORTCUT_MIN_SAVED)

    const base = world.save()
    const saved: GameSave = {
      ...base,
      roads: detour.slice(1).map((cell, index) => ({ from: detour[index]!, to: cell })),
      harvests: base.harvests.map((harvest) => ({ ...harvest, stored: 15, sendAt: 12 })),
      consumption: { ...base.consumption, lastMealAt: at - (at % 3600) },
    }
    const next = createGameWorld({ save: saved })
    next.input.realSeconds = 60 / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
    next.tick()

    // 拉直的那一段进了路网
    expect(new Set(next.view().roads.map(linkKey))).toContain(
      linkKey({ from: direct[0]!, to: direct[1]! }),
    )
    // 这一趟按拉直后的路算：比绕行短，且不长于直走
    const trip = next.save().carts.find((entry) => sameCoord(entry.camp, spot))!
    const edges = Math.round((trip.arriveAt - trip.departAt) / cartTravelSeconds(1))
    expect(edges).toBeLessThan(detourEdges)
    expect(edges).toBeLessThanOrEqual(direct.length - 1)
  })
})
