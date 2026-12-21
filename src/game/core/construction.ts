/**
 * 建造规则：哪一格能落哪一座、落下去之后画到哪一步、朝向是哪一档、服务范围铺到哪儿。
 *
 * 世界只存「哪一格、哪一座、什么时候动工」；阶段由当前游戏时间现算，所以暂停自然冻住、
 * 倍率自然快进，不需要逐帧推进的系统。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import {
  BUILD_SPECS,
  BUILD_STAGE_COUNT,
  CAMP_UPGRADE_COST,
  EXPERIENCE_MAX,
  GREAT_CAMP_UPGRADE_COST,
  RESIDENCE_UPGRADE_COST,
  type TechId,
  isStoneTerrain,
} from '@src/game/core/balance'
import { experienceCapOf } from '@src/game/core/experience'
import {
  hexDistance,
  neighbors,
  sameCoord,
  tileCenter,
  type TileCoord,
} from '@src/game/core/hex/coords'
import { hasPath, isWalkable, shortestWalk, walkableRegion } from '@src/game/core/hex/reach'
import { roadTilesOf, type RoadLink } from '@src/game/core/hex/roads'
import type { BuildingId } from '@src/game/core/hex/specimens'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import {
  isClayElement,
  isDepositElement,
  isForestElement,
  isIronOreElement,
  isStoneElement,
  type GroundElement,
  type TileMap,
} from '@src/game/core/hex/tiles'
import { fnv1a, hashUnit, mixSeed } from '@src/game/core/random'
import {
  RESOURCE_KINDS,
  canAfford,
  type ResourceCost,
  type ResourceKind,
  type ResourceStock,
} from '@src/game/core/resources'

/** 能上格子的建筑：grand camp / timber camp 只从升级来，建造菜单不列它们 */
export const PLACEABLE_BUILDINGS = [
  'base-camp',
  'grand-camp',
  'great-camp',
  'lumber-camp',
  'timber-camp',
  'sawmill',
  'quarry',
  'stone-yard',
  'iron-mine',
  'clay-pit',
  'fishery',
  'warehouse',
  'market',
  'smokehouse',
  'brick-kiln',
  'workshop',
  'ranch',
  'loom',
  'plantation',
  'residence',
  'stone-residence',
  'migrant-camp',
] as const

export type PlaceableBuilding = (typeof PLACEABLE_BUILDINGS)[number]

/** 能暂停的生产建筑：伐木场 / timber camp / 采石场 / 石料场 / 渔场 / 种植园 / 锯木厂 / 熏鱼坊 / 砖窑 */
export const PAUSABLE_BUILDINGS = [
  'lumber-camp',
  'timber-camp',
  'quarry',
  'stone-yard',
  'fishery',
  'plantation',
  'sawmill',
  'smokehouse',
  'brick-kiln',
  'workshop',
  'ranch',
  'loom',
] as const

/** 这类生产建筑有没有暂停开关（阶段由调用方判） */
export function isPausable(building: PlaceableBuilding): boolean {
  return (PAUSABLE_BUILDINGS as readonly PlaceableBuilding[]).includes(building)
}

/** 这座建筑能不能落：建造菜单按它决定点不点得动 */
export function isPlaceable(building: BuildingId): building is PlaceableBuilding {
  return (PLACEABLE_BUILDINGS as readonly BuildingId[]).includes(building)
}

/** 营地类：basecamp / grand camp / 建镇后的大帐同待遇 */
export function isCampBuilding(
  building: PlaceableBuilding,
): building is 'base-camp' | 'grand-camp' | 'great-camp' {
  return building === 'base-camp' || building === 'grand-camp' || building === 'great-camp'
}

/** 全场只有一座的建筑：名字后面不带编号 */
export function isUniqueBuilding(building: BuildingId): boolean {
  return (
    building === 'base-camp' ||
    building === 'grand-camp' ||
    building === 'great-camp' ||
    building === 'market'
  )
}

/** 建造菜单里的建筑：营地、大帐与升级来的 timber camp / 石料场 / 石造住宅不在菜单里 */
export type BuildMenuItem = Exclude<
  PlaceableBuilding,
  'base-camp' | 'grand-camp' | 'great-camp' | 'timber-camp' | 'stone-yard' | 'stone-residence'
>

/** 建造菜单的分页：AGE II 起多生产页（BuildDock 与请愿的池子共用这一份表） */
export type BuildMenuTab = 'gathering' | 'food' | 'production' | 'home'

