/**
 * 玉米田（四茬）：一格六边形苗床，床上三行三列九株玉米 —— 播种 / 成长 / 结果 / 收获完共用这一份布局。
 *
 * 玉米比莓果高得多，一格的「高」就是它的辨识度：结果态 0.68 高（莓果丛 0.38，帐篷 0.8~0.9），
 * 收获完被齐根割倒，只剩贴地的茬子与两杆倒下的秸秆。
 * 四茬的差别全在植株上：播种是土堆与三片宽叶的嫩芽，成长抽到结果态的六成高、还不挂棒，
 * 结果多一根亮黄的玉米棒与顶端雄穗。
 *
 * 明暗按三角形法线烘进顶点色；叶尖按高度吃风（`buildingGeometryOf` 的吃风区间），
 * 苗床柔度为 0，风再大也不动。全部只产出 `BufferGeometry`。
 */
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
import { CORNS, CORN, type CornSpot } from '@src/game/models/fields/cornStyle'

const C = PALETTE

/** 一株的歪斜：种子决定往哪边倒一点，九株不会像九根柱子 */
function leanOf(seed: number): { readonly x: number; readonly z: number } {
  const angle = seed * 2.399
  return { x: Math.cos(angle) * 0.05, z: Math.sin(angle) * 0.05 }
}

/** 株高：同一个种子永远同高，一行里有高有低 */
function heightOf(seed: number, scale: number): number {
  return CORN.height * scale * (0.94 + ((seed * 7) % 5) * 0.02)
}

/** 茎在高度 t（0 床面 → 1 顶端）处的位置：跟着歪斜走 */
function stalkPoint(spot: CornSpot, height: number, t: number): Vec3 {
  const lean = leanOf(spot.seed)
  return [spot.x + lean.x * t, BED_TOP + height * t, spot.z + lean.z * t]
}

/** 一株的茎：下面一截粗、上面一截细，顶端封口；交回顶端位置给雄穗用 */
function pushStalk(positions: number[], colors: number[], spot: CornSpot, height: number): Vec3 {
  const bottom: Vec3 = [spot.x, BED_TOP, spot.z]
  const mid = stalkPoint(spot, height, 0.55)
  const top = stalkPoint(spot, height, 1)
  pushBeam(positions, colors, bottom, mid, CORN.stem, C.cornStalk, 5)
  pushBeam(positions, colors, mid, top, CORN.stem * 0.6, C.cornStalk, 5, C.cornStalk)
  return top
}

/** 叶子：从茎上斜着摊出去，越往上越平；底下两片垂得最狠 */
function pushStalkLeaves(
  positions: number[],
  colors: number[],
  spot: CornSpot,
  height: number,
  count: number,
): void {
  for (let index = 0; index < count; index++) {
    const t = 0.12 + (index / (count - 1)) * 0.78
    const at = stalkPoint(spot, height, t)
    const angle = spot.seed * 1.9 + index * 2.6
    // 底下的叶短、中段最长、顶上的叶收短：一株玉米的叶长是个纺锤形
    const bell = 1 - Math.abs(t - 0.5) * 1.3
    const span = 0.66 + Math.max(0, bell) * 0.44
    const grow = 0.82 + ((spot.seed * 5 + index * 3) % 4) * 0.05
    const tilt = index < 3 ? -0.1 : index < 8 ? -0.06 : index < 10 ? 0.01 : 0.05
    pushBlade(
      positions,
      colors,
      at[0] + Math.cos(angle) * 0.012,
      at[1],
      at[2] + Math.sin(angle) * 0.012,
      angle,
      CORN.leafLength * span * grow,
      CORN.leafWidth,
      tilt,
      index % 3 === 0 ? C.cornLeafDark : C.cornLeaf,
    )
  }
}

