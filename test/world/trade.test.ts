import { describe, expect, it } from 'vitest'
import { caravanEndAt } from '@src/game/core/caravan'
import { gameSecondsOf, marketRateAt } from '@src/game/core/gameTime'
import { CARAVAN_TILE_GAME_SECONDS } from '@src/game/core/balance'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { storageCapacityOf } from '@src/game/core/construction'
import { EMPTY_RESOURCES, type ResourceStock } from '@src/game/core/resources'
import { parseSave, serializeSave } from '@src/game/core/save'
import { createGameWorld } from '@src/game/world/gameWorld'
import { advanceTo, freeSpot, placeCamp } from './harness'
import { age2Town } from './fixtures'

/** 开一局（有钱可卖），可选把市场落在第一块空地上 */
function town(
  startSeconds: number,
  market: boolean,
  coins = 0,
): ReturnType<typeof createGameWorld> {
  const world = createGameWorld({
    startSeconds,
    resources: {
      ...EMPTY_RESOURCES,
      wood: 1000,
      stone: 1000,
      food: 1000,
      fish: 1000,
      coin: coins,
    },
  })
  placeCamp(world)
  if (market) {
    const spot = freeSpot(world.view(), 'market')!
    world.input.place = { building: 'market', coord: spot }
    world.tick()
  }
  return world
}

/** 推到商队扎营那一段（出场后走完路、过了当天 18:00） */
function campedAt(world: ReturnType<typeof createGameWorld>): void {
  advanceTo(world, gameSecondsOf(1, 'summer', 4, 10) + 300)
  const trip = world.save().caravanTrip!
  const walk = (trip.route.length - 1) * CARAVAN_TILE_GAME_SECONDS
  advanceTo(world, Math.max(trip.startAt + walk, gameSecondsOf(1, 'summer', 4, 18)) + 60)
}

