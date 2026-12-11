/**
 * 小麦田（四茬）：一格六边形苗床，床上四行十六穴、每穴两株（主株 + 分蘖）——
 * 播种 / 成长 / 结果 / 收获完共用这一份布局。
 *
 * 小麦比玉米矮、比莓果高，秆细而密：熟了秆转金、叶还绿着，头顶的大麦穗
 * 沉甸甸往一边低头，是麦田的辨识度。
 * 收获完被齐根割走，只剩贴地的麦茬、两铺倒下的麦秸与散落的干叶。
 * 四茬的差别全在植株上：播种是土堆与三片嫩芽，成长抽到结果态的六成高、还没抽穗。
 *
 * 明暗按三角形法线烘进顶点色；穗尖按高度吃风（`buildingGeometryOf` 的吃风区间），
 * 苗床柔度为 0，风再大也不动。全部只产出 `BufferGeometry`。
 */
import type { Color } from 'three/webgpu'
import { clamp01 } from '@src/game/core/math'
import { PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushPebble } from '@src/game/models/kit/primitives'
import {
  TAU,
  buildingGeometryOf,
  cross,
  normalize,
  type SwayRange,
  type Vec3,
} from '@src/game/models/kit/geometry'
import { quadSide } from '@src/game/models/kit/light'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import type { BuildingParts } from '@src/game/models/types'
import type { CropStage } from '@src/game/core/hex/specimens'
import { BED_TOP, SEED_Y, pushFieldBed } from '@src/game/models/fields/bed'
import { pushBlade, pushLeaf } from '@src/game/models/fields/leaf'
import { WHEATS, WHEAT, type WheatSpot } from '@src/game/models/fields/wheatStyle'

const C = PALETTE

/** 一茬的色系：青麦熟麦都披着绿叶；熟了只是秆转金、麦穗压秤 */
interface WheatTone {
  readonly stalk: Color
  readonly leaf: Color
  readonly leafAlt: Color
}

const GROWING_TONE: WheatTone = {
  stalk: C.wheatLeafDark,
  leaf: C.wheatLeaf,
  leafAlt: C.wheatLeafDark,
}

const RIPE_TONE: WheatTone = {
  stalk: C.wheatStalk,
  leaf: C.wheatLeaf,
  leafAlt: C.wheatLeafDark,
}

/** 一株的歪斜：种子决定往哪边倒一点，十六株不会像十六根柱子 */
function leanOf(seed: number): { readonly x: number; readonly z: number } {
  const angle = seed * 2.399
  return { x: Math.cos(angle) * 0.035, z: Math.sin(angle) * 0.035 }
}

/** 株高：同一个种子永远同高，一行里有高有低 */
function heightOf(seed: number, scale: number): number {
  return WHEAT.height * scale * (0.92 + ((seed * 7) % 5) * 0.035)
}

/** 秆在高度 t（0 床面 → 1 顶端）处的位置：跟着歪斜走 */
function stalkPoint(spot: WheatSpot, height: number, t: number): Vec3 {
  const lean = leanOf(spot.seed)
  return [spot.x + lean.x * t, BED_TOP + height * t, spot.z + lean.z * t]
}

/** 一丛里的两株：主株与一株分蘖，贴着主株朝种子定的方向岔开 */
function stemsOf(spot: WheatSpot): WheatSpot[] {
  const angle = spot.seed * 2.399 + 1.2
  return [
    spot,
    {
      x: spot.x + Math.cos(angle) * 0.07,
      z: spot.z + Math.sin(angle) * 0.07,
      seed: spot.seed + 0.5,
    },
  ]
}

/** 一株的茎：下面一截粗、上面一截细，顶端封口；交回顶端位置给麦穗用 */
function pushStalk(
  positions: number[],
  colors: number[],
  spot: WheatSpot,
  height: number,
  tone: WheatTone,
): Vec3 {
  const bottom: Vec3 = [spot.x, BED_TOP, spot.z]
  const mid = stalkPoint(spot, height, 0.55)
  const top = stalkPoint(spot, height, 1)
  pushBeam(positions, colors, bottom, mid, WHEAT.stem, tone.stalk, 5)
  pushBeam(positions, colors, mid, top, WHEAT.stem * 0.7, tone.stalk, 5, tone.stalk)
  return top
}