export const BUILD_MENU: Readonly<Record<BuildMenuTab, readonly BuildMenuItem[]>> = {
  gathering: ['lumber-camp', 'quarry', 'iron-mine', 'clay-pit', 'ranch'],
  food: ['fishery', 'plantation'],
  production: ['sawmill', 'smokehouse', 'brick-kiln', 'workshop', 'loom'],
  home: ['warehouse', 'residence', 'market', 'migrant-camp'],
}

/** AGE II 才解锁的建筑：生产页两座 + 市场 */
export const AGE2_BUILDINGS = ['sawmill', 'market', 'smokehouse'] as const

/** 这座建筑是不是 AGE II 才进菜单 */
export function isAge2Building(building: BuildMenuItem): boolean {
  return (AGE2_BUILDINGS as readonly BuildMenuItem[]).includes(building)
}

/** AGE III 才解锁的建筑：居住页的迁移者营地、采集页的采矿场与采土场 */
export const AGE3_BUILDINGS = ['migrant-camp', 'iron-mine', 'clay-pit', 'ranch', 'loom'] as const

/** 这座建筑是不是 AGE III 才进菜单 */
export function isAge3Building(building: BuildMenuItem): boolean {
  return (AGE3_BUILDINGS as readonly BuildMenuItem[]).includes(building)
}

/** 这座建筑要先买下哪张科技卡才进菜单；没列的默认开放 */
export const BUILDING_TECH: Readonly<Partial<Record<PlaceableBuilding, TechId>>> = {
  'brick-kiln': 'bricks',
  workshop: 'tool-forge',
}

/** 这座建筑要的科技还没买：菜单藏着，落位也拦 */
export function isBuildingLocked(building: PlaceableBuilding, owned: readonly string[]): boolean {
  const tech = BUILDING_TECH[building]
  return tech !== undefined && !owned.includes(tech)
}

/** 一页里当前能落的建筑：AGE 门与科技门都过才列；建造菜单与总清单共用这一份 */
export function buildMenuTabOf(
  tab: BuildMenuTab,
  age: number,
  owned: readonly string[] = [],
): readonly BuildMenuItem[] {
  return BUILD_MENU[tab].filter(
    (building) =>
      (age >= 2 || !isAge2Building(building)) &&
      (age >= 3 || !isAge3Building(building)) &&
      !isBuildingLocked(building, owned),
  )
}

/** 当前纪元能落的建筑清单：AGE II 起多生产页两座与市场，AGE III 起多迁移者营地；科技没买的不列 */
export function buildMenuOf(age: number, owned: readonly string[] = []): readonly BuildMenuItem[] {
  const tabs: readonly BuildMenuTab[] = ['gathering', 'food', 'production', 'home']
  return tabs.flatMap((tab) => buildMenuTabOf(tab, age, owned))
}

/** 升级不换号：升级来的建筑与原建筑归一族（伐木 / 采石 / 住人三系）；编号与请愿判定共用 */
export function upgradeFamilyOf(building: BuildingId): BuildingId {
  return isLumberBuilding(building)
    ? 'lumber-camp'
    : isQuarryBuilding(building)
      ? 'quarry'
      : isResidenceBuilding(building)
        ? 'residence'
        : building
}

/**
 * 建筑编号（1 起）：同系按落位顺序编，落位即定、升级不改 —— 伐木场 #2 升成 timber camp 仍是 #2。
 * 唯一建筑与不在工地表里的格子（商队点）交回 `null`。
 */
export function buildingSerialOf(
  sites: readonly {
    readonly coord: TileCoord
    readonly building: BuildingId
    readonly annexes?: readonly TileCoord[]
  }[],
  coord: TileCoord,
): number | null {
  const at = sites.findIndex(
    (site) =>
      sameCoord(site.coord, coord) ||
      (site.annexes?.some((annex) => sameCoord(annex, coord)) ?? false),
  )
  if (at < 0) return null
  const building = sites[at]!.building
  if (isUniqueBuilding(building)) return null
  const family = upgradeFamilyOf(building)
  let serial = 1
  for (let index = 0; index < at; index++) {
    if (upgradeFamilyOf(sites[index]!.building) === family) serial += 1
  }
  return serial
}

/** 工地上的三态：地基 → 立骨架 → 建成 */
export type SiteStage = 'foundation' | 'construction' | 'finished'

/** 建造过程的先后顺序：地基 → 骨架 → 建成 */
export const SITE_STAGES: readonly SiteStage[] = ['foundation', 'construction', 'finished']

/** 建筑朝向：六边形绕心转 60° 仍是同一块地，所以只有六档 */
export type BuildFacing = 0 | 1 | 2 | 3 | 4 | 5

/** 一档朝向转多少：60° */
export const FACING_YAW = Math.PI / 3

