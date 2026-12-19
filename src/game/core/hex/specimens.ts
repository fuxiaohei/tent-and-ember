/**
 * 地面元素样张：素材页要摆的四种「一格」样本 —— 两种树林、两种石头。
 *
 * 样张不是手摆的：把真实生成器（`buildCovers` / `buildTrees` / `buildRocks`）跑在
 * 一张 5 × 5、全填同一种地形的小图上，只取中心那一格 —— 素材页看到的就是游戏里
 * 会长出来的样子：树的数量区间、树冠深 / 浅、石头堆法全部一致。
 *
 * 树按片生长（草地 / 草甸要邻居才起头），单格图长不出疏林，所以样张必须有一圈邻居；
 * 疏林 / 密林用哪一个种子由 `findCoverSeed` 找出来，同一份代码跑出来永远是同一张样张。
 *
 * 建筑样张不是生成的：它们是手作模型，这里只登记叫什么、落在哪种地形上、展示哪几档工地阶段。
 * 造型在 `game/models/buildings/`。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import { tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import type { SiteStage } from '@src/game/core/construction'
import { buildRocks, type RockPlacement } from '@src/game/core/hex/rocks'
import type { Terrain, TerrainMap, TerrainTile } from '@src/game/core/hex/terrain'
import type { DepositPlacement } from '@src/game/core/hex/deposits'
import type { GroundElement } from '@src/game/core/hex/tiles'
import type { VillagerAction } from '@src/game/core/villagerAction'
import type { SheepAction } from '@src/game/core/sheepAction'
import {
  buildCovers,
  buildTrees,
  type TreeCover,
  type TreePlacement,
} from '@src/game/core/hex/trees'

/** 样张小图的边长：中心格要有一圈同地形邻居，草地 / 草甸的疏林才长得起来 */
const SAMPLE_SIZE = 5
const SAMPLE_CENTER = Math.floor(SAMPLE_SIZE / 2)
/** 中心格在覆盖表里的键（与 `trees.ts` 同一套 `${col},${row}`） */
const CENTER_KEY = `${SAMPLE_CENTER},${SAMPLE_CENTER}`
/** 找种子时的上限；真到这一步说明生成规则被改坏了，别无限试 */
const SEED_LIMIT = 512
/** 石头样本取区间上沿（岩床 4 块 / 砾石边 2 块）：素材页要让人一眼看清「多石」有多多 */
const ROCK_SHOWCASE_COUNT: Readonly<Partial<Record<Terrain, number>>> = { rocky: 4, gravel: 2 }

/** 素材页的地面样张 id：四种真·地面元素 */
export type GroundSpecimenId = GroundElement

/** 一张地面元素样张：落在它自己的地形上，树的坐标以格心为原点 */
export interface GroundSpecimen {
  readonly kind: 'ground'
  readonly id: GroundSpecimenId
  readonly terrain: Terrain
  /** 这一格的树（已经平移到格心）；石头样本为空 */
  readonly trees: readonly TreePlacement[]
  /** 这一格的石头（已经平移到格心）；树林样本为空 */
  readonly rocks: readonly RockPlacement[]
  /** 这一格的矿点（黏土 / 铁矿石）；其他样本为空 */
  readonly deposits: readonly DepositPlacement[]
}

/** 地形素材样张 id：八种「一格地表」素材，每种一种画法 */
export type TerrainTileId =
  | 'grass-tile'
  | 'meadow-tile'
  | 'forest-tile'
  | 'rocky-tile'
  | 'gravel-tile'
  | 'flat-tile'
  | 'lake-tile'
  | 'deeplake-tile'

/**
 * 一张地形素材样张：一格带细节的地表（草叶 / 小花 / 石板 / 碎石…），自己铺满整格。
 * 造型在 `game/models/terrain/`，这里只登记叫什么、对应哪种地形与摆位随机流的种子。
 */
export interface TerrainSpecimen {
  readonly kind: 'terrain'
  readonly id: TerrainTileId
  readonly terrain: Terrain
  /** 摆位随机流：同一份种子永远同一张样张 */
  readonly seed: number
}

