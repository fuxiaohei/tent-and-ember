/**
 * 迁移者营地：风尘配色的家常锥帐、一段矮木栏、火堆上吊着一口锅、
 * 一杆会飘的短旗、一根路标桩与一堆打卷的行囊。
 *
 * 比例按一格地（`HEX_SIZE = 1`）算，布局在 `migrantCampStyle.ts`。
 * 与基础营地（`campModel.ts`）同一套做法：明暗按三角形法线做一次假光照烘进顶点色，
 * 不依赖灯光；火塘（泥地、围石、柴、炭）整套共用营地的画法，只是火上多了一口锅、
 * 火边的备柴换成了行囊。
 *
 * 整座营地拆成六份几何 —— 本体、阴影、旗面、火焰、地面光池、门洞暖光，
 * 后四样与营地同一套件。三角形都花在主体上：帐篷、木栏、火塘与吊锅、
 * 行囊（两卷铺盖 + 背囊 + 行杖）、旗、路标桩（斜桩 + 两块指路板）。
 * 栏内那两棵幼树不在这里：它们是树，由场景自己挂（数据在 `migrantCampStyle.ts`）。
 *
 * 全部只产出 `BufferGeometry`，不含材质与场景。
 */
import type { FinishedBuilding } from '@src/game/models/types'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBeam,
  pushDisc,
  pushLog,
  pushPebble,
  pushRingBand,
  pushSlab,
  pushStoneFoot,
} from '@src/game/models/kit/primitives'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { TAU, buildingGeometryOf, polarPoint } from '@src/game/models/kit/geometry'
import {
  BUNDLES,
  FENCE,
  FIRE,
  FLAGPOLE,
  MIGRANT_TENT,
  SAPLINGS,
  SIGNPOST,
  TENT,
} from '@src/game/models/buildings/migrantCampStyle'
import type { CampFireSpot } from '@src/game/models/buildings/campModel'
import { pushFireplace } from '@src/game/models/buildings/campModel'
import {
  buildFlagGeometry,
  pushFlagpoleBase,
  pushFlagpoleCap,
} from '@src/game/models/parts/flagModel'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'

const C = PALETTE

/** 行囊堆的占位：位置与整堆绕 y 轴转多少 */
export interface BundlesSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
}

/** 路标桩的占位与体量：`height` 是地面到桩顶 */
export interface SignpostShape {
  readonly x: number
  readonly z: number
  readonly height: number
  /** 桩往哪边斜（绕 y 轴） */
  readonly yaw: number
}

/**
 * 火堆上的三脚架吊锅：三根斜杆在火心上方收拢、一根吊绳垂下一口深色陶锅，
 * 锅口压一圈木色的边。锅底高过火舌 —— 火从锅底下穿出来舔着锅底。
 */
export function pushTripodPot(
  positions: number[],
  colors: number[],
  fire: CampFireSpot,
): void {
  const [ax, az] = [fire.x, fire.z + 0.02]
  const apexY = 0.52
  for (let index = 0; index < 3; index++) {
    const angle = (index / 3) * TAU + 0.9
    const [x, , z] = polarPoint(ax, az, 0.19, angle, 0)
    pushBeam(positions, colors, [x, BASE_Y, z], [ax, apexY, az], 0.015, C.wood, 5, C.endGrain)
  }
  pushBeam(positions, colors, [ax, apexY, az], [ax, 0.4, az], 0.008, C.rope, 4)
  // 锅身是深色陶：锅口一圈木色压边、锅里那点汤色压在口沿下一档
  pushBeam(positions, colors, [ax, 0.3, az], [ax, 0.39, az], 0.075, C.door, 8)
  pushRingBand(positions, colors, ax, az, 0.058, 0.084, 0.395, 8, C.woodDark)
  pushDisc(positions, colors, ax, az, 0.058, 8, 0.372, C.ash, 1)
}