/** 工地上的一个工人：记到岗时刻，满员时用它定下动工时间 */
export interface BuildWorker {
  readonly id: number
  /** 到岗时刻（游戏秒），按路网从营地走到工地算出来 */
  readonly arriveAt: number
}

/** 一座建筑：记格子、哪一座、动工时刻、上了岗的人；阶段全部派生 */
export interface BuildSite {
  readonly building: PlaceableBuilding
  readonly coord: TileCoord
  /** 附属格（按模型本地格序：第一格对主格的 +X，第二格对 +X 顺时针 60°）；只有升级来的多格建筑有 */
  readonly annexes?: readonly TileCoord[]
  /** 动工时的游戏总秒数；有岗位的建筑在岗满员前是 `null` */
  readonly startedAt: number | null
  /** 上岗的村民：没有岗位要求的建筑是空数组 */
  readonly workers: readonly BuildWorker[]
  /** 生产建筑暂停：不再采集 / 发车，工人退回闲人 */
  readonly paused: boolean
}

/** 一次落地请求：壳点地图时填给世界 */
export interface PlaceRequest {
  readonly building: PlaceableBuilding
  readonly coord: TileCoord
}

/**
 * 不能落地的原因（顺序即提示优先级：名额先看，再看地，再看地上有什么，再看占没占，
 * 再看够不够格，最后看走不走得到）。`water` / `not-lake` = 陆上建筑落在水上 / 渔场不在湖上，
 * `market-only` = 市场已有第二座不许盖，`adjacent` = 六邻里贴着别的建筑，
 * `no-trees` / `no-stones` / `no-iron-ore` / `no-clay` / `no-shore` / `no-lumber-camp` =
 * 伐木场 / 采石场 / 采矿场 / 采土场离料太远、渔场四周没有岸、锯木场没贴着伐木场，
 * `no-migrant-camp` = 这片土地的迁移者营地还没建成，`unreachable` = 从营地走不过去，
 * `deposits` = 黏土 / 铁矿石矿点上不能盖。
 * 起手营地复用 `no-shore` / `no-trees` / `no-stones`：走得到的区域里缺水岸 / 林缘 / 石缘。
 * 迁移者营地另有三条：`new-land-only` / `one-per-parcel` = 只建在新开的土地上、每片土地一座，
 * `no-road` = 走不到最近的道路（它对路网验可达，不对营地）。
 */
export type BuildBlock =
  | 'outside'
  | 'water'
  | 'trees'
  | 'stones'
  | 'deposits'
  | 'occupied'
  | 'adjacent'
  | 'no-trees'
  | 'no-stones'
  | 'no-iron-ore'
  | 'no-clay'
  | 'no-migrant-camp'
  | 'not-lake'
  | 'no-shore'
  | 'no-lumber-camp'
  | 'market-only'
  | 'new-land-only'
  | 'one-per-parcel'
  | 'no-road'
  | 'unreachable'

/**
 * 加上库存与田：地形 / 占用 / 可达都过了，还可能是钱不够、田格不能建、
 * 种植园周围没有可种的邻格。
 */
export type PlaceBlock = BuildBlock | 'resources' | 'field' | 'no-fields' | 'no-meadow' | 'upgrade-only'

/**
 * 这一格为什么落不下这一座；能落返回 `null`。
 *
 * 市场全场只许一座（在建的也算），名额用完整张地图都拦；树林 / 石滩的格子有树有石头，
 * 不能盖；水面与地图外不能盖，只有渔场反过来落在湖上、六邻里得有一格是岸；已经有建筑的
 * 一格不能再盖（含附属格），营地还只许一座，贴着别的建筑也不能盖（建筑之间要隔一格，
 * 锯木场与伐木场这一对要贴着建是例外，田不算建筑）；伐木场六邻里得有一格是树林、采石场
 * 得有一格是石头、锯木场得有一格是伐木场（含在建）；营地建成之后，新的一座还得从营地
 * 走得到 —— 水上的渔场从岸上算 —— 被水 / 林子 / 石滩围死的角落盖不了。
 * 起手营地反过来验三条活路：水岸（渔场位）、林缘（伐木位）、石缘（采石位）都得从落点走得到，缺哪样报哪样。
 * 仓库与居住营地跟营地一样只看地，没有邻接要求。
 */
