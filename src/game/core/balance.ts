/**
 * 数值表：**调平衡会改的数字**都住这里 —— 时间流速与日历 / 地块规模与种子 /
 * 每格树石数量 / 林地、石滩、内湖的构成比例 / 矿点规模 / 鱼与积雪。
 *
 * 边界：只收「改一个数，节奏或画面比例就变」的量。算法内部阈值（半径 / 噪声 / 盐值 /
 * 评分 / 重试）、表现时长（淡入淡出）、配色与几何留在各自模块。
 *
 * 两条规矩：
 * - 单位写进名字：游戏秒 `*GameSeconds`，现实秒 `*Seconds` —— 两套时钟别混；
 * - 派生值就地算，不手写第二遍。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import type { MapSize } from '@src/game/core/hex/mapSize'
import type { Terrain } from '@src/game/core/hex/terrain'
import type { TreeCover } from '@src/game/core/hex/trees'
import type { GatherResource, ResourceKind, ResourceStock } from '@src/game/core/resources'
import type { WorkHours } from '@src/game/core/gameTime'
import type { BuildingKind } from '@src/game/core/construction'

// —— 时间：1× 下现实 1 秒 = 游戏 20 分钟 ——

/** 1× 下现实 1 秒推进多少游戏秒 */
export const GAME_SECONDS_PER_REAL_SECOND = 20 * 60

/** 一天多少游戏秒 */
export const DAY_GAME_SECONDS = 24 * 3600

/** 一季几天 */
export const DAYS_PER_SEASON = 5

/** 开局钟点：早上 8 点 */
export const START_GAME_SECONDS = 8 * 3600

// —— 地块 ——

/** 缺省地图种子：打开永远是同一张图，`?seed=` 可覆盖 */
export const DEFAULT_MAP_SEED = 20261113

// —— 密度 ——

/** 一格摆几棵树：[下限, 上限] 闭区间 */
export const TREES_PER_TILE: Readonly<Record<TreeCover, readonly [number, number]>> = {
  dense: [3, 5],
  sparse: [2, 3],
}

/** 一格摆几块石头：[下限, 上限] 闭区间；没登记的地形不摆 */
export const ROCKS_PER_TILE: Readonly<Partial<Record<Terrain, readonly [number, number]>>> = {
  rocky: [2, 4],
  gravel: [1, 2],
}

/** 石头地形：石堆只摆在这两种地形上，rocky / gravel 格子本来都有石头 */
export function isStoneTerrain(terrain: Terrain): boolean {
  return ROCKS_PER_TILE[terrain] !== undefined
}

// —— 林地 / 石滩 / 内湖的构成 ——

/** 地形档 id：`?terrain=` */
export type TerrainKind = 'standard' | 'forest' | 'lake' | 'stone'

/** 四档的摆序 */
export const TERRAIN_KINDS: readonly TerrainKind[] = ['standard', 'forest', 'lake', 'stone']

export const DEFAULT_TERRAIN: TerrainKind = 'standard'

/** 这个 id 认不认识：query 校验用 */
export function isTerrainKind(value: unknown): value is TerrainKind {
  return TERRAIN_KINDS.includes(value as TerrainKind)
}

/** 一档地形的构成参数：林子 = 每片地块数 + 片数夹紧，湖 / 石 = 总格数区间与片参数 */
export interface TerrainProfile {
  /** 平均多少个陆地格长一片林子 */
  readonly forestPerPatch: number
  /** 林片数的下限 / 上限 */
  readonly forestPatchMin: number
  readonly forestPatchMax: number
  /** 内湖总格数区间 */
  readonly lakeTiles: readonly [number, number]
  /** 石滩总格数区间 */
  readonly stoneTiles: readonly [number, number]
  /** 单片湖的最小格数 */
  readonly lakePatchMin: number
  /** 每片湖的目标格数 */
  readonly lakeTilesPerPiece: number
  /** 多片湖心之间的最小间距 */
  readonly lakeCenterDistance: number
  /** 石片片心之间的最小间距，逐级放宽 */
  readonly stoneCenterDistanceSteps: readonly number[]
}

