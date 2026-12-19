/**
 * 施工骨架注册表：`BuildId` → 骨架构建函数，素材页与游戏工地共用。
 * 骨的列表 / 时间窗在各自的 `*BuildModel.ts`，按姿态摆节点是渲染层的事。
 */
import type { BuildId } from '@src/game/core/hex/specimens'
import type { BuildBone } from '@src/game/models/types'
import { buildCampBuildSkeleton } from '@src/game/models/buildings/campBuildModel'
import { buildGrandCampBuildSkeleton } from '@src/game/models/buildings/grandCampBuildModel'
import { buildGreatCampBuildSkeleton } from '@src/game/models/buildings/greatCampBuildModel'
import { buildLumberCampBuildSkeleton } from '@src/game/models/buildings/lumberCampBuildModel'
import { buildTimberCampBuildSkeleton } from '@src/game/models/buildings/timberCampBuildModel'
import { buildSawmillBuildSkeleton } from '@src/game/models/buildings/sawmillBuildModel'
import { buildWarehouseBuildSkeleton } from '@src/game/models/buildings/warehouseBuildModel'
import { buildMarketBuildSkeleton } from '@src/game/models/buildings/marketBuildModel'
import { buildMigrantCampBuildSkeleton } from '@src/game/models/buildings/migrantCampBuildModel'
import { buildQuarryBuildSkeleton } from '@src/game/models/buildings/quarryBuildModel'
import { buildStoneYardBuildSkeleton } from '@src/game/models/buildings/stoneYardBuildModel'
import { buildResidenceBuildSkeleton } from '@src/game/models/buildings/residenceBuildModel'
import { buildStoneResidenceBuildSkeleton } from '@src/game/models/buildings/stoneResidenceBuildModel'
import { buildFestivalCenterBuildSkeleton } from '@src/game/models/buildings/festivalCenterBuildModel'
import { buildClayPitBuildSkeleton } from '@src/game/models/buildings/clayPitBuildModel'
import { buildBrickKilnBuildSkeleton } from '@src/game/models/buildings/brickKilnBuildModel'
import { buildIronMineBuildSkeleton } from '@src/game/models/buildings/ironMineBuildModel'
import { buildWorkshopBuildSkeleton } from '@src/game/models/buildings/workshopBuildModel'
import { buildFisheryBuildSkeleton } from '@src/game/models/buildings/fisheryBuildModel'
import { buildSmokehouseBuildSkeleton } from '@src/game/models/buildings/smokehouseBuildModel'
import { buildPlantationBuildSkeleton } from '@src/game/models/buildings/plantationBuildModel'
import { buildTavernBuildSkeleton } from '@src/game/models/buildings/tavernBuildModel'
import { buildRanchBuildSkeleton } from '@src/game/models/buildings/ranchBuildModel'
import { buildLoomBuildSkeleton } from '@src/game/models/buildings/loomBuildModel'

/** 按动画 id 取施工骨架：漏一个样张类型检查就报错 */
export const BUILD_SKELETONS = {
  'base-camp-build': buildCampBuildSkeleton,
  'grand-camp-build': buildGrandCampBuildSkeleton,
  'great-camp-build': buildGreatCampBuildSkeleton,
  'lumber-camp-build': buildLumberCampBuildSkeleton,
  'timber-camp-build': buildTimberCampBuildSkeleton,
  'sawmill-build': buildSawmillBuildSkeleton,
  'warehouse-build': buildWarehouseBuildSkeleton,
  'market-build': buildMarketBuildSkeleton,
  'migrant-camp-build': buildMigrantCampBuildSkeleton,
  'quarry-build': buildQuarryBuildSkeleton,
  'stone-yard-build': buildStoneYardBuildSkeleton,
  'residence-build': buildResidenceBuildSkeleton,
  'stone-residence-build': buildStoneResidenceBuildSkeleton,
  'festival-center-build': buildFestivalCenterBuildSkeleton,
  'clay-pit-build': buildClayPitBuildSkeleton,
  'brick-kiln-build': buildBrickKilnBuildSkeleton,
  'iron-mine-build': buildIronMineBuildSkeleton,
  'workshop-build': buildWorkshopBuildSkeleton,
  'fishery-build': buildFisheryBuildSkeleton,
  'smokehouse-build': buildSmokehouseBuildSkeleton,
  'plantation-build': buildPlantationBuildSkeleton,
  'tavern-build': buildTavernBuildSkeleton,
  'ranch-build': buildRanchBuildSkeleton,
  'loom-build': buildLoomBuildSkeleton,
} satisfies Record<BuildId, () => readonly BuildBone[]>