/** 一根玉米棒：轴斜朝外上，三圈收成棒形 —— 根上裹一圈叶鞘，棒身亮黄、尖上收细 */
function pushCob(positions: number[], colors: number[], at: Vec3, yaw: number): void {
  const axis = normalize([Math.cos(yaw) * 0.85, 0.75, Math.sin(yaw) * 0.85])
  const n1 = normalize(cross([0, 1, 0], axis))
  const n2 = cross(axis, n1)
  const sides = 6
  const rings = [
    { t: 0, r: 0.02 },
    { t: 0.22, r: 0.045 },
    { t: 0.8, r: 0.042 },
    { t: 1, r: 0.015 },
  ]
  const point = (ring: { readonly t: number; readonly r: number }, index: number): Vec3 => {
    const angle = (index / sides) * TAU
    const c = Math.cos(angle) * ring.r
    const s = Math.sin(angle) * ring.r
    return [
      at[0] + axis[0] * CORN.cobLength * ring.t + n1[0] * c + n2[0] * s,
      at[1] + axis[1] * CORN.cobLength * ring.t + n1[1] * c + n2[1] * s,
      at[2] + axis[2] * CORN.cobLength * ring.t + n1[2] * c + n2[2] * s,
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
  // 叶鞘：两片短叶护在棒根上，玉米棒才像从茎上长出来的
  for (let index = 0; index < 2; index++) {
    const huskYaw = yaw + (index === 0 ? -0.4 : 0.4)
    pushLeaf(
      positions,
      colors,
      at[0] - Math.cos(yaw) * 0.02,
      at[1] - 0.01,
      at[2] - Math.sin(yaw) * 0.02,
      huskYaw,
      0.09,
      0.055,
      0.03,
      C.cornStalk,
    )
  }
  const bandColors = [C.cornStalk, C.cornCob, C.cornCobDark] as const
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
}

/** 顶端雄穗：三四根细枝朝上分开，顶着一撮赭黄 */
function pushTassel(positions: number[], colors: number[], top: Vec3, seed: number): void {
  for (let index = 0; index < 3; index++) {
    const angle = seed * 2.1 + (index * TAU) / 3
    const tip: Vec3 = [
      top[0] + Math.cos(angle) * 0.035,
      top[1] + CORN.tassel * (0.72 + (index % 2) * 0.28),
      top[2] + Math.sin(angle) * 0.035,
    ]
    pushBeam(positions, colors, top, tip, 0.0045, C.cornCobDark, 3)
  }
  pushBeam(positions, colors, top, [top[0], top[1] + CORN.tassel, top[2]], 0.005, C.cornCobDark, 3)
}

/** 播种态的一株：一小堆土、三片宽叶的嫩芽，旁边两粒没发芽的玉米种 */
function pushSown(positions: number[], colors: number[], spot: CornSpot): void {
  const { x, z, seed } = spot
  pushPebble(positions, colors, x, z, CORN.sown.mound, 0.024, C.dirt, SEED_Y)
  for (let index = 0; index < CORN.sown.leaves; index++) {
    const angle = seed * 1.3 + index * 2.1
    const grow = 0.85 + (index % 2) * 0.2
    pushLeaf(
      positions,
      colors,
      x + Math.cos(angle) * 0.014,
      SEED_Y + 0.016,
      z + Math.sin(angle) * 0.014,
      angle,
      CORN.sown.length * grow,
      CORN.sown.width,
      CORN.sown.rise * grow,
      index % 2 === 0 ? C.cornLeaf : C.cornLeafDark,
    )
  }
  pushPebble(positions, colors, x + 0.055, z + 0.03, 0.011, 0.009, C.cornCob, SEED_Y)
  pushPebble(positions, colors, x - 0.04, z + 0.055, 0.01, 0.008, C.cornCobDark, SEED_Y)
}

/** 长成的植株：茎、叶、玉米棒与雄穗；成长态只抽到六成高、不挂棒 */
function pushPlant(
  positions: number[],
  colors: number[],
  spot: CornSpot,
  stage: CropStage,
): void {
  const growing = stage === 'growing'
  const height = heightOf(spot.seed, growing ? CORN.growing.scale : 1)
  const top = pushStalk(positions, colors, spot, height)
  pushStalkLeaves(positions, colors, spot, height, growing ? CORN.growing.leaves : CORN.leaves)
  if (growing) return
  const cobAngle = spot.seed * 1.7 + 0.8
  const cobAt = stalkPoint(spot, height, CORN.cobAt + ((spot.seed * 5) % 3) * 0.05)
  pushCob(positions, colors, cobAt, cobAngle)
  if (spot.seed % 3 === 1) {
    const second = stalkPoint(spot, height, CORN.cobAt - 0.12)
    pushCob(positions, colors, second, cobAngle + 2.2)
  }
  pushTassel(positions, colors, top, spot.seed)
}

/** 收获完的一株：齐根割下，只留一截带茬口的秸秆 */
function pushStump(positions: number[], colors: number[], spot: CornSpot): void {
  const height = CORN.harvested.stump * (0.85 + ((spot.seed * 3) % 4) * 0.09)
  const lean = leanOf(spot.seed)
  const top: Vec3 = [spot.x + lean.x * 0.4, BED_TOP + height, spot.z + lean.z * 0.4]
  pushBeam(positions, colors, [spot.x, BED_TOP, spot.z], top, 0.021, C.wither, 5, C.witherDark)
}

/** 倒下的秸秆：顺着行躺在地上，干叶还挂在上面 */
function pushFallen(positions: number[], colors: number[], index: number): void {
  const layouts = [
    { from: [-0.5, -0.16], to: [0.46, -0.22], yaw: 0.22 },
    { from: [-0.42, 0.3], to: [0.5, 0.24], yaw: -0.18 },
  ] as const
  const layout = layouts[index % layouts.length]!
  const y = SEED_Y + 0.016
  const from: Vec3 = [layout.from[0], y, layout.from[1]]
  const to: Vec3 = [layout.to[0], y, layout.to[1]]
  pushBeam(positions, colors, from, to, 0.016, C.witherDark, 4, C.wither)
  for (let leaf = 0; leaf < 3; leaf++) {
    const t = 0.2 + leaf * 0.28
    const x = from[0] + (to[0] - from[0]) * t
    const z = from[2] + (to[2] - from[2]) * t
    pushLeaf(positions, colors, x, y, z, layout.yaw + leaf * 2.3, 0.2, 0.06, -0.01, C.wither)
  }
}

/** 苗床上的软阴影：一株一份；播种态株小，影子收小 */
function pushFieldShadow(positions: number[], stage: CropStage): void {
  const radius = stage === 'sown' ? 0.13 : stage === 'harvested' ? 0.15 : stage === 'growing' ? 0.2 : 0.24
  pushSoftShadow(
    positions,
    CORNS.map((corn) => ({ x: corn.x, z: corn.z, radius })),
  )
}

/** 建一格玉米田：四茬共用一份布局，只有植株随 `stage` 变 */
export function buildCornFieldGeometry(stage: CropStage): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushFieldBed(bodyPositions, bodyColors)
  if (stage === 'sown') {
    for (const spot of CORNS) pushSown(bodyPositions, bodyColors, spot)
  } else if (stage === 'harvested') {
    for (const spot of CORNS) pushStump(bodyPositions, bodyColors, spot)
    for (let index = 0; index < CORN.harvested.fallen; index++) {
      pushFallen(bodyPositions, bodyColors, index)
    }
    for (let index = 0; index < CORN.harvested.leavesOnGround; index++) {
      const angle = 1.2 + index * 2.4
      pushLeaf(
        bodyPositions,
        bodyColors,
        Math.cos(angle) * 0.34,
        SEED_Y,
        Math.sin(angle) * 0.34,
        angle + 1.3,
        0.17,
        0.055,
        0.004,
        C.wither,
      )
    }
  } else {
    for (const spot of CORNS) pushPlant(bodyPositions, bodyColors, spot, stage)
  }

  // 叶尖吃风：按离床面的高度给柔度，苗床（床面以下）纹丝不动
  const sway: SwayRange[] = [
    {
      start: 0,
      end: bodyPositions.length / 3,
      flex: (y: number) => clamp01((y - BED_TOP) / CORN.height),
    },
  ]

  const shadowPositions: number[] = []
  pushFieldShadow(shadowPositions, stage)

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, `corn-field-${stage}`, sway),
    shadow: buildingGeometryOf(shadowPositions, [], `corn-field-${stage}-shadow`),
  }
}