/** 建筑：每加一座新建筑就往这个联合类型里加 */
export type BuildingId =
  | 'base-camp'
  | 'grand-camp'
  | 'great-camp'
  | 'lumber-camp'
  | 'timber-camp'
  | 'sawmill'
  | 'warehouse'
  | 'market'
  | 'caravan-post'
  | 'migrant-camp'
  | 'festival-center'
  | 'quarry'
  | 'stone-yard'
  | 'clay-pit'
  | 'brick-kiln'
  | 'iron-mine'
  | 'workshop'
  | 'stone-residence'
  | 'fishery'
  | 'smokehouse'
  | 'plantation'
  | 'residence'
  | 'tavern'
  | 'ranch'
  | 'loom'

/** 构件：每加一件新的建筑小件就往这个联合类型里加 */
export type PartId =
  | 'tent-living'
  | 'tent-home'
  | 'tent-mini'
  | 'tent-tall'
  | 'tent-round'
  | 'tent-painted'
  | 'tent-work1'
  | 'tent-work2'
  | 'tent-work3'
  | 'tent-work4'
  | 'tent-work5'
  | 'tent-site'
  | 'flagpole'
  | 'flagpole-site'
  | 'totem'
  | 'totem-mask'
  | 'totem-bird'
  | 'totem-ribbons'
  | 'totem-ring'
  | 'totem-rough'
  | 'campfire'
  | 'campfire-unlit'
  | 'firewood'
  | 'tripod-pot'
  | 'bundles'
  | 'signpost'
  | 'signpost-rough'
  | 'fence'
  | 'fence-2'
  | 'fence-site'
  | 'fence-site-2'
  | 'sawhorse'
  | 'sawhorse-2'
  | 'sawhorse-rough'
  | 'sawhorse-rough-2'
  | 'log-stack'
  | 'log-stack-2'
  | 'plank-stack'
  | 'plank-stack-2'
  | 'stump'
  | 'stump-2'
  | 'barrel'
  | 'barrel-lying'
  | 'fish'
  | 'smoke'

/** 构件的二级分类：每加一类就往这个联合类型里加 */
export type PartFamily = 'tents' | 'marks' | 'fire' | 'camp' | 'wood' | 'goods'

/** 一张构件样张：手作小件，单独摆在一格草地上 */
export interface PartSpecimen {
  readonly kind: 'part'
  readonly id: PartId
  /** 归哪个二级分类：侧栏按它分段 */
  readonly family: PartFamily
  readonly terrain: Terrain
  /** 有烟的样张：素材页给烟的播 / 停开关 */
  readonly smoke?: true
}

/** 施工动画 id：一座建筑的施工过程 */
export type BuildId =
  | 'base-camp-build'
  | 'grand-camp-build'
  | 'great-camp-build'
  | 'lumber-camp-build'
  | 'timber-camp-build'
  | 'sawmill-build'
  | 'warehouse-build'
  | 'market-build'
  | 'migrant-camp-build'
  | 'quarry-build'
  | 'stone-yard-build'
  | 'residence-build'
  | 'stone-residence-build'
  | 'festival-center-build'
  | 'clay-pit-build'
  | 'brick-kiln-build'
  | 'iron-mine-build'
  | 'workshop-build'
  | 'fishery-build'
  | 'smokehouse-build'
  | 'plantation-build'
  | 'tavern-build'
  | 'ranch-build'
  | 'loom-build'

/** 素材页建筑展示档：三档工地阶段 + 施工动画 */
export type AssetStage = SiteStage | 'animation'

/** 一张建筑样张：手作模型，登记名字、脚下地形、展示哪几档与有没有施工动画 */
export interface BuildingSpecimen {
  readonly kind: 'building'
  readonly id: BuildingId
  readonly terrain: Terrain
  /** 展示哪几档工地阶段：没给就是三档全出（大营两格一体起，没有地基那档） */
  readonly stages?: readonly SiteStage[]
  /** 施工动画：有动画的建筑给 BuildId，素材页在建造阶段旁多一档「动画」 */
  readonly animation?: BuildId
  /** 有烟的建筑：素材页给烟的播 / 停开关 */
  readonly smoke?: true
}

/**
 * 一茬田的生长阶段：播种 → 成长 → 结果 → 收获完。
 * 素材页拿它当田地样张的第四档开关（与建筑的 `SiteStage` 各管各的）。
 */