export function buildBlock(
  building: PlaceableBuilding,
  coord: TileCoord,
  tiles: TileMap,
  sites: readonly BuildSite[],
  roads: readonly RoadLink[] = [],
  now = 0,
): BuildBlock | null {
  // 名额用完：整张地图都拦，不用再看这一格
  if (building === 'market' && sites.some((site) => site.building === 'market')) {
    return 'market-only'
  }
  const tile = tiles.get(coord)
  if (tile === undefined || !tile.inside) return 'outside'
  // 迁移者营地只建在新开的土地上，每片土地一座（含在建）
  if (building === 'migrant-camp') {
    const parcel = tile.parcel ?? 1
    if (parcel === 1) return 'new-land-only'
    if (
      sites.some(
        (site) =>
          site.building === 'migrant-camp' && (tiles.get(site.coord)?.parcel ?? 1) === parcel,
      )
    ) {
      return 'one-per-parcel'
    }
  }
  if (isWaterTerrain(tile.terrain)) {
    if (building !== 'fishery') return 'water'
  } else if (building === 'fishery') {
    return 'not-lake'
  }
  if (isForestElement(tile.element)) return 'trees'
  if (isStoneElement(tile.element)) return 'stones'
  // 矿点上不能盖：黏土 / 铁矿石都算
  if (isDepositElement(tile.element)) return 'deposits'
  if (siteCovers(sites, coord)) {
    return 'occupied'
  }
  if (isCampBuilding(building) && sites.some((site) => isCampBuilding(site.building))) {
    return 'occupied'
  }
  // 建筑之间要隔一格；锯木场与伐木场这一对要贴着建，互相不算「贴太近」；
  // 双格建筑的主格与附属格都算；田不算建筑，挨着田能落
  if (
    sites.some(
      (site) =>
        !isSawmillLumberPair(building, site.building) &&
        (hexDistance(coord, site.coord) === 1 ||
          (site.annexes?.some((annex) => hexDistance(coord, annex) === 1) ?? false)),
    )
  ) {
    return 'adjacent'
  }
  if (building === 'lumber-camp' && !elementAround(coord, tiles, isForestElement)) {
    return 'no-trees'
  }
  if (building === 'quarry' && !elementAround(coord, tiles, isStoneElement)) return 'no-stones'
  if (building === 'iron-mine' && !elementAround(coord, tiles, isIronOreElement)) {
    return 'no-iron-ore'
  }
  if (building === 'clay-pit' && !elementAround(coord, tiles, isClayElement)) return 'no-clay'
  // 采矿场 / 采土场要等这片土地的迁移者营建成（营地是新地的落脚点）
  if (
    (building === 'iron-mine' || building === 'clay-pit') &&
    !sites.some(
      (site) =>
        site.building === 'migrant-camp' &&
        (tiles.get(site.coord)?.parcel ?? 1) === (tile.parcel ?? 1) &&
        stageAt(site, now) === 'finished',
    )
  ) {
    return 'no-migrant-camp'
  }
  if (building === 'fishery' && shoreTiles(coord, tiles).length === 0) return 'no-shore'
  if (
    building === 'sawmill' &&
    !sites.some((site) => isLumberBuilding(site.building) && hexDistance(coord, site.coord) === 1)
  ) {
    return 'no-lumber-camp'
  }
  // 可达：普通建筑走得到营地就够；迁移者营地对路网验，路网还没铺就连最近的建筑
  if (building === 'migrant-camp') {
    const paved = roadTilesOf(roads)
    const goals = paved.length > 0 ? paved : sites.map((entry) => entry.coord)
    return shortestWalk(coord, goals, tiles).length > 0 ? null : 'no-road'
  }
  // 起手营地还没有营地可走：改验三条活路 —— 水岸（渔场位）、林缘（伐木位）、石缘（采石位）都得走得到
  if (building === 'base-camp') return startResourceGap(coord, tiles)
  if (!reachableFromCamp(building, coord, tiles, sites)) return 'unreachable'
  return null
}

/** 伐木类建筑：伐木场与它升级后的 timber camp 共用同一套规则 */
export function isLumberBuilding(building: BuildingId): boolean {
  return building === 'lumber-camp' || building === 'timber-camp'
}

/** 采石类建筑：采石场与它升级后的石料场共用同一套规则 */
export function isQuarryBuilding(building: BuildingId): boolean {
  return building === 'quarry' || building === 'stone-yard'
}

/** 住人类建筑：住宅与它升级后的石造住宅共用同一套规则（编号同系） */
export function isResidenceBuilding(building: BuildingId): boolean {
  return building === 'residence' || building === 'stone-residence'
}

/** 居住建筑：六种带工具架与住民效率加成的住处（含营地族与迁移者营地） */
export function isHomeBuilding(building: BuildingId): boolean {
  return (
    building === 'base-camp' ||
    building === 'grand-camp' ||
    building === 'great-camp' ||
    building === 'migrant-camp' ||
    isResidenceBuilding(building)
  )
}