/** medium 标准档就是老现状；多林 / 多湖 / 多石把对应那组 ×1.4 写死 */
const mediumBase: TerrainProfile = {
  forestPerPatch: 90,
  forestPatchMin: 5,
  forestPatchMax: 16,
  lakeTiles: [26, 52],
  stoneTiles: [38, 53],
  lakePatchMin: 8,
  lakeTilesPerPiece: 14,
  lakeCenterDistance: 6,
  stoneCenterDistanceSteps: [7, 6, 5, 4],
}

/** small 按陆地约 0.56 倍缩放，湖 / 石 / 林的占比与 medium 对齐 */
const smallBase: TerrainProfile = {
  forestPerPatch: 90,
  forestPatchMin: 5,
  forestPatchMax: 16,
  lakeTiles: [16, 31],
  stoneTiles: [21, 30],
  lakePatchMin: 5,
  lakeTilesPerPiece: 8,
  lakeCenterDistance: 4,
  stoneCenterDistanceSteps: [5, 4, 4, 3],
}

const mediumProfiles: Readonly<Record<TerrainKind, TerrainProfile>> = {
  standard: mediumBase,
  forest: { ...mediumBase, forestPerPatch: 64, forestPatchMin: 7, forestPatchMax: 22 },
  lake: { ...mediumBase, lakeTiles: [28, 56] },
  stone: { ...mediumBase, stoneTiles: [35, 49] },
}

const smallProfiles: Readonly<Record<TerrainKind, TerrainProfile>> = {
  standard: smallBase,
  forest: { ...smallBase, forestPerPatch: 64, forestPatchMin: 7, forestPatchMax: 22 },
  lake: { ...smallBase, lakeTiles: [16, 32] },
  stone: { ...smallBase, stoneTiles: [20, 28] },
}

export const TERRAIN_PROFILES: Readonly<
  Record<MapSize, Readonly<Record<TerrainKind, TerrainProfile>>>
> = {
  small: smallProfiles,
  medium: mediumProfiles,
}

/** 白色空地的占比上下限：多了补草甸，少了把最外缘还回白地 */
export const FLAT_SHARE_MIN = 0.25
export const FLAT_SHARE_MAX = 0.32

// —— 资源 ——

/** 黏土 / 铁矿各占新块陆地的份额 */
export const CLAY_SHARE = 0.024
export const IRON_SHARE = 0.021

/** 矿点规模：一片矿的格数上下限与单片最小格数 */
export interface DepositTuning {
  readonly clayMin: number
  readonly clayMax: number
  readonly ironMin: number
  readonly ironMax: number
  readonly clayPatchMin: number
}

export const DEPOSIT_TUNING: DepositTuning = {
  clayMin: 11,
  clayMax: 18,
  ironMin: 9,
  ironMax: 17,
  clayPatchMin: 3,
}

/** 每棵树出多少木头：[下限, 上限] 闭区间 */
export const WOOD_PER_TREE: readonly [number, number] = [30, 40]

/** 每块石头出多少石头：[下限, 上限] 闭区间 */
export const STONE_PER_ROCK: readonly [number, number] = [60, 90]

/** 一格黏土矿点出多少黏土：[下限, 上限] 闭区间 */
export const CLAY_PER_DEPOSIT: readonly [number, number] = [100, 200]

/** 一格铁矿点出多少铁矿石：[下限, 上限] 闭区间 */
export const IRON_ORE_PER_DEPOSIT: readonly [number, number] = [240, 320]

/** 一格鱼的上限：[下限, 上限] 闭区间；没登记的地形没鱼 */
export const FISH_PER_TILE: Readonly<Partial<Record<Terrain, readonly [number, number]>>> = {
  lake: [60, 120],
  deeplake: [120, 180],
}

/** 开局库存：够活过头两天，够不起任何建造 */
export const DEFAULT_STOCK: ResourceStock = {
  wood: 65,
  stone: 0,
  fish: 120,
  plank: 0,
  cloth: 0,
  coin: 0,
  clay: 0,
  iron: 0,
}

// —— 采集 ——

/** 工作时段每点多少游戏秒：树 / 石 / 鱼各一档（首版占位，按实测调） */
export const GATHER_GAME_SECONDS_WORK: Readonly<Record<GatherResource, number>> = {
  wood: 10 * 60,
  stone: 15 * 60,
  fish: 12 * 60,
}

