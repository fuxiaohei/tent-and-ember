/**
 * 大帐：三格紧贴成一团的一座大院 —— 主格是升级的大锥帐（门廊、双面幡、图腾柱、
 * 门前景塘），东邻火塘院（大篝火、坐木、鼓、晒肉架），东南邻帐院（一顶中帐、
 * 两顶小圆帐围出院心，晾衣绳、长凳、水桶、院心石塘过日子）。围栏是贴着三格团外沿的
 * 折线，在角上接成一条线（画法在 `kit/fence.ts`）。
 *
 * 比例按一格地（`HEX_SIZE = 1`）算：主帐 0.42 / 1.0，门廊顶 0.52、图腾柱 0.75、
 * 旗杆 1.32（细杆可以高过帐篷）；帐院的中帐 0.28 / 0.64、小圆帐 0.21 / 0.5，
 * 篝火圈 0.3 —— 主帐之外的家当都比它矮一大截，谁主谁辅一眼分得出。
 *
 * 三角形都花在主体上 —— 四顶帐篷、门廊、折线木栏、大篝火（围石 + 柴垛）、
 * 坐木、鼓、晒肉架、晾衣绳、长凳、水桶、院心石塘、踏石路、旗、图腾柱。树不在这里：它们是树，
 * 走 `treeModel.ts` 那一套，由场景自己挂（落位在 `greatCampStyle.ts`）。
 *
 * 与树 / 石头同一套做法：明暗按三角形法线做一次假光照烘进顶点色，不依赖灯光。
 * 整座大帐拆成六份几何 —— 本体、阴影、旗面、火焰、地面光池、门洞暖光（四顶帐篷都算）。
 * 火焰只有一簇（火塘院大篝火，放大 2.2 倍）：`flameBase` 单簇单根，摇曳绕它算，
 * 两口火共用一份几何会把摆动的枢轴带歪。门前景塘是码好柴的未点火塘。
 * 晾衣绳的布条也吃风（柔度按垂点离绳的高度给）。全部只产出 `BufferGeometry`，
 * 不含材质与场景。
 */
import { clamp01 } from '@src/game/core/math'
import type { FinishedBuilding } from '@src/game/models/types'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBarrel,
  pushBeam,
  pushDisc,
  pushLog,
  pushPebble,
  pushRingBand,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { pushFenceLine } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import {
  buildingGeometryOf,
  localFrame,
  TAU,
  wobble,
  type SwayRange,
} from '@src/game/models/kit/geometry'
import { pushFireRing, pushFireplaceUnlit } from '@src/game/models/buildings/campModel'
import { CAMP_TENT } from '@src/game/models/buildings/campStyle'
import {
  BACK_FENCE,
  BENCH,
  BONFIRE,
  BUCKET,
  CLOTHESLINE,
  DRUM,
  FIRE_BUCKET,
  FLAGPOLE,
  HEARTH,
  HEARTH_LOGS,
  HOOP_T,
  PENNANTS,
  PORCH,
  RACK,
  SAPLINGS,
  SOUTH_FENCE,
  STONES,
  STONE_FENCE,
  STONE_TONE,
  STUB_EAST_FENCE,
  STUB_WEST_FENCE,
  STUMPS,
  TENT,
  TOTEM,
  WING_TREES,
  WOOD_PILE,
  YARD_HEARTH,
  YARD_MINIS,
  YARD_TENT,
  YARD_TREES,
} from '@src/game/models/buildings/greatCampStyle'
import { buildFlagGeometry, pushFlagpoleBase, pushFlagpoleCap } from '@src/game/models/parts/flagModel'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import { tentRadius } from '@src/game/models/parts/tentRecipe'
import { pushTotem } from '@src/game/models/parts/totemModel'

const C = PALETTE

/** 门廊的撑杆：两根石柱，柱头戳出布面一点点（帐篷的杆都压在布上） */
export function pushPorchPosts(positions: number[], colors: number[]): void {
  for (const side of [-1, 1]) {
    const x = PORCH.x + side * PORCH.postX
    pushBeam(
      positions,
      colors,
      [x, BASE_Y * 0.6, PORCH.z],
      [x, BASE_Y + PORCH.height, PORCH.z],
      0.034,
      STONE_TONE.dark,
      6,
      STONE_TONE.top,
    )
  }
}

