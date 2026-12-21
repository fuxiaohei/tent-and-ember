/**
 * 数值表：**调平衡会改的数字**都住这里 —— 时间流速与日历 / 建造时长与服务半径 /
 * 地块规模与种子 / 每格树石数量 / 林地、石滩、内湖的构成比例。
 *
 * 边界：只收「改一个数，节奏或画面比例就变」的量。算法内部阈值（半径 / 噪声 / 盐值 /
 * 评分 / 重试）、表现时长（淡入淡出）、配色与几何留在各自模块。
 *
 * 两条规矩：
 * - 单位写进名字：游戏秒 `*GameSeconds`，现实秒 `*Seconds` —— 两套时钟别混；
 * - 派生值就地算（`BUILD_SPECS[building].stageGameSeconds * BUILD_STAGE_COUNT`），不手写第二遍。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import type { PlaceableBuilding } from '@src/game/core/construction'
import type { CropId } from '@src/game/core/hex/specimens'
import type { MapSize } from '@src/game/core/hex/mapSize'
import type { Terrain } from '@src/game/core/hex/terrain'
import type { TreeCover } from '@src/game/core/hex/trees'
import type { ResourceCost, ResourceKind, ResourceStock } from '@src/game/core/resources'

// —— 时间：1× 下现实 1 秒 = 游戏 20 分钟 ——

/** 1× 下现实 1 秒推进多少游戏秒 */
export const GAME_SECONDS_PER_REAL_SECOND = 20 * 60

/** 一天的秒数：时钟读数按它回绕 */
export const DAY_GAME_SECONDS = 24 * 3600

/** 一季几天：日历按它换季 */
export const DAYS_PER_SEASON = 5

/** 开局时刻：08:00，进场就是白天 */
export const START_GAME_SECONDS = 8 * 3600

// —— 建造 ——

/** 一座住址住几个人：营地与居住营地共用，建造卡与出生人数读同一个值 */
export const VILLAGERS_PER_HOME = 4

/** 营地升级给的闲人人口；大营容量是两批之和（`BUILD_SPECS['grand-camp'].housing`） */
export const CAMP_UPGRADE_POP = 4

/**
 * 工作时段：游戏小时，左闭右开。`start > end` 表示跨零点（如 20~4），
 * `start === end` 表示不工作。
 */
export interface WorkHours {
  readonly start: number
  readonly end: number
}

/**
 * 每座建筑的建造参数：地基 / 骨架各一段的时长、服务半径、动工所需工人。
 * 加一座建筑只改这一行；没写的字段 = 没有服务范围 / 不需要工人。
 */
export interface BuildSpec {
  readonly stageGameSeconds: number
  /** 服务半径（六边格数） */
  readonly coverage?: number
  /** 动工所需工人数 */
  readonly jobs?: number
  /** 建成后的仓储上限（四种资源合计）；没写的建筑不能收货 */
  readonly storage?: number
  /** 建成后住几个人；营地与居住营地各 4 个 */
  readonly housing?: number
  /** 建造时一次性扣掉的资源；没写的建筑免费 */
  readonly cost?: Readonly<Partial<Record<ResourceKind, number>>>
  /** 建成后的工作时段；没写 = `DEFAULT_WORK_HOURS` */
  readonly workHours?: WorkHours
}

/** 营地规格：basecamp / grand camp / great camp 共用仓储与床宽，后两者只改工期 / 住房 */
export const CAMP_BUILD_SPEC: BuildSpec = {
  stageGameSeconds: 10 * 60,
  storage: 600,
  housing: VILLAGERS_PER_HOME,
}

export const BUILD_SPECS: Readonly<Record<PlaceableBuilding, BuildSpec>> = {
  'base-camp': CAMP_BUILD_SPEC,
  'grand-camp': {
    ...CAMP_BUILD_SPEC,
    stageGameSeconds: 30 * 60,
    housing: VILLAGERS_PER_HOME + CAMP_UPGRADE_POP,
  },
  'great-camp': {
    ...CAMP_BUILD_SPEC,
    stageGameSeconds: 30 * 60,
    housing: VILLAGERS_PER_HOME * 3,
  },
  'lumber-camp': { stageGameSeconds: 30 * 60, coverage: 4, jobs: 2, cost: { wood: 20 } },
  // 伐木场升上来的两格版：只从升级来，不写建造费用
  'timber-camp': { stageGameSeconds: 30 * 60, coverage: 4, jobs: 2 },
  sawmill: { stageGameSeconds: 30 * 60, jobs: 3, cost: { wood: 60, stone: 20 } },
  quarry: { stageGameSeconds: 30 * 60, coverage: 4, jobs: 2, cost: { wood: 40 } },
  // 采石场升上来的两格版：只从升级来，不写建造费用
  'stone-yard': { stageGameSeconds: 30 * 60, coverage: 4, jobs: 2 },
  'iron-mine': { stageGameSeconds: 30 * 60, coverage: 4, jobs: 2, cost: { wood: 100, stone: 20 } },
  'clay-pit': { stageGameSeconds: 30 * 60, coverage: 4, jobs: 2, cost: { wood: 80, stone: 20 } },
  fishery: { stageGameSeconds: 30 * 60, coverage: 1, jobs: 2, cost: { wood: 20 } },
  warehouse: {
    stageGameSeconds: 30 * 60,
    jobs: 1,
    storage: 1200,
    cost: { wood: 50, stone: 10 },
  },
  market: { stageGameSeconds: 30 * 60, jobs: 2, cost: { wood: 80, stone: 20 } },
  smokehouse: { stageGameSeconds: 30 * 60, jobs: 2, cost: { wood: 60, stone: 10 } },
  // 砖窑：Bricks 科技解锁才进菜单；2 木 + 2 黏土烧 1 砖
  'brick-kiln': { stageGameSeconds: 30 * 60, jobs: 3, cost: { wood: 100, clay: 50, stone: 50 } },
  // 牧场：采集页签，3 工，贴牧野门禁；被动产羊毛
  ranch: { stageGameSeconds: 30 * 60, coverage: 4, jobs: 3, cost: { plank: 100, stone: 60, tools: 10 } },
  // 织坊：生产页签，2 工，无邻接限制；4 羊毛 → 1 布
  loom: { stageGameSeconds: 30 * 60, jobs: 2, cost: { plank: 100, brick: 100, tools: 20 } },
  // 工坊：Tool forge 科技解锁才进菜单；2 木 + 2 金属打 1 件工具
  workshop: { stageGameSeconds: 30 * 60, jobs: 3, cost: { wood: 120, stone: 60, metal: 60 } },
  plantation: {
    stageGameSeconds: 30 * 60,
    jobs: 2,
    cost: { wood: 30, stone: 10 },
  },
  residence: {
    stageGameSeconds: 30 * 60,
    housing: VILLAGERS_PER_HOME,
    cost: { wood: 40 },
  },
  // 住宅升上来的两格版：只从升级来，不写建造费用；两格两批床位
  'stone-residence': { stageGameSeconds: 30 * 60, housing: VILLAGERS_PER_HOME * 2 },
  'migrant-camp': {
    stageGameSeconds: 30 * 60,
    /** 和 basecamp 一样的存储容量 */
    storage: CAMP_BUILD_SPEC.storage,
    housing: VILLAGERS_PER_HOME,
    cost: { wood: 120 },
  },
}