export const CROP_STAGES = ['sown', 'growing', 'ripe', 'harvested'] as const

export type CropStage = (typeof CROP_STAGES)[number]

/** 缺省看哪一茬：结果态最能看出种的是什么 */
export const DEFAULT_CROP_STAGE: CropStage = 'ripe'

/** 田里种的是什么：莓果与玉米 */
export type CropId = 'berry' | 'corn' | 'cabbage' | 'wheat'

/** 田地：每加一种作物就往这个联合类型里加 */
export type FieldId = 'berry-field' | 'corn-field' | 'wheat-field' | 'cabbage-field'

/** 一张田地样张：手作模型，登记种什么、脚下是哪种地形 */
export interface FieldSpecimen {
  readonly kind: 'field'
  readonly id: FieldId
  /** 种的是什么 */
  readonly crop: CropId
  readonly terrain: Terrain
}

/** 村民：一格样张站一小群；走路的动作各一张；推车只站一个人，推车上路本来就只是一个人 */
export type VillagerId =
  | 'villagers'
  | 'villagers-walk'
  | 'villagers-cart'
  | 'villagers-chop'
  | 'villagers-quarry'
  | 'villagers-fish'
  | 'villagers-harvest'
  | 'villagers-clay'
  | 'villagers-build'

/** 一张村民样张：一格里站一小群人，每人按自己的种子抽一套行头，一起做同一个动作 */
export interface VillagerSpecimen {
  readonly kind: 'villager'
  readonly id: VillagerId
  readonly terrain: Terrain
  /** 这群人一起做哪个动作（姿态表在 `render/villagerMount.ts`） */
  readonly action: VillagerAction
  /** 每个人的行头种子：同一种子永远同一套 */
  readonly seeds: readonly number[]
}

/** 商队样张：人牵驮驴的休息 / 走动各一张，再加过夜的驻扎一张 */
export type CaravanId =
  | 'villagers-caravan-rest'
  | 'villagers-caravan-walk'
  | 'villagers-caravan-camp'

export interface CaravanSpecimen {
  readonly kind: 'caravan'
  readonly id: CaravanId
  readonly terrain: Terrain
  /** 这一格怎么布置：休息 / 走动是人驴在路上，驻扎是帐篷 + 火堆 + 趴着的驴 */
  readonly setup: 'rest' | 'walk' | 'camp'
}

/** 绵羊样张：走路 / 吃草 / 休息，旺毛与剪过毛各三张 */
export type SheepId =
  | 'sheep-walk'
  | 'sheep-graze'
  | 'sheep-rest'
  | 'sheep-walk-shorn'
  | 'sheep-graze-shorn'
  | 'sheep-rest-shorn'

export type SheepWool = 'full' | 'shorn'

export interface SheepSpecimen {
  readonly kind: 'sheep'
  readonly id: SheepId
  readonly terrain: Terrain
  /** 这只羊在做什么（姿态表在 `render/sheepMount.ts`） */
  readonly action: SheepAction
  /** 羊毛旺不旺：旺毛 / 剪过毛（几何在 `buildSheepGeometry` 的 `shorn` 参数） */
  readonly wool: SheepWool
  /** 毛色种子：同一种子永远同一种毛色 */
  readonly seed: number
}

/** 素材页能展示的任何一件：地面元素、建筑、构件、田地、村民、商队与绵羊 */
export type AssetSpecimen =
  | TerrainSpecimen
  | GroundSpecimen
  | BuildingSpecimen
  | PartSpecimen
  | FieldSpecimen
  | VillagerSpecimen
  | CaravanSpecimen
  | SheepSpecimen
/** 素材的身份：侧栏按钮、页头说明都按它认 */
export type AssetId = AssetSpecimen['id']

export type AssetGroupId = 'terrain' | 'resources' | 'buildings' | 'parts' | 'fields' | 'villagers'

export interface AssetGroup {
  readonly id: AssetGroupId
  readonly specimens: readonly AssetSpecimen[]
}

