import { describe, expect, it } from 'vitest'
import { caravanEndAt } from '@src/game/core/caravan'
import { gameSecondsOf, marketRateAt } from '@src/game/core/gameTime'
import { CARAVAN_TILE_GAME_SECONDS } from '@src/game/core/balance'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { EMPTY_RESOURCES, type ResourceStock } from '@src/game/core/resources'
import { parseSave, serializeSave } from '@src/game/core/save'
import { createGameWorld } from '@src/game/world/gameWorld'
import { advanceTo, freeSpot, placeCamp } from './harness'

/** 开一局（有钱可卖），可选把市场落在第一块空地上 */
function town(
  startSeconds: number,
  market: boolean,
  coins = 0,
): ReturnType<typeof createGameWorld> {
  const world = createGameWorld({
    frame: GRID_FRAME,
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
  it('锁因跟着状态走：没市场 → 没商队 → 驻扎解锁；成交扣整步、金币按当次价进营地', () => {
    const idle = town(gameSecondsOf(1, 'summer', 3, 15), false).view().trade
    const world = town(gameSecondsOf(1, 'summer', 3, 15), true)
    const waiting = world.view().trade
    campedAt(world)
    const before = world.view()
    // 卖没被订单收的货：这单验的是当次卖单价
    const row = before.trade.offer.find(
      (item) => item.max > 0 && !before.trade.orders.some((order) => order.kind === item.kind),
    )!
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
    for (const lots of [
      { [row.kind]: row.max + 1 },
      { [row.kind]: 1.5 },
      {},
    ] as const) {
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

  it('整单一次成交：先扣营地、再扣仓库，金币按两行价合计', () => {
    const world = town(gameSecondsOf(1, 'summer', 3, 15), true)
    campedAt(world)
    // 挑两行没被订单收的货：这单验的是按两行卖单价合计
    const view = world.view()
    const plainOffer = view.trade.offer.filter(
      (item) => item.max > 0 && !view.trade.orders.some((order) => order.kind === item.kind),
    )
    const fromCamp = plainOffer[0]!
    const fromWarehouse = plainOffer[1]!
    const save = world.save()
    const camp: ResourceStock = { ...EMPTY_RESOURCES, [fromCamp.kind]: fromCamp.lot * 2 }
    const warehouse: ResourceStock = {
      ...EMPTY_RESOURCES,
      [fromWarehouse.kind]: fromWarehouse.lot * 2,
    }
    const restored = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...save,
        storage: {
          ...save.storage,
          camp,
          warehouses: [{ coord: save.sites[0]!.coord, stock: warehouse }],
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
  })

  it('成交的金币过一遍存档往返还在', () => {
    const world = town(gameSecondsOf(1, 'summer', 3, 15), true)
    campedAt(world)
    const row = world.view().trade.offer.find(
      (item) => item.max > 0 && !world.view().trade.orders.some((order) => order.kind === item.kind),
    )!
    world.input.trade = { lots: { [row.kind]: 1 } }
    world.tick()
    const coins = world.view().storage.coin
    const restored = createGameWorld({ frame: GRID_FRAME, save: world.save() })
    const roundTripped = parseSave(serializeSave(world.save()))
    expect({
      coins,
      loaded: restored.view().storage.coin,
      saved: roundTripped?.storage.camp.coin,
    }).toEqual({ coins: row.price, loaded: row.price, saved: row.price })
  })
})

describe('商队订单（世界）', () => {
  it('订单跟来访走：到场摇入档、走完清空、下次到场重摇；死单不进池', () => {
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
      // 仓里有基本货、没建加工坊：只会抽到四种基本货
      deadFiltered: arrived.every(
        (order) => order.kind !== 'plank' && order.kind !== 'smoked-fish',
      ),
      freshDelivered: arrived.every((order) => order.delivered === 0),
      cleared: cleared.length,
      nextYear: nextYear.length,
    }).toEqual({
      beforeArrival: 0,
      arrived: 2,
      deadFiltered: true,
      freshDelivered: true,
      cleared: 0,
      nextYear: 2,
    })
  })

  it('命中订单的前 N 步按订单价、交满发一次经验与镇志；赶集不叠乘、再卖回原价', () => {
    const world = town(gameSecondsOf(1, 'summer', 3, 15), true)
    campedAt(world)
    const save = world.save()
    const restored = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...save,
        storage: {
          ...save.storage,
          camp: { ...EMPTY_RESOURCES, coin: 100, wood: 200, stone: 50, food: 100, fish: 50 },
          warehouses: [],
        },
        orders: { orders: [{ kind: 'wood', steps: 3, price: 8 }], delivered: {} },
      },
    })
    const before = restored.view()
    const row = before.trade.offer.find((item) => item.kind === 'wood')!
    const marketDay = marketRateAt(before.seconds, before.grid.seed)
    restored.input.trade = { lots: { wood: 5 } }
    restored.tick()
    const after = restored.view()
    const orderNotices = (view: typeof after): readonly { delta: number; order: unknown }[] =>
      view.experience.notices
        .filter((entry) => entry.reason === 'order')
        .map((entry) => ({ delta: entry.delta, order: entry.order }))
    restored.input.trade = { lots: { wood: 2 } }
    restored.tick()
    const final = restored.view()
    const chronicle = restored.save().chronicle
    expect({
      marketDay,
      coins: after.storage.coin - before.storage.coin,
      delivered: after.trade.orders[0]!.delivered,
      orderNotices: orderNotices(after),
      chronicleOrders: chronicle?.orders,
      againCoins: final.storage.coin - after.storage.coin,
      againDelivered: final.trade.orders[0]!.delivered,
      againNotices: orderNotices(final).length,
    }).toEqual({
      marketDay: 1.5,
      coins: 3 * 8 + 2 * row.price,
      delivered: 3,
      orderNotices: [{ delta: 5, order: 'wood' }],
      chronicleOrders: 1,
      againCoins: 2 * row.price,
      againDelivered: 3,
      againNotices: 1,
    })
  })

  it('中途存读档订单与进度都在；旧档没带订单按当时镇况补摇一次', () => {
    const world = town(gameSecondsOf(1, 'summer', 3, 15), true)
    campedAt(world)
    const save = world.save()
    const restored = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...save,
        storage: {
          ...save.storage,
          camp: { ...EMPTY_RESOURCES, coin: 100, wood: 100, stone: 50, food: 100, fish: 50 },
          warehouses: [],
        },
        orders: { orders: [{ kind: 'wood', steps: 5, price: 8 }], delivered: { wood: 2 } },
      },
    })
    restored.input.trade = { lots: { wood: 1 } }
    restored.tick()
    const mid = parseSave(serializeSave(restored.save()))!
    const roundTripped = createGameWorld({ frame: GRID_FRAME, save: mid })
    const { orders: _missing, ...stripped } = mid
    const patched = createGameWorld({ frame: GRID_FRAME, save: stripped })
    expect({
      kept: roundTripped.view().trade.orders.map((order) => ({
        steps: order.steps,
        delivered: order.delivered,
      })),
      patchedCount: patched.view().trade.orders.length,
      patchedDelivered: patched.view().trade.orders.map((order) => order.delivered),
    }).toEqual({
      kept: [{ steps: 5, delivered: 3 }],
      patchedCount: 2,
      patchedDelivered: [0, 0],
    })
  })
})

