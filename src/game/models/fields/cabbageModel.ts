/**
 * 卷心菜田（四茬）：一格六边形苗床，床上三行十二穴卷心菜 —— 播种 / 成长 / 结果 / 收获完共用这一份布局。
 *
 * 卷心菜是田里最矮胖的一茬（头尖 0.28，莓果丛 0.38，玉米 0.68）：结果态一颗
 * 浅绿近白的大菜心坐在深绿外叶上，宽是高的一倍，球面上竖着四道包叶的缝、
 * 宽叶上爬着一道叶脉，一眼认出是菜园。
 * 收获完齐根割走，只剩贴地的割茬、两处割剩的莲座与散落的叶子。
 * 四茬的差别全在植株上：播种是土堆与两片子叶，成长摊开莲座叶、还没包头。
 *
 * 明暗按三角形法线烘进顶点色；叶尖按高度吃风（`buildingGeometryOf` 的吃风区间），
 * 但卷心菜矮壮，柔度压到四成；苗床柔度为 0。全部只产出 `BufferGeometry`。
 */
import { clamp01 } from '@src/game/core/math'
import { PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushPebble } from '@src/game/models/kit/primitives'
import {
  TAU,
  buildingGeometryOf,
  type SwayRange,
  type Vec3,
} from '@src/game/models/kit/geometry'
import { quadSide, tri } from '@src/game/models/kit/light'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import type { BuildingParts } from '@src/game/models/types'
import type { CropStage } from '@src/game/core/hex/specimens'
import { BED_TOP, SEED_Y, pushFieldBed } from '@src/game/models/fields/bed'
import { pushBlade, pushLeaf } from '@src/game/models/fields/leaf'
import { CABBAGES, CABBAGE, type CabbageSpot } from '@src/game/models/fields/cabbageStyle'

const C = PALETTE

/** 一株的歪斜：种子决定菜头偏哪边一点，十二颗不会像列队 */
function leanOf(seed: number): { readonly x: number; readonly z: number } {
  const angle = seed * 2.399
  return { x: Math.cos(angle) * 0.03, z: Math.sin(angle) * 0.03 }
}

/**
 * 菜头：横放的扁球 —— 六圈收成圆头，球面上竖着四道包叶的缝，浅色球面才不显得
 * 是个光球；顶底各封一个口。个头按种子抖一点，一畦里有大有小。
 */
function pushHead(positions: number[], colors: number[], at: Vec3, seed: number): void {
  const scale = 0.92 + ((seed * 7) % 5) * 0.04
  const sides = 10
  const rings = [
    { t: 0, r: 0.05 },
    { t: 0.16, r: 0.115 },
    { t: 0.36, r: 0.15 },
    { t: 0.58, r: 0.152 },
    { t: 0.8, r: 0.118 },
    { t: 1, r: 0.055 },
  ]
  const height = CABBAGE.head * scale
  const point = (ring: { readonly t: number; readonly r: number }, index: number): Vec3 => {
    const angle = (index / sides) * TAU
    const r = ring.r * scale
    return [at[0] + Math.cos(angle) * r, at[1] + height * ring.t, at[2] + Math.sin(angle) * r]
  }
  const hintOf = (index: number): Vec3 => {
    const angle = ((index + 0.5) / sides) * TAU
    return [Math.cos(angle), 0.5, Math.sin(angle)]
  }
  const bandColors = [
    C.cabbageHeadDark,
    C.cabbageHead,
    C.cabbageHead,
    C.cabbageHead,
    C.cabbageHeadDark,
  ] as const
  for (let band = 0; band < rings.length - 1; band++) {
    const lower = rings[band]!
    const upper = rings[band + 1]!
    for (let index = 0; index < sides; index++) {
      quadSide(
        positions,
        colors,
        point(lower, index),
        point(lower, index + 1),
        point(upper, index + 1),
        point(upper, index),
        bandColors[band]!,
        1,
        hintOf(index),
      )
    }
  }
  // 包叶的缝：竖着顺球面走的窄条，压在球面外一点，浅色球面上的一道深线
  for (let seam = 0; seam < 4; seam++) {
    const theta = seed * 1.7 + (seam * TAU) / 4
    const edge = 0.14
    const rail = (ring: { readonly t: number; readonly r: number }, offset: number): Vec3 => {
      const angle = theta + offset
      const r = ring.r * scale * 1.03
      return [at[0] + Math.cos(angle) * r, at[1] + height * ring.t, at[2] + Math.sin(angle) * r]
    }
    const hint: Vec3 = [Math.cos(theta), 0.4, Math.sin(theta)]
    for (let band = 0; band < rings.length - 1; band++) {
      const lower = rings[band]!
      const upper = rings[band + 1]!
      quadSide(
        positions,
        colors,
        rail(lower, -edge),
        rail(lower, edge),
        rail(upper, edge),
        rail(upper, -edge),
        C.cabbageHeadDark,
        1,
        hint,
      )
    }
  }
  const top: Vec3 = [at[0], at[1] + height * 1.04, at[2]]
  const bottom: Vec3 = [at[0], at[1] - 0.004, at[2]]
  for (let index = 0; index < sides; index++) {
    tri(positions, colors, top, point(rings[5]!, index + 1), point(rings[5]!, index), C.cabbageHead, 1, [0, 1, 0])
    tri(
      positions,
      colors,
      bottom,
      point(rings[0]!, index),
      point(rings[0]!, index + 1),
      C.cabbageHeadDark,
      1,
      [0, -1, 0],
    )
  }
}