/** 样张表：顺序就是素材页侧栏从上到下的顺序 */
const SHEET: readonly {
  readonly element: GroundSpecimenId
  readonly terrain: Terrain
  readonly cover?: TreeCover
}[] = [
  { element: 'dense-forest', terrain: 'forest', cover: 'dense' },
  { element: 'sparse-forest', terrain: 'grass', cover: 'sparse' },
  { element: 'many-stones', terrain: 'rocky' },
  { element: 'few-stones', terrain: 'gravel' },
  { element: 'clay', terrain: 'meadow' },
  { element: 'iron-ore', terrain: 'gravel' },
]

/** 一张 5 × 5、全填同一种地形的小地图：给生成器一个能长片的真邻居 */
function sampleTerrain(terrain: Terrain): TerrainMap {
  const tiles: TerrainTile[] = []
  for (let row = 0; row < SAMPLE_SIZE; row++) {
    for (let col = 0; col < SAMPLE_SIZE; col++) tiles.push({ col, row, terrain })
  }
  return {
    tiles,
    terrainAt: (col, row) =>
      col >= 0 && col < SAMPLE_SIZE && row >= 0 && row < SAMPLE_SIZE ? terrain : undefined,
  }
}

/** 试种子直到中心格抽中想要的覆盖类型 */
function findCoverSeed(
  terrain: TerrainMap,
  cover: TreeCover,
): { seed: number; covers: Map<string, TreeCover> } {
  for (let seed = 1; seed <= SEED_LIMIT; seed++) {
    const covers = buildCovers(terrain, seed)
    if (covers.get(CENTER_KEY) === cover) return { seed, covers }
  }
  throw new Error(`specimen: no seed puts ${cover} at the sample center`)
}

/** 试种子直到中心格的石头数正好是区间上沿（石头不看邻居，只看这一格的随机流） */
function findRockSeed(terrain: TerrainMap, count: number): number {
  for (let seed = 1; seed <= SEED_LIMIT; seed++) {
    const rocks = buildRocks(terrain, seed)
    const own = rocks.filter(
      (rock) => rock.col === SAMPLE_CENTER && rock.row === SAMPLE_CENTER,
    ).length
    if (own === count) return seed
  }
  throw new Error(`specimen: no seed puts ${count} rocks at the sample center`)
}

/** 只留中心格的那几件，并把坐标平移到格心（0, 0）—— 样张一格一个位置 */
function centerItems<T extends TileCoord & { readonly x: number; readonly z: number }>(
  items: readonly T[],
): T[] {
  const center = tileCenter(SAMPLE_CENTER, SAMPLE_CENTER)
  return items
    .filter((item) => item.col === SAMPLE_CENTER && item.row === SAMPLE_CENTER)
    .map((item) => ({ ...item, x: item.x - center.x, z: item.z - center.z }))
}

/**
 * 素材分组：左侧栏按类摆放 —— 资源（生成出来的地面元素）与建筑（手作模型）。
 * 分组只描述「谁归哪一类」，文案留在 `strings`，两边用同一个 id 对齐。
 */
export function buildAssetGroups(): AssetGroup[] {
  return [
    { id: 'terrain', specimens: buildTerrainSpecimens() },
    { id: 'resources', specimens: buildGroundSpecimens() },
    { id: 'buildings', specimens: buildBuildingSpecimens() },
    { id: 'parts', specimens: buildPartSpecimens() },
    { id: 'fields', specimens: buildFieldSpecimens() },
    { id: 'villagers', specimens: buildVillagerSpecimens() },
  ]
}

/**
 * 建筑样张表：造型在 `models/buildings/*Model.ts` 里，这里只登记叫什么、落在哪种地形上。
 * 键覆盖所有 `BuildingId`（漏一个编译就报错），键序就是素材页侧栏「Buildings」从上到下的顺序。
 */
