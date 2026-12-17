/**
 * 大营：两格打通的一进院 —— 主格就是基础营地本体（彩绘帐篷、火堆、旗、图腾柱），
 * 隔壁那格是附属院子：一顶素帆布的中等帐篷、一堆干草、一座小货摊、一口还没点的石火塘，
 * 三棵小松。围栏是贴着两格外沿的折线，在角上接成一条线（画法在 `kit/fence.ts`）。
 *
 * 比例按一格地（`HEX_SIZE = 1`）算：主帐 0.36 / 0.88、附属帐 0.28 / 0.64 ——
 * 附属院的家当都比附属帐矮，两格谁主谁辅一眼分得出。
 *
 * 三角形都花在主体上 —— 两顶帐篷、折线木栏、火堆（围石 + 柴）、旗、图腾柱、
 * 草堆（两团草垛 + 草茎）、货摊（四柱 + 斜棚 + 一筐青果）、石火塘与塘边的柴。
 * 树不在这里：它们是树，走 `treeModel.ts` 那一套，由场景自己挂
 * （主格的幼树在 `campStyle.ts`、附属格的小松在 `grandCampStyle.ts`）。
 *
 * 与树 / 石头同一套做法：明暗按三角形法线做一次假光照烘进顶点色，不依赖灯光。
 * 整座大营拆成六份几何 —— 本体、阴影、旗面、火焰、地面光池、门洞暖光（两顶帐篷都算）。
 * 全部只产出 `BufferGeometry`，不含材质与场景。
 */
import type { FinishedBuilding } from '@src/game/models/types'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushLog, pushPebble, pushSlab } from '@src/game/models/kit/primitives'
import { pushFenceLine } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf, localFrame, TAU } from '@src/game/models/kit/geometry'
import {
  pushCampShadow,
  pushFireRing,
  pushFireplace,
  pushFirewood,
} from '@src/game/models/buildings/campModel'
import {
  CAMP_TENT,
  FIRE,
  FLAGPOLE,
  SAPLINGS,
  TENT,
  TOTEM,
} from '@src/game/models/buildings/campStyle'
import {
  BACK_FENCE,
  FRONT_FENCE,
  HAY,
  HEARTH2,
  HEARTH2_LOGS,
  PEBBLES,
  STALL,
  STUB_FENCE,
  TENT2,
  TREES,
} from '@src/game/models/buildings/grandCampStyle'
import { buildFlagGeometry, pushFlagpoleBase, pushFlagpoleCap } from '@src/game/models/parts/flagModel'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import { pushTotem } from '@src/game/models/parts/totemModel'

const C = PALETTE

/** 干草堆的落位：中心与朝向（草茎按它歪） */
export interface HaySpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
}

/** 干草堆：一团圆草垛，草茎顺着垛面披下来、垛脚支着一圈，地上散两根 */
export function pushHayStack(positions: number[], colors: number[], spot: HaySpot): void {
  const at = localFrame(spot.x, spot.z, spot.yaw)
  pushPebble(positions, colors, spot.x, spot.z, 0.17, 0.13, C.endGrain, BASE_Y + 0.004)
  // 草茎：从垛顶贴着垛面披到垛脚（三段折线贴着球面走，直着插就埋进垛里了）
  for (let index = 0; index < 7; index++) {
    const angle = (index / 7) * TAU + 0.3
    const strand = (radius: number, y: number): [number, number, number] => {
      const [x, z] = at(Math.cos(angle) * radius, Math.sin(angle) * radius)
      return [x, BASE_Y + y, z]
    }
    pushBeam(positions, colors, strand(0.035, 0.135), strand(0.11, 0.105), 0.005, index % 2 === 0 ? C.trim : C.endGrain, 4)
    pushBeam(positions, colors, strand(0.11, 0.105), strand(0.175, 0.035), 0.005, index % 2 === 0 ? C.trim : C.endGrain, 4)
  }
  // 垛脚支着的短茎 + 地上散着的两根
  for (const [along, across] of [
    [-0.2, 0.14],
    [0.16, -0.16],
  ] as const) {
    const [fromX, fromZ] = at(along, across)
    const [toX, toZ] = at(along + 0.1, across + 0.05)
    pushBeam(positions, colors, [fromX, BASE_Y + 0.012, fromZ], [toX, BASE_Y + 0.012, toZ], 0.005, C.endGrain, 4)
  }
}

/** 货摊的落位：中心与朝向（棚顶朝正面泄下来） */
export interface StallSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
}

/** 小货摊的柱与筐：四根短柱顶着棚口的木筐，筐里装着青果；棚板是后上的另一步 */
export function pushStallFrame(positions: number[], colors: number[], spot: StallSpot): void {
  const at = localFrame(spot.x, spot.z, spot.yaw)
  for (const [lx, lz, height] of [
    [-0.15, 0.11, 0.18],
    [0.15, 0.11, 0.18],
    [-0.15, -0.11, 0.24],
    [0.15, -0.11, 0.24],
  ] as const) {
    const [x, z] = at(lx, lz)
    pushBeam(positions, colors, [x, BASE_Y * 0.6, z], [x, BASE_Y + height, z], 0.02, C.wood, 6, C.endGrain)
  }
  // 果筐摆在棚口，青果探出棚外才看得见
  const [crateX, crateZ] = at(0, 0.1)
  pushSlab(positions, colors, [crateX, BASE_Y + 0.045, crateZ], [0.17, 0.09, 0.14], spot.yaw, C.wood)
  for (const [lx, lz, tone] of [
    [-0.05, -0.03, C.sprout],
    [0.01, 0.03, C.sproutDark],
    [0.06, -0.02, C.sprout],
  ] as const) {
    const [x, z] = at(lx, lz + 0.1)
    pushPebble(positions, colors, x, z, 0.04, 0.034, tone, BASE_Y + 0.092)
  }
}

