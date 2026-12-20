import { describe, expect, it } from 'vitest'
import {
  BUILD_SPECS,
  GAME_SECONDS_PER_REAL_SECOND,
  CART_LOAD,
  GATHER_CAPACITY,
  SAWMILL_FETCH_AMOUNT,
  SMOKEHOUSE_FETCH_AMOUNT,
  START_GAME_SECONDS,
} from '@src/game/core/balance'
import { buildBlock, isCampBuilding } from '@src/game/core/construction'

import { hexDistance, type TileCoord } from '@src/game/core/hex/coords'

import { DEFAULT_SPEED } from '@src/game/core/gameTime'

import { EMPTY_RESOURCES, storageTotal } from '@src/game/core/resources'
import { type GameSave } from '@src/game/core/save'

import { createGameWorld } from '@src/game/world/gameWorld'
import type { BrickKilnWork, SmokehouseWork, WorkshopWork } from '@src/game/world/schema'
import { advanceTo } from './harness'
import { campSave } from './fixtures'

describe('锯木厂', () => {
  /** 营地存档上叠一座建成的锯木厂：位置挑离营地最近的普通空地 */
  function millSave(
    raw: number,
    campWood: number,
    startSeconds = 3000,
  ): { save: GameSave; coord: TileCoord } {
    const { save } = campSave(startSeconds)
    const probe = createGameWorld({ save })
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
    const world = createGameWorld({ save })
    world.input.realSeconds = 1
    world.tick()
    const view = world.view()
    expect(view.storage.wood).toBe(40)
    expect(view.sites.find((site) => site.building === 'sawmill')!.process!.raws[0]!.stored).toBe(
      15,
    )

    // 营地只剩一车：搬不动，资源栏与原料都不动
    const { save: poor } = millSave(5, SAWMILL_FETCH_AMOUNT)
    const waiting = createGameWorld({ save: poor })
    waiting.input.realSeconds = 1
    waiting.tick()
    expect(waiting.view().storage.wood).toBe(SAWMILL_FETCH_AMOUNT)
    expect(
      waiting.view().sites.find((site) => site.building === 'sawmill')!.process!.raws[0]!.stored,
    ).toBe(5)

    // 产品满仓 = 工作停了：也不补料
    const { save: full } = millSave(5, 50)
    const idle = createGameWorld({
      save: {
        ...full,
        sawmills: [{ ...full.sawmills![0]!, stored: GATHER_CAPACITY }],
      },
    })
    idle.input.realSeconds = 1
    idle.tick()
    expect(idle.view().storage.wood).toBe(50)
    expect(
      idle.view().sites.find((site) => site.building === 'sawmill')!.process!.raws[0]!.stored,
    ).toBe(5)
  })

  it('锯木厂 3 小时一块板、每块吃 2 木；产品攒够一车送进资源栏', () => {
    const { save } = millSave(10, 50, START_GAME_SECONDS)
    const world = createGameWorld({ save })
    world.input.realSeconds = (3.5 * 3600) / GAME_SECONDS_PER_REAL_SECOND // 3.5 游戏小时，全在白天（工作时段 8~18）
    world.tick()
    const mill = world.view().sites.find((site) => site.building === 'sawmill')!.process!
    expect({ raw: mill.raws[0]!.stored, stored: mill.stored }).toEqual({ raw: 8, stored: 1 })

    {
      // 原料与营地木头都给 0：只有这一车在路上，到货量精确可断言
      const { save, coord } = millSave(0, 0, START_GAME_SECONDS)
      const world = createGameWorld({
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
    const empty = createGameWorld({ save: { ...save, sawmills: undefined } })
    empty.input.realSeconds = 1
    empty.tick()
    expect(empty.save().sawmills).toEqual([])

    // 有建成的锯木厂但字段没了：从 0 重建一条，当场补一车
    const { save: mill, coord } = millSave(5, 50)
    const rebuilt = createGameWorld({ save: { ...mill, sawmills: undefined } })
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
    const probe = createGameWorld({ save })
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
    const world = createGameWorld({ save })
    world.input.realSeconds = 1
    world.tick()
    // 平手先木：这一拍只到账木头，鱼与营地鱼都没动
    expect({
      raws: rawsOf(world),
      wood: world.view().storage.wood,
      fish: world.view().storage.fish,
    }).toEqual({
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
      const world = createGameWorld({ save })
      world.input.realSeconds = 1
      world.tick()
      expect(rawsOf(world)).toEqual({ wood: 13, fish: 8 })

      // 木更低，但营地只剩一车（10）不够搬：改补鱼，营地木不动
      const { save: poor } = shopSave(3, 8, { wood: SMOKEHOUSE_FETCH_AMOUNT, fish: 50 })
      const pick = createGameWorld({ save: poor })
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
    const world = createGameWorld({ save })
    world.input.realSeconds = (3.5 * 3600) / GAME_SECONDS_PER_REAL_SECOND // 3.5 游戏小时，全在白天（工作时段 8~18）
    world.tick()
    expect({ raws: rawsOf(world), stored: shopOf(world).stored }).toEqual({
      raws: { wood: 9, fish: 9 },
      stored: 1,
    })

    {
      // 原料与营地都给 0：只有这一车在路上，到货量精确可断言
      const { save, coord } = shopSave(0, 0, { wood: 0, fish: 0 }, START_GAME_SECONDS)
      const world = createGameWorld({
        save: {
          ...save,
          smokehouses: [
            { coord, rawWood: 0, rawFish: 0, stored: 15, progress: 0, lastAt: save.seconds },
          ],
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
      save: {
        ...save,
        sites: save.sites.map((site) =>
          site.building === 'smokehouse' ? { ...site, paused: true } : site,
        ),
      },
    })
    world.input.realSeconds = 1
    world.tick()
    expect({
      raws: rawsOf(world),
      wood: world.view().storage.wood,
      fish: world.view().storage.fish,
    }).toEqual({
      raws: { wood: 5, fish: 5 },
      wood: 50,
      fish: 50,
    })

    {
      const { save } = shopSave(9, 15)
      const world = createGameWorld({ save })
      world.input.realSeconds = 1
      world.tick()
      expect({ raws: rawsOf(world), wood: world.view().storage.wood }).toEqual({
        raws: { wood: 19, fish: 15 },
        wood: 40,
      })

      const { save: full, coord } = shopSave(5, 5)
      const idle = createGameWorld({
        save: {
          ...full,
          smokehouses: [
            {
              coord,
              rawWood: 5,
              rawFish: 5,
              stored: GATHER_CAPACITY,
              progress: 0,
              lastAt: full.seconds,
            },
          ],
        },
      })
      idle.input.realSeconds = 1
      idle.tick()
      expect({
        raws: rawsOf(idle),
        wood: idle.view().storage.wood,
        fish: idle.view().storage.fish,
      }).toEqual({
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
    const world = createGameWorld({ save: saved })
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
    const empty = createGameWorld({ save: { ...save, smokehouses: undefined } })
    empty.tick()
    expect(empty.save().smokehouses).toEqual([])

    // 有建成的熏鱼坊但字段没了：从 0 重建一条，当场补一车木头
    const { save: shop, coord } = shopSave(5, 5)
    const rebuilt = createGameWorld({
      save: { ...shop, smokehouses: undefined },
    })
    rebuilt.input.realSeconds = 1
    rebuilt.tick()
    expect(rebuilt.save().smokehouses![0]).toMatchObject({
      coord,
      rawWood: SMOKEHOUSE_FETCH_AMOUNT,
      rawFish: 0,
    })

    // 条目缺原料字段：读成 0，不变成 NaN
    const partial = createGameWorld({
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

describe('砖窑', () => {
  /** 营地存档上叠一座建成的砖窑：位置挑离营地最近的普通空地 */
  function kilnSave(
    rawWood: number,
    rawClay: number,
    campStock: { wood: number; clay: number } = { wood: 50, clay: 50 },
    startSeconds = 3000,
  ): { save: GameSave; coord: TileCoord } {
    const { save } = campSave(startSeconds)
    const probe = createGameWorld({ save })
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
            building: 'brick-kiln',
            coord,
            startedAt: 0,
            // 满编 3 人：缺员减产之后时间断言只在满编时成立
            workers: [
              { id: 1, arriveAt: 0 },
              { id: 2, arriveAt: 0 },
              { id: 3, arriveAt: 0 },
            ],
            paused: false,
          },
        ],
        brickKilns: [{ coord, rawWood, rawClay, stored: 0, progress: 0, lastAt: save.seconds }],
        storage: {
          ...save.storage,
          camp: { ...save.storage.camp, wood: campStock.wood, clay: campStock.clay },
        },
      },
    }
  }

  const kilnOf = (world: ReturnType<typeof createGameWorld>) =>
    world.view().sites.find((site) => site.building === 'brick-kiln')!.process!

  /** 场内原料两栏按木头 / 黏土读 */
  const rawsOf = (world: ReturnType<typeof createGameWorld>): { wood: number; clay: number } => {
    const process = kilnOf(world)
    return { wood: process.raws[0]!.stored, clay: process.raws[1]!.stored }
  }

  it('砖窑：双料补料、4.5 小时出一块并送车、状态入档与旧档兼容', () => {
    {
      const { save } = kilnSave(5, 5)
      const world = createGameWorld({ save })
      world.input.realSeconds = 1
      world.tick()
      // 平手先木：这一拍只到账木头，黏土与营地黏土都没动
      expect({
        raws: rawsOf(world),
        wood: world.view().storage.wood,
        clay: world.view().storage.clay,
      }).toEqual({
        raws: { wood: 15, clay: 5 },
        wood: 40,
        clay: 50,
      })
      world.input.realSeconds = 1
      world.tick()
      expect({ raws: rawsOf(world), clay: world.view().storage.clay }).toEqual({
        raws: { wood: 15, clay: 15 },
        clay: 40,
      })

      // 黏土更低，但营地只剩一车（10）不够搬：改补木，营地黏土不动
      const { save: poor } = kilnSave(8, 3, { wood: 50, clay: SMOKEHOUSE_FETCH_AMOUNT })
      const pick = createGameWorld({ save: poor })
      pick.input.realSeconds = 1
      pick.tick()
      expect({ raws: rawsOf(pick), wood: pick.view().storage.wood, clay: pick.view().storage.clay })
        .toEqual({
          raws: { wood: 18, clay: 3 },
          wood: 40,
          clay: SMOKEHOUSE_FETCH_AMOUNT,
        })
    }
    {
      const { save } = kilnSave(10, 10, { wood: 50, clay: 50 }, START_GAME_SECONDS)
      const world = createGameWorld({ save })
      world.input.realSeconds = (4.5 * 3600) / GAME_SECONDS_PER_REAL_SECOND // 4.5 游戏小时，全在白天（工作时段 8~18）
      world.tick()
      expect({ raws: rawsOf(world), stored: kilnOf(world).stored }).toEqual({
        raws: { wood: 8, clay: 8 },
        stored: 1,
      })

      {
        // 原料与营地都给 0：只有这一车在路上，到货量精确可断言
        const { save, coord } = kilnSave(0, 0, { wood: 0, clay: 0 }, START_GAME_SECONDS)
        const world = createGameWorld({
          save: {
            ...save,
            brickKilns: [
              { coord, rawWood: 0, rawClay: 0, stored: 15, progress: 0, lastAt: save.seconds },
            ],
          },
        })
        const siteOf = () => world.view().sites.find((site) => site.building === 'brick-kiln')!
        let dispatched = false
        for (let step = 0; step < 24 * 6 && !dispatched; step++) {
          advanceTo(world, world.view().seconds + 600)
          dispatched = siteOf().cart !== undefined && !siteOf().cart!.returning
        }
        expect(dispatched).toBe(true)
        expect(kilnOf(world).stored).toBe(5)
        let arrived = false
        for (let step = 0; step < 120 && !arrived; step++) {
          advanceTo(world, world.view().seconds + 60)
          arrived = world.view().storage['brick'] > 0
        }
        expect(arrived).toBe(true)
        expect(world.view().storage['brick']).toBe(CART_LOAD)
      }
    }
    {
      const { save, coord } = kilnSave(5, 5)
      const world = createGameWorld({ save })
      world.input.realSeconds = 1
      world.tick()
      expect(world.save().brickKilns![0]).toMatchObject({ coord, rawWood: 15, rawClay: 5 })

      const partial = createGameWorld({
        save: {
          ...save,
          brickKilns: [
            { coord, stored: 4, progress: 0, lastAt: save.seconds } as unknown as BrickKilnWork,
          ],
        },
      })
      expect(partial.save().brickKilns![0]).toMatchObject({ rawWood: 0, rawClay: 0, stored: 4 })
    }
  })
})

describe('工坊', () => {
  /** 营地存档上叠一座建成的工坊：位置挑离营地最近的普通空地 */
  function forgeSave(
    rawWood: number,
    rawMetal: number,
    campStock: { wood: number; metal: number } = { wood: 50, metal: 50 },
    startSeconds = 3000,
  ): { save: GameSave; coord: TileCoord } {
    const { save } = campSave(startSeconds)
    const probe = createGameWorld({ save })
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
            building: 'workshop',
            coord,
            startedAt: 0,
            // 满编 3 人：缺员减产之后时间断言只在满编时成立
            workers: [
              { id: 1, arriveAt: 0 },
              { id: 2, arriveAt: 0 },
              { id: 3, arriveAt: 0 },
            ],
            paused: false,
          },
        ],
        workshops: [{ coord, rawWood, rawMetal, stored: 0, progress: 0, lastAt: save.seconds }],
        storage: {
          ...save.storage,
          camp: { ...save.storage.camp, wood: campStock.wood, metal: campStock.metal },
        },
      },
    }
  }

  const forgeOf = (world: ReturnType<typeof createGameWorld>) =>
    world.view().sites.find((site) => site.building === 'workshop')!.process!

  /** 场内原料两栏按木头 / 金属读 */
  const rawsOf = (world: ReturnType<typeof createGameWorld>): { wood: number; metal: number } => {
    const process = forgeOf(world)
    return { wood: process.raws[0]!.stored, metal: process.raws[1]!.stored }
  }

  it('工坊：双料补料、4.5 小时出一件并送车、状态入档与旧档兼容', () => {
    {
      const { save } = forgeSave(5, 5)
      const world = createGameWorld({ save })
      world.input.realSeconds = 1
      world.tick()
      // 平手先木：这一拍只到账木头，金属与营地金属都没动
      expect({
        raws: rawsOf(world),
        wood: world.view().storage.wood,
        metal: world.view().storage.metal,
      }).toEqual({
        raws: { wood: 15, metal: 5 },
        wood: 40,
        metal: 50,
      })
      world.input.realSeconds = 1
      world.tick()
      expect({ raws: rawsOf(world), metal: world.view().storage.metal }).toEqual({
        raws: { wood: 15, metal: 15 },
        metal: 40,
      })

      // 金属更低，但营地只剩一车（10）不够搬：改补木，营地金属不动
      const { save: poor } = forgeSave(8, 3, { wood: 50, metal: SMOKEHOUSE_FETCH_AMOUNT })
      const pick = createGameWorld({ save: poor })
      pick.input.realSeconds = 1
      pick.tick()
      expect({ raws: rawsOf(pick), wood: pick.view().storage.wood, metal: pick.view().storage.metal })
        .toEqual({
          raws: { wood: 18, metal: 3 },
          wood: 40,
          metal: SMOKEHOUSE_FETCH_AMOUNT,
        })
    }
    {
      const { save } = forgeSave(10, 10, { wood: 50, metal: 50 }, START_GAME_SECONDS)
      const world = createGameWorld({ save })
      world.input.realSeconds = (4.5 * 3600) / GAME_SECONDS_PER_REAL_SECOND // 4.5 游戏小时，全在白天（工作时段 8~18）
      world.tick()
      expect({ raws: rawsOf(world), stored: forgeOf(world).stored }).toEqual({
        raws: { wood: 8, metal: 8 },
        stored: 1,
      })

      {
        // 原料与营地都给 0：只有这一车在路上，到货量精确可断言
        const { save, coord } = forgeSave(0, 0, { wood: 0, metal: 0 }, START_GAME_SECONDS)
        const world = createGameWorld({
          save: {
            ...save,
            workshops: [
              { coord, rawWood: 0, rawMetal: 0, stored: 15, progress: 0, lastAt: save.seconds },
            ],
          },
        })
        const siteOf = () => world.view().sites.find((site) => site.building === 'workshop')!
        let dispatched = false
        for (let step = 0; step < 24 * 6 && !dispatched; step++) {
          advanceTo(world, world.view().seconds + 600)
          dispatched = siteOf().cart !== undefined && !siteOf().cart!.returning
        }
        expect(dispatched).toBe(true)
        expect(forgeOf(world).stored).toBe(5)
        let arrived = false
        for (let step = 0; step < 120 && !arrived; step++) {
          advanceTo(world, world.view().seconds + 60)
          arrived = world.view().storage['tools'] > 0
        }
        expect(arrived).toBe(true)
        expect(world.view().storage['tools']).toBe(CART_LOAD)
      }
    }
    {
      const { save, coord } = forgeSave(5, 5)
      const world = createGameWorld({ save })
      world.input.realSeconds = 1
      world.tick()
      expect(world.save().workshops![0]).toMatchObject({ coord, rawWood: 15, rawMetal: 5 })

      const partial = createGameWorld({
        save: {
          ...save,
          workshops: [
            { coord, stored: 4, progress: 0, lastAt: save.seconds } as unknown as WorkshopWork,
          ],
        },
      })
      expect(partial.save().workshops![0]).toMatchObject({ rawWood: 0, rawMetal: 0, stored: 4 })
    }
  })
})