const BUILDING_SHEET = {
  'base-camp': { terrain: 'grass', animation: 'base-camp-build' },
  'grand-camp': { terrain: 'grass', stages: ['construction', 'finished'], animation: 'grand-camp-build' },
  // 大营的三格升级：主格居中，东翼火塘院、西翼帐篷圈
  'great-camp': { terrain: 'grass', stages: ['construction', 'finished'], animation: 'great-camp-build' },
  'lumber-camp': { terrain: 'meadow', animation: 'lumber-camp-build' },
  // 伐木场的两格升级：主格沿用伐木场、隔壁那格是补种的院子
  'timber-camp': { terrain: 'meadow', stages: ['construction', 'finished'], animation: 'timber-camp-build' },
  sawmill: { terrain: 'meadow', animation: 'sawmill-build' },
  warehouse: { terrain: 'meadow', animation: 'warehouse-build' },
  market: { terrain: 'grass', animation: 'market-build' },
  // 商队出现点只有建成态：一杆旗立在那儿，没有工地阶段
  'caravan-post': { terrain: 'grass', stages: ['finished'] },
  // 迁移者营地：路人的歇脚地，与营地同构（小帐、短栏、吊锅、路标桩、行囊堆）
  'migrant-camp': { terrain: 'grass', animation: 'migrant-camp-build' },
  // 节庆中心只有建成态：礼物塔、灯串与烟花架的装饰摊场
  'festival-center': { terrain: 'grass', stages: ['finished'], animation: 'festival-center-build' },
  quarry: { terrain: 'gravel', animation: 'quarry-build' },
  // 采石场的两格升级：主格沿用采石场、隔壁那格是挖下去的石坑
  'stone-yard': { terrain: 'gravel', animation: 'stone-yard-build' },
  'clay-pit': { terrain: 'meadow', animation: 'clay-pit-build' },
  'brick-kiln': { terrain: 'grass', animation: 'brick-kiln-build', smoke: true },
  'iron-mine': { terrain: 'gravel', animation: 'iron-mine-build' },
  workshop: { terrain: 'grass', animation: 'workshop-build' },
  fishery: { terrain: 'lake', animation: 'fishery-build' },
  smokehouse: { terrain: 'grass', animation: 'smokehouse-build', smoke: true },
  plantation: { terrain: 'meadow', animation: 'plantation-build' },
  residence: { terrain: 'grass', animation: 'residence-build' },
  // 居所的两格升级：主格沿用居所（只换石栏），隔壁那格是住人的院子
  'stone-residence': { terrain: 'grass', animation: 'stone-residence-build' },
  tavern: { terrain: 'grass', animation: 'tavern-build' },
  ranch: { terrain: 'meadow', animation: 'ranch-build' },
  loom: { terrain: 'meadow', animation: 'loom-build' },
} satisfies Record<
  BuildingId,
  { terrain: Terrain; stages?: readonly SiteStage[]; animation?: BuildId; smoke?: true }
>

export function buildBuildingSpecimens(): BuildingSpecimen[] {
  return (Object.keys(BUILDING_SHEET) as BuildingId[]).map((id) => ({
    kind: 'building' as const,
    id,
    ...BUILDING_SHEET[id],
  }))
}

/**
 * 构件样张表：造型在 `models/parts/registry.ts` 里，这里只登记归哪类、谁有烟。
 * 键覆盖所有 `PartId`（漏一个编译就报错），键序就是素材页侧栏「构件」从上到下的顺序；
 * 同一类连排 —— 侧栏的分段顺序就是各类头一次出现的先后。
 */
const PART_SHEET = {
  'tent-living': { family: 'tents' },
  'tent-home': { family: 'tents' },
  'tent-mini': { family: 'tents' },
  'tent-tall': { family: 'tents' },
  'tent-round': { family: 'tents' },
  'tent-painted': { family: 'tents' },
  'tent-work1': { family: 'tents' },
  'tent-work2': { family: 'tents' },
  'tent-work3': { family: 'tents' },
  'tent-work4': { family: 'tents' },
  'tent-work5': { family: 'tents' },
  'tent-site': { family: 'tents' },
  flagpole: { family: 'marks' },
  'flagpole-site': { family: 'marks' },
  totem: { family: 'marks' },
  'totem-mask': { family: 'marks' },
  'totem-bird': { family: 'marks' },
  'totem-ribbons': { family: 'marks' },
  'totem-ring': { family: 'marks' },
  'totem-rough': { family: 'marks' },
  campfire: { family: 'fire' },
  'campfire-unlit': { family: 'fire' },
  firewood: { family: 'fire' },
  'tripod-pot': { family: 'fire' },
  bundles: { family: 'camp' },
  signpost: { family: 'camp' },
  'signpost-rough': { family: 'camp' },
  fence: { family: 'wood' },
  'fence-2': { family: 'wood' },
  'fence-site': { family: 'wood' },
  'fence-site-2': { family: 'wood' },
  sawhorse: { family: 'wood' },
  'sawhorse-2': { family: 'wood' },
  'sawhorse-rough': { family: 'wood' },
  'sawhorse-rough-2': { family: 'wood' },
  'log-stack': { family: 'wood' },
  'log-stack-2': { family: 'wood' },
  'plank-stack': { family: 'wood' },
  'plank-stack-2': { family: 'wood' },
  stump: { family: 'wood' },
  'stump-2': { family: 'wood' },
  barrel: { family: 'goods' },
  'barrel-lying': { family: 'goods' },
  fish: { family: 'goods' },
  smoke: { family: 'goods', smoke: true },
} satisfies Record<PartId, { family: PartFamily; smoke?: true }>

