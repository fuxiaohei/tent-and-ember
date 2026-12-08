import { describe, expect, it } from 'vitest'
import { caravanEndAt } from '@src/game/core/caravan'
import { gameSecondsOf } from '@src/game/core/gameTime'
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
    const row = before.trade.offer[0]!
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
    const offer = world.view().trade.offer
    const fromCamp = offer[0]!
    const fromWarehouse = offer[1]!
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
    const row = world.view().trade.offer[0]!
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
