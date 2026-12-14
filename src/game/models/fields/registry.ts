/**
 * 田地表：每种田的生长四茬从哪儿画。
 *
 * 场景按 `FieldId` 查这一张表，加一种作物就是这里多一行 + 一份 `*Model.ts`。
 * 四茬（`CropStage`）只变植株，床、垄与影子共用。
 */
import type { CropId, FieldId, CropStage } from '@src/game/core/hex/specimens'
import type { BuildingParts } from '@src/game/models/types'
import { buildBerryFieldGeometry } from '@src/game/models/fields/berryModel'
import { buildCornFieldGeometry } from '@src/game/models/fields/cornModel'
import { buildWheatFieldGeometry } from '@src/game/models/fields/wheatModel'
import { buildCabbageFieldGeometry } from '@src/game/models/fields/cabbageModel'

/** 一格田：给一茬，出一份几何（本体 + 软阴影） */
export const FIELDS: Record<FieldId, (stage: CropStage) => BuildingParts> = {
  'berry-field': buildBerryFieldGeometry,
  'corn-field': buildCornFieldGeometry,
  'wheat-field': buildWheatFieldGeometry,
  'cabbage-field': buildCabbageFieldGeometry,
}

/** 作物对应的田：场景按田自己种的作物挑几何 */
export const FIELD_OF_CROP: Record<CropId, FieldId> = {
  berry: 'berry-field',
  corn: 'corn-field',
  cabbage: 'cabbage-field',
  wheat: 'wheat-field',
}