/** 施工段数：地基、骨架（建成是第三态，不算一段） */
export const BUILD_STAGE_COUNT = 2

/** 营地升级成 grand camp 的费用：升级条件与扣款都读这一份 */
export const CAMP_UPGRADE_COST: Readonly<Partial<Record<ResourceKind, number>>> = {
  wood: 100,
  stone: 20,
  food: 200,
}

/** 大营建镇成 3 格大帐的费用：比升营再大一档 */
export const GREAT_CAMP_UPGRADE_COST: Readonly<Partial<Record<ResourceKind, number>>> = {
  wood: 300,
  stone: 80,
  food: 400,
  plank: 80,
}

/** 住宅升级成石造住宅的费用：升级条件与扣款都读这一份 */
export const RESIDENCE_UPGRADE_COST: Readonly<Partial<Record<ResourceKind, number>>> = {
  wood: 50,
  stone: 50,
}

// —— 科技 ——

/** 一张科技卡：id 与买下的费用 */
export interface TechSpec {
  readonly id: string
  readonly cost: readonly ResourceCost[]
}

/** AGE II 的科技卡：商店里买得下，顺序就是展示顺序 */
export const TECH_SPECS = [
  {
    id: 'tree-planting',
    cost: [
      { kind: 'wood', amount: 100 },
      { kind: 'coin', amount: 30 },
    ],
  },
  {
    id: 'corn',
    cost: [
      { kind: 'food', amount: 100 },
      { kind: 'coin', amount: 30 },
    ],
  },
  {
    id: 'tax',
    cost: [{ kind: 'coin', amount: 80 }],
  },
] as const satisfies readonly TechSpec[]

/** AGE III 的科技卡：八张常规卡 + land1 / land2，顺序就是展示顺序 */
export const AGE3_TECH_SPECS = [
  {
    id: 'cabbage-head',
    cost: [
      { kind: 'food', amount: 200 },
      { kind: 'coin', amount: 50 },
    ],
  },
  {
    id: 'wheat-ear',
    cost: [
      { kind: 'food', amount: 300 },
      { kind: 'coin', amount: 60 },
    ],
  },
  {
    id: 'stone-residence',
    cost: [
      { kind: 'wood', amount: 300 },
      { kind: 'stone', amount: 50 },
      { kind: 'coin', amount: 100 },
    ],
  },
  {
    id: 'bricks',
    cost: [
      { kind: 'clay', amount: 300 },
      { kind: 'stone', amount: 50 },
      { kind: 'coin', amount: 100 },
    ],
  },
  {
    id: 'dig-stone',
    cost: [
      { kind: 'wood', amount: 200 },
      { kind: 'stone', amount: 100 },
      { kind: 'coin', amount: 100 },
    ],
  },
  {
    id: 'tool-forge',
    cost: [
      { kind: 'wood', amount: 300 },
      { kind: 'metal', amount: 100 },
      { kind: 'coin', amount: 120 },
    ],
  },
  {
    id: 'machinery',
    cost: [{ kind: 'coin', amount: 600 }],
  },
  {
    id: 'stone-roads',
    cost: [
      { kind: 'stone', amount: 300 },
      { kind: 'brick', amount: 80 },
      { kind: 'coin', amount: 300 },
    ],
  },
  {
    // 效果计划：地图页那样解锁第二片地图，落点顺 / 逆时针随机
    id: 'land1',
    cost: [{ kind: 'coin', amount: 400 }],
  },
  {
    // 解锁第三片（牧野）；新档恒顺时针，落点右下
    id: 'land2',
    cost: [{ kind: 'coin', amount: 600 }],
  },
] as const satisfies readonly TechSpec[]

/** 两批科技卡合起来的卡型 */
export type TechCard = (typeof TECH_SPECS)[number] | (typeof AGE3_TECH_SPECS)[number]

export type TechId = TechCard['id']

/** 商店科技区的栏位数 */
export const TECH_CARD_SLOTS = 3

/** 按 id 取科技卡的规格：两批合起来找 */
export function techSpecOf(id: TechId): TechCard | undefined {
  return (
    TECH_SPECS.find((entry) => entry.id === id) ??
    AGE3_TECH_SPECS.find((entry) => entry.id === id)
  )
}

/** 没买就必占一栏的拓土卡：land1 / land2 各占一栏，买走不补 */
export const LAND_CARD_IDS: readonly TechId[] = ['land1', 'land2']