/** 叶子：细长的麦叶斜着摊出去，底下那片垂、顶上那片抬 */
function pushStalkLeaves(
  positions: number[],
  colors: number[],
  spot: WheatSpot,
  height: number,
  count: number,
  tone: WheatTone,
): void {
  for (let index = 0; index < count; index++) {
    const t = 0.28 + (index / Math.max(1, count - 1)) * 0.5
    const at = stalkPoint(spot, height, t)
    const angle = spot.seed * 1.9 + index * 2.6
    const grow = 0.85 + ((spot.seed * 5 + index * 3) % 4) * 0.05
    const tilt = -0.08 + (index / Math.max(1, count - 1)) * 0.12
    const base = index % 2 === 0 ? tone.leafAlt : tone.leaf
    pushBlade(
      positions,
      colors,
      at[0] + Math.cos(angle) * 0.01,
      at[1],
      at[2] + Math.sin(angle) * 0.01,
      angle,
      WHEAT.leafLength * grow,
      WHEAT.leafWidth,
      tilt,
      base,
    )
  }
}

/** 一穗麦：从秆顶沉甸甸地探出去 —— 大个头的纺锤形，顶上撒几根麦芒 */
function pushEar(positions: number[], colors: number[], at: Vec3, seed: number): void {
  const nodAngle = seed * 1.7 + 0.6
  const axis = normalize([
    Math.cos(nodAngle) * WHEAT.earNod,
    1,
    Math.sin(nodAngle) * WHEAT.earNod,
  ])
  const n1 = normalize(cross([0, 1, 0], axis))
  const n2 = cross(axis, n1)
  const sides = 6
  const rings = [
    { t: 0, r: 0.008 },
    { t: 0.15, r: 0.03 },
    { t: 0.8, r: 0.03 },
    { t: 1, r: 0.008 },
  ]
  const point = (ring: { readonly t: number; readonly r: number }, index: number): Vec3 => {
    const angle = (index / sides) * TAU
    const c = Math.cos(angle) * ring.r
    const s = Math.sin(angle) * ring.r
    return [
      at[0] + axis[0] * WHEAT.ear * ring.t + n1[0] * c + n2[0] * s,
      at[1] + axis[1] * WHEAT.ear * ring.t + n1[1] * c + n2[1] * s,
      at[2] + axis[2] * WHEAT.ear * ring.t + n1[2] * c + n2[2] * s,
    ]
  }
  const hintOf = (index: number): Vec3 => {
    const angle = ((index + 0.5) / sides) * TAU
    return [
      n1[0] * Math.cos(angle) + n2[0] * Math.sin(angle),
      n1[1] * Math.cos(angle) + n2[1] * Math.sin(angle),
      n1[2] * Math.cos(angle) + n2[2] * Math.sin(angle),
    ]
  }
  const bandColors = [C.wheatEarDark, C.wheatEar, C.wheatEarDark] as const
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
  // 麦芒：贴着穗往上刺出去，比穗身细得多
  for (let index = 0; index < WHEAT.awns; index++) {
    const angle = nodAngle + (index * TAU) / WHEAT.awns
    const radial: Vec3 = [
      n1[0] * Math.cos(angle) + n2[0] * Math.sin(angle),
      n1[1] * Math.cos(angle) + n2[1] * Math.sin(angle),
      n1[2] * Math.cos(angle) + n2[2] * Math.sin(angle),
    ]
    const from: Vec3 = [
      at[0] + axis[0] * WHEAT.ear * 0.8 + radial[0] * 0.02,
      at[1] + axis[1] * WHEAT.ear * 0.8 + radial[1] * 0.02,
      at[2] + axis[2] * WHEAT.ear * 0.8 + radial[2] * 0.02,
    ]
    const direction = normalize([
      axis[0] + radial[0] * 0.22,
      axis[1] + radial[1] * 0.22,
      axis[2] + radial[2] * 0.22,
    ])
    const to: Vec3 = [
      from[0] + direction[0] * WHEAT.awn,
      from[1] + direction[1] * WHEAT.awn,
      from[2] + direction[2] * WHEAT.awn,
    ]
    pushBeam(positions, colors, from, to, 0.0022, C.wheatEarDark, 3)
  }
}

/** 播种态的一株：一小堆土、三片嫩芽，旁边两粒没发芽的麦种 */
function pushSown(positions: number[], colors: number[], spot: WheatSpot): void {
  const { x, z, seed } = spot
  pushPebble(positions, colors, x, z, WHEAT.sown.mound, 0.022, C.dirt, SEED_Y)
  for (let index = 0; index < WHEAT.sown.leaves; index++) {
    const angle = seed * 1.3 + index * 2.1
    const grow = 0.85 + (index % 2) * 0.2
    pushLeaf(
      positions,
      colors,
      x + Math.cos(angle) * 0.012,
      SEED_Y + 0.014,
      z + Math.sin(angle) * 0.012,
      angle,
      WHEAT.sown.length * grow,
      WHEAT.sown.width,
      WHEAT.sown.rise * grow,
      index % 2 === 0 ? C.sprout : C.sproutDark,
    )
  }
  pushPebble(positions, colors, x + 0.05, z + 0.028, 0.01, 0.008, C.wheatEar, SEED_Y)
  pushPebble(positions, colors, x - 0.036, z + 0.05, 0.009, 0.007, C.wheatEarDark, SEED_Y)
}

