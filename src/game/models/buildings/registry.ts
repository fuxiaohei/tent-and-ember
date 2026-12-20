/**
 * 建筑表：每座建筑的地基 / 建造态 / 建成态从哪儿取，栏内的树是哪几棵。
 *
 * 陆上建筑共用同一份地基（`foundationModel.ts`），只有落在水上的渔场自带一档木台地基；
 * 场景按 `BuildingId` 查这一张表，不再各自认得某一座建筑 —— 加一座就是这里多一行。
 */
import type { BuildingId } from '@src/game/core/hex/specimens'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { BuildingParts, FinishedBuilding } from '@src/game/models/types'
import { buildCampGeometry } from '@src/game/models/buildings/campModel'
import { buildCampSiteGeometry } from '@src/game/models/buildings/campSiteModel'
import { buildMigrantCampGeometry } from '@src/game/models/buildings/migrantCampModel'
import { buildMigrantCampSiteGeometry } from '@src/game/models/buildings/migrantCampSiteModel'
import { buildFisheryGeometry } from '@src/game/models/buildings/fisheryModel'
import { buildFisheryFoundationGeometry } from '@src/game/models/buildings/fisheryFoundationModel'
import { buildFisherySiteGeometry } from '@src/game/models/buildings/fisherySiteModel'
import { buildFestivalCenterGeometry } from '@src/game/models/buildings/festivalCenterModel'
import { buildSmokehouseGeometry } from '@src/game/models/buildings/smokehouseModel'
import { buildSmokehouseSiteGeometry } from '@src/game/models/buildings/smokehouseSiteModel'
import { buildGrandCampGeometry } from '@src/game/models/buildings/grandCampModel'
import { buildGrandCampFoundation, buildGrandCampSiteGeometry } from '@src/game/models/buildings/grandCampSiteModel'
import { buildGreatCampGeometry } from '@src/game/models/buildings/greatCampModel'
import { buildGreatCampFoundation, buildGreatCampSiteGeometry } from '@src/game/models/buildings/greatCampSiteModel'
import { buildLumberCampGeometry } from '@src/game/models/buildings/lumberCampModel'
import { buildLumberCampSiteGeometry } from '@src/game/models/buildings/lumberCampSiteModel'
import { buildTimberCampGeometry } from '@src/game/models/buildings/timberCampModel'
import { buildTimberCampFoundation, buildTimberCampSiteGeometry } from '@src/game/models/buildings/timberCampSiteModel'
import { buildMarketGeometry } from '@src/game/models/buildings/marketModel'
import { buildMarketSiteGeometry } from '@src/game/models/buildings/marketSiteModel'
import { buildCaravanPostGeometry } from '@src/game/models/buildings/caravanPostModel'
import { buildQuarryGeometry } from '@src/game/models/buildings/quarryModel'
import { buildQuarrySiteGeometry } from '@src/game/models/buildings/quarrySiteModel'
import { buildStoneYardGeometry } from '@src/game/models/buildings/stoneYardModel'
import { buildStoneYardFoundation, buildStoneYardSiteGeometry } from '@src/game/models/buildings/stoneYardSiteModel'
import { buildClayPitGeometry } from '@src/game/models/buildings/clayPitModel'
import { buildClayPitSiteGeometry } from '@src/game/models/buildings/clayPitSiteModel'
import { buildIronMineGeometry } from '@src/game/models/buildings/ironMineModel'
import { buildIronMineSiteGeometry } from '@src/game/models/buildings/ironMineSiteModel'
import { buildBrickKilnGeometry } from '@src/game/models/buildings/brickKilnModel'
import { buildBrickKilnSiteGeometry } from '@src/game/models/buildings/brickKilnSiteModel'
import { buildWorkshopGeometry } from '@src/game/models/buildings/workshopModel'
import { buildWorkshopSiteGeometry } from '@src/game/models/buildings/workshopSiteModel'
import { buildSawmillGeometry } from '@src/game/models/buildings/sawmillModel'
import { buildSawmillSiteGeometry } from '@src/game/models/buildings/sawmillSiteModel'
import { buildPlantationGeometry } from '@src/game/models/buildings/plantationModel'
import { buildPlantationSiteGeometry } from '@src/game/models/buildings/plantationSiteModel'
import { buildResidenceGeometry } from '@src/game/models/buildings/residenceModel'
import { buildResidenceSiteGeometry } from '@src/game/models/buildings/residenceSiteModel'
import { buildStoneResidenceGeometry } from '@src/game/models/buildings/stoneResidenceModel'
import { buildStoneResidenceFoundation, buildStoneResidenceSiteGeometry } from '@src/game/models/buildings/stoneResidenceSiteModel'
import { buildWarehouseGeometry } from '@src/game/models/buildings/warehouseModel'
import { buildWarehouseSiteGeometry } from '@src/game/models/buildings/warehouseSiteModel'
import { buildTavernGeometry } from '@src/game/models/buildings/tavernModel'
import { buildTavernSiteGeometry } from '@src/game/models/buildings/tavernSiteModel'
import { buildRanchGeometry } from '@src/game/models/buildings/ranchModel'
import { buildRanchSiteGeometry } from '@src/game/models/buildings/ranchSiteModel'
import { buildLoomGeometry } from '@src/game/models/buildings/loomModel'
import { buildLoomSiteGeometry } from '@src/game/models/buildings/loomSiteModel'