/** 门廊的拉绳与地钉：从杆顶斜牵到地钉，绳绷直才像布棚 */
export function pushPorchRigging(positions: number[], colors: number[]): void {
  for (const side of [-1, 1]) {
    const x = PORCH.x + side * PORCH.postX
    const stakeX = PORCH.x + side * 0.46
    const stakeZ = 0.5
    pushBeam(
      positions,
      colors,
      [x, BASE_Y + PORCH.height, PORCH.z],
      [stakeX, BASE_Y + 0.04, stakeZ],
      0.007,
      C.rope,
      5,
    )
    pushBeam(
      positions,
      colors,
      [stakeX, BASE_Y + 0.09, stakeZ - 0.03],
      [stakeX, BASE_Y * 0.4, stakeZ + 0.02],
      0.016,
      C.wood,
      5,
    )
  }
}

/** 门廊的天幕与檐口幔边：沿一条下垂的弧铺四片，红腰带竖纹对着主帐 */
export function pushPorchCanopy(positions: number[], colors: number[]): void {
  const span = PORCH.frontZ - PORCH.backZ
  const drop = PORCH.backY - PORCH.frontY
  for (let index = 0; index < 4; index++) {
    const t = (index + 0.5) / 4
    const z = PORCH.backZ + span * t
    const y = PORCH.backY - drop * t - PORCH.sag * Math.sin(Math.PI * t)
    const slope = (-drop - PORCH.sag * Math.PI * Math.cos(Math.PI * t)) / span
    const pitch = Math.atan(-slope)
    pushSlab(
      positions,
      colors,
      [PORCH.x, BASE_Y + y, z],
      [0.6, 0.016, (span / 4) * 1.14],
      0,
      CAMP_TENT.canvasShade,
      pitch,
    )
    pushSlab(
      positions,
      colors,
      [PORCH.x, BASE_Y + y + 0.012, z],
      [0.14, 0.008, (span / 4) * 1.14],
      0,
      CAMP_TENT.band,
      pitch,
    )
  }
  // 檐口的幔边：帐篷的红腰带接着垂到棚沿下
  pushSlab(
    positions,
    colors,
    [PORCH.x, BASE_Y + PORCH.frontY - 0.045, PORCH.frontZ + 0.012],
    [0.6, 0.08, 0.014],
    0,
    CAMP_TENT.band,
    1.3,
  )
}

/** 门廊：两根撑杆撑一块带垂感的帆布天幕，檐口垂红腰带幔边，两根拉绳牵到地钉 */
export function pushPorch(positions: number[], colors: number[]): void {
  pushPorchPosts(positions, colors)
  pushPorchRigging(positions, colors)
  pushPorchCanopy(positions, colors)
}

/** 柴垛：劈好的柴两根一叠，平码在塘边（火塘边、篝火边各一处） */
export function pushLogPile(
  positions: number[],
  colors: number[],
  x: number,
  z: number,
  yaw: number,
): void {
  const at = localFrame(x, z, yaw)
  for (const [index, offset] of [-0.03, 0.03].entries()) {
    const lift = index === 1 ? 0.042 : 0
    const [fromX, fromZ] = at(-0.15, offset)
    const [toX, toZ] = at(0.15, offset)
    pushLog(
      positions,
      colors,
      [fromX, BASE_Y + 0.026 + lift, fromZ],
      [toX, BASE_Y + 0.026 + lift, toZ],
      0.024,
      7,
      index === 0 ? C.bark : C.wood,
      true,
    )
  }
}

/** 大篝火的泥地床 */
export function pushBonfireBed(positions: number[], colors: number[]): void {
  pushDisc(positions, colors, BONFIRE.x, BONFIRE.z, 0.36, 14, PATCH_Y, C.dirt, 1, 3)
}

/** 大篝火的灰床：点火那一下随火焰一起铺开 */
export function pushBonfireAsh(positions: number[], colors: number[]): void {
  pushDisc(positions, colors, BONFIRE.x, BONFIRE.z, 0.25, 12, PATCH_Y + 0.001, C.ash, 1, 5)
}