/** 推到商队驻扎后，把仓储换成给定的营地 / 仓库存量（不给仓库就一座仓库都没有） */
function stockedTown(
  camp: ResourceStock,
  warehouse: ResourceStock | null,
): ReturnType<typeof createGameWorld> {
  const world = town(gameSecondsOf(1, 'summer', 3, 15), true)
  campedAt(world)
  const save = world.save()
  return createGameWorld({
    frame: GRID_FRAME,
    save: {
      ...save,
      storage: {
        ...save.storage,
        camp,
        warehouses: warehouse === null ? [] : [{ coord: save.sites[0]!.coord, stock: warehouse }],
      },
    },
  })
}

describe('商队买入（世界）', () => {
  it('买入整单一次成交：金币按价扣、货先进营地；营地满了流进仓库', () => {
    const toCamp = stockedTown({ ...EMPTY_RESOURCES, coin: 1000, food: 200 }, null)
    const before = toCamp.view()
    const row = before.trade.buy[0]!
    toCamp.input.buy = { lots: { [row.kind]: 1 } }
    toCamp.tick()
    const after = toCamp.view()
    const campAfter = after.stores.find((store) => store.building === 'base-camp')!
    // 营地满仓（存量顶到上限）：整单货全进仓库
    const toWarehouse = stockedTown(
      { ...EMPTY_RESOURCES, coin: 1000, food: 600 },
      { ...EMPTY_RESOURCES },
    )
    const beforeW = toWarehouse.view()
    toWarehouse.input.buy = { lots: { [row.kind]: 1 } }
    toWarehouse.tick()
    const afterW = toWarehouse.view()
    const campW = afterW.stores.find((store) => store.building === 'base-camp')!
    const warehouseW = afterW.stores.find((store) => store.building === 'warehouse')!
    expect({
      coins: before.storage.coin - after.storage.coin,
      campGained: campAfter.stock[row.kind] - before.storage[row.kind],
      spaceLeft: before.trade.freeSpace - after.trade.freeSpace,
      coinsW: beforeW.storage.coin - afterW.storage.coin,
      campFullUntouched: campW.stock.food,
      campOverflow: campW.stock[row.kind],
      warehouseGained: warehouseW.stock[row.kind],
    }).toEqual({
      coins: row.price,
      campGained: row.lot,
      spaceLeft: row.lot,
      coinsW: row.price,
      campFullUntouched: 600,
      campOverflow: 0,
      warehouseGained: row.lot,
    })
  })

  it('不合法的单当没点：金币不够 / 全城放不下 / 商队不在场，金币与货都不动', () => {
    // 金币不够（9 > 5），空位够 —— 是钱在拦
    const poor = stockedTown({ ...EMPTY_RESOURCES, coin: 5, food: 10 }, null)
    const poorRow = poor.view().trade.buy[0]!
    poor.input.buy = { lots: { [poorRow.kind]: 1 } }
    poor.tick()
    // 全城满仓（营地 + 仓库都顶到上限）—— 整单拒绝
    const full = stockedTown(
      { ...EMPTY_RESOURCES, coin: 1000, food: 600 },
      { ...EMPTY_RESOURCES, wood: 1000 },
    )
    const fullRow = full.view().trade.buy[0]!
    full.input.buy = { lots: { [fullRow.kind]: 1 } }
    full.tick()
    // 商队不在场：不成交
    const early = town(gameSecondsOf(1, 'summer', 3, 15), true, 1000)
    const earlyRow = early.view().trade.buy[0]!
    early.input.buy = { lots: { [earlyRow.kind]: 1 } }
    early.tick()
    expect({
      poorCoins: poor.view().storage.coin,
      poorStock: poor.view().storage.food,
      poorBought: poor.view().storage[poorRow.kind],
      fullCoins: full.view().storage.coin,
      fullCamp: full.view().stores.find((store) => store.building === 'base-camp')!.stock.food,
      fullWarehouse: full.view().stores.find((store) => store.building === 'warehouse')!.stock
        .wood,
      earlyReason: early.view().trade.reason,
      earlyCoins: early.view().storage.coin,
    }).toEqual({
      poorCoins: 5,
      poorStock: 10,
      poorBought: 0,
      fullCoins: 1000,
      fullCamp: 600,
      fullWarehouse: 1000,
      earlyReason: 'no-caravan',
      earlyCoins: 1000,
    })
  })
})
