/**
 * 建筑建成件的几何入口：五种可建各一份，位置都以格心为原点。
 */
import type { BuildingKind } from '@src/game/core/construction'
import type { BuildingFigure } from '@src/game/models/types'
import { buildResidenceGeometry } from './residenceModel'
import { buildWarehouseGeometry } from './warehouseModel'
import { buildLumberCampGeometry } from './lumberCampModel'
import { buildQuarryGeometry } from './quarryModel'
import { buildFisheryGeometry } from './fisheryModel'

const BUILDERS: Readonly<Record<BuildingKind, () => BuildingFigure>> = {
  home: buildResidenceGeometry,
  warehouse: buildWarehouseGeometry,
  'wood-camp': buildLumberCampGeometry,
  'stone-camp': buildQuarryGeometry,
  fishery: buildFisheryGeometry,
}

/** 这一种建筑的建成几何（每种只建一次，格上摆件按格复制共用） */
export function buildBuildingFigure(kind: BuildingKind): BuildingFigure {
  return BUILDERS[kind]()
}
