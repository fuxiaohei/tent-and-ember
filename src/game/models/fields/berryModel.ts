/**
 * 莓果田（四茬）：一格六边形苗床，床上按六边形排开七丛莓 —— 播种 / 成长 / 结果 / 收获完共用这一份布局。
 *
 * 只画田地自己的东西：苗床、七丛莓与它们的影子。没有栏、没有树、不堆垄 ——
 * 田地是一格作物，不是院子；作物不求多，几丛看得清叶、果就够。
 * 四茬的差别全在植株上：播种是土堆与两片芽、成长是枝叶、结果多几串红果、
 * 收获完叶尖垂下来、褪成枯黄，床上落下两片老叶。
 *
 * 明暗按三角形法线烘进顶点色；叶尖按高度吃风（`buildingGeometryOf` 的吃风区间），
 * 苗床柔度为 0，风再大也不动。全部只产出 `BufferGeometry`。
 */
import type { Color } from 'three/webgpu'
import { BASE_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushPebble } from '@src/game/models/kit/primitives'
import { tri } from '@src/game/models/kit/light'
import { TAU, buildingGeometryOf, type SwayRange, type Vec3 } from '@src/game/models/kit/geometry'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import type { BuildingParts } from '@src/game/models/types'
import type { CropStage } from '@src/game/core/hex/specimens'
import {
  BED,
  BED_CORNERS,
  BUSHES,
  BUSH,
  bedInsetCorners,
  type BushSpot,
} from '@src/game/models/fields/berryStyle'

const C = PALETTE

/** 床面高度：植株都从这上面长出来 */
const BED_TOP = BASE_Y + BED.lip
/** 播种那一层的厚度：种坑与土堆压在这上面 */
const SEED_Y = BED_TOP + 0.002

/** 六边形顶面：从格心扇出六个三角形 */
function pushHexTop(
  positions: number[],
  colors: number[],
  corners: readonly { readonly x: number; readonly z: number }[],
  y: number,
  base: Color,
): void {
  for (let index = 0; index < corners.length; index++) {
    const a = corners[index]!
    const b = corners[(index + 1) % corners.length]!
    tri(positions, colors, [0, y, 0], [a.x, y, a.z], [b.x, y, b.z], base, 1, [0, 1, 0])
  }
}

/** 床边：一条斜边两个三角形，六条边一共十二个 */
function pushBedSides(
  positions: number[],
  colors: number[],
  a: { readonly x: number; readonly z: number },
  b: { readonly x: number; readonly z: number },
): void {
  const hint: Vec3 = [(a.x + b.x) / 2, 0, (a.z + b.z) / 2]
  tri(positions, colors, [a.x, BASE_Y, a.z], [b.x, BASE_Y, b.z], [b.x, BED_TOP, b.z], C.soilDark, 0.9, hint)
  tri(positions, colors, [a.x, BASE_Y, a.z], [b.x, BED_TOP, b.z], [a.x, BED_TOP, a.z], C.soilDark, 1, hint)
}

/** 苗床：外面一圈压深一档的床边，往里是翻过的土；床边带一圈薄薄的脸 */
function pushBed(positions: number[], colors: number[]): void {
  pushHexTop(positions, colors, BED_CORNERS, BED_TOP, C.soilDark)
  for (let index = 0; index < BED_CORNERS.length; index++) {
    pushBedSides(positions, colors, BED_CORNERS[index]!, BED_CORNERS[(index + 1) % BED_CORNERS.length]!)
  }
  pushHexTop(positions, colors, bedInsetCorners(BED.edge), BED_TOP + 0.002, C.dirt)
}

/**
 * 一枚叶子：叶柄在 (x, y, z)，朝 yaw 伸出去，叶尖抬 `tilt` 高（负数就是垂下去）。
 *
 * 叶面是顺着叶脉的三段：每段左右各一片三角，叶缘比叶脉低一点（`fold`），
 * 于是叶子中间起一道脊、两半各自吃光 —— 这段折线就是「像片叶子」的全部秘诀。
 * 宽度曲线两头收、中间最宽，叶尖斜着收成一点。
 */