/** 锯木场必须贴着伐木类建筑：这一对互相不算「贴太近」，双向豁免 */
function isSawmillLumberPair(a: PlaceableBuilding, b: PlaceableBuilding): boolean {
  return (a === 'sawmill' && isLumberBuilding(b)) || (isLumberBuilding(a) && b === 'sawmill')
}

/** 这一座的建造费用；免费建筑交回空数组 */
export function buildCostOf(building: PlaceableBuilding): readonly ResourceCost[] {
  const cost = BUILD_SPECS[building].cost
  if (cost === undefined) return []
  return RESOURCE_KINDS.flatMap((kind) => {
    const amount = cost[kind]
    return amount === undefined ? [] : [{ kind, amount }]
  })
}

/**
 * 落位判定：田格不能建先拦，再看地形 / 占用 / 相邻 / 可达，最后看库存够不够付费用。
 * `post` 是商队出现点立旗标的那格：同「占用」待遇，不能再盖。
 */
export function placeBlock(
  building: PlaceableBuilding,
  coord: TileCoord,
  tiles: TileMap,
  sites: readonly BuildSite[],
  stock: ResourceStock,
  fields: readonly TileCoord[] = [],
  post: TileCoord | null = null,
  roads: readonly RoadLink[] = [],
  now = 0,
): PlaceBlock | null {
  // grand camp / great camp / timber camp / 石料场 / 石造住宅只能从升级来，不走落位入口
  if (
    building === 'grand-camp' ||
    building === 'great-camp' ||
    building === 'timber-camp' ||
    building === 'stone-yard' ||
    building === 'stone-residence'
  ) {
    return 'upgrade-only'
  }
  // 田格不能建先拦：田都长在种植园六邻里，放后面会被 `adjacent` 盖掉
  if (fields.some((field) => sameCoord(field, coord))) return 'field'
  // 商队出现点那格立着旗标：同「占用」待遇
  if (post !== null && sameCoord(coord, post)) return 'occupied'
  const reason = buildBlock(building, coord, tiles, sites, roads, now)
  if (reason !== null) return reason
  if (building === 'plantation' && !hasPlantableNeighbor(coord, tiles, sites, fields, post)) {
    return 'no-fields'
  }
  if (building === 'ranch' && !hasMeadowNeighbor(coord, tiles)) {
    return 'no-meadow'
  }
  return canAfford(stock, buildCostOf(building)) ? null : 'resources'
}

/** 牧场的六邻里有没有牧野地表：贴着羊群那片牧野边才许建 */
function hasMeadowNeighbor(coord: TileCoord, tiles: TileMap): boolean {
  return neighbors(coord.col, coord.row).some((next) => tiles.get(next)?.terrain === 'meadow')
}

/** 种植园的六邻里有没有能种田的空地：田与商队出现点占的格都不算 */
function hasPlantableNeighbor(
  coord: TileCoord,
  tiles: TileMap,
  sites: readonly BuildSite[],
  fields: readonly TileCoord[],
  post: TileCoord | null,
): boolean {
  return neighbors(coord.col, coord.row).some(
    (next) =>
      isWalkable(tiles.get(next)) &&
      !siteCovers(sites, next) &&
      !sameCoord(next, post) &&
      !fields.some((field) => sameCoord(field, next)),
  )
}

/** 营地落成之后才有路可走：营地还没盖，这一条不拦。水上的渔场看岸边通不通 */
function reachableFromCamp(
  building: PlaceableBuilding,
  coord: TileCoord,
  tiles: TileMap,
  sites: readonly BuildSite[],
): boolean {
  const camp = sites.find((site) => isCampBuilding(site.building))
  if (camp === undefined) return true
  if (building !== 'fishery') return hasPath(camp.coord, coord, tiles)
  return shoreTiles(coord, tiles).some((shore) => hasPath(camp.coord, shore, tiles))
}

/**
 * 起手营地的三条活路：走得到的区域里，水岸（渔场位）、林缘（伐木位）、石缘（采石位）缺哪样。
 * 报缺顺序 水 → 树 → 石，提示复用渔场 / 伐木场 / 采石场那三条；齐了交 `null`。
 */
function startResourceGap(
  coord: TileCoord,
  tiles: TileMap,
): 'no-shore' | 'no-trees' | 'no-stones' | null {
  let shore = false
  let trees = false
  let stones = false
  for (const spot of walkableRegion(coord, tiles)) {
    for (const next of neighbors(spot.col, spot.row)) {
      const tile = tiles.get(next)
      if (tile === undefined) continue
      if (isWaterTerrain(tile.terrain)) shore = true
      if (isForestElement(tile.element)) trees = true
      if (isStoneElement(tile.element)) stones = true
    }
    if (shore && trees && stones) return null
  }
  if (!shore) return 'no-shore'
  if (!trees) return 'no-trees'
  return 'no-stones'
}