describe('商队交易（世界）', () => {
  it('卖单按纪元分档：AGE2 的小镇只开六种基础货，砖 / 工具 / 黏土 / 金属不上桌', () => {
    expect(age2Town().view().trade.offer.map((row) => row.kind)).toEqual([
      'wood',
      'stone',
      'food',
      'fish',
      'plank',
      'smoked-fish',
    ])
  })

  it('卖出锁因与成交：没市场 / 没商队拦住；成交扣整步、金币按当次价进营地', () => {
    const idle = town(gameSecondsOf(1, 'summer', 3, 15), false).view().trade
    const world = town(gameSecondsOf(1, 'summer', 3, 15), true)
    const waiting = world.view().trade
    campedAt(world)
    const before = world.view()
    // 小额单凑不齐整组订单，验的就是当次卖单价
    const row = before.trade.offer.find((item) => item.max > 0)!
    world.input.trade = { lots: { [row.kind]: 1 } }
    world.tick()
    const after = world.view()
    expect({
      noMarket: idle.reason,
      noCaravan: waiting.reason,
      unlocked: before.trade.reason,
      sold: before.storage[row.kind] - after.storage[row.kind],
      gained: after.storage.coin - before.storage.coin,
      rate: row.lot + ':' + row.price,
    }).toEqual({
      noMarket: 'no-market',
      noCaravan: 'no-caravan',
      unlocked: null,
      sold: row.lot,
      gained: row.price,
      rate: `${row.lot}:${row.price}`,
    })
    expect(world.save().chronicle?.tradeValue).toBe(row.price)

    {
      const world = town(gameSecondsOf(1, 'summer', 3, 15), true)
      campedAt(world)
      // 挑两行能卖的货：小额单凑不齐整组，验的是按两行卖单价合计
      const plainOffer = world.view().trade.offer.filter((item) => item.max > 0)
      const fromCamp = plainOffer[0]!
      const fromWarehouse = plainOffer[1]!
      const save = world.save()
      const camp: ResourceStock = { ...EMPTY_RESOURCES, [fromCamp.kind]: fromCamp.lot * 2 }
      const warehouse: ResourceStock = {
        ...EMPTY_RESOURCES,
        [fromWarehouse.kind]: fromWarehouse.lot * 2,
      }
      const restored = createGameWorld({
        save: {
          ...save,
          storage: {
            ...save.storage,
            camp,
            warehouses: [{ building: 'warehouse', coord: save.sites[0]!.coord, stock: warehouse }],
          },
        },
      })
      const before = restored.view()
      const campBefore = before.stores.find((store) => store.building === 'base-camp')!
      const warehouseBefore = before.stores.find((store) => store.building === 'warehouse')!
      restored.input.trade = { lots: { [fromCamp.kind]: 1, [fromWarehouse.kind]: 1 } }
      restored.tick()
      const after = restored.view()
      const campAfter = after.stores.find((store) => store.building === 'base-camp')!
      const warehouseAfter = after.stores.find((store) => store.building === 'warehouse')!
      expect({
        campSold: campBefore.stock[fromCamp.kind] - campAfter.stock[fromCamp.kind],
        warehouseSold:
          warehouseBefore.stock[fromWarehouse.kind] - warehouseAfter.stock[fromWarehouse.kind],
        campUntouched: campAfter.stock[fromWarehouse.kind],
        warehouseUntouched: warehouseAfter.stock[fromCamp.kind],
        coins: after.storage.coin - before.storage.coin,
      }).toEqual({
        campSold: fromCamp.lot,
        warehouseSold: fromWarehouse.lot,
        campUntouched: 0,
        warehouseUntouched: 0,
        coins: fromCamp.price + fromWarehouse.price,
      })
    }
  })

  it('不合法的单当没点：超上限 / 非整数 / 全零 / 商队不在场，库存与金币都不动', () => {
    const world = town(gameSecondsOf(1, 'summer', 3, 15), true)
    // 商队没来：整单不认
    const early = world.view()
    world.input.trade = { lots: { wood: 1 } }
    world.tick()
    const skipped = world.view()
    campedAt(world)
    const before = world.view()
    const row = before.trade.offer[0]!
    for (const lots of [{ [row.kind]: row.max + 1 }, { [row.kind]: 1.5 }, {}] as const) {
      world.input.trade = { lots }
      world.tick()
    }
    const after = world.view()
    // 走完行程后也不认
    const trip = world.save().caravanTrip!
    advanceTo(world, caravanEndAt(trip) + 60)
    const gone = world.view()
    world.input.trade = { lots: { [row.kind]: 1 } }
    world.tick()
    expect({
      beforeCaravan: skipped.storage.wood - early.storage.wood,
      untouched: after.storage[row.kind] === before.storage[row.kind],
      coins: after.storage.coin === before.storage.coin,
      afterVisit: world.view().storage.coin === gone.storage.coin,
    }).toEqual({
      beforeCaravan: 0,
      untouched: true,
      coins: true,
      afterVisit: true,
    })
  })

  it('成交的金币过一遍存档往返还在', () => {
    const world = town(gameSecondsOf(1, 'summer', 3, 15), true)
    campedAt(world)
    const row = world.view().trade.offer.find((item) => item.max > 0)!
    world.input.trade = { lots: { [row.kind]: 1 } }
    world.tick()
    const coins = world.view().storage.coin
    const restored = createGameWorld({ save: world.save() })
    const roundTripped = parseSave(serializeSave(world.save()))
    expect({
      coins,
      loaded: restored.view().storage.coin,
      saved: roundTripped?.storage.camp.coin,
    }).toEqual({ coins: row.price, loaded: row.price, saved: row.price })
  })
})