/**
 * 商店科技卡的栏位：当前纪元那一批里还没买的随机抽，不够栏位数就全给。
 * AGE III 的拓土卡（land1 / land2）没买就必占一栏。`rand` 可注入，测试用。
 */
export function techCardSlots(
  age: number,
  owned: readonly TechId[],
  rand: () => number = Math.random,
): readonly TechCard[] {
  const pool: readonly TechCard[] = age >= 3 ? AGE3_TECH_SPECS : TECH_SPECS
  const cards = pool.filter((tech) => !owned.includes(tech.id))
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1))
    const picked = cards[i]!
    cards[i] = cards[j]!
    cards[j] = picked
  }
  const lands = cards.filter((tech) => LAND_CARD_IDS.includes(tech.id))
  return [...lands, ...cards.filter((tech) => !LAND_CARD_IDS.includes(tech.id))].slice(
    0,
    TECH_CARD_SLOTS,
  )
}

/** 植树：每 5 个生长期日开一格新幼林（冬天不长，按生长期算） */
export const PLANTING_INTERVAL_GAME_DAYS = 5
/** 幼林长成要几个生长期日：疏林 8、密林 12 */
export const PLANTING_SPARSE_GAME_DAYS = 8
export const PLANTING_DENSE_GAME_DAYS = 12

/** 机械科技：全部生产（采集 / 加工 / 种植园）效率倍率 */
export const MACHINERY_PRODUCTION_MULTIPLIER = 1.1

/** 税收：每 5 人每天 2 金币，12:00 结算 */
export const TAX_PEOPLE_PER_GROUP = 5
export const TAX_COINS_PER_GROUP = 2
export const TAX_SETTLE_HOUR = 12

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

/** 地形档 id：进存档与 `?terrain=` */
export type TerrainKind = 'standard' | 'forest' | 'lake' | 'stone'

/** 四档的摆序（New Game 四选一） */
export const TERRAIN_KINDS: readonly TerrainKind[] = ['standard', 'forest', 'lake', 'stone']

export const DEFAULT_TERRAIN: TerrainKind = 'standard'

/** 这个 id 认不认识：存档 / query 校验用 */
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
  lakeTiles: [20, 40],
  stoneTiles: [25, 35],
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
  lakeTiles: [12, 24],
  stoneTiles: [14, 20],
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

/** 牧野生物群系档：无密林 / 无石滩，小湖 + 疏树（草甸两档与野花在地形 / 地表层落） */
export const MEADOW_PROFILES: Readonly<Record<MapSize, TerrainProfile>> = {
  small: {
    ...smallBase,
    forestPatchMin: 0,
    forestPatchMax: 0,
    lakeTiles: [6, 12],
    stoneTiles: [0, 0],
    lakePatchMin: 3,
    lakeTilesPerPiece: 5,
  },
  medium: {
    ...mediumBase,
    forestPatchMin: 0,
    forestPatchMax: 0,
    lakeTiles: [10, 20],
    stoneTiles: [0, 0],
    lakePatchMin: 5,
    lakeTilesPerPiece: 8,
  },
}

/** 白色空地的占比上下限：多了补草甸，少了把最外缘还回白地 */
export const FLAT_SHARE_MIN = 0.25
export const FLAT_SHARE_MAX = 0.32

// —— 资源 ——

/** 每棵树出多少木头：[下限, 上限] 闭区间 */
export const WOOD_PER_TREE: readonly [number, number] = [30, 40]

/** 每块石头出多少石头：[下限, 上限] 闭区间 */
export const STONE_PER_ROCK: readonly [number, number] = [120, 150]

/** 一格黏土矿点出多少黏土：[下限, 上限] 闭区间 */
export const CLAY_PER_DEPOSIT: readonly [number, number] = [100, 200]

/** 一格铁矿点出多少铁矿石：[下限, 上限] 闭区间 */
export const IRON_ORE_PER_DEPOSIT: readonly [number, number] = [120, 150]

/** 一格鱼的上限：[下限, 上限] 闭区间；没登记的地形没鱼 */
export const FISH_PER_TILE: Readonly<Partial<Record<Terrain, readonly [number, number]>>> = {
  lake: [60, 120],
  deeplake: [120, 180],
}

/** 鱼每恢复 1 点要多少游戏秒：2 小时 */
export const FISH_RECOVER_GAME_SECONDS = 2 * 3600

/** 开局存量：木头 65、食物 120，其余都是 0 */
export const DEFAULT_RESOURCES: ResourceStock = {
  wood: 65,
  stone: 0,
  food: 120,
  fish: 0,
  plank: 0,
  'smoked-fish': 0,
  coin: 0,
  clay: 0,
  brick: 0,
  metal: 0,
  tools: 0,
  wool: 0,
  cloth: 0,
}

/** 人口栏的数：人口 / 居住容量 / 已上工 / 岗位 */
export interface PopulationCount {
  readonly people: number
  readonly capacity: number
  readonly working: number
  readonly jobs: number
}

/**
 * 特质：每人一档，按外貌种子摇（`traitOf`），现算不入档。
 * 对口建筑干得快 ×1.25；`moodBase` 是 0.3.2-3 心情系统的基准线。
 */
export type TraitId = 'fisher' | 'axer' | 'mason' | 'green-thumb' | 'handy' | 'optimist'

/** 特质：`buildings` 是对口建筑（伐木场与 timber camp 同待遇），空数组 = 不对口 */
export interface TraitSpec {
  readonly id: TraitId
  readonly buildings: readonly PlaceableBuilding[]
  /** 心情基准线：乐天 70、其余 60（0.3.2-3 用） */
  readonly moodBase: number
}

