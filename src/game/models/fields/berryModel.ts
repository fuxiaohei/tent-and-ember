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
import { clamp01 } from '@src/game/core/math'
import { PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushPebble } from '@src/game/models/kit/primitives'
import { TAU, buildingGeometryOf, type SwayRange, type Vec3 } from '@src/game/models/kit/geometry'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import type { BuildingParts } from '@src/game/models/types'
import type { CropStage } from '@src/game/core/hex/specimens'
import { BED_TOP, SEED_Y, pushFieldBed } from '@src/game/models/fields/bed'
import { pushLeaf } from '@src/game/models/fields/leaf'
import { BUSHES, BUSH, type BushSpot } from '@src/game/models/fields/berryStyle'

const C = PALETTE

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

  // 株心：上下两团叶把薄叶撑出体积 —— 跟叶子同色，别读成石头；收获完一起枯黄
  const coreColor = wilted ? C.witherDark : C.crop
  for (const core of BUSH.cores) {
    pushPebble(positions, colors, x, z, core.radius, core.height, coreColor, BED_TOP + core.rise)
  }

  // 叶：分三层，越往上越竖；收获完叶尖垂下去，大半枯黄、留两片还绿着
  for (let index = 0; index < leaves; index++) {
    const fading = wilted && index < BUSH.wilted.brown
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
      // 果柄：从株心伸出来搭到第一颗果上，只露出叶丛外面那一截，果才像挂着的
      pushBeam(
        positions,
        colors,
        [x + Math.cos(angle) * distance * 0.45, BED_TOP + lift + 0.048, z + Math.sin(angle) * distance * 0.45],
        [x + Math.cos(angle) * distance, BED_TOP + lift + 0.008, z + Math.sin(angle) * distance],
        0.005,
        C.cropDark,
        4,
      )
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
  pushFieldBed(bodyPositions, bodyColors)
  for (const bush of BUSHES) {
    if (stage === 'sown') pushSown(bodyPositions, bodyColors, bush)
    else pushPlant(bodyPositions, bodyColors, bush, stage)
  }

  // 叶尖吃风：按离床面的高度给柔度，苗床（床面以下）纹丝不动
  const sway: SwayRange[] = [
    {
      start: 0,
      end: bodyPositions.length / 3,
      flex: (y: number) => clamp01((y - BED_TOP) / BUSH.height),
    },
  ]

  const shadowPositions: number[] = []
  pushFieldShadow(shadowPositions, stage)

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, `berry-field-${stage}`, sway),
    shadow: buildingGeometryOf(shadowPositions, [], `berry-field-${stage}-shadow`),
  }
}