describe('商队买入（世界）', () => {
  it('买入扣金币、货先进营地；商队不在场整单不认', () => {
    const base = town(gameSecondsOf(1, 'summer', 3, 15), true)
    const save = base.save()
    const world = createGameWorld({
      save: {
        ...save,
        storage: {
          ...save.storage,
          camp: { ...EMPTY_RESOURCES, food: 500, coin: 100 },
          warehouses: [],
        },
      },
    })
    const early = world.view()
    const row = early.trade.buy.find((item) => item.kind === 'stone')!
    world.input.buy = { lots: { [row.kind]: 1 } }
    world.tick()
    const skipped = world.view()
    campedAt(world)
    const before = world.view()
    const campBefore = before.stores.find((store) => store.building === 'base-camp')!.stock[
      row.kind
    ]
    world.input.buy = { lots: { [row.kind]: 1 } }
    world.tick()
    const after = world.view()
    const campAfter = after.stores.find((store) => store.building === 'base-camp')!.stock[row.kind]
    expect({
      beforeCaravan: skipped.storage[row.kind] - early.storage[row.kind],
      bought: after.storage[row.kind] - before.storage[row.kind],
      paid: before.storage.coin - after.storage.coin,
      inCamp: campAfter - campBefore,
    }).toEqual({
      beforeCaravan: 0,
      bought: row.lot,
      paid: row.price,
      inCamp: row.lot,
    })
    expect(world.save().chronicle?.tradeValue).toBe(row.price)
  })

  it('营地满了买入的货流进仓库', () => {
    const base = town(gameSecondsOf(1, 'summer', 3, 15), true)
    campedAt(base)
    const save = base.save()
    const world = createGameWorld({
      save: {
        ...save,
        storage: {
          ...save.storage,
          camp: { ...EMPTY_RESOURCES, wood: storageCapacityOf('base-camp')!, coin: 100 },
          warehouses: [{ building: 'warehouse', coord: save.sites[0]!.coord, stock: { ...EMPTY_RESOURCES } }],
        },
      },
    })
    const before = world.view()
    const row = before.trade.buy.find((item) => item.kind === 'stone')!
    world.input.buy = { lots: { [row.kind]: 1 } }
    world.tick()
    const after = world.view()
    const camp = after.stores.find((store) => store.building === 'base-camp')!
    const warehouse = after.stores.find((store) => store.building === 'warehouse')!
    expect({
      campGoods: camp.stock[row.kind],
      warehouseGoods: warehouse.stock[row.kind],
      paid: before.storage.coin - after.storage.coin,
    }).toEqual({ campGoods: 0, warehouseGoods: row.lot, paid: row.price })
  })

  it('金币不够或全城满仓整单不成交：金币与货都不动', () => {
    const base = town(gameSecondsOf(1, 'summer', 3, 15), true)
    campedAt(base)
    const save = base.save()
    const world = createGameWorld({
      save: {
        ...save,
        storage: {
          ...save.storage,
          camp: { ...EMPTY_RESOURCES, food: 500, coin: 0 },
          warehouses: [],
        },
      },
    })
    const before = world.view()
    const row = before.trade.buy.find((item) => item.kind === 'stone')!
    world.input.buy = { lots: { [row.kind]: 1 } }
    world.tick()
    const after = world.view()
    expect({
      goods: after.storage[row.kind] - before.storage[row.kind],
      coins: after.storage.coin - before.storage.coin,
    }).toEqual({ goods: 0, coins: 0 })

    {
      const base = town(gameSecondsOf(1, 'summer', 3, 15), true)
      campedAt(base)
      const save = base.save()
      const world = createGameWorld({
        save: {
          ...save,
          storage: {
            ...save.storage,
            camp: { ...EMPTY_RESOURCES, wood: storageCapacityOf('base-camp')!, coin: 100 },
            warehouses: [
              {
                building: 'warehouse',
                coord: save.sites[0]!.coord,
                stock: { ...EMPTY_RESOURCES, wood: storageCapacityOf('warehouse')! },
              },
            ],
          },
        },
      })
      const before = world.view()
      const row = before.trade.buy.find((item) => item.kind === 'stone')!
      world.input.buy = { lots: { [row.kind]: 1 } }
      world.tick()
      const after = world.view()
      expect({
        freeSpace: before.trade.freeSpace,
        goods: after.storage[row.kind] - before.storage[row.kind],
        coins: after.storage.coin - before.storage.coin,
      }).toEqual({ freeSpace: 0, goods: 0, coins: 0 })
    }
  })
})