export const TRAIT_SPECS: readonly TraitSpec[] = [
  { id: 'fisher', buildings: ['fishery'], moodBase: 60 },
  { id: 'axer', buildings: ['lumber-camp', 'timber-camp'], moodBase: 60 },
  { id: 'mason', buildings: ['quarry', 'stone-yard'], moodBase: 60 },
  { id: 'green-thumb', buildings: ['plantation'], moodBase: 60 },
  { id: 'handy', buildings: ['sawmill', 'smokehouse'], moodBase: 60 },
  { id: 'optimist', buildings: [], moodBase: 70 },
]

/** 对口加成：×1.25 */
export const TRAIT_MATCH_BONUS = 1.25

// —— 心情 ——

/** 心情基准线：乐天走 `TRAIT_SPECS.moodBase`，这是不带特质时的兜底 */
export const MOOD_BASE = 60
/** 对当前工作对口，基准线再抬这么多 */
export const MOOD_MATCH_BONUS = 10
/** 缺额一小时扣多少：没吃到与没烧到两项各自乘比例、可以叠加 */
export const MOOD_DROP = 6
/** 不缺的小时向基准线走：低于基准抬这么多、高于基准扣这么多 */
export const MOOD_RECOVER_UP = 2
export const MOOD_RECOVER_DOWN = 1
/** 想走线：心情不高于它就是想走档 */
export const MOOD_LOW = 20
/** 挂进想走档多久才离乡：满 48 游戏小时后第一个 08:00 走人 */
export const VILLAGER_DEPARTURE_GAME_SECONDS = 48 * 3600
/** 门外新人等答复的窗口：超时按请回走人 */
export const GUEST_WAIT_GAME_SECONDS = 24 * 3600
/** 心情系数 = 谷底 + 心情 ÷ 跨度，封顶到天花板（0.5 ~ 1.25） */
export const MOOD_RATE_FLOOR = 0.5
export const MOOD_RATE_SPAN = 120
export const MOOD_RATE_CEIL = 1.25
/** 每人每拍的心情抖动上限：基准线附近 ±它小步晃 */
export const MOOD_JITTER = 1

// —— 节庆 ——

/** 每年过节的日子：夏 / 秋随机那一季的第 4 天 */
export const FESTIVAL_DAY = 4
/** 开席与散场的钟点 */
export const FESTIVAL_HOUR = 18
export const FESTIVAL_END_HOUR = 24
/** 盛办：每人这么多份口粮 + 这么多木柴，另加人均金币（只出营地）；确认时就扣 */
export const FESTIVAL_FOOD = 3
export const FESTIVAL_FUEL = 2
/** 盛办人均金币的费率带：按「种子 + 年份」在带内摇，一年一价 */
export const FESTIVAL_COIN_RATE: readonly [number, number] = [1, 1.5]
/** 开席那一刻全镇每人心情 */
export const FESTIVAL_MOOD = 40
/** 该办没办：截止前没确认，全镇每人心情 */
export const FESTIVAL_MOOD_MISSED = -10
/** 办成的经验 */
export const FESTIVAL_XP = 4
/** 赶集：商队在场的节当天，卖价 ×它（向上取整） */
export const FESTIVAL_MARKET_RATE = 1.5

// —— 年景 ——

/** 倒春寒：作物生长时间倍率（>1 = 慢） */
export const OMEN_COLD_SPRING_GROW = 1.2
/** 鱼汛 / 鱼荒：鱼恢复的速率倍率 */
export const OMEN_FISH_BOOM = 1.5
export const OMEN_FISH_FAMINE = 0.7
/** 秋雨连绵：木 / 石采集速率倍率 */
export const OMEN_AUTUMN_RAIN_GATHER = 0.8
/** 暖冬 / 严冬：柴火倍率 */
export const OMEN_FUEL_WARM = 0.8
export const OMEN_FUEL_HARSH = 1.2

// —— 请愿 ——

/** 愿望的提出钟点：营地建成次日 / 了结后隔出来的那个 09:00 */
export const PETITION_HOUR = 9
/** 营地建成到第一条愿望的间隔 */
export const PETITION_FIRST_GAME_SECONDS = DAY_GAME_SECONDS
/** 了结到下一条的间隔：满它之后的第一个提出钟点提下一条 */
export const PETITION_GAP_GAME_SECONDS = 6 * DAY_GAME_SECONDS
/** 有效期：到点没实现就落空 */
export const PETITION_LIFE_GAME_SECONDS = 3 * DAY_GAME_SECONDS
/** 实现：经验 +这么多、全镇每人心情 +这么多 */
export const PETITION_XP = 6
export const PETITION_MOOD = 5
/** 落空：提的那个人心情 −这么多 */
export const PETITION_FAIL_MOOD = -10

export const DEFAULT_POPULATION: PopulationCount = { people: 0, capacity: 0, working: 0, jobs: 0 }

/** 村民一天在屋外的时段：08:00 出门、18:00 回屋 */
export const VILLAGER_DAY_START_HOUR = 8
export const VILLAGER_DAY_END_HOUR = 18

/** 默认工作时段：没单独配 `BuildSpec.workHours` 的建筑跟全村作息走 */
export const DEFAULT_WORK_HOURS: WorkHours = {
  start: VILLAGER_DAY_START_HOUR,
  end: VILLAGER_DAY_END_HOUR,
}

/** 这座建筑的工作时段：没单独配就用默认 */
export function workHoursOf(building: PlaceableBuilding): WorkHours {
  return BUILD_SPECS[building].workHours ?? DEFAULT_WORK_HOURS
}

/**
 * 村民走一格要多少游戏秒：15 游戏分钟（1× 下 1.5 现实秒）。
 * 世界的到岗时间与场景的走路时长都从这一个数换算。
 */
export const VILLAGER_TILE_GAME_SECONDS = 15 * 60