/** 大篝火的一块围石：`index` 定它在圈上的位置、大小与深浅 —— 施工动画一块块搬时用 */
export function pushBonfireStone(positions: number[], colors: number[], index: number): void {
  const angle = (index / 10) * TAU + 0.2
  const size = 0.048 + wobble(index, 23) * 0.018
  const x = BONFIRE.x + Math.cos(angle) * 0.3
  const z = BONFIRE.z + Math.sin(angle) * 0.3
  pushPebble(
    positions,
    colors,
    x,
    z,
    size,
    size * 0.85,
    index % 2 === 0 ? C.stone : C.stoneDark,
    PATCH_Y + 0.002,
  )
}

/** 大篝火的柴垛：七根柴架成一圈，粗头朝外、细头在顶上聚拢 */
export function pushBonfireLogs(positions: number[], colors: number[]): void {
  for (let index = 0; index < 7; index++) {
    const angle = (index / 7) * TAU + 0.5
    const fromX = BONFIRE.x + Math.cos(angle) * 0.27
    const fromZ = BONFIRE.z + Math.sin(angle) * 0.27
    pushLog(
      positions,
      colors,
      [fromX, BASE_Y + 0.03, fromZ],
      [BONFIRE.x + Math.cos(angle) * 0.05, BASE_Y + 0.36, BONFIRE.z + Math.sin(angle) * 0.05],
      0.032,
      7,
      index % 2 === 0 ? C.bark : C.wood,
      false,
    )
  }
}

/**
 * 大篝火：一圈大围石 + 七根架成垛的柴 + 灰床 —— 火焰是单独一簇几何
 * （放大 2.2 倍、`flameAt` 落塘心），这里只画不会动的部分。
 */
export function pushBonfire(positions: number[], colors: number[]): void {
  pushBonfireBed(positions, colors)
  pushBonfireAsh(positions, colors)
  for (let index = 0; index < 10; index++) pushBonfireStone(positions, colors, index)
  pushBonfireLogs(positions, colors)
}

/** 坐木：一截立着的短圆木墩，端面是劈开的木色 */
export function pushStump(
  positions: number[],
  colors: number[],
  spot: { readonly x: number; readonly z: number },
): void {
  pushLog(
    positions,
    colors,
    [spot.x, BASE_Y + 0.006, spot.z],
    [spot.x, BASE_Y + 0.15, spot.z],
    0.072,
    8,
    C.bark,
    true,
  )
}

/** 鼓：立在火塘院的一只木桶当鼓身，两根鼓槌斜倚桶帮 */
export function pushDrum(positions: number[], colors: number[]): void {
  pushBarrel(positions, colors, { x: DRUM.x, z: DRUM.z, radius: 0.115, height: 0.23, top: 'none' })
  const at = localFrame(DRUM.x, DRUM.z, DRUM.yaw)
  for (const side of [-1, 1]) {
    const [fromX, fromZ] = at(side * 0.2, 0.16)
    const [toX, toZ] = at(side * 0.12, -0.11)
    pushBeam(
      positions,
      colors,
      [fromX, BASE_Y + 0.008, fromZ],
      [toX, BASE_Y + 0.22, toZ],
      0.012,
      C.endGrain,
      5,
    )
  }
}

/** 晒肉架：两柱一横杆，杆下挂三条肉 */
export function pushRack(positions: number[], colors: number[]): void {
  const at = localFrame(RACK.x, RACK.z, RACK.yaw)
  for (const side of [-1, 1]) {
    const [x, z] = at(side * 0.34, 0)
    pushBeam(positions, colors, [x, BASE_Y * 0.6, z], [x, BASE_Y + 0.52, z], 0.026, C.wood, 6, C.endGrain)
  }
  const [fromX, fromZ] = at(-0.38, 0)
  const [toX, toZ] = at(0.38, 0)
  pushBeam(positions, colors, [fromX, BASE_Y + 0.52, fromZ], [toX, BASE_Y + 0.52, toZ], 0.022, C.wood, 6)
  for (const offset of [-0.2, 0, 0.2]) {
    const [x, z] = at(offset, 0)
    pushSlab(positions, colors, [x, BASE_Y + 0.42, z], [0.04, 0.17, 0.014], RACK.yaw, C.bark)
  }
}

