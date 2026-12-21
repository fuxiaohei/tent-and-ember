/**
 * 存档格式:一局游戏的纯数据快照,JSON 存取。
 * 只做格式与校验,不碰 DOM;读写 localStorage 在 `game/saveStore`。
 */
import { DEFAULT_TERRAIN, isTerrainKind, type TerrainKind } from '@src/game/core/balance'
import type { BuildSite } from '@src/game/core/construction'
import type { CaravanTrip } from '@src/game/core/caravan'
import type { TileCoord, TileFrame } from '@src/game/core/hex/coords'
import { isMapSize, mapSizeOfFrame, type MapSize } from '@src/game/core/hex/mapSize'
import type { ExpansionDirection } from '@src/game/core/hex/parcels'
import type { CaravanPostSpot } from '@src/game/world/schema'
import type { CartTrip } from '@src/game/core/hex/delivery'
import type { ExperienceState } from '@src/game/core/experience'
import type { FishStock } from '@src/game/core/hex/fish'
import type { MapProps } from '@src/game/core/hex/props'
import type { RoadLink } from '@src/game/core/hex/roads'
import type { SiteHarvest } from '@src/game/core/hex/harvest'
import type { FarmField, PlantationFarm } from '@src/game/core/farm'
import type { CropId } from '@src/game/core/hex/specimens'
import type { Villager } from '@src/game/core/villagers'
import type { ArrivalsState, FestivalState, OrdersState, PetitionState } from '@src/game/world/schema'
import type { MealKind } from '@src/game/core/consumption'
import type { ResourceStock } from '@src/game/core/resources'
import type { SupplyState } from '@src/game/core/supplies'
import type {
  ChronicleState,
  BrickKilnWork,
  ConsumptionState,
  PlantingWork,
  SawmillWork,
  SmokehouseWork,
  SnowCoverState,
  StoreState,
  TechState,
  WorkshopWork,
  RanchWork,
  LoomWork,
} from '@src/game/world/schema'

/**
 * 存档里的种植园：0.2.13-1 给园与田各加了一个 `crop`（种的是什么），
 * 旧档没有这两个字段，读档时按莓果补。
 */
export interface SavedPlantation extends Omit<PlantationFarm, 'crop' | 'fields'> {
  readonly crop?: CropId
  readonly fields: readonly (Omit<FarmField, 'crop'> & { readonly crop?: CropId })[]
}

/**
 * 存档里的仓储：0.4.7-1 趋势改按生产消费速率算、不再存快照；旧档多出的
 * `past` / `sampledAt` 与旧结构的 `trends` 都忽略，读档一律平起步。
 */
export type SavedStore = Omit<StoreState, 'trends'> & {
  readonly past?: ResourceStock
  readonly sampledAt?: number
  readonly trends?: unknown
}