/** 派工挑人：通勤距离占 60%、特质对口占 40%（距离按候选群最远者归一，低分先上） */
export const VILLAGER_PICK_DISTANCE_WEIGHT = 0.6
export const VILLAGER_PICK_TRAIT_WEIGHT = 0.4

/** 去工地上班赶路比闲逛快多少倍：到岗时间与走路的动作节奏都用它 */
export const VILLAGER_WORK_WALK_MULTIPLIER = 2

/** 通勤超过 4 游戏小时：工地卡提示在本块建 residence（只读） */
export const COMMUTE_HINT_GAME_SECONDS = 4 * 3600

/** 推车送货比闲逛快多少倍：车比人沉，比赶路的工人慢 */
export const VILLAGER_CART_WALK_MULTIPLIER = 1.5

/** 商队步行一格的游戏秒数：跟推车一个速度，走格换算与行程进度都用它 */
export const CARAVAN_TILE_GAME_SECONDS = VILLAGER_TILE_GAME_SECONDS * VILLAGER_CART_WALK_MULTIPLIER

/** 商队出场：春 D2 10:00；春 / 夏落成的市场补场也用这个钟点（落成次日） */
export const CARAVAN_ARRIVE = { season: 'spring', day: 2, hour: 10 } as const

/** 商队收摊：秋 D4 16:00，沿原路走回出现点 */
export const CARAVAN_DEPART = { season: 'autumn', day: 4, hour: 16 } as const

/** 出场当天几点扎营（还走到就走到再扎） */
export const CARAVAN_CAMP_HOUR = 18

/** 商队一次开几种卖单：池子不够就全开，池子大了就 n 选 6 */
export const TRADE_OFFER_COUNT = 6

/** 一行卖单的规格：这一步多少单位、一步的估价带 [下限, 上限]（金币） */
export interface TradeSpec {
  readonly kind: ResourceKind
  readonly lot: number
  readonly band: readonly [number, number]
}

/**
 * 能卖给商队的资源：原料与板 / 熏鱼的价永远比一步的量小（换完仓只会更空）；
 * 黏土 / 金属 = 石头带 × 1.2（取整），砖 / 工具 = 原料价值 × 1.6，两行准许价超过步长。
 */
export const TRADE_SPECS: readonly TradeSpec[] = [
  { kind: 'wood', lot: 20, band: [2, 4] },
  { kind: 'stone', lot: 20, band: [3, 5] },
  { kind: 'food', lot: 20, band: [2, 3] },
  { kind: 'fish', lot: 20, band: [2, 3] },
  { kind: 'plank', lot: 10, band: [5, 8] },
  { kind: 'smoked-fish', lot: 10, band: [4, 6] },
  { kind: 'clay', lot: 20, band: [4, 6] },
  { kind: 'brick', lot: 10, band: [10, 16] },
  { kind: 'metal', lot: 20, band: [4, 6] },
  { kind: 'tools', lot: 10, band: [10, 16] },
  // 羊毛 = 石头带 ×1.2 取整（与黏土 / 金属同档）；AGE IV 起进卖池
  { kind: 'wool', lot: 20, band: [4, 6] },
  // 布 = 4 羊毛原料价值 ×1.6（按每单位，制造品行与砖 / 工具同列）；AGE IV 起进卖池
  { kind: 'cloth', lot: 10, band: [13, 19] },
]

/** 买入价是卖价上限的倍数：价 = 卖价上限 × 2 + 1，恒高于卖价上限（买来转卖不赚） */
export const TRADE_BUY_RATE = 2

/** 买入价在倍数之外另加的金币 */
export const TRADE_BUY_MARKUP = 1

/** 订单一张，里面 2~3 项货（按种子摇） */
export const ORDER_ITEM_MIN = 2
export const ORDER_ITEM_MAX = 3

/** 每项的量按日产估：一项收 8~15 天的产量（天数按种子摇） */
export const ORDER_DAYS_MIN = 8
export const ORDER_DAYS_MAX = 15

/** 订单内每步给多少：卖价上限 × 2，恒高于赶集加价后的卖价、恒低于买入价 */
export const ORDER_PRICE_RATE = 2

/** 交齐一张订单给多少经验 */
export const ORDER_XP = 5

/** 一条产线的日产量估算（订单估量用）：采集各一座场、食一个种植园、加工品一座坊；没产线的货按 0 */
export const DAILY_OUTPUT: Readonly<Record<ResourceKind, number>> = {
  wood: 37,
  stone: 8.5,
  food: 40,
  fish: 17,
  plank: 5.7,
  'smoked-fish': 5.7,
  coin: 0,
  clay: 17,
  brick: 3.8,
  metal: 8.5,
  tools: 3.8,
  wool: 10,
  cloth: 2.5,
}

/** 每人吃 1 点食物要多少游戏小时：平时 8 小时，冬天更快（`VILLAGER_WINTER_MEAL_GAME_SECONDS`） */
export const VILLAGER_MEAL_GAME_SECONDS = 8 * 3600

/** 冬天每人每 6 小时吃 1 份食物 */
export const VILLAGER_WINTER_MEAL_GAME_SECONDS = 6 * 3600

/** 冬天每人烧 1 点木柴的间隔：6 小时，与吃饭分开算，各自调 */
export const VILLAGER_FUEL_GAME_SECONDS = 6 * 3600

/** 人口消耗的结算间隔：每一小时按份额扣，存量下降更连续；烧柴也按这个节拍 */
export const VILLAGER_MEAL_SETTLE_GAME_SECONDS = 60 * 60

/** 1 条熏鱼折几份普通口粮：吃的时候权重与扣账都按这个价值算 */
export const SMOKED_FISH_MEAL_VALUE = 3

/** 资源趋势的净速率死区（点/游戏小时）：净 ≥ 它算上升、≤ 负它算下降，其余持平 */
export const TREND_RATE_DEADBAND = 0.3