/** 晾衣绳的桩与绳：两根木桩拉一道绳 */
export function pushClotheslineFrame(positions: number[], colors: number[]): void {
  const ax = CLOTHESLINE.ax
  const az = CLOTHESLINE.az
  const bx = CLOTHESLINE.bx
  const bz = CLOTHESLINE.bz
  const top = BASE_Y + CLOTHESLINE.height
  for (const [x, z] of [
    [ax, az],
    [bx, bz],
  ] as const) {
    pushBeam(positions, colors, [x, BASE_Y * 0.6, z], [x, top, z], 0.03, STONE_TONE.dark, 6, STONE_TONE.top)
  }
  pushBeam(positions, colors, [ax, top, az], [bx, top, bz], 0.008, C.rope, 5)
}

/**
 * 晾衣绳的三条布：挂在绳上，柔度按垂点离绳的高度给（绳头钉死、下摆摆最开）。
 * 返回的吃风区间以本次 push 的起点为 0。
 */
export function pushClotheslineCloths(positions: number[], colors: number[]): readonly SwayRange[] {
  const ax = CLOTHESLINE.ax
  const az = CLOTHESLINE.az
  const bx = CLOTHESLINE.bx
  const bz = CLOTHESLINE.bz
  const top = BASE_Y + CLOTHESLINE.height
  const ranges: SwayRange[] = []
  for (const [index, t] of CLOTHESLINE.strips.entries()) {
    const x = ax + (bx - ax) * t
    const z = az + (bz - az) * t
    const start = positions.length / 3
    pushSlab(
      positions,
      colors,
      [x, top - 0.135, z],
      [0.17, 0.25, 0.012],
      Math.atan2(bx - ax, bz - az),
      [CAMP_TENT.canvas, CAMP_TENT.accent[0]!, CAMP_TENT.canvasShade][index]!,
      0.06,
    )
    ranges.push({
      start,
      end: positions.length / 3,
      flex: (y: number) => clamp01((top - y) * 3),
    })
  }
  return ranges
}

/**
 * 晾衣绳：两根木桩拉一道绳，绳上挂三条布 —— 布条吃风，柔度按垂点离绳的高度给
 * （绳头钉死、下摆摆最开），返回的区间接在帐篷风摆区间后面。
 * `hung = false` 只立桩拉绳 —— 工地态布还没挂。
 */
export function pushClothesline(
  positions: number[],
  colors: number[],
  hung = true,
): readonly SwayRange[] {
  pushClotheslineFrame(positions, colors)
  if (!hung) return []
  const offset = positions.length / 3
  return pushClotheslineCloths(positions, colors).map((range) => ({
    ...range,
    start: range.start + offset,
    end: range.end + offset,
  }))
}

/** 长凳：两条石腿一板石面，朝着院心 —— 建镇后坐的石凳 */
export function pushBench(positions: number[], colors: number[]): void {
  const at = localFrame(BENCH.x, BENCH.z, BENCH.yaw)
  for (const side of [-1, 1]) {
    const [x, z] = at(side * 0.2, 0)
    pushBeam(positions, colors, [x, BASE_Y * 0.6, z], [x, BASE_Y + 0.16, z], 0.028, STONE_TONE.dark, 5, STONE_TONE.top)
  }
  const [x, z] = at(0, 0)
  pushSlab(positions, colors, [x, BASE_Y + 0.185, z], [0.52, 0.035, 0.14], BENCH.yaw, STONE_TONE.mid)
}

/** 水桶：一只带水的木桶（帐院中帐门边、火塘院宴火旁各一只） */
export function pushBucket(
  positions: number[],
  colors: number[],
  spot: { readonly x: number; readonly z: number } = BUCKET,
): void {
  pushBarrel(positions, colors, {
    x: spot.x,
    z: spot.z,
    radius: 0.085,
    height: 0.15,
    top: 'water',
  })
}

