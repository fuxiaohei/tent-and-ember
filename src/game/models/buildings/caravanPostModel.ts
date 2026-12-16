/**
 * 商队出现点（建成态）：一根高旗杆挑着琥珀黄的旗，杆脚压石，旁边一只小石堆、
 * 地上三块标石 —— 只有这一态，没有工地阶段。
 * 旗复用 `flagModel.ts`（会摆），石头是 `primitives` 的鹅卵石做法，明暗按法线烘顶点色。
 * 拆两份几何 —— 本体与阴影；旗面单挂一件。位置都以格心为原点。
 * 全部只产出 `BufferGeometry`，不含材质与场景。
 */
import { PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushDisc, pushPebble, pushSlab } from '@src/game/models/kit/primitives'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf, localFrame, type Vec3 } from '@src/game/models/kit/geometry'
import { buildFlagGeometry, pushFlagpoleBase, pushFlagpoleCap } from '@src/game/models/parts/flagModel'
import type { FinishedBuilding } from '@src/game/models/types'
import { CAIRN, MARKERS, POLE, SIGN } from '@src/game/models/buildings/caravanPostStyle'

const C = PALETTE

/** 车厢和两只轮子贯穿木牌，两面都能认出驿站。 */
function pushCartSign(positions: number[], colors: number[]): void {
  const { yaw, armY, center, width, height } = SIGN
  const frame = localFrame(POLE.x, POLE.z, yaw)
  const at = (u: number, y: number, v = 0): Vec3 => {
    const [x, z] = frame(center + u, v)
    return [x, y, z]
  }
  const top = armY - 0.075
  const y = top - height / 2
  pushBeam(positions, colors, at(-center - 0.06, armY), at(width / 2 + 0.02, armY), 0.019, C.wood, 6, C.endGrain)
  pushSlab(positions, colors, at(0, y), [width, height, 0.025], yaw, C.woodDark)
  pushSlab(positions, colors, at(0, y + 0.015), [0.15, 0.054, 0.03], yaw, C.trim)
  pushSlab(positions, colors, at(0, y + 0.05), [0.18, 0.016, 0.03], yaw, C.pennant)
  for (const side of [-1, 1]) {
    const tie = side * width * 0.33
    pushBeam(positions, colors, at(tie, top), at(tie, armY), 0.008, C.rope, 5)
    const wheel = (v: number) => at(side * 0.05, y - 0.04, v)
    pushBeam(positions, colors, wheel(-0.016), wheel(0.016), 0.023, C.wood, 8, C.pennant)
  }
}

/** 建一座商队出现点：位置都以格心为原点 */
export function buildCaravanPostGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushDisc(bodyPositions, bodyColors, POLE.x, POLE.z, 0.21, 10, PATCH_Y, C.dirt)
  pushFlagpoleBase(bodyPositions, bodyColors, POLE)
  pushCartSign(bodyPositions, bodyColors)
  pushFlagpoleCap(bodyPositions, bodyColors, POLE)
  // 小石堆：三块石头逐块收小摞着，颜色一块比一块新（石皮 → 石肉）
  pushPebble(bodyPositions, bodyColors, CAIRN.x, CAIRN.z, 0.088, 0.078, C.stone, PATCH_Y + 0.002)
  pushPebble(bodyPositions, bodyColors, CAIRN.x + 0.01, CAIRN.z - 0.008, 0.064, 0.056, C.stoneDark, PATCH_Y + 0.056)
  pushPebble(bodyPositions, bodyColors, CAIRN.x + 0.002, CAIRN.z + 0.006, 0.042, 0.04, C.stoneCut, PATCH_Y + 0.1)
  for (const marker of MARKERS) {
    pushPebble(
      bodyPositions,
      bodyColors,
      marker.x,
      marker.z,
      marker.size,
      marker.size * 0.5,
      C.stone,
      PATCH_Y + 0.002,
    )
  }

  const shadowPositions: number[] = []
  pushSoftShadow(shadowPositions, [
    { x: POLE.x, z: POLE.z, radius: 0.45 },
    { x: CAIRN.x, z: CAIRN.z, radius: 0.42 },
    // 标石的影子跟着石头大小缩，比例与藤筐一致
    ...MARKERS.map((marker) => ({ x: marker.x, z: marker.z, radius: marker.size * 3 })),
  ])

  return {
    parts: {
      // 空风摆：没有会摆的布，但跟建成态其它本体共用同一份风摆材质（合批要属性一致）
      body: buildingGeometryOf(bodyPositions, bodyColors, 'caravan-post-body', []),
      shadow: buildingGeometryOf(shadowPositions, [], 'caravan-post-shadow'),
    },
    // 旗面琥珀黄，与商队货上的小旗同源
    flags: [buildFlagGeometry(POLE, C.pennant, C.pennantLight)],
    trees: [],
  }
}