/** coin 趋势单独的小死区：税收摊到每小时只有零点零几 */
export const COIN_TREND_DEADBAND = 0.01

// —— 经验 ——

/** 经验的总最大值：条的满宽 */
export const EXPERIENCE_MAX = 100

/** AGE II / III 进入时的起始经验上限：条的压暗区从这里开始 */
export const EXPERIENCE_AGE_START_MAX = 20

/** AGE II 每解锁一项（市场 / 三张科技）抬的上限 */
export const EXPERIENCE_AGE2_UNLOCK_CAP = 20

/** AGE III 每买一张常规科技抬的上限 */
export const EXPERIENCE_AGE3_UNLOCK_CAP = 10

/** 解锁一项给的经验（AGE II / III 共用） */
export const EXPERIENCE_UNLOCK_GAIN = 10

/** 经验的每日结算时刻：凌晨 4 点（游戏小时） */
export const EXPERIENCE_SETTLE_HOUR = 4

/** 平安日的奖励 */
export const EXPERIENCE_DAILY_GAIN = 3

/** 放下营地给的经验 */
export const EXPERIENCE_CAMP_GAIN = 20

/** 断粮累计满几小时扣 1 点 */
export const EXPERIENCE_STARVE_HOURS = 6

/** 维护欠费累计满几小时扣 1 点 */
export const EXPERIENCE_UPKEEP_HOURS = 12

// —— 里程碑 ——

/** 一张里程碑：属于哪个纪元的那一列、达成给多少经验；数量类的带门槛 */
export interface MilestoneSpec {
  readonly id: string
  readonly age: number
  readonly xp: number
  readonly target?: number
}

/** 建城收尾要求的最低人口 */
export const CITY_GOAL_POPULATION = 30

/** 二十八张里程碑，顺序就是目标条的引导顺序 */
export const MILESTONE_SPECS = [
  { id: 'lumber-camp', age: 1, xp: 4 },
  { id: 'first-delivery', age: 1, xp: 2 },
  { id: 'quarry', age: 1, xp: 4 },
  { id: 'fishery', age: 1, xp: 4 },
  { id: 'plantation', age: 1, xp: 4 },
  { id: 'warehouse', age: 1, xp: 4 },
  { id: 'residence', age: 1, xp: 4 },
  { id: 'wood-stock', age: 1, xp: 4, target: 150 },
  { id: 'winter-stock', age: 1, xp: 6 },
  { id: 'winter-clean', age: 1, xp: 6 },
  { id: 'sawmill', age: 2, xp: 4 },
  { id: 'smokehouse', age: 2, xp: 4 },
  { id: 'first-trade', age: 2, xp: 4 },
  { id: 'plank-stock', age: 2, xp: 3, target: 20 },
  { id: 'smoked-stock', age: 2, xp: 3, target: 20 },
  { id: 'people-grown', age: 2, xp: 4, target: 16 },
  { id: 'coin-purse', age: 2, xp: 4, target: 100 },
  { id: 'grand-festival', age: 2, xp: 4, target: 1 },
  { id: 'new-land', age: 3, xp: 4 },
  { id: 'migrant-camp', age: 3, xp: 3 },
  { id: 'clay-pit', age: 3, xp: 3 },
  { id: 'iron-mine', age: 3, xp: 3 },
  { id: 'brick-kiln', age: 3, xp: 4 },
  { id: 'workshop', age: 3, xp: 4 },
  { id: 'brick-stock', age: 3, xp: 4, target: 40 },
  { id: 'tool-stock', age: 3, xp: 4, target: 30 },
  { id: 'stone-residence', age: 3, xp: 4 },
  { id: 'machinery', age: 3, xp: 6 },
] as const satisfies readonly MilestoneSpec[]

export type MilestoneId = (typeof MILESTONE_SPECS)[number]['id']

// —— 伐木场采集 ——

/** 生产建筑自存上限：采到这么多就停（伐木场 / 采石场 / 渔场 / 种植园共用） */
export const GATHER_CAPACITY = 100

/** 工作时段里采 1 点木头要多少游戏秒：20 游戏分钟（满编基准 3 点/小时 = 1.5 点/人·小时） */
export const LUMBER_GATHER_GAME_SECONDS_WORK = 20 * 60

/** 非工作时段里采 1 点木头要多少游戏秒：2 游戏小时 */
export const LUMBER_GATHER_GAME_SECONDS_IDLE = 2 * 60 * 60

/** 工作时段里采 1 点黏土要多少游戏秒：1 游戏小时 */
export const CLAY_GATHER_GAME_SECONDS_WORK = 60 * 60

/** 非工作时段里采 1 点黏土要多少游戏秒：2 游戏小时 */
export const CLAY_GATHER_GAME_SECONDS_IDLE = 2 * 60 * 60

/** 每采到这么多点弹一次「+4」 */
export const GATHER_BUBBLE_POINTS = 4

// —— 采石场采集（速率是伐木场的一半） ——

/** 工作时段里采 1 点石头要多少游戏秒：2 游戏小时 */
export const QUARRY_GATHER_GAME_SECONDS_WORK = 2 * 60 * 60

/** 非工作时段里采 1 点石头要多少游戏秒：4 游戏小时 */
export const QUARRY_GATHER_GAME_SECONDS_IDLE = 4 * 60 * 60

/** 采石坑：覆盖里一格石头地形的挖石效率 = 一般采石的 1/15，凭空挖、不扣地形上的石头 */
export const STONE_PIT_FRACTION = 15

// —— 渔场捕捞（鱼自己会恢复，速率与伐木场相同） ——

/** 工作时段里捞 1 点鱼要多少游戏秒：1 游戏小时 */
export const FISHERY_GATHER_GAME_SECONDS_WORK = 60 * 60

/** 非工作时段里捞 1 点鱼要多少游戏秒：2 游戏小时 */
export const FISHERY_GATHER_GAME_SECONDS_IDLE = 2 * 60 * 60