/** 长成的一丛：主株与分蘖各出茎、叶、麦穗；成长态只抽到六成高、还没抽穗 */
function pushPlant(
  positions: number[],
  colors: number[],
  spot: WheatSpot,
  stage: CropStage,
): void {
  const growing = stage === 'growing'
  const tone = growing ? GROWING_TONE : RIPE_TONE
  for (const stem of stemsOf(spot)) {
    const height = heightOf(stem.seed, growing ? WHEAT.growing.scale : 1)
    const top = pushStalk(positions, colors, stem, height, tone)
    pushStalkLeaves(
      positions,
      colors,
      stem,
      height,
      growing ? WHEAT.growing.leaves : WHEAT.leaves,
      tone,
    )
    if (growing) continue
    pushEar(positions, colors, top, stem.seed)
  }
}

/** 收获完的一丛：齐根割走，每株只留一截带茬口的麦茬 */
function pushStump(positions: number[], colors: number[], spot: WheatSpot): void {
  for (const stem of stemsOf(spot)) {
    const height = WHEAT.harvested.stump * (0.85 + ((stem.seed * 3) % 4) * 0.09)
    const lean = leanOf(stem.seed)
    const top: Vec3 = [stem.x + lean.x * 0.4, BED_TOP + height, stem.z + lean.z * 0.4]
    pushBeam(positions, colors, [stem.x, BED_TOP, stem.z], top, 0.011, C.wheatStalk, 5, C.witherDark)
  }
}

/** 倒下的麦秸：顺着行躺在地上，干叶还挂在上面 */
function pushFallen(positions: number[], colors: number[], index: number): void {
  const layouts = [
    { from: [-0.5, -0.16], to: [0.46, -0.22], yaw: 0.22 },
    { from: [-0.42, 0.3], to: [0.5, 0.24], yaw: -0.18 },
  ] as const
  const layout = layouts[index % layouts.length]!
  const y = SEED_Y + 0.016
  const from: Vec3 = [layout.from[0], y, layout.from[1]]
  const to: Vec3 = [layout.to[0], y, layout.to[1]]
  pushBeam(positions, colors, from, to, 0.01, C.wheatStalk, 4, C.witherDark)
  for (let leaf = 0; leaf < 2; leaf++) {
    const t = 0.25 + leaf * 0.32
    const x = from[0] + (to[0] - from[0]) * t
    const z = from[2] + (to[2] - from[2]) * t
    pushLeaf(positions, colors, x, y, z, layout.yaw + leaf * 2.3, 0.17, 0.05, -0.01, C.wither)
  }
}

/** 苗床上的软阴影：一株一份；播种态株小，影子收小 */
function pushFieldShadow(positions: number[], stage: CropStage): void {
  const radius = stage === 'sown' ? 0.1 : stage === 'harvested' ? 0.13 : stage === 'growing' ? 0.15 : 0.17
  pushSoftShadow(
    positions,
    WHEATS.map((wheat) => ({ x: wheat.x, z: wheat.z, radius })),
  )
}

/** 建一格小麦田：四茬共用一份布局，只有植株随 `stage` 变 */
export function buildWheatFieldGeometry(stage: CropStage): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushFieldBed(bodyPositions, bodyColors)
  if (stage === 'sown') {
    for (const spot of WHEATS) pushSown(bodyPositions, bodyColors, spot)
  } else if (stage === 'harvested') {
    for (const spot of WHEATS) pushStump(bodyPositions, bodyColors, spot)
    for (let index = 0; index < WHEAT.harvested.fallen; index++) {
      pushFallen(bodyPositions, bodyColors, index)
    }
    for (let index = 0; index < WHEAT.harvested.leavesOnGround; index++) {
      const angle = 1.2 + index * 2.4
      pushLeaf(
        bodyPositions,
        bodyColors,
        Math.cos(angle) * 0.3,
        SEED_Y,
        Math.sin(angle) * 0.3,
        angle + 1.3,
        0.14,
        0.045,
        0.004,
        C.wither,
      )
    }
  } else {
    for (const spot of WHEATS) pushPlant(bodyPositions, bodyColors, spot, stage)
  }

  // 穗尖吃风：按离床面的高度给柔度，苗床（床面以下）纹丝不动
  const sway: SwayRange[] = [
    {
      start: 0,
      end: bodyPositions.length / 3,
      flex: (y: number) => clamp01((y - BED_TOP) / WHEAT.height),
    },
  ]

  const shadowPositions: number[] = []
  pushFieldShadow(shadowPositions, stage)

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, `wheat-field-${stage}`, sway),
    shadow: buildingGeometryOf(shadowPositions, [], `wheat-field-${stage}-shadow`),
  }
}