function pushLeaf(
  positions: number[],
  colors: number[],
  x: number,
  y: number,
  z: number,
  yaw: number,
  length: number,
  width: number,
  tilt: number,
  base: Color,
): void {
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  const along = [0, 0.3, 0.62, 1]
  const span = [0, 0.62, 1, 0]
  const mid: Vec3[] = []
  const left: Vec3[] = []
  const right: Vec3[] = []
  for (let index = 0; index < along.length; index++) {
    const t = along[index]!
    const half = (span[index]! * width) / 2
    const lift = tilt * t * t
    const fold = 0.014 * span[index]!
    mid.push([x + cos * length * t, y + lift, z + sin * length * t])
    left.push([
      x + cos * length * t - sin * half,
      y + lift - fold,
      z + sin * length * t + cos * half,
    ])
    right.push([
      x + cos * length * t + sin * half,
      y + lift - fold,
      z + sin * length * t - cos * half,
    ])
  }
  const hint: Vec3 = [0, 1, 0]
  for (let index = 0; index < along.length - 1; index++) {
    const next = index + 1
    tri(positions, colors, mid[index]!, left[index]!, left[next]!, base, 1, hint)
    tri(positions, colors, mid[index]!, left[next]!, mid[next]!, base, 1.04, hint)
    tri(positions, colors, mid[index]!, mid[next]!, right[next]!, base, 1.04, hint)
    tri(positions, colors, mid[index]!, right[next]!, right[index]!, base, 1, hint)
  }
}

/** 播种态的一丛：一小堆土、两片刚破土的芽，旁边还有两粒没发芽的种子 */
function pushSown(positions: number[], colors: number[], spot: BushSpot): void {
  const { x, z, seed } = spot
  pushPebble(positions, colors, x, z, BUSH.sown.mound, 0.022, C.dirt, SEED_Y)
  for (let index = 0; index < BUSH.sown.leaves; index++) {
    const angle = seed + index * 1.7
    const scale = 0.82 + (index % 3) * 0.12
    pushLeaf(
      positions,
      colors,
      x + Math.cos(angle) * 0.012,
      SEED_Y + 0.016 + (index % 2) * 0.012,
      z + Math.sin(angle) * 0.012,
      angle,
      BUSH.sown.length * scale,
      BUSH.sown.width * scale,
      BUSH.sown.rise * scale,
      index % 2 === 0 ? C.sprout : C.sproutDark,
    )
  }
  pushPebble(positions, colors, x + 0.05, z + 0.03, 0.009, 0.006, C.soilDark, SEED_Y)
  pushPebble(positions, colors, x - 0.03, z + 0.055, 0.008, 0.005, C.soilDark, SEED_Y)
}