/** 岸边：水格六邻里的陆地格；岸上走不走得到由可达性另判 */
function shoreTiles(coord: TileCoord, tiles: TileMap): TileCoord[] {
  return neighbors(coord.col, coord.row).filter((next) => {
    const tile = tiles.get(next)
    return tile !== undefined && tile.inside && !isWaterTerrain(tile.terrain)
  })
}

/** 六邻里有没有这一种元素：伐木场要挨着树，采石场要挨着石头 */
function elementAround(
  coord: TileCoord,
  tiles: TileMap,
  matches: (element: GroundElement | undefined) => boolean,
): boolean {
  return neighbors(coord.col, coord.row).some((next) => matches(tiles.get(next)?.element))
}

/** 这一座要几个工人才能动工；没登记的建筑不需要人 */
export function jobSlotsOf(building: PlaceableBuilding): number {
  return BUILD_SPECS[building].jobs ?? 0
}

/** 这一座建成后住几个人；不住人的是 0 */
export function housingOf(building: PlaceableBuilding): number {
  return BUILD_SPECS[building].housing ?? 0
}

/** 这一座造一段要多少游戏秒 */
export function stageGameSecondsOf(building: PlaceableBuilding): number {
  return BUILD_SPECS[building].stageGameSeconds
}

/** 这一座从动工到建成要多少游戏秒：两段 */
export function totalGameSecondsOf(building: PlaceableBuilding): number {
  return stageGameSecondsOf(building) * BUILD_STAGE_COUNT
}

/** 这一座建成后的仓储上限（四种资源合计）；不能收货的返回 `null` */
export function storageCapacityOf(building: PlaceableBuilding): number | null {
  return BUILD_SPECS[building].storage ?? null
}

/** 这一座的服务半径（格）；没有覆盖范围的建筑返回 `null` */
export function coverageRadiusOf(building: PlaceableBuilding): number | null {
  return BUILD_SPECS[building].coverage ?? null
}

/**
 * 这一格被哪座建筑占着：主格或附属格。落位、种田、站人凡是要找空地的都问它。
 */
export function siteCovers(
  sites: readonly { readonly coord: TileCoord; readonly annexes?: readonly TileCoord[] }[],
  coord: TileCoord,
): boolean {
  return sites.some(
    (site) =>
      sameCoord(site.coord, coord) ||
      (site.annexes?.some((annex) => sameCoord(annex, coord)) ?? false),
  )
}

/** 营地升级卡在哪一项：基地没建完 / 经验没到顶 / 资源不够 / 没有空位做附属格；`null` = 可以升级 */
export type UpgradeBlock = 'not-finished' | 'experience' | 'no-annex' | ResourceKind | null

/** 营地升级的费用清单（顺序即检查顺序） */
export function campUpgradeCost(): readonly ResourceCost[] {
  return RESOURCE_KINDS.flatMap((kind) => {
    const amount = CAMP_UPGRADE_COST[kind]
    return amount === undefined ? [] : [{ kind, amount }]
  })
}

/** 大营建镇的费用清单（顺序即检查顺序） */
export function greatCampUpgradeCost(): readonly ResourceCost[] {
  return RESOURCE_KINDS.flatMap((kind) => {
    const amount = GREAT_CAMP_UPGRADE_COST[kind]
    return amount === undefined ? [] : [{ kind, amount }]
  })
}

/** 住宅升级的费用清单（顺序即检查顺序） */
export function residenceUpgradeCost(): readonly ResourceCost[] {
  return RESOURCE_KINDS.flatMap((kind) => {
    const amount = RESIDENCE_UPGRADE_COST[kind]
    return amount === undefined ? [] : [{ kind, amount }]
  })
}

/**
 * 六个邻居里能当附属格的空格：地图内、非水面、没有建筑与工地、没有田、
 * 也不是商队旗标格（跟普通落位同规则，只免「建筑隔一格」）。
 */
function freeNeighbors(
  main: TileCoord,
  tiles: TileMap,
  sites: readonly BuildSite[],
  fields: readonly TileCoord[],
  post: TileCoord | null,
): readonly TileCoord[] {
  return neighbors(main.col, main.row).filter((next) => {
    const tile = tiles.get(next)
    if (tile === undefined || !tile.inside || isWaterTerrain(tile.terrain)) return false
    if (fields.some((field) => sameCoord(field, next))) return false
    if (post !== null && sameCoord(post, next)) return false
    return !siteCovers(sites, next)
  })
}