/** 格间踏石路：踩扁的散石，深浅两档相间 */
export function pushStones(positions: number[], colors: number[]): void {
  for (const [index, stone] of STONES.entries()) {
    pushPebble(
      positions,
      colors,
      stone.x,
      stone.z,
      stone.size,
      0.014,
      index % 2 === 0 ? C.stone : C.stoneDark,
      PATCH_Y + 0.002,
    )
  }
}

/** 火焰簇放大一份：推完再等比缩，`flameAt` 摆到塘心后缩放绕着火根算 */
function pushScaledFlame(
  positions: number[],
  heights: number[],
  cores: number[],
  scale: number,
): void {
  const base: number[] = []
  const baseHeights: number[] = []
  const baseCores: number[] = []
  pushFlame(base, baseHeights, baseCores)
  for (let index = 0; index < base.length; index += 3) {
    positions.push(base[index]! * scale, base[index + 1]! * scale, base[index + 2]! * scale)
  }
  heights.push(...baseHeights)
  cores.push(...baseCores)
}

/** 大篝火的火焰：只有这一处点着，放大 2.2 倍 */
export function pushBonfireFlame(positions: number[], heights: number[], cores: number[]): void {
  pushScaledFlame(positions, heights, cores, 2.2)
}

/** 大篝火的地面光池 */
export function pushBonfireGlow(positions: number[], colors: number[]): void {
  pushGlow(positions, colors, BONFIRE.x, BONFIRE.z, 1, GLOW_Y)
}

/** 主帐专属的金箍：贴在布面剖面上（比营地多一道，讲究一号） */
export function pushHoop(positions: number[], colors: number[]): void {
  const hoopRadius = tentRadius(TENT, HOOP_T)
  pushRingBand(
    positions,
    colors,
    TENT.x,
    TENT.z,
    hoopRadius - 0.004,
    hoopRadius + 0.022,
    BASE_Y + HOOP_T * TENT.height,
    TENT.sides,
    CAMP_TENT.trim,
  )
}

/**
 * 大帐脚下的一片软阴影：四顶帐篷、篝火、晾衣绳与两翼的家当各一块
 * （两种状态共用；树影由树那套自己带）。
 */
export function pushGreatCampShadow(positions: number[]): void {
  pushSoftShadow(positions, [
    { x: TENT.x, z: TENT.z, radius: 1.15 },
    { x: YARD_TENT.x, z: YARD_TENT.z, radius: 0.8 },
    ...YARD_MINIS.map((tent) => ({ x: tent.x, z: tent.z, radius: 0.6 })),
    { x: BONFIRE.x, z: BONFIRE.z, radius: 0.5 },
    { x: HEARTH.x, z: HEARTH.z, radius: 0.32 },
    { x: FLAGPOLE.x, z: FLAGPOLE.z, radius: 0.3 },
    { x: TOTEM.x, z: TOTEM.z, radius: 0.36 },
    { x: DRUM.x, z: DRUM.z, radius: 0.26 },
    { x: RACK.x, z: RACK.z, radius: 0.34 },
    {
      x: (CLOTHESLINE.ax + CLOTHESLINE.bx) / 2,
      z: (CLOTHESLINE.az + CLOTHESLINE.bz) / 2,
      radius: 0.36,
    },
    { x: BENCH.x, z: BENCH.z, radius: 0.26 },
    { x: BUCKET.x, z: BUCKET.z, radius: 0.2 },
    { x: FIRE_BUCKET.x, z: FIRE_BUCKET.z, radius: 0.2 },
    { x: YARD_HEARTH.x, z: YARD_HEARTH.z, radius: 0.3 },
  ])
}