export function buildPartSpecimens(): PartSpecimen[] {
  return (Object.keys(PART_SHEET) as PartId[]).map((id) => ({
    kind: 'part',
    id,
    terrain: 'grass',
    ...PART_SHEET[id],
  }))
}

/**
 * 田地样张：造型在 `models/fields/`，这里只登记种什么、落在哪种地形上。
 * 顺序就是素材页侧栏「Fields」里从上到下的顺序。
 */
export function buildFieldSpecimens(): FieldSpecimen[] {
  return [
    { kind: 'field', id: 'berry-field', crop: 'berry', terrain: 'meadow' },
    { kind: 'field', id: 'corn-field', crop: 'corn', terrain: 'meadow' },
    { kind: 'field', id: 'wheat-field', crop: 'wheat', terrain: 'meadow' },
    { kind: 'field', id: 'cabbage-field', crop: 'cabbage', terrain: 'meadow' },
  ]
}

/** 一群村民的六个种子：行头互不重样，动作样张沿用同一批人 */
const VILLAGER_SEEDS = [1, 30, 79, 49, 4, 12] as const
/** 绵羊样张共用的一只羊：旺毛 / 剪毛后、三种动作都看同一副毛色 */
const SHEEP_SEED = 7

/**
 * 村民样张：一格里站六个人，每人的行头由自己的种子随机抽（体型 / 发型 / 衣裤 / 帽子 / 随身物件）。
 * 待机之后每个动作一张，地形跟着活儿走：伐木在草甸、采石在砾石边、钓鱼在湖面、摘果与挖黏土在草甸、建造在草地。
 * 商队和绵羊也挂在这一组：都在村民一格里看。
 */
export function buildVillagerSpecimens(): (VillagerSpecimen | CaravanSpecimen | SheepSpecimen)[] {
  return [
    { kind: 'villager', id: 'villagers', terrain: 'grass', action: 'idle', seeds: VILLAGER_SEEDS },
    { kind: 'villager', id: 'villagers-walk', terrain: 'grass', action: 'walk', seeds: VILLAGER_SEEDS },
    // 推车只摆一个人：车占掉半格，多几个人就挤成一团
    { kind: 'villager', id: 'villagers-cart', terrain: 'grass', action: 'cart', seeds: [21] },
    { kind: 'villager', id: 'villagers-chop', terrain: 'meadow', action: 'chop', seeds: VILLAGER_SEEDS },
    {
      kind: 'villager',
      id: 'villagers-quarry',
      terrain: 'gravel',
      action: 'quarry',
      seeds: VILLAGER_SEEDS,
    },
    { kind: 'villager', id: 'villagers-fish', terrain: 'gravel', action: 'fish', seeds: VILLAGER_SEEDS },
    { kind: 'villager', id: 'villagers-harvest', terrain: 'meadow', action: 'harvest', seeds: VILLAGER_SEEDS },
    { kind: 'villager', id: 'villagers-clay', terrain: 'meadow', action: 'clay', seeds: VILLAGER_SEEDS },
    { kind: 'villager', id: 'villagers-build', terrain: 'grass', action: 'build', seeds: VILLAGER_SEEDS },
    // 商队殿后：人牵驮驴，休息 / 走动各一张，驻扎是过夜的那一格
    { kind: 'caravan', id: 'villagers-caravan-rest', terrain: 'grass', setup: 'rest' },
    { kind: 'caravan', id: 'villagers-caravan-walk', terrain: 'grass', setup: 'walk' },
    { kind: 'caravan', id: 'villagers-caravan-camp', terrain: 'grass', setup: 'camp' },
    // 绵羊：走路 / 吃草 / 休息，旺毛与剪过毛各一套（同一只羊，方便对比两种毛量）
    { kind: 'sheep', id: 'sheep-walk', terrain: 'meadow', action: 'walk', wool: 'full', seed: SHEEP_SEED },
    { kind: 'sheep', id: 'sheep-graze', terrain: 'meadow', action: 'graze', wool: 'full', seed: SHEEP_SEED },
    { kind: 'sheep', id: 'sheep-rest', terrain: 'meadow', action: 'rest', wool: 'full', seed: SHEEP_SEED },
    { kind: 'sheep', id: 'sheep-walk-shorn', terrain: 'meadow', action: 'walk', wool: 'shorn', seed: SHEEP_SEED },
    { kind: 'sheep', id: 'sheep-graze-shorn', terrain: 'meadow', action: 'graze', wool: 'shorn', seed: SHEEP_SEED },
    { kind: 'sheep', id: 'sheep-rest-shorn', terrain: 'meadow', action: 'rest', wool: 'shorn', seed: SHEEP_SEED },
  ]
}