/** 一圈叶子：宽叶从根部摊出去，深浅两档交替，每片叶中脊上爬一道叶脉；成长的莲座与结果的外叶都用它 */
function pushLeaves(
  positions: number[],
  colors: number[],
  spot: CabbageSpot,
  count: number,
  length: number,
  width: number,
  rise: number,
  y: number,
): void {
  for (let index = 0; index < count; index++) {
    const angle = spot.seed * 1.7 + (index * TAU) / count
    const grow = 0.88 + ((spot.seed * 5 + index * 3) % 4) * 0.06
    const leaf = index % 2 === 0 ? C.cabbageLeaf : C.cabbageLeafDark
    const bx = spot.x + Math.cos(angle) * 0.03
    const bz = spot.z + Math.sin(angle) * 0.03
    pushBlade(positions, colors, bx, y, bz, angle, length * grow, width, rise, leaf)
    // 叶脉：沿叶面中脊的一道细棱，深浅与叶面相反才看得清
    const reach = length * grow * 0.85
    pushBeam(
      positions,
      colors,
      [bx + Math.cos(angle) * 0.02, y + 0.004, bz + Math.sin(angle) * 0.02],
      [bx + Math.cos(angle) * reach, y + rise * 0.72 + 0.004, bz + Math.sin(angle) * reach],
      0.005,
      index % 2 === 0 ? C.cabbageLeafDark : C.cabbageLeaf,
      3,
    )
  }
}

/** 播种态的一穴：一小堆土，两片子叶拱出来 */
function pushSown(positions: number[], colors: number[], spot: CabbageSpot): void {
  const { x, z, seed } = spot
  pushPebble(positions, colors, x, z, CABBAGE.sown.mound, 0.022, C.dirt, SEED_Y)
  for (let index = 0; index < CABBAGE.sown.leaves; index++) {
    const angle = seed * 1.3 + index * 2.4
    const grow = 0.85 + (index % 2) * 0.2
    pushLeaf(
      positions,
      colors,
      x + Math.cos(angle) * 0.012,
      SEED_Y + 0.014,
      z + Math.sin(angle) * 0.012,
      angle,
      CABBAGE.sown.length * grow,
      CABBAGE.sown.width,
      CABBAGE.sown.rise * grow,
      index % 2 === 0 ? C.sprout : C.sproutDark,
    )
  }
}