/** 货摊的棚顶：三块顺着坡的板，深浅木色相间 —— 一块大平板会把棚下盖得死黑 */
export function pushStallRoof(positions: number[], colors: number[], spot: StallSpot): void {
  const at = localFrame(spot.x, spot.z, spot.yaw)
  for (const [index, lx] of [-0.115, 0, 0.115].entries()) {
    const [x, z] = at(lx, 0)
    pushSlab(
      positions,
      colors,
      [x, BASE_Y + 0.22, z],
      [0.115, 0.018, 0.28],
      spot.yaw,
      index === 1 ? C.wood : C.woodLight,
      0.26,
    )
  }
}

/** 火塘边的两根柴：劈好的，平码在塘边，一根骑在另一根上 */
export function pushHearthLogs(positions: number[], colors: number[]): void {
  const at = localFrame(HEARTH2_LOGS.x, HEARTH2_LOGS.z, HEARTH2_LOGS.yaw)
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

/** 附属院的两块散石 */
export function pushYardPebbles(positions: number[], colors: number[]): void {
  for (const pebble of PEBBLES) {
    pushPebble(positions, colors, pebble.x, pebble.z, pebble.size, pebble.size * 0.8, C.stone, PATCH_Y + 0.002)
  }
}

/**
 * 大营脚下的一片软阴影：主格三件沿用营地的影子，附属院的帐篷 / 货摊 / 草筐 / 火塘各一块
 * （两种状态共用；树影由树那套自己带）。
 */
export function pushGrandCampShadow(positions: number[]): void {
  pushCampShadow(positions)
  pushSoftShadow(positions, [
    { x: TENT2.x, z: TENT2.z, radius: 0.85 },
    { x: STALL.x, z: STALL.z, radius: 0.5 },
    { x: HAY.x, z: HAY.z, radius: 0.3 },
    { x: HEARTH2.x, z: HEARTH2.z, radius: 0.3 },
  ])
}

/** 建一座大营：主格那座营火院 + 隔壁格的附属院，位置都以主格格心为原点 */
export function buildGrandCampGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  // 两顶帐篷都排在最前：风摆的顶点区间是按「帐篷那一段」记的，别插到它们前面
  const campSway = pushTent(bodyPositions, bodyColors, TENT, 'living', CAMP_TENT)
  const annexSway = pushTent(bodyPositions, bodyColors, TENT2, 'work1', CAMP_TENT)
  pushFenceLine(bodyPositions, bodyColors, BACK_FENCE)
  pushFenceLine(bodyPositions, bodyColors, FRONT_FENCE)
  pushFenceLine(bodyPositions, bodyColors, STUB_FENCE)
  pushFireplace(bodyPositions, bodyColors, FIRE)
  pushFirewood(bodyPositions, bodyColors, FIRE)
  pushFlagpoleBase(bodyPositions, bodyColors, FLAGPOLE)
  pushFlagpoleCap(bodyPositions, bodyColors, FLAGPOLE)
  pushTotem(bodyPositions, bodyColors, TOTEM)
  pushHayStack(bodyPositions, bodyColors, HAY)
  pushStallFrame(bodyPositions, bodyColors, STALL)
  pushStallRoof(bodyPositions, bodyColors, STALL)
  pushFireRing(bodyPositions, bodyColors, HEARTH2)
  pushHearthLogs(bodyPositions, bodyColors)
  pushYardPebbles(bodyPositions, bodyColors)

  const flag = buildFlagGeometry(FLAGPOLE)

  const flamePositions: number[] = []
  const flameHeights: number[] = []
  const flameCores: number[] = []
  pushFlame(flamePositions, flameHeights, flameCores)

  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushGlow(glowPositions, glowColors, FIRE.x, FIRE.z, 0.6, GLOW_Y)

  const doorGlowPositions: number[] = []
  const doorGlowColors: number[] = []
  pushTentGlow(doorGlowPositions, doorGlowColors, TENT, campSway, { floorY: GLOW_Y })
  pushTentGlow(doorGlowPositions, doorGlowColors, TENT2, annexSway, { floorY: GLOW_Y })

  const shadowPositions: number[] = []
  pushGrandCampShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'grand-camp-body', [
        ...tentSwayRanges(campSway, TENT),
        ...tentSwayRanges(annexSway, TENT2),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'grand-camp-shadow'),
      doorGlow: buildingGeometryOf(doorGlowPositions, doorGlowColors, 'grand-camp-door-glow'),
      flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'grand-camp-flame'),
      flameAt: { x: FIRE.x, y: FIRE.baseY, z: FIRE.z },
      glow: buildingGeometryOf(glowPositions, glowColors, 'grand-camp-glow'),
    },
    flags: [flag],
    trees: [...SAPLINGS, ...TREES],
  }
}
