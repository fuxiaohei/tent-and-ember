import { describe, expect, it } from 'vitest'
import { DAY_GAME_SECONDS } from '@src/game/core/balance'
import { buildBlock, type BuildSite } from '@src/game/core/construction'
import { initialExperience } from '@src/game/core/experience'
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { EMPTY_RESOURCES, type ResourceStock } from '@src/game/core/resources'
import {
  decayHomeSupply,
  emptyHomeSupply,
  homeSupplyAt,
  homeSupplyTotal,
  supplyBonusOf,
  type HomeSupply,
  type SupplyState,
} from '@src/game/core/supplies'
import { selectionOf } from '@src/game/driver'
import { createGameWorld, type GameWorld } from '@src/game/world/gameWorld'
import { campSave } from './fixtures'
import { advanceTo } from './harness'

const { save: BASE_SAVE } = campSave(3000)
const PROBE = createGameWorld({ save: BASE_SAVE })
const VIEW = PROBE.view()
const CAMP = BASE_SAVE.sites[0]!.coord
/** 能落居住建筑的空地：地势与可达都通过 `buildBlock` */
const FREE = VIEW.grid.cells.filter(
  (cell) => buildBlock('residence', cell, VIEW.tiles, VIEW.sites) === null,
)

interface WarehouseSpec {
  readonly coord?: TileCoord
  readonly stock?: Partial<ResourceStock>
}

interface TownInput {
  readonly startSeconds: number
  /** 额外居住建筑数；坐标默认从空地按顺序取 */
  readonly homes: number
  readonly homeCoords?: readonly TileCoord[]
  readonly warehouses: readonly WarehouseSpec[]
  /** 给每座新住址预置的工具架（测试损耗用） */
  readonly homeRack?: Omit<HomeSupply, 'coord'>
  /** 覆盖供给状态字段（测试整点检查 / 损耗去重） */
  readonly supplies?: Partial<SupplyState>
  /** 追加一个住在这座新住址的居民，返回 id */
  readonly villagerHome?: TileCoord
  /** 当前纪元：工具加成只在 AGE III 展示 */
  readonly age?: number
}

function makeTown(input: TownInput): {
  readonly world: GameWorld
  readonly homeCoords: readonly TileCoord[]
  readonly warehouseCoords: readonly TileCoord[]
  readonly extraVillagerId: number | null
} {
  const picked = new Set<string>([`${CAMP.col},${CAMP.row}`])
  const takeCell = (): TileCoord => {
    const cell = FREE.find((entry) => !picked.has(`${entry.col},${entry.row}`))!
    picked.add(`${cell.col},${cell.row}`)
    return cell
  }
  const warehouseCoords = input.warehouses.map((spec) => spec.coord ?? takeCell())
  const homeCoords = input.homeCoords ?? Array.from({ length: input.homes }, () => takeCell())
  const sites: BuildSite[] = [
    ...BASE_SAVE.sites,
    ...warehouseCoords.map((coord) => ({
      building: 'warehouse' as const,
      coord,
      startedAt: 0,
      workers: [],
      paused: false,
    })),
    ...homeCoords.map((coord) => ({
      building: 'residence' as const,
      coord,
      startedAt: 0,
      workers: [],
      paused: false,
    })),
  ]
  const campStock: ResourceStock = {
    ...EMPTY_RESOURCES,
    wood: 5000,
    stone: 5000,
    food: 5000,
    fish: 5000,
    coin: 500,
  }
  const homeSupplies: HomeSupply[] = [
    { coord: CAMP, plank: 1, brick: 1, tools: 1, cloth: 0 },
    ...homeCoords.map((coord) => ({
      coord,
      plank: input.homeRack?.plank ?? 0,
      brick: input.homeRack?.brick ?? 0,
      tools: input.homeRack?.tools ?? 0,
      cloth: input.homeRack?.cloth ?? 0,
    })),
  ]
  const supplies: SupplyState = {
    homes: homeSupplies,
    carts: [],
    lastDecayDay: Math.floor(input.startSeconds / DAY_GAME_SECONDS),
    lastCheckHour: Math.floor(input.startSeconds / 3600),
    ...input.supplies,
  }
  const villagers = [...BASE_SAVE.villagers]
  let extraVillagerId: number | null = null
  if (input.villagerHome !== undefined) {
    const template = BASE_SAVE.villagers[0]!
    extraVillagerId = Math.max(...villagers.map((entry) => entry.id), 0) + 1
    villagers.push({ ...template, id: extraVillagerId, home: input.villagerHome, workplace: null })
  }
  const save = {
    ...BASE_SAVE,
    seconds: input.startSeconds,
    sites,
    villagers,
    // 工具架机制 AGE III 才有：夹具默认开到 AGE3，纪元门测试显式传小值
    experience: { ...initialExperience(input.startSeconds), age: input.age ?? 3 },
    storage: {
      ...BASE_SAVE.storage,
      camp: campStock,
      warehouses: warehouseCoords.map((coord, index) => ({
        coord,
        building: 'warehouse' as const,
        stock: { ...EMPTY_RESOURCES, ...input.warehouses[index]?.stock },
      })),
    },
    consumption: { ...BASE_SAVE.consumption, lastMealAt: input.startSeconds },
    supplies,
  }
  return {
    world: createGameWorld({ save }),
    homeCoords,
    warehouseCoords,
    extraVillagerId,
  }
}

