/**
 * 游戏世界：一台 `Runtime` + 宿主输入 + 只读快照。
 *
 * 页面只跟三样打交道：`input` 往字段里填、`tick()` 每帧跑一次、`view()` 读快照。
 * 世界不认识 three / DOM / Solid。
 */
import { Runtime, type FrameFailure, type Resource } from '@src/ecs'
import type { Result } from '@src/ecs'
import { DEFAULT_MAP_SEED, MOOD_BASE, type TerrainKind } from '@src/game/core/balance'
import {
  DEFAULT_SPEED,
} from '@src/game/core/gameTime'
import { decodeLocalKey, localKey, type TileCoord, type TileFrame } from '@src/game/core/hex/coords'
import {
  DEFAULT_MAP_SIZE,
  globalFrameOf,
  mapFrameOf,
  type MapSize,
} from '@src/game/core/hex/mapSize'
import {
  buildParcelLand,
  expansionOf,
  parcelCells,
  parcelGeometry,
  parcelShape,
} from '@src/game/core/hex/parcels'
import { SAVE_VERSION, savedMapSizeOf, terrainKindOf, type GameSave } from '@src/game/core/save'
import {
  EMPTY_MEAL_TALLY,
  normalizeMealChoices,
} from '@src/game/core/consumption'
import { clampExperience, experienceCapOf, experienceUnlocksOf, initialExperience } from '@src/game/core/experience'
import type { FishStock } from '@src/game/core/hex/fish'

import { scopedTiles, type TileMap } from '@src/game/core/hex/tiles'
import type { ResourceStock } from '@src/game/core/resources'
import type { Villager } from '@src/game/core/villagers'
import {
  Carts,
  Caravan,
  CaravanPost,
  BrickKilns,
  Chronicle,
  Consumption,
  SnowCover,
  Experience,
  Expansion,
  Festival,
  Fish,
  Grid,
  Harvests,
  HostInput,
  MealPlan,
  MoodQueue,
  Orders,
  Petitions,
  Plantations,
  Plantings,
  Props,
  Roads,
  Sawmills,
  Sites,
  Smokehouses,
  Storage,
  Supplies,
  Tech,
  Tiles,
  Time,
  Villagers,
  Workshops,
  Ranches,
  Looms,
  Arrivals,
  type ChronicleState,
  type ConsumptionState,
  type SnowCoverState,
  type FestivalState,
  type HostInputState,
  type PetitionState,
} from '@src/game/world/schema'
import { gameSchedule } from '@src/game/world/systems'
import { createWorldReader } from '@src/game/world/readModel'
import { restoreWorld } from '@src/game/world/restore'
import type { WorldView } from '@src/game/world/view'

/** 空名单：交回同一份，场景层按引用比较 */
const NO_VILLAGERS: readonly Villager[] = []

/** 空镇志：旧档没有 `chronicle` 字段时按它读 */
const EMPTY_CHRONICLE: ChronicleState = {
  milestones: [],
  deliveries: 0,
  trades: 0,
  tradeValue: 0,
  incidentAt: null,
  festivals: 0,
  petitions: 0,
  orders: 0,
  foundedAt: null,
  cityCompletedAt: null,
  events: [],
  departures: 0,
}

/** 没有节庆记录：旧档没确认过、没办过 */
const EMPTY_FESTIVAL: FestivalState = { confirmedFor: null, lastFestivalAt: null, lastResult: null }

/** 没有请愿：旧档没愿望、没定节点、没了结过 */
const EMPTY_PETITION: PetitionState = { current: null, nextAt: null, last: null }

/** 只留这些格子里的条目 */
const cellsInside = <T extends TileCoord>(
  frame: TileFrame,
  items: readonly T[],
  cells: ReadonlySet<number>,
): T[] => items.filter((item) => cells.has(localKey(frame, item.col, item.row)))

/** 只留这些格子外的条目（档里没盖到的格按静态全量补） */
const cellsOutside = <T extends TileCoord>(
  frame: TileFrame,
  items: readonly T[],
  cells: ReadonlySet<number> | null,
): T[] =>
  cells === null
    ? []
    : items.filter((item) => !cells.has(localKey(frame, item.col, item.row)))