/** 营地升级的附属格：空格里还要没有树石（营地的院子不占林子） */
export function annexCandidates(
  main: TileCoord,
  tiles: TileMap,
  sites: readonly BuildSite[],
  fields: readonly TileCoord[],
  post: TileCoord | null = null,
): readonly TileCoord[] {
  return freeNeighbors(main, tiles, sites, fields, post).filter((next) => {
    const tile = tiles.get(next)!
    return !isForestElement(tile.element) && !isStoneElement(tile.element)
  })
}

/**
 * 伐木场升级的附属格：空格就行，林子 / 石头格也可以 —— 伐木场多半被林子围着，
 * 只认空地会经常升不了；选中的格子在升级时把树石清掉。
 */
export function lumberAnnexCandidates(
  main: TileCoord,
  tiles: TileMap,
  sites: readonly BuildSite[],
  fields: readonly TileCoord[],
  post: TileCoord | null = null,
): readonly TileCoord[] {
  return freeNeighbors(main, tiles, sites, fields, post)
}

/**
 * 采石场升级的附属格：石头地形上、石头已经整格采完的空格 —— 坑挖在采空的石窝里。
 * 采到一半的格子还有 stone 元素，不算；采完的格子元素与石堆一起没了，地形还是 rocky / gravel。
 */
export function quarryAnnexCandidates(
  main: TileCoord,
  tiles: TileMap,
  sites: readonly BuildSite[],
  fields: readonly TileCoord[],
  post: TileCoord | null = null,
): readonly TileCoord[] {
  return freeNeighbors(main, tiles, sites, fields, post).filter((next) => {
    const tile = tiles.get(next)!
    return isStoneTerrain(tile.terrain) && !isStoneElement(tile.element)
  })
}

/** 营地升级的条件：营地已建成、经验到 AGE I 的上限、费用付得起、边上有一个空位做附属格 */
export function campUpgradeBlock(
  tiles: TileMap,
  sites: readonly BuildSite[],
  fields: readonly TileCoord[],
  stock: ResourceStock,
  experience: number,
  now: number,
  post: TileCoord | null = null,
): UpgradeBlock {
  const camp = sites.find((site) => site.building === 'base-camp')
  if (camp === undefined) return 'no-annex'
  if (stageAt(camp, now) !== 'finished') return 'not-finished'
  if (experience < experienceCapOf(1, 0)) return 'experience'
  for (const cost of campUpgradeCost()) {
    if (stock[cost.kind] < cost.amount) return cost.kind
  }
  return annexCandidates(camp.coord, tiles, sites, fields, post).length > 0 ? null : 'no-annex'
}

/** 一格能不能做第三格：地图内、非水面、无树石、无田、无旗标、没建筑 */
function isFlatFree(
  coord: TileCoord,
  tiles: TileMap,
  sites: readonly BuildSite[],
  fields: readonly TileCoord[],
  post: TileCoord | null,
): boolean {
  const tile = tiles.get(coord)
  if (tile === undefined || !tile.inside || isWaterTerrain(tile.terrain)) return false
  if (isForestElement(tile.element) || isStoneElement(tile.element)) return false
  if (fields.some((field) => sameCoord(field, coord))) return false
  if (post !== null && sameCoord(post, coord)) return false
  return !siteCovers(sites, coord)
}

/**
 * 大营建镇的三格团：保住已有的第一附格，只摇第三格落在它顺时针还是逆时针。
 * 交回按模型本地格序排好的附格表（`[+X 格, +X 顺时针 60° 格]`），场景按第一格算朝向。
 */
export function greatCampAnnexCandidates(
  main: TileCoord,
  existing: TileCoord,
  tiles: TileMap,
  sites: readonly BuildSite[],
  fields: readonly TileCoord[],
  post: TileCoord | null = null,
): readonly (readonly TileCoord[])[] {
  const ring = neighbors(main.col, main.row)
  const at = ring.findIndex((next) => sameCoord(next, existing))
  if (at < 0) return []
  const candidates: (readonly TileCoord[])[] = []
  // 已有附格当 +X 格：第三格接在顺时针下一格
  const clockwise = ring[(at + 1) % 6]!
  if (isFlatFree(clockwise, tiles, sites, fields, post)) {
    candidates.push([existing, clockwise])
  }
  // 已有附格当顺时针 60° 那一格：第三格是逆时针上一格，排在第一格
  const counter = ring[(at + 5) % 6]!
  if (isFlatFree(counter, tiles, sites, fields, post)) {
    candidates.push([counter, existing])
  }
  return candidates
}