function warehouseStockOf(world: GameWorld, index: number): ResourceStock {
  const coord = world.view().stores.filter((entry) => entry.building === 'warehouse')[index]!.coord
  return world.view().stores.find((entry) => sameCoord(entry.coord, coord))!.stock
}

function warehouseView(world: GameWorld, index: number) {
  const coord = world.view().stores.filter((entry) => entry.building === 'warehouse')[index]!.coord
  return world.view().sites.find((site) => sameCoord(site.coord, coord))!
}

describe('住址工具架与仓库送货（世界）', () => {
  it('仓库小车按 9:00–18:00 小时表：9:00 补齐扣货并占车，18:00 最后检查、19:00 休息、次日恢复', () => {
    const { world, homeCoords } = makeTown({
      startSeconds: 8 * 3600,
      homes: 4,
      warehouses: [{ stock: { plank: 10, brick: 5, tools: 5 } }],
    })
    advanceTo(world, 9 * 3600)
    const view = world.view()
    expect(homeCoords.map((coord) => homeSupplyAt(view.supplies, coord))).toEqual(
      homeCoords.map((coord) => ({ coord, plank: 1, brick: 1, tools: 1, cloth: 0 })),
    )
    expect(homeCoords.map((coord) => supplyBonusOf(homeSupplyAt(view.supplies, coord)))).toEqual([
      1.15, 1.15, 1.15, 1.15,
    ])
    const stock = warehouseStockOf(world, 0)
    expect({ plank: stock.plank, brick: stock.brick, tools: stock.tools }).toEqual({
      plank: 6,
      brick: 1,
      tools: 1,
    })
    // 派出当时车刚出发，没到任何一站，住址已经收到货（当场结算）
    expect(warehouseView(world, 0).supplyCart).toMatchObject({ waiting: false })
    expect(warehouseView(world, 0).supplyCart!.phase).toBe(0)

    // 10:00 车还在 4 站停靠途中（4 × 30 分钟占位），小时检查不派第二趟
    advanceTo(world, 10 * 3600)
    const later = warehouseStockOf(world, 0)
    expect({
      stock: { plank: later.plank, brick: later.brick, tools: later.tools },
      busy: warehouseView(world, 0).supplyCart !== undefined,
    }).toEqual({ stock: { plank: 6, brick: 1, tools: 1 }, busy: true })

    const evening = makeTown({
      startSeconds: 18 * 3600,
      homes: 1,
      warehouses: [{ stock: { plank: 3 } }],
      supplies: { lastCheckHour: 17 },
    })
    evening.world.tick()
    expect(homeSupplyAt(evening.world.view().supplies, evening.homeCoords[0]!)).toEqual({
      coord: evening.homeCoords[0]!,
      plank: 3,
      brick: 0,
      tools: 0,
      cloth: 0,
    })
    expect(evening.warehouseCoords.length).toBe(1)

    const rest = makeTown({
      startSeconds: 19 * 3600,
      homes: 1,
      warehouses: [{ stock: { plank: 3 } }],
      supplies: { lastCheckHour: 18 },
    })
    rest.world.tick()
    expect({
      home: homeSupplyAt(rest.world.view().supplies, rest.homeCoords[0]!),
      stock: warehouseStockOf(rest.world, 0).plank,
      cart: warehouseView(rest.world, 0).supplyCart,
    }).toEqual({
      home: emptyHomeSupply(rest.homeCoords[0]!),
      stock: 3,
      cart: undefined,
    })

    advanceTo(rest.world, DAY_GAME_SECONDS + 9 * 3600)
    expect(homeSupplyTotal(homeSupplyAt(rest.world.view().supplies, rest.homeCoords[0]!)!)).toBe(3)
    expect(warehouseStockOf(rest.world, 0).plank).toBe(0)
  })

  it('多仓库各按自己的库存扣货，不重复补同一住址；没货的仓库不派车', () => {
    const { world, homeCoords } = makeTown({
      startSeconds: 8 * 3600,
      homes: 1,
      warehouses: [
        { stock: { plank: 1 } },
        { stock: { brick: 1, tools: 1 } },
        {},
      ],
    })
    advanceTo(world, 9 * 3600)
    const view = world.view()
    expect(homeSupplyAt(view.supplies, homeCoords[0]!)).toEqual({
      coord: homeCoords[0]!,
      plank: 1,
      brick: 1,
      tools: 1,
      cloth: 0,
    })
    const stocks = [0, 1, 2].map((index) => warehouseStockOf(world, index))
    expect(
      stocks.map((stock) => ({
        plank: stock.plank,
        brick: stock.brick,
        tools: stock.tools,
      })),
    ).toEqual([
      { plank: 0, brick: 0, tools: 0 },
      { plank: 0, brick: 0, tools: 0 },
      { plank: 0, brick: 0, tools: 0 },
    ])
    expect([0, 1, 2].map((index) => warehouseView(world, index).supplyCart !== undefined)).toEqual(
      [true, true, false],
    )
  })

  it('每天 03:00 每座住址随机损耗 2 件：00:00 不损耗，同日只损一次，结果与纯函数一致', () => {
    const { world, homeCoords } = makeTown({
      startSeconds: DAY_GAME_SECONDS,
      homes: 1,
      warehouses: [{}],
      homeRack: { plank: 1, brick: 1, tools: 1, cloth: 0 },
      supplies: { lastDecayDay: 0, lastCheckHour: 23 },
    })
    const home = homeCoords[0]!
    world.tick()
    expect(homeSupplyAt(world.view().supplies, home)).toEqual({
      coord: home,
      plank: 1,
      brick: 1,
      tools: 1,
      cloth: 0,
    })

    advanceTo(world, DAY_GAME_SECONDS + 3 * 3600)
    const expected = decayHomeSupply(
      { coord: home, plank: 1, brick: 1, tools: 1, cloth: 0 },
      11,
      1,
    )
    expect(homeSupplyAt(world.view().supplies, home)).toEqual(expected)
    expect(homeSupplyTotal(expected)).toBe(1)

    advanceTo(world, DAY_GAME_SECONDS + 3 * 3600 + 3600)
    expect(homeSupplyAt(world.view().supplies, home)).toEqual(expected)
  })

  it('旧档缺 supplies：现存居住建筑补空架、无在途车，读档往返保留新字段', () => {
    const { world, homeCoords } = makeTown({
      startSeconds: 8 * 3600,
      homes: 1,
      warehouses: [{ stock: { plank: 3 } }],
    })
    advanceTo(world, 9 * 3600)
    const save = world.save()
    const home = homeCoords[0]!
    expect(save.version).toBe(1)
    expect(homeSupplyAt(save.supplies!.homes, home)).toEqual({
      coord: home,
      plank: 3,
      brick: 0,
      tools: 0,
      cloth: 0,
    })

    const reloaded = createGameWorld({ save })
    expect(homeSupplyAt(reloaded.view().supplies, home)).toEqual({
      coord: home,
      plank: 3,
      brick: 0,
      tools: 0,
      cloth: 0,
    })

    const { supplies: _dropped, ...legacy } = save
    const old = createGameWorld({ save: legacy })
    const oldView = old.view()
    expect(oldView.supplies.map((entry) => homeSupplyTotal(entry))).toEqual([0, 0])
    expect(old.save().supplies?.homes.length).toBe(2)
  })

  it('地块卡与居民名片都带住址工具架数量与加成（AGE III）', () => {
    const home = FREE.find((cell) => !sameCoord(cell, CAMP))!
    const { world, extraVillagerId } = makeTown({
      startSeconds: 8 * 3600,
      age: 3,
      homes: 1,
      homeCoords: [home],
      warehouses: [{ stock: { plank: 1, brick: 1, tools: 1 } }],
      villagerHome: home,
    })
    advanceTo(world, 9 * 3600)
    const view = world.view()
    expect(selectionOf(view, home)?.supply).toEqual({
      plank: 1,
      brick: 1,
      tools: 1,
      bonus: 1.15,
    })
    world.input.selectVillager = extraVillagerId
    world.tick()
    expect(world.view().selectedVillager?.supply).toEqual({
      plank: 1,
      brick: 1,
      tools: 1,
      bonus: 1.15,
    })
  })

  it('AGE I / II 工具架机制不开启：不送货、存量清空、加成没有、卡片不带', () => {
    const home = FREE.find((cell) => !sameCoord(cell, CAMP))!
    const { world, extraVillagerId } = makeTown({
      startSeconds: 8 * 3600,
      age: 2,
      homes: 1,
      homeCoords: [home],
      homeRack: { plank: 1, brick: 1, tools: 1, cloth: 0 },
      warehouses: [{ stock: { plank: 1, brick: 1, tools: 1 } }],
      villagerHome: home,
    })
    advanceTo(world, 9 * 3600)
    const view = world.view()
    world.input.selectVillager = extraVillagerId
    world.tick()
    expect({
      tile: selectionOf(view, home)?.supply,
      card: world.view().selectedVillager?.supply,
      rack: homeSupplyAt(view.supplies, home),
      bonus: supplyBonusOf(homeSupplyAt(view.supplies, home)),
    }).toEqual({
      tile: undefined,
      card: undefined,
      rack: { coord: home, plank: 0, brick: 0, tools: 0, cloth: 0 },
      bonus: 1,
    })
  })

  it('AGE III 起一直开启：AGE IV 照常送货、加成与卡片展示', () => {
    const home = FREE.find((cell) => !sameCoord(cell, CAMP))!
    const { world, extraVillagerId } = makeTown({
      startSeconds: 8 * 3600,
      age: 4,
      homes: 1,
      homeCoords: [home],
      warehouses: [{ stock: { plank: 1, brick: 1, tools: 1 } }],
      villagerHome: home,
    })
    advanceTo(world, 9 * 3600)
    world.input.selectVillager = extraVillagerId
    world.tick()
    expect({
      card: world.view().selectedVillager?.supply,
      rack: homeSupplyAt(world.view().supplies, home),
    }).toEqual({
      card: { plank: 1, brick: 1, tools: 1, bonus: 1.15 },
      rack: { coord: home, plank: 1, brick: 1, tools: 1, cloth: 0 },
    })
  })

  it('享受料 AGE IV 同车同趟送 cloth、每架上限 3、卡片带心情增量；AGE III 不送且清零', () => {
    const home = FREE.find((cell) => !sameCoord(cell, CAMP))!
    const town = (age: number) => {
      const made = makeTown({
        startSeconds: 8 * 3600,
        age,
        homes: 1,
        homeCoords: [home],
        homeRack: { plank: 0, brick: 0, tools: 0, cloth: 0 },
        warehouses: [{ stock: { cloth: 5 } }],
      })
      advanceTo(made.world, 9 * 3600)
      return made
    }
    const four = town(4)
    const three = town(3)
    expect({
      age4Cloth: homeSupplyAt(four.world.view().supplies, home)?.cloth,
      age4Luxury: selectionOf(four.world.view(), home)?.luxury,
      age4Stock: warehouseStockOf(four.world, 0).cloth,
      age3Cloth: homeSupplyAt(three.world.view().supplies, home)?.cloth,
      age3Luxury: selectionOf(three.world.view(), home)?.luxury,
      age3Stock: warehouseStockOf(three.world, 0).cloth,
    }).toEqual({
      age4Cloth: 3,
      age4Luxury: { cloth: 3, moodDelta: 10 },
      age4Stock: 0,
      age3Cloth: 0,
      age3Luxury: undefined,
      age3Stock: 5,
    })
  })
})