// —— 种植园的田 ——

/** 从种下到成熟要多少游戏秒：莓果 18 小时，别的作物按倍率从它派生 */
export const CROP_GROW_GAME_SECONDS = 18 * 60 * 60

/** 播种态到成长态的分界：莓果 6 小时 */
export const CROP_SPROUT_GAME_SECONDS = 6 * 60 * 60

/** 一种作物的规格：一茬产量区间、每小时采摘量与生长快慢 */
export interface CropSpec {
  readonly yieldMin: number
  readonly yieldMax: number
  readonly harvestPerHour: number
  /** 从种下到熟的游戏秒 */
  readonly growGameSeconds: number
  /** 播种态到成长态的分界 */
  readonly sproutGameSeconds: number
}

/** 莓果的数值：所有作物的基准 */
export const BERRY_SPEC: CropSpec = {
  yieldMin: 20,
  yieldMax: 40,
  harvestPerHour: 4,
  growGameSeconds: CROP_GROW_GAME_SECONDS,
  sproutGameSeconds: CROP_SPROUT_GAME_SECONDS,
}

/** 玉米的加成：产量区间与采摘速度都是莓果的 1.5 倍 */
export const CORN_MULTIPLIER = 1.5

/** 玉米的数值：按倍率从莓果派生，生长快慢与莓果一样 */
export const CORN_SPEC: CropSpec = {
  yieldMin: Math.round(BERRY_SPEC.yieldMin * CORN_MULTIPLIER),
  yieldMax: Math.round(BERRY_SPEC.yieldMax * CORN_MULTIPLIER),
  harvestPerHour: BERRY_SPEC.harvestPerHour * CORN_MULTIPLIER,
  growGameSeconds: BERRY_SPEC.growGameSeconds,
  sproutGameSeconds: BERRY_SPEC.sproutGameSeconds,
}

/** 包菜的口径：生长与采摘都是 1.2 倍速 —— 快但不肥 */
export const CABBAGE_SPEED_MULTIPLIER = 1.2

/** 包菜的数值：产量单独定值，生长与采摘按倍率从莓果派生 */
export const CABBAGE_SPEC: CropSpec = {
  yieldMin: 15,
  yieldMax: 25,
  harvestPerHour: BERRY_SPEC.harvestPerHour * CABBAGE_SPEED_MULTIPLIER,
  growGameSeconds: BERRY_SPEC.growGameSeconds / CABBAGE_SPEED_MULTIPLIER,
  sproutGameSeconds: BERRY_SPEC.sproutGameSeconds / CABBAGE_SPEED_MULTIPLIER,
}

/** 小麦的口径：采摘 1.5 倍速、生长 0.8 倍速 —— 等得久、收得多、采得快 */
export const WHEAT_HARVEST_MULTIPLIER = 1.5
export const WHEAT_GROW_MULTIPLIER = 0.8

/** 小麦的数值：产量单独定值，采摘与生长按倍率从莓果派生 */
export const WHEAT_SPEC: CropSpec = {
  yieldMin: 45,
  yieldMax: 90,
  harvestPerHour: BERRY_SPEC.harvestPerHour * WHEAT_HARVEST_MULTIPLIER,
  growGameSeconds: BERRY_SPEC.growGameSeconds / WHEAT_GROW_MULTIPLIER,
  sproutGameSeconds: BERRY_SPEC.sproutGameSeconds / WHEAT_GROW_MULTIPLIER,
}

/** 每种作物的数值：结算按作物查这张表 */
export const CROP_SPECS: Readonly<Record<CropId, CropSpec>> = {
  berry: BERRY_SPEC,
  corn: CORN_SPEC,
  cabbage: CABBAGE_SPEC,
  wheat: WHEAT_SPEC,
}

/** 新种植园默认种什么 */
export const DEFAULT_PLANTATION_CROP: CropId = 'berry'

// —— 锯木厂加工 ——

/** 工作时段里加工 1 块木板要多少游戏秒：3 游戏小时，每块板吃 2 木头 */
export const SAWMILL_PROCESS_GAME_SECONDS_WORK = 3 * 60 * 60

/** 非工作时段里加工 1 块木板要多少游戏秒：6 游戏小时 */
export const SAWMILL_PROCESS_GAME_SECONDS_IDLE = 6 * 60 * 60

/** 原料仓上限（木头）：与产品仓分开记账 */
export const SAWMILL_RAW_CAPACITY = 20

/** 原料低于这么多就去仓储搬一批 */
export const SAWMILL_FETCH_AT = 10

/** 一次搬多少木头；来源仓储的余额必须超过它才搬 */
export const SAWMILL_FETCH_AMOUNT = 10

// —— 熏鱼坊加工 ——

/** 工作时段里熏 1 条熏鱼要多少游戏秒：3 游戏小时，每条吃 1 鱼 + 1 木头 */
export const SMOKEHOUSE_PROCESS_GAME_SECONDS_WORK = 3 * 60 * 60

/** 非工作时段里熏 1 条熏鱼要多少游戏秒：6 游戏小时 */
export const SMOKEHOUSE_PROCESS_GAME_SECONDS_IDLE = 6 * 60 * 60

/** 原料仓上限（木头 / 鱼各一份）：与产品仓分开记账 */
export const SMOKEHOUSE_RAW_CAPACITY = 20

/** 某种原料低于这么多就去仓储搬一批 */
export const SMOKEHOUSE_FETCH_AT = 10

/** 一次搬多少该原料；来源仓储的余额必须超过它才搬 */
export const SMOKEHOUSE_FETCH_AMOUNT = 10

// —— 砖窑加工 ——

/** 工作时段里烧 1 块砖要多少游戏秒：熏鱼的 1.5 倍（4.5 游戏小时），每块吃 2 木头 + 2 黏土 */
export const BRICK_KILN_PROCESS_GAME_SECONDS_WORK = SMOKEHOUSE_PROCESS_GAME_SECONDS_WORK * 1.5