describe('商队订单（世界）', () => {
  it('订单跟来访走：到场摇、走完清、重摇；中途存读档状态在，旧档补摇', () => {
    const world = town(gameSecondsOf(1, 'summer', 3, 15), true)
    const beforeArrival = world.view().trade.orders
    campedAt(world)
    const arrived = world.view().trade.orders
    const trip = world.save().caravanTrip!
    advanceTo(world, caravanEndAt(trip) + 60)
    const cleared = world.view().trade.orders
    advanceTo(world, gameSecondsOf(2, 'spring', 3, 12))
    const nextYear = world.view().trade.orders
    expect({
      beforeArrival: beforeArrival.length,
      arrived: arrived.length,
      sizeOk:
        arrived[0]!.items.length >= 2 &&
        arrived[0]!.items.length <= 3 &&
        arrived[0]!.items.every((item) => item.kind !== 'plank' && item.kind !== 'smoked-fish'),
      undone: arrived.every((order) => !order.done),
      cleared: cleared.length,
      nextYear: nextYear.length,
    }).toEqual({
      beforeArrival: 0,
      arrived: 1,
      sizeOk: true,
      undone: true,
      cleared: 0,
      nextYear: 1,
    })

    {
      const world = town(gameSecondsOf(1, 'summer', 3, 15), true)
      campedAt(world)
      const save = world.save()
      const restored = createGameWorld({
        save: {
          ...save,
          storage: {
            ...save.storage,
            camp: { ...EMPTY_RESOURCES, coin: 100, wood: 200, stone: 50, food: 100, fish: 50 },
            warehouses: [],
          },
          orders: {
            orders: [
              {
                items: [
                  { kind: 'wood', units: 60 },
                  { kind: 'food', units: 40 },
                ],
                coins: 50,
              },
            ],
            done: [0],
          },
        },
      })
      const mid = parseSave(serializeSave(restored.save()))!
      const roundTripped = createGameWorld({ save: mid })
      const { orders: _missing, ...stripped } = mid
      const patched = createGameWorld({ save: stripped })
      expect({
        kept: roundTripped.view().trade.orders.map((order) => order.done),
        patchedCount: patched.view().trade.orders.length,
        patchedDone: patched.view().trade.orders.map((order) => order.done),
      }).toEqual({ kept: [true], patchedCount: 1, patchedDone: [false] })
    }
  })

  it('交割一手交货一手给钱：货从仓储扣（先营地后仓库）、一口价进营地、发一次经验与镇志', () => {
    const world = town(gameSecondsOf(1, 'summer', 3, 15), true)
    campedAt(world)
    const save = world.save()
    const restored = createGameWorld({
      save: {
        ...save,
        storage: {
          ...save.storage,
          camp: { ...EMPTY_RESOURCES, coin: 100, wood: 30, food: 100 },
          warehouses: [
            { building: 'warehouse', coord: save.sites[0]!.coord, stock: { ...EMPTY_RESOURCES, wood: 80 } },
          ],
        },
        orders: {
          orders: [
            {
              items: [
                { kind: 'wood', units: 60 },
                { kind: 'food', units: 40 },
              ],
              coins: 50,
            },
          ],
          done: [],
        },
      },
    })
    const before = restored.view()
    const marketDay = marketRateAt(before.seconds, before.grid.seed)
    restored.input.deliverOrder = 0
    restored.tick()
    const after = restored.view()
    const camp = after.stores.find((store) => store.building === 'base-camp')!
    const warehouse = after.stores.find((store) => store.building === 'warehouse')!
    const notice = after.experience.notices.find((entry) => entry.reason === 'order')
    // 已交割的单再点没反应
    restored.input.deliverOrder = 0
    restored.tick()
    const final = restored.view()
    expect({
      marketDay,
      campWood: camp.stock.wood,
      warehouseWood: warehouse.stock.wood,
      campFood: camp.stock.food,
      coins: after.storage.coin - before.storage.coin,
      done: after.trade.orders[0]!.done,
      notice: notice === undefined ? null : { delta: notice.delta, order: notice.order },
      chronicleOrders: restored.save().chronicle?.orders,
      again: final.storage.coin - after.storage.coin,
      againNotices: final.experience.notices.filter((entry) => entry.reason === 'order').length,
    }).toEqual({
      marketDay: 1.5,
      campWood: 0,
      warehouseWood: 50,
      campFood: 60,
      coins: 50,
      done: true,
      notice: { delta: 5, order: ['wood', 'food'] },
      chronicleOrders: 1,
      again: 0,
      againNotices: 1,
    })
  })

  it('货不够整张不交割：金币与货都不动', () => {
    const world = town(gameSecondsOf(1, 'summer', 3, 15), true)
    campedAt(world)
    const save = world.save()
    const restored = createGameWorld({
      save: {
        ...save,
        storage: {
          ...save.storage,
          camp: { ...EMPTY_RESOURCES, coin: 100, wood: 20, food: 100 },
          warehouses: [],
        },
        orders: {
          orders: [
            {
              items: [
                { kind: 'wood', units: 60 },
                { kind: 'food', units: 40 },
              ],
              coins: 50,
            },
          ],
          done: [],
        },
      },
    })
    const before = restored.view()
    restored.input.deliverOrder = 0
    restored.tick()
    const after = restored.view()
    expect({
      coins: after.storage.coin - before.storage.coin,
      wood: after.storage.wood,
      food: after.storage.food,
      done: after.trade.orders[0]!.done,
    }).toEqual({ coins: 0, wood: 20, food: 100, done: false })
  })
})
