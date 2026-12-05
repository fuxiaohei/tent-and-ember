/**
 * 熏鱼坊（建造中）：工地上主帐已经立起来，熏炉只码到一半高、火口还没开，
 * 熏鱼架只有立柱与下梁，烧鱼堆的火塘圈好了但架杆还没架 —— 鱼箱先到场。
 * 与建成态共用一份布局（`smokehouseStyle.ts`）与 `built = false` 一档，位置分毫不差。
 */
import type { BuildingParts } from '@src/game/models/types'
import { GLOW_Y } from '@src/game/models/kit/palette'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import { pushFishBox } from '@src/game/models/buildings/fisheryModel'
import {
  pushFishRack,
  pushKiln,
  pushRoastPit,
  pushSmokehouseShadow,
} from '@src/game/models/buildings/smokehouseModel'
import { FISH_BOX, KILN, RACK, ROAST, SMOKEHOUSE_TENT, TENT } from '@src/game/models/buildings/smokehouseStyle'

/** 建一座熏鱼坊（建造中）：只有本体与阴影，位置都以格心为原点 */
export function buildSmokehouseSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'living', SMOKEHOUSE_TENT)
  pushKiln(bodyPositions, bodyColors, KILN, false)
  pushFishRack(bodyPositions, bodyColors, RACK, false)
  pushRoastPit(bodyPositions, bodyColors, ROAST, false)
  pushFishBox(bodyPositions, bodyColors, FISH_BOX)

  const doorGlowPositions: number[] = []
  const doorGlowColors: number[] = []
  pushTentGlow(doorGlowPositions, doorGlowColors, TENT, tentSway, { floorY: GLOW_Y })

  const shadowPositions: number[] = []
  pushSmokehouseShadow(shadowPositions, { jar: false, logs: false })

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, 'smokehouse-site-body', [
      ...tentSwayRanges(tentSway, TENT),
    ]),
    shadow: buildingGeometryOf(shadowPositions, [], 'smokehouse-site-shadow'),
    doorGlow: buildingGeometryOf(doorGlowPositions, doorGlowColors, 'smokehouse-site-door-glow'),
  }
}