export interface GameSave {
  /** 存档格式版本,不认得就当没有存档 */
  readonly version: number
  /** 地图种子:静态地形(网格 / 地块 / 树石基底)照它重建 */
  readonly seed: number
  /** 地图名字:载入后时间栏显示它 */
  readonly name: string
  /** 游戏总秒数:时间 / 季节 / 日历全由它推 */
  readonly seconds: number
  /** 树与石头的余量(被采过的痕迹) */
  readonly props: MapProps
  /** 元素已被采掉的格(帧内局部键):树砍了 / 石采了 */
  readonly cleared: readonly number[]
  /** 每格鱼的储量 */
  readonly fish: readonly (readonly [string, FishStock])[]
  /** 已落下的建筑与工地 */
  readonly sites: readonly BuildSite[]
  /** 商队出现点：旗标格 + 市场落下的时刻；0.2.7-2 的旧档只有格子，没市场是 `null` */
  readonly caravanPost?: CaravanPostSpot | TileCoord | null
  /** 当次来访的行程；空窗是 `null`，旧档没有这个字段 */
  readonly caravanTrip?: CaravanTrip | null
  /** 土路 */
  readonly roads: readonly RoadLink[]
  /** 采集状态 */
  readonly harvests: readonly SiteHarvest[]
  /** 种植园状态(六格轮种 / 采摘 / 场内库存) */
  readonly plantations: readonly SavedPlantation[]
  /** 锯木厂加工状态：旧档没有这个字段，按空表读 */
  readonly sawmills?: readonly SawmillWork[]
  /** 熏鱼坊生产状态：旧档没有这个字段，按空表读 */
  readonly smokehouses?: readonly SmokehouseWork[]
  /** 砖窑生产状态：旧档没有这个字段，按空表读 */
  readonly brickKilns?: readonly BrickKilnWork[]
  /** 工坊生产状态：旧档没有这个字段，按空表读 */
  readonly workshops?: readonly WorkshopWork[]
  /** 牧场产毛状态：旧档没有这个字段，按空表读 */
  readonly ranches?: readonly RanchWork[]
  /** 织坊加工状态：旧档没有这个字段，按空表读 */
  readonly looms?: readonly LoomWork[]
  /** 仓储:营地 + 各仓库 + 趋势方向 */
  readonly storage: SavedStore
  /** 在途推车 */
  readonly carts: readonly CartTrip[]
  /** 住址工具架与仓库送货小车：旧档没有这个字段，按空架 / 无在途车读 */
  readonly supplies?: SupplyState
  /** 消耗结算进度 */
  readonly consumption: ConsumptionState
  /** 积雪覆盖：旧档没有这个字段，按无雪读 */
  readonly snowCover?: SnowCoverState
  /** 小镇口粮选择：旧档没有这个字段，按默认（食物 + 鱼）读 */
  readonly mealChoices?: readonly MealKind[]
  /** 经验：旧档没有这个字段，按初始态读 */
  readonly experience?: ExperienceState
  /** 镇志：旧档没有这个字段，按空镇志读 */
  readonly chronicle?: ChronicleState
  /** 科技状态：`null` / 缺字段都是什么都没买，旧档按未解锁读 */
  readonly tech?: TechState | null
  /** 0.2.10-2 的税收字段：只读，有它就当作已买 Taxation */
  readonly tax?: { readonly lastTaxAt: number } | null
  /** 植树：旧档没有这个字段，按还没开始长读 */
  readonly plantings?: readonly PlantingWork[]
  /** 居民 */
  readonly villagers: readonly Villager[]
  /** 节庆：确认与最近一场；旧档没有按缺省读，旧档的 `choice` / 旧结果值不看 */
  readonly festival?: FestivalState
  /** 请愿：当前愿望 / 下一条节点 / 最近了结；旧档没有按缺省读 */
  readonly petition?: PetitionState
  /** 本次来访的订单 + 已交割序号；旧档没有按「没摇过」读 */
  readonly orders?: OrdersState
  /** 门外等答复的客人；旧档没有按门口没人读 */
  readonly arrivals?: ArrivalsState | null
  /** 地形档：旧档没有 / 认不出都按标准读（`terrainKindOf` 归一） */
  readonly terrain?: TerrainKind
  /** 地图尺寸档：新档写入；旧档没有按 `frame` 或 medium 读 */
  readonly mapSize?: MapSize
  /** 旧档世界帧：`cleared` 键按它编解码；仅读入兼容，新档不写 */
  readonly frame?: TileFrame
  /** 第二块地的方向：开局由 seed 摇定；旧档没有按 seed 现摇（结果一样） */
  readonly expansion?: ExpansionDirection
  /** 已解锁的地块号（0 = 主岛）：旧档没有按只有主岛读 */
  readonly parcels?: readonly number[]
}

export const SAVE_VERSION = 1

/** 读档认尺寸：先认 `mapSize`，旧档按 `frame` 识别，再缺省 medium */
export function savedMapSizeOf(save: Pick<GameSave, 'mapSize' | 'frame'>): MapSize {
  if (isMapSize(save.mapSize)) return save.mapSize
  return mapSizeOfFrame(save.frame) ?? 'medium'
}

/** 存档槽:两个手动槽 + 一个自动槽 */
export type SaveSlot = 'manual' | 'manual2' | 'auto'

/** 载入列表的行序 */
export const SAVE_SLOTS: readonly SaveSlot[] = ['manual', 'manual2', 'auto']

/** `?load=` 的值 → 槽名;不认识返回 null */
export function parseLoadSlot(raw: string | null | undefined): SaveSlot | null {
  return SAVE_SLOTS.find((slot) => slot === raw) ?? null
}

/**
 * 手动存档归哪个槽:槽跟着 seed 走 —— 同 seed 覆盖同槽;
 * 没有同 seed 就补空槽;两个手动槽都占着就覆盖游戏时刻更早的那个。
 */
export function manualSlotFor(
  save: GameSave,
  manual: GameSave | null,
  manual2: GameSave | null,
): 'manual' | 'manual2' {
  if (manual?.seed === save.seed) return 'manual'
  if (manual2?.seed === save.seed) return 'manual2'
  if (manual === null) return 'manual'
  if (manual2 === null) return 'manual2'
  return manual.seconds <= manual2.seconds ? 'manual' : 'manual2'
}

/** 存档 → JSON 文本 */
export function serializeSave(save: GameSave): string {
  return JSON.stringify(save)
}

/** JSON 文本 → 存档;版本不符 / 结构不对返回 null */
export function parseSave(raw: string): GameSave | null {
  try {
    const data: unknown = JSON.parse(raw)
    return isGameSave(data) ? { ...data, terrain: terrainKindOf(data.terrain) } : null
  } catch {
    return null
  }
}