/** 长成的一穴：成长态摊开莲座叶还没包头；结果态外叶托着一颗大菜心 */
function pushPlant(
  positions: number[],
  colors: number[],
  spot: CabbageSpot,
  stage: CropStage,
): void {
  if (stage === 'growing') {
    pushLeaves(
      positions,
      colors,
      spot,
      CABBAGE.growing.leaves,
      CABBAGE.growing.length,
      CABBAGE.growing.width,
      0.1,
      SEED_Y + 0.02,
    )
    // 包心前的蒂：莲座中间一颗还没泛浅的小芽球
    pushPebble(positions, colors, spot.x, spot.z, 0.035, 0.03, C.cabbageLeafDark, SEED_Y)
    return
  }
  pushLeaves(
    positions,
    colors,
    spot,
    CABBAGE.outer,
    CABBAGE.outerLength,
    CABBAGE.outerWidth,
    0.03,
    BED_TOP + 0.035,
  )
  const lean = leanOf(spot.seed)
  const at: Vec3 = [spot.x + lean.x * 0.5, BED_TOP + 0.055, spot.z + lean.z * 0.5]
  pushHead(positions, colors, at, spot.seed)
}

/** 收获完的一穴：齐根割走，只留一截带茬口的短茎 */
function pushStump(positions: number[], colors: number[], spot: CabbageSpot): void {
  const height = CABBAGE.harvested.stump * (0.85 + ((spot.seed * 3) % 4) * 0.12)
  const lean = leanOf(spot.seed)
  const top: Vec3 = [spot.x + lean.x * 0.3, BED_TOP + height, spot.z + lean.z * 0.3]
  pushBeam(positions, colors, [spot.x, BED_TOP, spot.z], top, 0.022, C.cabbageLeafDark, 6, C.cabbageLeaf)
}

/** 割剩的莲座：头没了，一撮短叶还贴在地上 */
function pushLeftover(positions: number[], colors: number[], index: number): void {
  const layouts = [
    { x: -0.45, z: -0.2 },
    { x: 0.42, z: 0.26 },
    { x: 0.02, z: -0.48 },
  ] as const
  const layout = layouts[index % layouts.length]!
  const spot: CabbageSpot = { x: layout.x, z: layout.z, seed: index + 3 }
  pushLeaves(positions, colors, spot, 3, 0.14, 0.075, 0.02, SEED_Y)
}

/** 苗床上的软阴影：一穴一份；播种态株小，影子收小 */
function pushFieldShadow(positions: number[], stage: CropStage): void {
  const radius = stage === 'sown' ? 0.1 : stage === 'harvested' ? 0.13 : stage === 'growing' ? 0.17 : 0.2
  pushSoftShadow(
    positions,
    CABBAGES.map((cabbage) => ({ x: cabbage.x, z: cabbage.z, radius })),
  )
}

/** 建一格卷心菜田：四茬共用一份布局，只有植株随 `stage` 变 */
export function buildCabbageFieldGeometry(stage: CropStage): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushFieldBed(bodyPositions, bodyColors)
  if (stage === 'sown') {
    for (const spot of CABBAGES) pushSown(bodyPositions, bodyColors, spot)
  } else if (stage === 'harvested') {
    for (const spot of CABBAGES) pushStump(bodyPositions, bodyColors, spot)
    for (let index = 0; index < CABBAGE.harvested.rosettes; index++) {
      pushLeftover(bodyPositions, bodyColors, index)
    }
    for (let index = 0; index < CABBAGE.harvested.leavesOnGround; index++) {
      const angle = 1.2 + index * 2.4
      pushLeaf(
        bodyPositions,
        bodyColors,
        Math.cos(angle) * 0.3,
        SEED_Y,
        Math.sin(angle) * 0.3,
        angle + 1.3,
        0.16,
        0.09,
        0.004,
        index % 2 === 0 ? C.cabbageLeafDark : C.wither,
      )
    }
  } else {
    for (const spot of CABBAGES) pushPlant(bodyPositions, bodyColors, spot, stage)
  }

  // 叶尖吃风：按离床面的高度给柔度，但卷心菜矮壮，柔度压到四成
  const sway: SwayRange[] = [
    {
      start: 0,
      end: bodyPositions.length / 3,
      flex: (y: number) => clamp01((y - BED_TOP) / 0.2) * 0.4,
    },
  ]

  const shadowPositions: number[] = []
  pushFieldShadow(shadowPositions, stage)

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, `cabbage-field-${stage}`, sway),
    shadow: buildingGeometryOf(shadowPositions, [], `cabbage-field-${stage}-shadow`),
  }
}