export interface BuildingModels {
  /** 院落铺几格地：缺省一格；双格建筑的几何跨到隔壁格（坐标就是格心） */
  readonly tiles?: readonly TileCoord[]
  /** 地基：没登记的用共用的夯土台 */
  readonly foundation?: () => BuildingParts
  /** 建成：本体 / 阴影 / 暖光 / 火 + 旗 + 栏内的树 */
  readonly finished: () => FinishedBuilding
  /** 建造中：只有本体与阴影（夜里这座工地就是全暗的）；只有建成态的建筑不登记（如商队出现点） */
  readonly construction?: () => BuildingParts
  /** 静态扩建样张中仍在使用的旧院，游戏里由施工骨架保留。 */
  readonly existing?: () => FinishedBuilding
}

export const BUILDINGS: Record<BuildingId, BuildingModels> = {
  'base-camp': {
    finished: buildCampGeometry,
    construction: buildCampSiteGeometry,
  },
  'migrant-camp': {
    finished: buildMigrantCampGeometry,
    construction: buildMigrantCampSiteGeometry,
  },
  'grand-camp': {
    tiles: [{ col: 0, row: 0 }, { col: 1, row: 0 }],
    foundation: buildGrandCampFoundation,
    finished: buildGrandCampGeometry,
    construction: buildGrandCampSiteGeometry,
    existing: () => buildCampGeometry(false),
  },
  'great-camp': {
    tiles: [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 0, row: 1 }],
    foundation: buildGreatCampFoundation,
    finished: buildGreatCampGeometry,
    construction: buildGreatCampSiteGeometry,
  },
  'lumber-camp': {
    finished: buildLumberCampGeometry,
    construction: buildLumberCampSiteGeometry,
  },
  'timber-camp': {
    tiles: [{ col: 0, row: 0 }, { col: 1, row: 0 }],
    foundation: buildTimberCampFoundation,
    finished: buildTimberCampGeometry,
    construction: buildTimberCampSiteGeometry,
    existing: buildLumberCampGeometry,
  },
  warehouse: {
    finished: buildWarehouseGeometry,
    construction: buildWarehouseSiteGeometry,
  },
  market: {
    finished: buildMarketGeometry,
    construction: buildMarketSiteGeometry,
  },
  'caravan-post': {
    finished: buildCaravanPostGeometry,
  },
  // 节庆中心只有建成态：节庆当晚才摆出来的装饰摊场
  'festival-center': {
    finished: buildFestivalCenterGeometry,
  },
  quarry: {
    finished: buildQuarryGeometry,
    construction: buildQuarrySiteGeometry,
  },
  'stone-yard': {
    tiles: [{ col: 0, row: 0 }, { col: 1, row: 0 }],
    foundation: buildStoneYardFoundation,
    existing: buildQuarryGeometry,
    finished: buildStoneYardGeometry,
    construction: buildStoneYardSiteGeometry,
  },
  'clay-pit': {
    finished: buildClayPitGeometry,
    construction: buildClayPitSiteGeometry,
  },
  'iron-mine': {
    finished: buildIronMineGeometry,
    construction: buildIronMineSiteGeometry,
  },
  'brick-kiln': {
    finished: buildBrickKilnGeometry,
    construction: buildBrickKilnSiteGeometry,
  },
  workshop: {
    finished: buildWorkshopGeometry,
    construction: buildWorkshopSiteGeometry,
  },
  sawmill: {
    finished: buildSawmillGeometry,
    construction: buildSawmillSiteGeometry,
  },
  fishery: {
    foundation: buildFisheryFoundationGeometry,
    finished: buildFisheryGeometry,
    construction: buildFisherySiteGeometry,
  },
  smokehouse: {
    finished: buildSmokehouseGeometry,
    construction: buildSmokehouseSiteGeometry,
  },
  residence: {
    finished: buildResidenceGeometry,
    construction: buildResidenceSiteGeometry,
  },
  'stone-residence': {
    tiles: [{ col: 0, row: 0 }, { col: 1, row: 0 }],
    foundation: buildStoneResidenceFoundation,
    existing: buildResidenceGeometry,
    finished: buildStoneResidenceGeometry,
    construction: buildStoneResidenceSiteGeometry,
  },
  plantation: {
    finished: buildPlantationGeometry,
    construction: buildPlantationSiteGeometry,
  },
  tavern: {
    finished: buildTavernGeometry,
    construction: buildTavernSiteGeometry,
  },
  ranch: {
    finished: buildRanchGeometry,
    construction: buildRanchSiteGeometry,
  },
  loom: {
    finished: buildLoomGeometry,
    construction: buildLoomSiteGeometry,
  },
}