/** 存档里的地形档：缺省 / 认不出都回标准 */
export function terrainKindOf(value: unknown): TerrainKind {
  return isTerrainKind(value) ? value : DEFAULT_TERRAIN
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value)
}

function isTileCoord(value: unknown): value is TileCoord {
  return isRecord(value) && typeof value.col === 'number' && typeof value.row === 'number'
}

/** 科技状态：`owned` 是字符串数组、`lastTaxAt` 是数字 */
function isTechState(value: unknown): boolean {
  return (
    isRecord(value) &&
    isArray(value.owned) &&
    value.owned.every((id) => typeof id === 'string') &&
    typeof value.lastTaxAt === 'number'
  )
}

/** 出现点：老档只存格子，新档带 `coord` + `placedAt` */
function isCaravanPostValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    isTileCoord(value) ||
    (isRecord(value) && isTileCoord(value.coord) && typeof value.placedAt === 'number')
  )
}

/** 粗校验:关键字段在且类型对;不逐字段修复 */
function isGameSave(data: unknown): data is GameSave {
  if (!isRecord(data)) return false
  if (data.version !== SAVE_VERSION) return false
  if (typeof data.seed !== 'number' || typeof data.name !== 'string') return false
  if (typeof data.seconds !== 'number') return false
  if (!isRecord(data.props) || !isArray(data.props.trees) || !isArray(data.props.rocks)) return false
  if (!isArray(data.cleared) || !data.cleared.every((key) => typeof key === 'number')) return false
  if (
    !isArray(data.fish) ||
    !data.fish.every((entry) => isArray(entry) && typeof entry[0] === 'string' && isRecord(entry[1]))
  ) {
    return false
  }
  for (const key of ['sites', 'roads', 'harvests', 'plantations', 'carts', 'villagers']) {
    if (!isArray(data[key])) return false
  }
  if (
    !isRecord(data.storage) ||
    !isRecord(data.storage.camp) ||
    !isArray(data.storage.warehouses)
  ) {
    return false
  }
  return isRecord(data.consumption) && typeof data.consumption.lastMealAt === 'number'
    ? (data.experience === undefined || isRecord(data.experience)) &&
        (data.chronicle === undefined ||
          (isRecord(data.chronicle) &&
            isArray(data.chronicle.milestones) &&
            (data.chronicle.events === undefined || isArray(data.chronicle.events)) &&
            (data.chronicle.departures === undefined ||
              typeof data.chronicle.departures === 'number') &&
            (data.chronicle.tradeValue === undefined ||
              typeof data.chronicle.tradeValue === 'number') &&
            (data.chronicle.foundedAt === undefined ||
              data.chronicle.foundedAt === null ||
              typeof data.chronicle.foundedAt === 'number'))) &&
        (data.mapSize === undefined || isMapSize(data.mapSize)) &&
        (data.tech === undefined || data.tech === null || isTechState(data.tech)) &&
        (data.plantings === undefined || isArray(data.plantings)) &&
        (data.smokehouses === undefined || isArray(data.smokehouses)) &&
        (data.brickKilns === undefined || isArray(data.brickKilns)) &&
        (data.workshops === undefined || isArray(data.workshops)) &&
        (data.ranches === undefined || isArray(data.ranches)) &&
        (data.looms === undefined || isArray(data.looms)) &&
        (data.mealChoices === undefined || isArray(data.mealChoices)) &&
        (data.supplies === undefined ||
          (isRecord(data.supplies) &&
            isArray(data.supplies.homes) &&
            isArray(data.supplies.carts))) &&
        (data.tax === undefined ||
          data.tax === null ||
          (isRecord(data.tax) && typeof data.tax.lastTaxAt === 'number')) &&
        isCaravanPostValue(data.caravanPost) &&
        (data.festival === undefined || isRecord(data.festival)) &&
        (data.petition === undefined || isRecord(data.petition)) &&
        (data.orders === undefined ||
          (isRecord(data.orders) &&
            isArray(data.orders.orders) &&
            (data.orders.done === undefined || isArray(data.orders.done)))) &&
        (data.arrivals === undefined ||
          data.arrivals === null ||
          (isRecord(data.arrivals) &&
            isArray(data.arrivals.people) &&
            typeof data.arrivals.arriveAt === 'number')) &&
        (data.caravanTrip === undefined ||
          data.caravanTrip === null ||
          (isRecord(data.caravanTrip) &&
            typeof data.caravanTrip.year === 'number' &&
            typeof data.caravanTrip.startAt === 'number' &&
            isTileCoord(data.caravanTrip.target) &&
            isArray(data.caravanTrip.route) &&
            data.caravanTrip.route.every(isTileCoord)))
    : false
}