/** 采集的工作时段：07:00–19:00（作息同一个口径）；工时外不产 */
export const GATHER_HOURS: WorkHours = { start: 7, end: 19 }

/** 每人随身容量（点数，首版占位）：装满停采、搬回营地放下才入库存 */
export const VILLAGER_CARRY_POINTS = 20

/** 走一格多少游戏秒（首版占位）：搬运 / 上工的路程按格数计时 */
export const TRAVEL_GAME_SECONDS_PER_TILE = 1000

// —— 吃饭烧柴 ——

/** 每人每天吃多少点鱼（首版占位，按实测调） */
export const VILLAGER_MEAL_FISH = 8

/** 每人每天烧多少点木（首版占位，按实测调） */
export const VILLAGER_FUEL_WOOD = 4

/** 冬天柴耗倍率 */
export const WINTER_FUEL_MULTIPLIER = 2

/** 每天吃饭烧柴的结算钟点：出工前 */
export const MEAL_SETTLE_HOUR = 6

/** 心情缺额（0~1）打掉的采集份额（首版占位，按实测调） */
export const WORK_RATE_PER_MISS = 0.3

/** 雪天采集倍率 */
export const SNOW_WORK_RATE = 0.7

// —— 建造 ——

/** 一格能采到的范围：离工位锚点（营地 / 对应工位建筑）这么远的格才可采 */
export const GATHER_RANGE_TILES = 4

/** 每座居所给几张床（占位 4，按实测调） */
export const BEDS_PER_HOME = 4

/** 建筑表：费用 / 工期 / 床位 / 扩哪一种采集的范围（没登记的项为 0 / 无） */
export interface BuildingSpec {
  readonly cost: Readonly<Partial<Record<ResourceKind, number>>>
  /** 工期（游戏秒，全天走） */
  readonly stageGameSeconds: number
  /** 床位（居所才有） */
  readonly beds: number
  /** 扩哪一种采集的范围（工位建筑才有） */
  readonly gather?: GatherResource
}

export const BUILDING_SPECS: Readonly<Record<BuildingKind, BuildingSpec>> = {
  home: { cost: { wood: 40 }, stageGameSeconds: 30 * 60, beds: BEDS_PER_HOME },
  warehouse: { cost: { wood: 50, stone: 10 }, stageGameSeconds: 30 * 60, beds: 0 },
  'wood-camp': { cost: { wood: 20 }, stageGameSeconds: 30 * 60, beds: 0, gather: 'wood' },
  'stone-camp': { cost: { wood: 40 }, stageGameSeconds: 30 * 60, beds: 0, gather: 'stone' },
  fishery: { cost: { wood: 20 }, stageGameSeconds: 30 * 60, beds: 0, gather: 'fish' },
}

// —— 纪元 I 收口目标 ——

/** 木 / 石各存到这么多（占位，按实测调） */
export const GOAL_STOCK: Readonly<Partial<Record<ResourceKind, number>>> = {
  wood: 200,
  stone: 120,
}

/** 至少这么多人在工 */
export const GOAL_CREW = 2

// —— 铺路 ——

/** 近道至少省下这么几段才拉（挡住小幅抖动） */
export const ROAD_SHORTCUT_MIN_SAVED = 3

/** 路网走线绕出这个倍数才算「绕得太远」 */
export const ROAD_SHORTCUT_RATIO = 1.5

/** 近道的通用长度上限（段） */
export const ROAD_SHORTCUT_MAX_LENGTH = 10

/** 落地近道不比接驳段铺得远：不超过接驳段的这个倍数 */
export const ROAD_SHORTCUT_SPUR_RATIO = 2

// —— 积雪覆盖 ——

/** 下雪时每游戏小时的积雪速度（盖雪件数占总数的比例） */
export const SNOW_ACCUM_PER_HOUR = 0.01

/** 积雪封顶：最多盖到总件数的两成 */
export const SNOW_MAX = 0.2

/** 不下雪时每游戏小时的化雪速度（盖雪件数占总数的比例） */
export const SNOW_MELT_PER_HOUR = 0.03