/**
 * 行囊堆：两卷铺盖交叉叠着、一只背囊靠着、一根行杖斜倚在卷上、两块压石。
 * 铺盖卷用帆布色 —— 与帐篷同一块布，读得出是「收起来的家」。
 * `place(dx, dy, dz)` 把堆内坐标整堆转 `yaw` 之后摆出去。
 */
export function pushBundles(
  positions: number[],
  colors: number[],
  at: BundlesSpot,
): void {
  const y = BASE_Y + 0.024
  const cos = Math.cos(at.yaw)
  const sin = Math.sin(at.yaw)
  const place = (dx: number, dy: number, dz: number): [number, number, number] => [
    at.x + dx * cos - dz * sin,
    y + dy,
    at.z + dx * sin + dz * cos,
  ]
  // 两卷铺盖：下面一卷平放、上面一卷错开一点横搭着
  pushLog(
    positions,
    colors,
    place(-0.13, 0.05, -0.02),
    place(0.13, 0.05, 0.02),
    0.055,
    7,
    MIGRANT_TENT.canvasShade,
    true,
  )
  pushLog(
    positions,
    colors,
    place(-0.05, 0.15, -0.04),
    place(0.11, 0.15, 0.05),
    0.05,
    7,
    MIGRANT_TENT.canvasDeep,
    true,
  )
  // 背囊：皮革色的一只软包，靠着铺盖卷（不跟腰带抢赤陶）
  const [bx, by, bz] = place(0.02, 0, 0.2)
  pushPebble(positions, colors, bx, bz, 0.085, 0.11, C.woodDark, by)
  // 行杖：斜倚在铺盖卷上
  pushBeam(positions, colors, place(-0.22, 0, 0.16), place(0.02, 0.42, -0.02), 0.013, C.woodDark, 5)
  // 压石两块
  const [s1x, , s1z] = place(-0.18, 0, -0.14)
  const [s2x, , s2z] = place(0.16, 0, -0.12)
  pushPebble(positions, colors, s1x, s1z, 0.036, 0.03, C.stone, PATCH_Y + 0.002)
  pushPebble(positions, colors, s2x, s2z, 0.028, 0.024, C.stoneDark, PATCH_Y + 0.002)
}

/** 路标桩的桩身与桩脚一圈石头：两根指路板还没钉 */
export function pushSignpostPost(
  positions: number[],
  colors: number[],
  sign: SignpostShape,
): void {
  const lean = 0.05
  const top: [number, number, number] = [
    sign.x + Math.cos(sign.yaw) * lean,
    BASE_Y + sign.height,
    sign.z + Math.sin(sign.yaw) * lean,
  ]
  pushBeam(positions, colors, [sign.x, BASE_Y * 0.6, sign.z], top, 0.028, C.woodDark, 6, C.woodLight)
  pushStoneFoot(positions, colors, sign.x, sign.z, 0.075, 0.045, 4, 0.6)
}

/** 一块指路板：`index` 为 0 是翘头那块浅板，1 是平头那块深板 */
export function pushSignpostBoard(
  positions: number[],
  colors: number[],
  sign: SignpostShape,
  index: number,
): void {
  if (index < 0 || index > 1) return
  const lean = 0.05
  // 两块指路板：一块朝左前翘、一块朝右后平，长短不一（沿桩身取位）
  const toward = (along: number, yaw: number, dy: number): [number, number, number] => [
    sign.x + Math.cos(sign.yaw) * lean * along + Math.cos(yaw) * 0.13,
    BASE_Y + sign.height * dy,
    sign.z + Math.sin(sign.yaw) * lean * along + Math.sin(yaw) * 0.13,
  ]
  if (index === 0) {
    pushSlab(positions, colors, toward(0.8, sign.yaw + 1.15, 0.78), [0.3, 0.05, 0.09], sign.yaw + 1.15, C.woodLight, -0.14)
    return
  }
  pushSlab(positions, colors, toward(0.55, sign.yaw - 1.5, 0.58), [0.24, 0.05, 0.08], sign.yaw - 1.5, C.wood, 0.1)
}