/** 建一座大帐：主格的大帐院 + 火塘院 + 帐院，位置都以主格格心为原点 */
export function buildGreatCampGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  // 四顶帐篷都排在最前：风摆的顶点区间是按「帐篷那一段」记的，别插到它们前面
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'living', CAMP_TENT)
  const yardSway = pushTent(bodyPositions, bodyColors, YARD_TENT, 'work1', CAMP_TENT)
  const miniSways = YARD_MINIS.map((tent) =>
    pushTent(bodyPositions, bodyColors, tent, 'mini', CAMP_TENT),
  )
  pushFenceLine(bodyPositions, bodyColors, BACK_FENCE, Number.POSITIVE_INFINITY, STONE_FENCE)
  pushFenceLine(bodyPositions, bodyColors, SOUTH_FENCE, Number.POSITIVE_INFINITY, STONE_FENCE)
  pushFenceLine(bodyPositions, bodyColors, STUB_EAST_FENCE, Number.POSITIVE_INFINITY, STONE_FENCE)
  pushFenceLine(bodyPositions, bodyColors, STUB_WEST_FENCE, Number.POSITIVE_INFINITY, STONE_FENCE)
  pushPorch(bodyPositions, bodyColors)
  pushFireplaceUnlit(bodyPositions, bodyColors, HEARTH)
  pushLogPile(bodyPositions, bodyColors, HEARTH_LOGS.x, HEARTH_LOGS.z, HEARTH_LOGS.yaw)
  pushFlagpoleBase(bodyPositions, bodyColors, FLAGPOLE)
  pushFlagpoleCap(bodyPositions, bodyColors, FLAGPOLE)
  pushTotem(bodyPositions, bodyColors, TOTEM)
  pushHoop(bodyPositions, bodyColors)
  pushBonfire(bodyPositions, bodyColors)
  for (const stump of STUMPS) pushStump(bodyPositions, bodyColors, stump)
  pushDrum(bodyPositions, bodyColors)
  pushRack(bodyPositions, bodyColors)
  pushLogPile(bodyPositions, bodyColors, WOOD_PILE.x, WOOD_PILE.z, WOOD_PILE.yaw)
  pushBucket(bodyPositions, bodyColors, FIRE_BUCKET)
  const clothSway = pushClothesline(bodyPositions, bodyColors)
  pushBench(bodyPositions, bodyColors)
  pushBucket(bodyPositions, bodyColors)
  // 帐院院心：小石塘 + 塘边两根柴，三顶帐篷的门都朝着它
  pushFireRing(bodyPositions, bodyColors, YARD_HEARTH)
  pushLogPile(bodyPositions, bodyColors, YARD_HEARTH.x - 0.3, YARD_HEARTH.z + 0.16, 0.6)
  pushStones(bodyPositions, bodyColors)

  const flags = [
    buildFlagGeometry(FLAGPOLE),
    ...PENNANTS.map((pennant) => buildFlagGeometry(pennant)),
  ]

  const flamePositions: number[] = []
  const flameHeights: number[] = []
  const flameCores: number[] = []
  pushBonfireFlame(flamePositions, flameHeights, flameCores)

  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushBonfireGlow(glowPositions, glowColors)

  const doorGlowPositions: number[] = []
  const doorGlowColors: number[] = []
  pushTentGlow(doorGlowPositions, doorGlowColors, TENT, tentSway, { floorY: GLOW_Y })
  pushTentGlow(doorGlowPositions, doorGlowColors, YARD_TENT, yardSway, { floorY: GLOW_Y })
  for (const [index, tent] of YARD_MINIS.entries()) {
    pushTentGlow(doorGlowPositions, doorGlowColors, tent, miniSways[index]!, { floorY: GLOW_Y })
  }

  const shadowPositions: number[] = []
  pushGreatCampShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'great-camp-body', [
        ...tentSwayRanges(tentSway, TENT),
        ...tentSwayRanges(yardSway, YARD_TENT),
        ...miniSways.flatMap((sway, index) => tentSwayRanges(sway, YARD_MINIS[index]!)),
        ...clothSway,
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'great-camp-shadow'),
      doorGlow: buildingGeometryOf(doorGlowPositions, doorGlowColors, 'great-camp-door-glow'),
      flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'great-camp-flame'),
      flameAt: { x: BONFIRE.x, y: BONFIRE.baseY, z: BONFIRE.z },
      glow: buildingGeometryOf(glowPositions, glowColors, 'great-camp-glow'),
    },
    flags,
    trees: [...SAPLINGS, ...WING_TREES, ...YARD_TREES],
  }
}