/** 长成的植株：茎、株心、叶子，结果态再多三串红果；收获完是同一套但垂着头、褪了色 */
function pushPlant(positions: number[], colors: number[], spot: BushSpot, stage: CropStage): void {
  const { x, z, seed } = spot
  const wilted = stage === 'harvested'
  const scale = wilted ? BUSH.wilted.scale : stage === 'growing' ? BUSH.growing.scale : 1
  const height = BUSH.height * scale
  const leaves = wilted ? BUSH.wilted.leaves : BUSH.leaves

  // 茎：从株心斜着往上抽；收获完枯成褐色、往一边塌一点
  const stemColor = wilted ? C.witherDark : C.cropDark
  for (let index = 0; index < BUSH.stems; index++) {
    const angle = seed * 0.9 + (index / BUSH.stems) * TAU
    const lean = wilted ? 0.075 : 0.05
    const mid: Vec3 = [
      x + Math.cos(angle) * lean * 0.5,
      BED_TOP + height * 0.3,
      z + Math.sin(angle) * lean * 0.5,
    ]
    // 茎只抽到叶丛里：露在外面的枝条像天线，不是莓
    const top: Vec3 = [
      x + Math.cos(angle) * lean,
      BED_TOP + height * 0.36,
      z + Math.sin(angle) * lean,
    ]
    pushBeam(positions, colors, [x, BED_TOP, z], mid, 0.006, stemColor, 4)
    pushBeam(positions, colors, mid, top, 0.005, stemColor, 4)
  }

  // 株心：上下两团叶把薄叶撑出体积 —— 跟叶子同色，别读成石头；收获完偏黄一点
  const coreColor = wilted ? C.cropFading : C.crop
  for (const core of BUSH.cores) {
    pushPebble(positions, colors, x, z, core.radius, core.height, coreColor, BED_TOP + core.rise)
  }

  // 叶：分三层，越往上越竖；收获完叶尖垂下去，一半枯黄、一半还绿着
  for (let index = 0; index < leaves; index++) {
    const fading = wilted && index % 2 === 0
    const leafBase = fading ? C.wither : C.crop
    const leafShade = fading ? C.witherDark : C.cropDark
    const tier = index % 3
    const angle = seed * 1.3 + index * 2.399
    const level = 0.03 + tier * height * 0.25
    const grow = 0.8 + ((index * 7 + seed) % 5) * 0.07
    const reach = tier === 0 ? 0.065 : tier === 1 ? 0.05 : 0.036
    pushLeaf(
      positions,
      colors,
      x + Math.cos(angle) * reach,
      BED_TOP + level,
      z + Math.sin(angle) * reach,
      angle,
      BUSH.leafLength * grow,
      BUSH.leafWidth * grow,
      wilted ? -BUSH.wilted.droop - tier * 0.03 : -0.022 + tier * 0.042,
      index % 3 === 0 ? leafShade : leafBase,
    )
  }

  if (stage === 'ripe') {
    // 四串果：每串两颗挨着挂，压在叶层外沿 —— 果比叶亮，一颗一颗数得出来
    const clusters = BUSH.berries / 2
    for (let cluster = 0; cluster < clusters; cluster++) {
      const angle = seed * 2.1 + (cluster / clusters) * TAU
      const distance = 0.07 + ((cluster * 3 + seed) % 3) * 0.014
      const lift = 0.11 + ((cluster * 5 + seed) % 4) * 0.032
      for (let berry = 0; berry < 2; berry++) {
        pushPebble(
          positions,
          colors,
          x + Math.cos(angle) * (distance + berry * 0.03),
          z + Math.sin(angle) * (distance + berry * 0.03),
          0.034 - berry * 0.004,
          0.032 - berry * 0.004,
          berry === 0 ? C.fruit : C.fruitDark,
          BED_TOP + lift - berry * 0.03,
        )
      }
    }
    return
  }

  if (!wilted) return

  // 掉在床上的两片老叶
  for (let index = 0; index < BUSH.wilted.leavesOnGround; index++) {
    const angle = seed * 1.7 + index * 2.4
    pushLeaf(
      positions,
      colors,
      x + Math.cos(angle) * 0.13,
      SEED_Y,
      z + Math.sin(angle) * 0.13,
      angle + 1.1,
      BUSH.leafLength * 0.62,
      BUSH.leafWidth * 0.62,
      0.004,
      C.witherDark,
    )
  }
}

/** 苗床的软阴影：一丛一份；播种态只有小土堆，影子收小 */
function pushFieldShadow(positions: number[], stage: CropStage): void {
  const radius = stage === 'sown' ? 0.16 : 0.34
  pushSoftShadow(
    positions,
    BUSHES.map((bush) => ({ x: bush.x, z: bush.z, radius })),
  )
}

/** 建一格莓果田：四茬共用一份布局，只有植株随 `stage` 变 */
export function buildBerryFieldGeometry(stage: CropStage): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushBed(bodyPositions, bodyColors)
  for (const bush of BUSHES) {
    if (stage === 'sown') pushSown(bodyPositions, bodyColors, bush)
    else pushPlant(bodyPositions, bodyColors, bush, stage)
  }

  // 叶尖吃风：按离床面的高度给柔度，苗床（床面以下）纹丝不动
  const sway: SwayRange[] = [
    {
      start: 0,
      end: bodyPositions.length / 3,
      flex: (y: number) => Math.min(1, Math.max(0, (y - BED_TOP) / BUSH.height)),
    },
  ]

  const shadowPositions: number[] = []
  pushFieldShadow(shadowPositions, stage)

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, `berry-field-${stage}`, sway),
    shadow: buildingGeometryOf(shadowPositions, [], `berry-field-${stage}-shadow`),
  }
}