/**
 * 路标桩：一根往斜里长的木桩、两块指向两边的指路板（一块翘头、一块平头）、
 * 桩脚压一圈石头。板是浅色的木面 —— 远看是「钉在桩上的两条路」。
 */
export function pushSignpost(
  positions: number[],
  colors: number[],
  sign: SignpostShape,
): void {
  pushSignpostPost(positions, colors, sign)
  pushSignpostBoard(positions, colors, sign, 0)
  pushSignpostBoard(positions, colors, sign, 1)
}

/** 路标桩的施工态：桩立好了、石头压上了，两块指路板还没钉 */
export function pushSignpostRough(
  positions: number[],
  colors: number[],
  sign: SignpostShape,
): void {
  const lean = 0.05
  const top: [number, number, number] = [
    sign.x + Math.cos(sign.yaw) * lean,
    BASE_Y + sign.height,
    sign.z + Math.sin(sign.yaw) * lean,
  ]
  pushBeam(positions, colors, [sign.x, BASE_Y * 0.6, sign.z], top, 0.028, C.woodDark, 6, C.woodLight)
  pushStoneFoot(positions, colors, sign.x, sign.z, 0.075, 0.045, 4, 0.6)
  // 没钉的两块板：一块平放在桩脚下、一块斜靠在桩边
  pushSlab(positions, colors, [sign.x + 0.16, BASE_Y + 0.026, sign.z + 0.1], [0.3, 0.05, 0.09], sign.yaw + 1.15, C.woodLight)
  pushSlab(positions, colors, [sign.x - 0.1, BASE_Y + 0.12, sign.z + 0.06], [0.24, 0.05, 0.08], sign.yaw - 1.5, C.wood, 0.9)
}

/** 营地脚下各件的软阴影点：帐篷、旗杆、路标桩、行囊堆各一块圆盘 */
export const MIGRANT_CAMP_SHADOW = {
  tent: { x: TENT.x, z: TENT.z, radius: 1 },
  flagpole: { x: FLAGPOLE.x, z: FLAGPOLE.z, radius: 0.3 },
  signpost: { x: SIGNPOST.x, z: SIGNPOST.z, radius: 0.32 },
  bundles: { x: BUNDLES.x, z: BUNDLES.z, radius: 0.34 },
} as const

/** 营地脚下的一片软阴影：帐篷、旗杆、路标桩、行囊堆各一块圆盘（两种状态共用） */
export function pushMigrantCampShadow(positions: number[]): void {
  pushSoftShadow(positions, [
    MIGRANT_CAMP_SHADOW.tent,
    MIGRANT_CAMP_SHADOW.flagpole,
    MIGRANT_CAMP_SHADOW.signpost,
    MIGRANT_CAMP_SHADOW.bundles,
  ])
}

/** 建一座迁移者营地：位置都以格心为原点 */
export function buildMigrantCampGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'home', MIGRANT_TENT)
  pushFence(bodyPositions, bodyColors, FENCE)
  pushFireplace(bodyPositions, bodyColors, FIRE)
  pushTripodPot(bodyPositions, bodyColors, FIRE)
  pushBundles(bodyPositions, bodyColors, BUNDLES)
  pushFlagpoleBase(bodyPositions, bodyColors, FLAGPOLE)
  pushFlagpoleCap(bodyPositions, bodyColors, FLAGPOLE)
  pushSignpost(bodyPositions, bodyColors, SIGNPOST)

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
  pushTentGlow(doorGlowPositions, doorGlowColors, TENT, tentSway, { floorY: GLOW_Y })

  const shadowPositions: number[] = []
  pushMigrantCampShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'migrant-camp-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'migrant-camp-shadow'),
      doorGlow: buildingGeometryOf(doorGlowPositions, doorGlowColors, 'migrant-camp-door-glow'),
      flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'migrant-camp-flame'),
      flameAt: { x: FIRE.x, y: FIRE.baseY, z: FIRE.z },
      glow: buildingGeometryOf(glowPositions, glowColors, 'migrant-camp-glow'),
    },
    flags: [flag],
    trees: SAPLINGS,
  }
}