/** 没有订单：本次来访还没摇过 / 不在来访 */
export type * from './view'
export { selectedVillagerOf } from './view'

export interface GameWorldOptions {
  /** 地图种子，缺省固定值 */
  readonly seed?: number
  /** 开局游戏秒数，缺省 0 */
  readonly startSeconds?: number
  /** 开局仓储，缺省 `DEFAULT_RESOURCES`（`?resource=` 从这里进来） */
  readonly resources?: ResourceStock
  /** 地图名字，进存档用 */
  readonly name?: string
  /** 存档开局：给了就按它恢复，种子 / 时间 / 状态都以存档为准 */
  readonly save?: GameSave
  /** 地形档，缺省标准；存档开局以存档为准 */
  readonly terrain?: TerrainKind
  /** 地图尺寸档，缺省 small；存档开局以存档为准 */
  readonly mapSize?: MapSize
}

export interface GameWorld {
  /** 宿主输入：页面只往字段里填，不直接写世界 */
  readonly input: HostInputState
  /** 跑一帧 */
  tick(): Result<void, FrameFailure>
  /** 只读快照：世界没动时返回同一个对象 */
  view(): WorldView
  /** 持久化快照：静态地形不进存档，照种子重建 */
  save(): GameSave
}

export function createGameWorld(options: GameWorldOptions): GameWorld {
  const input: HostInputState = { realSeconds: 0 }
  const saved = options.save
  const name = saved?.name ?? options.name ?? ''
  /** 地形档：存档优先（认不出回标准），新局看 `options.terrain` */
  const terrainKind = terrainKindOf(saved === undefined ? options.terrain : saved.terrain)
  const seed = saved?.seed ?? options.seed ?? DEFAULT_MAP_SEED
  const direction = saved?.expansion ?? expansionOf(seed)
  const parcels = saved?.parcels ?? [0]
  /** 尺寸：存档优先（旧档无 mapSize 按 medium），新局缺省 small */
  const size: MapSize =
    saved === undefined ? (options.mapSize ?? DEFAULT_MAP_SIZE) : savedMapSizeOf(saved)
  const frame = globalFrameOf(size)
  /** 四块地开局一次算好（块 0 仍在本地帧合成，主岛逐格不变）：解锁只翻开关、不重算 */
  const geometry = parcelGeometry(seed, direction, size)
  const land = buildParcelLand({
    seed,
    direction,
    size,
    owned: [...geometry.order],
    terrain: terrainKind,
  })
  /** 解锁开关：`Tiles` 的壳按它放行，锁着的格按帧外空地答 */
  const owned = parcelCells(geometry, parcels)
  const grid = parcelShape(seed, owned, size)
  /** 种子生成的格子底表：存档的 `cleared` 与它对差 */
  let liveTiles: TileMap = land.tiles
  // 新档 cleared 键按总图帧编解码；带旧 frame 的档按旧 frame；更早没 frame 的旧档按单块本地帧
  const clearedFrame =
    saved === undefined
      ? frame
      : saved.frame !== undefined
        ? saved.frame
        : saved.mapSize !== undefined
          ? frame
          : mapFrameOf(size)
  for (const key of saved?.cleared ?? []) {
    liveTiles = liveTiles.withoutElement(decodeLocalKey(clearedFrame, key))
  }
  const tiles = scopedTiles(frame, owned, liveTiles)
  /** 档里的树石只盖当时解锁的格：范围外按静态全量补；范围内的以档为准（砍掉的不复活） */
  const savedScope = saved === undefined ? null : parcelCells(geometry, saved.parcels ?? [0])
  const props =
    saved === undefined
      ? land.props
      : {
          trees: [...saved.props.trees, ...cellsOutside(frame, land.props.trees, savedScope)],
          rocks: [...saved.props.rocks, ...cellsOutside(frame, land.props.rocks, savedScope)],
          deposits: [
            ...(saved.props.deposits ?? []),
            ...cellsOutside(frame, land.props.deposits ?? [], savedScope),
          ],
        }
  const fish: ReadonlyMap<string, FishStock> =
    saved === undefined ? land.fish : new Map([...land.fish, ...saved.fish])
  const startSeconds = saved?.seconds ?? options.startSeconds ?? 0
  const {
    sites: restoredSites,
    plantations: restoredPlantations,
    post: restoredPost,
    tech: restoredTech,
    roads: restoredRoads,
    lastMealAt,
    storage: restoredStorage,
    orders: restoredOrders,
    supplies: restoredSupplies,
  } = restoreWorld({ saved, resources: options.resources, startSeconds, grid, tiles })
  /** 读档时旧 AGE III 经验可能高于新上限：按派生上限夹紧一次 */
  const restoredExperience =
    saved?.experience === undefined
      ? initialExperience(startSeconds)
      : (() => {
          const state = { ...saved.experience, age: saved.experience.age ?? 1 }
          if (state.age < 3) return state
          const cap = experienceCapOf(
            state.age,
            experienceUnlocksOf(state.age, restoredSites, restoredTech),
          )
          return clampExperience(state, cap)
        })()
  const runtime = Runtime.make({
    resources: [
      [Grid, grid],
      [Tiles, tiles],
      [Expansion, { direction, parcels }],
      [Props, props],
      [Fish, fish],
      [Time, { seconds: startSeconds, speed: DEFAULT_SPEED, lastAt: startSeconds }],
      [Sites, restoredSites],
      [CaravanPost, restoredPost],
      // 当次行程是后加的：旧档没带就让 `Game/UpdateCaravan` 按时刻重建
      [Caravan, saved?.caravanTrip ?? null],
      [Roads, restoredRoads],
      [Harvests, saved?.harvests ?? []],
      [Plantations, restoredPlantations],
      [Sawmills, saved?.sawmills ?? []],
      // 熏鱼坊是后加的：旧档没带按空表读；条目里缺的原料字段按 0 补
      [
        Smokehouses,
        (saved?.smokehouses ?? []).map((entry) => ({
          ...entry,
          rawWood: entry.rawWood ?? 0,
          rawFish: entry.rawFish ?? 0,
        })),
      ],
      // 砖窑是后加的：旧档没带按空表读；条目里缺的原料字段按 0 补
      [
        BrickKilns,
        (saved?.brickKilns ?? []).map((entry) => ({
          ...entry,
          rawWood: entry.rawWood ?? 0,
          rawClay: entry.rawClay ?? 0,
        })),
      ],
      // 工坊是后加的：旧档没带按空表读；条目里缺的原料字段按 0 补
      [
        Workshops,
        (saved?.workshops ?? []).map((entry) => ({
          ...entry,
          rawWood: entry.rawWood ?? 0,
          rawMetal: entry.rawMetal ?? 0,
        })),
      ],
      // 羊毛链是后加的：旧档没带按空表读
      [Ranches, saved?.ranches ?? []],
      [Looms, saved?.looms ?? []],
      [
        Storage,
        restoredStorage,
      ],
      [Carts, saved?.carts ?? []],
      [Supplies, restoredSupplies],
      // 口粮选择是后加的：旧档按默认（食物 + 鱼）读；非法值 / 空数组也回到默认
      [MealPlan, { choices: normalizeMealChoices(saved?.mealChoices) }],
      // 心情节拍不入档：读档从空队列起步
      [MoodQueue, []],
      [
        Consumption,
        (saved?.consumption === undefined
          ? { lastMealAt, last: { at: lastMealAt, ...EMPTY_MEAL_TALLY } }
          : {
              ...saved.consumption,
              last: { ...EMPTY_MEAL_TALLY, ...saved.consumption.last },
            }) satisfies ConsumptionState,
      ],
      // 积雪是后加的：旧档没有这个字段，从无雪起步；整点刻度对齐开局那一拍
      [
        SnowCover,
        {
          level: saved?.snowCover?.level ?? 0,
          hourAt: saved?.snowCover?.hourAt ?? lastMealAt,
        } satisfies SnowCoverState,
      ],
      // 心情是后加的：旧档村民没这个字段，按基准线读
      [
        Villagers,
        saved?.villagers.map((villager) => ({ ...villager, mood: villager.mood ?? MOOD_BASE })) ??
          NO_VILLAGERS,
      ],
      // 植树是后加的：旧档没有这一项，按还没开始长读
      [Plantings, saved?.plantings ?? []],
      // 科技是后加的：旧档没有它按什么都没买；0.2.10-2 的 `tax` 字段读成已买 Taxation
      [Tech, restoredTech],
      // 经验是后加的：旧档没有它，按初始态读，不往回补数；变动队列不入档
      [Experience, { state: restoredExperience, notices: [] }],
      // 镇志是后加的：旧档没有它，按空镇志读；已满足的里程碑下一帧照常达成
      [
        Chronicle,
        saved?.chronicle === undefined
          ? EMPTY_CHRONICLE
          : {
              ...EMPTY_CHRONICLE,
              ...saved.chronicle,
              cityCompletedAt: saved.chronicle.cityCompletedAt ?? null,
            },
      ],
      // 节庆是后加的：旧档没这一项 / 只带旧字段，按没确认、没办过读
      [
        Festival,
        saved?.festival === undefined
          ? EMPTY_FESTIVAL
          : {
              confirmedFor: saved.festival.confirmedFor ?? null,
              lastFestivalAt: saved.festival.lastFestivalAt ?? null,
              lastResult: saved.festival.lastResult ?? null,
            },
      ],
      // 请愿是后加的：旧档没这一项，按没愿望、没定节点读
      [
        Petitions,
        saved?.petition === undefined ? EMPTY_PETITION : { ...EMPTY_PETITION, ...saved.petition },
      ],
      // 订单只存本次来访的：读档落在来访中途就接着交（上面已补摇）
      [Orders, restoredOrders],
      // 门外客人：读档回来人还在门口等答复，超时按到场时刻接着算
      [Arrivals, saved?.arrivals ?? null],
    ],
    services: [[HostInput, input]],
  })
  /** 资源在 `Runtime.make` 里都注册过；缺了就是接线错了 */
  const required = <T>(descriptor: Resource<T, string>): T => {
    const value = runtime.getResource(descriptor)
    if (value === undefined) throw new Error(`[game] ${descriptor.id} 资源没注册`)
    return value
  }
  const readView = createWorldReader({ required, input })

  /** 采掉元素的格：和种子底表对差，帧内局部键 */
  const clearedKeys = (): number[] => {
    const current = required(Tiles)
    const shape = required(Grid)
    const cleared: number[] = []
    for (const cell of shape.cells) {
      const seedTile = land.tiles.get(cell)
      const now = current.get(cell)
      if (seedTile?.element !== undefined && now?.element === undefined) {
        cleared.push(localKey(shape.frame, cell.col, cell.row))
      }
    }
    return cleared
  }

  /** 持久化快照：静态地形不存，照种子重建 */
  const saveGame = (): GameSave => ({
    version: SAVE_VERSION,
    seed: grid.seed,
    name,
    terrain: terrainKind,
    mapSize: size,
    expansion: required(Expansion).direction,
    parcels: required(Expansion).parcels,
    seconds: required(Time).seconds,
    // 只存已解锁格的树石：锁着的格照种子重建，不必入档
    props: {
      trees: cellsInside(frame, required(Props).trees, required(Grid).inside),
      rocks: cellsInside(frame, required(Props).rocks, required(Grid).inside),
      deposits: cellsInside(frame, required(Props).deposits ?? [], required(Grid).inside),
    },
    cleared: clearedKeys(),
    fish: [...required(Fish).entries()],
    sites: required(Sites),
    roads: required(Roads),
    harvests: required(Harvests),
    plantations: required(Plantations),
    sawmills: required(Sawmills),
    smokehouses: required(Smokehouses),
    brickKilns: required(BrickKilns),
    workshops: required(Workshops),
    ranches: required(Ranches),
    looms: required(Looms),
    storage: required(Storage),
    carts: required(Carts),
    supplies: required(Supplies),
    consumption: required(Consumption),
    snowCover: required(SnowCover),
    mealChoices: required(MealPlan).choices,
    experience: required(Experience).state,
    chronicle: required(Chronicle),
    tech: required(Tech),
    plantings: required(Plantings),
    caravanPost: required(CaravanPost),
    caravanTrip: required(Caravan),
    villagers: required(Villagers),
    festival: required(Festival),
    petition: required(Petitions),
    orders: required(Orders),
    arrivals: required(Arrivals),
  })

  return {
    input,
    tick: () => runtime.tick(gameSchedule),
    save: saveGame,
    view: readView,
  }
}