/**
 * 大营建镇卡在哪一项：大营建完 / 经验满 100 / 资源够 / 紧贴第三格有空位；`null` = 可以建镇。
 * 第三格只认已有的第一附格旁边那两格之一，整座按选中的格序摆正。
 */
export function greatCampUpgradeBlock(
  tiles: TileMap,
  sites: readonly BuildSite[],
  fields: readonly TileCoord[],
  stock: ResourceStock,
  experience: number,
  now: number,
  post: TileCoord | null = null,
): UpgradeBlock {
  const camp = sites.find((site) => site.building === 'grand-camp')
  if (camp === undefined) return 'no-annex'
  if (stageAt(camp, now) !== 'finished') return 'not-finished'
  if (experience < EXPERIENCE_MAX) return 'experience'
  for (const cost of greatCampUpgradeCost()) {
    if (stock[cost.kind] < cost.amount) return cost.kind
  }
  const existing = camp.annexes?.[0]
  if (existing === undefined) return 'no-annex'
  return greatCampAnnexCandidates(camp.coord, existing, tiles, sites, fields, post).length > 0
    ? null
    : 'no-annex'
}

/** 伐木场升级的条件：建成了、边上有一个空位做附属格（科技由调用方先判） */
export function lumberUpgradeBlock(
  site: BuildSite,
  tiles: TileMap,
  sites: readonly BuildSite[],
  fields: readonly TileCoord[],
  post: TileCoord | null,
  now: number,
): UpgradeBlock {
  if (stageAt(site, now) !== 'finished') return 'not-finished'
  return lumberAnnexCandidates(site.coord, tiles, sites, fields, post).length > 0
    ? null
    : 'no-annex'
}

/** 采石场升级的条件：建成了、边上有一格采完石头的空格做附属格（科技由调用方先判） */
export function quarryUpgradeBlock(
  site: BuildSite,
  tiles: TileMap,
  sites: readonly BuildSite[],
  fields: readonly TileCoord[],
  post: TileCoord | null,
  now: number,
): UpgradeBlock {
  if (stageAt(site, now) !== 'finished') return 'not-finished'
  return quarryAnnexCandidates(site.coord, tiles, sites, fields, post).length > 0 ? null : 'no-annex'
}

/** 住宅升级的条件：建成了、费用付得起、边上有一个空位做附属格（科技由调用方先判） */
export function residenceUpgradeBlock(
  site: BuildSite,
  tiles: TileMap,
  sites: readonly BuildSite[],
  fields: readonly TileCoord[],
  stock: ResourceStock,
  post: TileCoord | null,
  now: number,
): UpgradeBlock {
  if (stageAt(site, now) !== 'finished') return 'not-finished'
  for (const cost of residenceUpgradeCost()) {
    if (stock[cost.kind] < cost.amount) return cost.kind
  }
  return annexCandidates(site.coord, tiles, sites, fields, post).length > 0 ? null : 'no-annex'
}

/** 主格 → 附属格的方位角：双格建筑把模型的 +X 对准隔壁格心 */
export function annexYawAt(main: TileCoord, annex: TileCoord): number {
  const from = tileCenter(main.col, main.row)
  const to = tileCenter(annex.col, annex.row)
  return Math.atan2(-(to.z - from.z), to.x - from.x)
}

/** 这一刻这一座画到哪一步了 */
export function stageAt(site: BuildSite, now: number): SiteStage {
  if (site.startedAt === null) return 'foundation'
  const elapsed = now - site.startedAt
  if (elapsed < stageGameSecondsOf(site.building)) return 'foundation'
  if (elapsed < totalGameSecondsOf(site.building)) return 'construction'
  return 'finished'
}

/** 这一刻建到几成：0~1，时钟回跳按 0 算，建成后钉在 1；还没动工是 0 */
export function progressAt(site: BuildSite, now: number): number {
  if (site.startedAt === null) return 0
  const elapsed = now - site.startedAt
  if (!(elapsed > 0)) return 0
  return Math.min(elapsed / totalGameSecondsOf(site.building), 1)
}

/**
 * 这一格上的这一座朝哪边（0~5）：只由「格子 + 建筑」决定，与时间无关。
 * 虚影与落成后的建筑读同一个函数，所以落位前后朝向一致。
 */
export function facingAt(coord: TileCoord, building: BuildingId): BuildFacing {
  const unit = hashUnit(mixSeed(coord.col, coord.row), fnv1a(building))
  return (Math.floor(unit * 6) % 6) as BuildFacing
}

/** 朝向（0~5）→ 绕 y 轴的弧度 */
export function facingYaw(facing: BuildFacing): number {
  return facing * FACING_YAW
}