/**
 * 地形素材样张表：造型在 `models/terrain/` 里，这里只登记叫什么、对应哪种地形。
 * 键覆盖所有 `TerrainTileId`（漏一个编译就报错），键序就是素材页侧栏「地表」从上到下的顺序。
 */
const TERRAIN_SHEET = {
  'grass-tile': { terrain: 'grass', seed: 11 },
  'meadow-tile': { terrain: 'meadow', seed: 23 },
  'forest-tile': { terrain: 'forest', seed: 37 },
  'rocky-tile': { terrain: 'rocky', seed: 51 },
  'gravel-tile': { terrain: 'gravel', seed: 68 },
  'flat-tile': { terrain: 'flat', seed: 84 },
  'lake-tile': { terrain: 'lake', seed: 97 },
  'deeplake-tile': { terrain: 'deeplake', seed: 113 },
} satisfies Record<TerrainTileId, { terrain: Terrain; seed: number }>

export function buildTerrainSpecimens(): TerrainSpecimen[] {
  return (Object.keys(TERRAIN_SHEET) as TerrainTileId[]).map((id) => ({
    kind: 'terrain',
    id,
    ...TERRAIN_SHEET[id],
  }))
}

/** 生成四张地面样张（每次调用都自重算，结果确定） */
export function buildGroundSpecimens(): GroundSpecimen[] {
  return SHEET.map((entry) => {
    const terrain = sampleTerrain(entry.terrain)
    if (entry.element === 'clay' || entry.element === 'iron-ore') {
      return {
        kind: 'ground',
        id: entry.element,
        terrain: entry.terrain,
        trees: [],
        rocks: [],
        deposits: [
          {
            kind: entry.element,
            col: SAMPLE_CENTER,
            row: SAMPLE_CENTER,
            x: 0,
            z: 0,
            scale: entry.element === 'clay' ? 0.48 : 0.988,
            yaw: 0.4,
            variant: 0x51a7c3d2,
            amount: entry.element === 'clay' ? 230 : 540,
          },
        ],
      }
    }
    if (entry.cover !== undefined) {
      const { seed, covers } = findCoverSeed(terrain, entry.cover)
      return {
        kind: 'ground',
        id: entry.element,
        terrain: entry.terrain,
        trees: centerItems(buildTrees(terrain, seed, covers)),
        rocks: [],
        deposits: [],
      }
    }
    const count = ROCK_SHOWCASE_COUNT[entry.terrain]
    if (count === undefined) throw new Error(`specimen: ${entry.terrain} has no rock range`)
    return {
      kind: 'ground',
      id: entry.element,
      terrain: entry.terrain,
      trees: [],
      rocks: centerItems(buildRocks(terrain, findRockSeed(terrain, count))),
      deposits: [],
    }
  })
}