/** 非工作时段里烧 1 块砖要多少游戏秒：熏鱼的 1.5 倍（9 游戏小时） */
export const BRICK_KILN_PROCESS_GAME_SECONDS_IDLE = SMOKEHOUSE_PROCESS_GAME_SECONDS_IDLE * 1.5

// —— 工坊加工 ——

/** 工作时段里打 1 件工具要多少游戏秒：与砖窑同速（4.5 游戏小时），每件吃 2 木头 + 2 金属 */
export const WORKSHOP_PROCESS_GAME_SECONDS_WORK = BRICK_KILN_PROCESS_GAME_SECONDS_WORK

/** 非工作时段里打 1 件工具要多少游戏秒：与砖窑同速（9 游戏小时） */
export const WORKSHOP_PROCESS_GAME_SECONDS_IDLE = BRICK_KILN_PROCESS_GAME_SECONDS_IDLE

/** 牧场产毛：工作时段约 10 羊毛/日（一日 24 游戏小时 / 10），闲时减半 */
export const RANCH_WOOL_GAME_SECONDS_WORK = DAY_GAME_SECONDS / 10
export const RANCH_WOOL_GAME_SECONDS_IDLE = RANCH_WOOL_GAME_SECONDS_WORK * 2

/** 织坊加工：4 羊毛一块布，昼夜两档速度同砖窑 */
export const LOOM_PROCESS_GAME_SECONDS_WORK = BRICK_KILN_PROCESS_GAME_SECONDS_WORK
export const LOOM_PROCESS_GAME_SECONDS_IDLE = BRICK_KILN_PROCESS_GAME_SECONDS_IDLE

// —— 上交 ——

/** 一车装多少点：场子存够这么多就派车送去仓储（采集建筑共用） */
export const CART_LOAD = 10

/** 送仓的最远距离（路网格数）：超过就不送了，货留在场里按满处理；48 ≈ 单图直径 40 + 余量 */
export const CART_DELIVERY_MAX_EDGES = 48

/** 种植园一车装多少点：玉米 6 点/工作小时，一车 20 点约 3.3 个工作小时 */
export const PLANTATION_CART_LOAD = 20

/** 发车门槛的抖动：门槛在「一车..一车+2」里随机挑，一车仍装一车 */
export const CART_DEPART_JITTER = 2

/** 踩近道至少要省下几段：省得少就不加，免得路网长成蜘蛛网 */
/** 石板路速度倍率：路面上每一格的耗时 = 原耗时 / STONE_ROAD_SPEED */
export const STONE_ROAD_SPEED = 1.2

export const ROAD_SHORTCUT_MIN_SAVED = 3

/** 路网走线要比直走绕出一半以上（≥ 直走 × 这个倍数）才踩近道 */
export const ROAD_SHORTCUT_RATIO = 1.5
/**
 * 近道多长就不补了：超过这么多段（含）宁可保持绕路，也不铺一条横穿地图的直路。
 * 落地时再叠一道相对上限（见 `ROAD_SHORTCUT_SPUR_RATIO`）。
 */
export const ROAD_SHORTCUT_MAX_LENGTH = 10
/**
 * 落地近道的相对上限：不超过接驳段（新建筑接主路那条）的这么多倍。
 * 新建筑的路只在它自己那一片延伸，不比主连接铺得还远。
 */
export const ROAD_SHORTCUT_SPUR_RATIO = 2

/** 这座产地一车装多少点：种植园比采集建筑产得快，车也装得多 */
export function cartLoadOf(building: PlaceableBuilding): number {
  return building === 'plantation' ? PLANTATION_CART_LOAD : CART_LOAD
}

// —— 住址工具架与仓库小车 ——

/** 住址工具架支持的资源种类（顺序即补货优先顺序） */
export const HOME_SUPPLY_KINDS = ['plank', 'brick', 'tools'] as const

/** 住址工具架总容量（件，三类合计） */
export const HOME_SUPPLY_CAPACITY = 3

/** 每种在架资源给住民的效率加成 */
export const HOME_SUPPLY_BONUS = 0.05

/** 享受料（心情）层 AGE IV 起生效 / 展示；工具效率层仍 AGE III */
export const HOME_LUXURY_AGE = 4
/** 架上有布：心情 +10（任何季节） */
export const CLOTH_MOOD_BONUS = 10
/** 冬天架上无布：心情 −10 */
export const WINTER_COAT_MISS_PENALTY = 10

/** 每天随机损耗件数 */
export const HOME_SUPPLY_DECAY_PER_DAY = 2

/** 每天损耗结算时刻（游戏小时）：错开 00:00 的整体结算 */
export const HOME_SUPPLY_DECAY_HOUR = 3

/** 仓库每天开始派车检查的整点（含） */
export const WAREHOUSE_DISPATCH_START_HOUR = 9

/** 仓库每天最后一次派车检查的整点（含）；之后休息到次日 9:00 */
export const WAREHOUSE_DISPATCH_END_HOUR = 18

/** 仓库到住址的最远六邻距离（格） */
export const WAREHOUSE_DELIVERY_RADIUS = 48

/** 小车在每个住址停靠的占位时长（游戏秒）：30 分钟 */
export const WAREHOUSE_DELIVERY_STOP_GAME_SECONDS = 30 * 60

// —— 积雪覆盖 ——

/** 下雪时每游戏小时的积雪速度（盖雪件数占总数的比例） */
export const SNOW_ACCUM_PER_HOUR = 0.01

/** 积雪封顶：最多盖到总件数的两成 */
export const SNOW_MAX = 0.2

/** 不下雪时每游戏小时的化雪速度（盖雪件数占总数的比例） */
export const SNOW_MELT_PER_HOUR = 0.03
