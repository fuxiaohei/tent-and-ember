/**
 * 节庆中心（建成态）：红毯上一座三层礼物塔，塔前一塘篝火 —— 火光、光晕与地上几团光池是
 * 夜里那点热闹的来源；一圈灯杆扯着挂灯笼与彩旗的灯串，高灯杆顶挑红旗、飘三条彩带；
 * 塔边一架木箱支着三支烟花，毯子外散三只礼盒。只有这一态，没有工地阶段。
 * 灯串的绳是三段直梁拼的垂线；灯笼是压扁的鹅卵石加顶盖；彩旗与彩带都吃风（柔度烘进顶点）。
 * 拆三份几何 —— 本体、阴影、光池；火苗与旗面彩带各单挂一件。位置都以格心为原点。
 * 全部只产出 `BufferGeometry`，不含材质与场景。
 *
 * 件都拆成一把把 push 函数（放线毯、礼物塔、挑臂灯、矮灯杆、灯串、烟花架、散落礼盒），
 * 建成态与施工骨架（`festivalCenterBuildModel.ts`）共用同一份画法，不另画一套。
 */
import { Color, Float32BufferAttribute } from 'three/webgpu'
import { BASE_Y, GLOW_Y, PALETTE, PATCH_Y } from '@src/game/models/kit/palette'
import {
  buildingGeometryOf,
  type SwayRange,
  type Vec3,
} from '@src/game/models/kit/geometry'
import {
  pushBeam,
  pushCone,
  pushDisc,
  pushPebble,
  pushRingBand,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { pushGlow } from '@src/game/models/parts/fire'
import { DOOR_GLOW_TINT } from '@src/game/models/parts/tentGlow'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import {
  buildFlagGeometry,
  pushFlagpoleBase,
  pushFlagpoleCap,
  type FlagpoleShape,
} from '@src/game/models/parts/flagModel'
import type { FinishedBuilding, FlagGeometry } from '@src/game/models/types'
import {
  FESTIVE,
  GIFT_BOXES,
  LANTERN_POLES,
  MAYPOLE,
  PARTY,
  ROCKET_RACK,
  ROCKETS,
  RUG,
  SCATTERED,
  STREAMERS,
  STRING_END,
  TOWER,
  type FestiveColor,
} from '@src/game/models/buildings/festivalCenterStyle'

const C = PALETTE

const color = (name: FestiveColor) => FESTIVE[name]

/** 灯光的三层光核：从里到外，加色叠出来一团亮 */
const GLOW_HOT = new Color(DOOR_GLOW_TINT).multiplyScalar(2.2)
const GLOW_SOFT = new Color(DOOR_GLOW_TINT).multiplyScalar(0.5)

/** 礼物塔的一层盒：从塔心往上码，`box.y` 是这层的底 */
export type TowerBox = (typeof GIFT_BOXES)[number]
/** 一只散落礼盒：毯外的小盒 */
export type ScatteredGift = (typeof SCATTERED)[number]
/** 一支烟花 */
export type RocketSpec = (typeof ROCKETS)[number]

/** 一盏灯笼：压扁的灯身 + 顶盖 + 底坠，`y` 是拴绳处（灯往下吊）；光核两层写进 `glow` */
export function pushLantern(
  positions: number[],
  colors: number[],
  glowPositions: number[],
  glowColors: number[],
  x: number,
  y: number,
  z: number,
  radius: number,
  body: FestiveColor,
): void {
  const drop = radius * 1.35
  pushPebble(positions, colors, x, z, radius, drop, color(body), y - drop)
  pushCone(positions, colors, x, z, radius * 0.9, y - radius * 0.25, radius * 0.55, 6, color('pennant'))
  pushPebble(positions, colors, x, z, radius * 0.32, radius * 0.42, color('lanternLight'), y - drop - radius * 0.36)
  // 亮光：三层加色光核罩在灯身外一圈 —— 紧贴的那层给灯镶边，外两层搭软晕
  const cy = y - drop / 2
  pushPebble(glowPositions, glowColors, x, z, radius * 1.1, radius * 1.24, GLOW_HOT, cy - radius * 0.62)
  pushPebble(glowPositions, glowColors, x, z, radius * 1.55, radius * 1.7, GLOW_SOFT, cy - radius * 0.86)
}

/** 一只礼盒：盒身 + 十字缎带（四面都露一条竖纹）+ 顶上一对蝴蝶结 */
export function pushGiftBox(
  positions: number[],
  colors: number[],
  center: Vec3,
  size: readonly [number, number, number],
  yaw: number,
  wrap: FestiveColor,
  ribbon: FestiveColor,
  bow: boolean,
): void {
  const [w, h, d] = size
  const [cx, cy, cz] = center
  pushSlab(positions, colors, [cx, cy + h / 2, cz], [w, h, d], yaw, color(wrap))
  const proud = 0.012
  const bandW = Math.min(w, d) * 0.16
  // 缎带两条：各绕盒身一圈，贴着盒面鼓出 0.012
  pushSlab(positions, colors, [cx, cy + h / 2, cz], [bandW, h + proud * 2, d + proud * 2], yaw, color(ribbon))
  pushSlab(positions, colors, [cx, cy + h / 2, cz], [w + proud * 2, h + proud * 2, bandW], yaw, color(ribbon))
  if (!bow) return
  const top = cy + h + proud
  const spread = Math.min(w, d) * 0.16
  pushPebble(positions, colors, cx - spread, cz, spread * 0.9, spread * 0.7, color(ribbon), top)
  pushPebble(positions, colors, cx + spread, cz, spread * 0.9, spread * 0.7, color(ribbon), top)
  pushPebble(positions, colors, cx, cz, spread * 0.55, spread * 0.55, color('lanternLight'), top + spread * 0.18)
}

/** 挂在灯绳下的三角彩旗：底边贴绳、尖朝下，双面可见；柔度按段记进 `sway` */
export function pushPennant(
  positions: number[],
  colors: number[],
  sway: SwayRange[],
  x: number,
  y: number,
  z: number,
  alongX: number,
  alongZ: number,
  body: FestiveColor,
): void {
  const start = positions.length / 3
  const w = 0.055
  const ax = x - alongX * w
  const az = z - alongZ * w
  const bx = x + alongX * w
  const bz = z + alongZ * w
  const tint = color(body)
  positions.push(ax, y - 0.02, az, bx, y - 0.02, bz, x, y - 0.13, z)
  for (let index = 0; index < 3; index += 1) colors.push(tint.r, tint.g, tint.b)
  sway.push({ start, end: positions.length / 3, flex: 1.5 })
}

/** 彩带旗面：从挂点往 +x 伸的长带，渐窄渐垂、逐段换色，柔度沿带长递增 —— 挂上就随风飘 */
function pushStreamer(
  positions: number[],
  colors: number[],
  flex: number[],
  height: number,
  length: number,
  deep: Color,
  light: Color,
): void {
  const segments = 10
  const top = height - 0.05
  for (let index = 0; index < segments; index += 1) {
    const t0 = index / segments
    const t1 = (index + 1) / segments
    const w0 = 0.055 * (1 - t0 * 0.72)
    const w1 = 0.055 * (1 - t1 * 0.72)
    const y0 = top - t0 * 0.3 - Math.sin(t0 * Math.PI * 1.6) * 0.1
    const y1 = top - t1 * 0.3 - Math.sin(t1 * Math.PI * 1.6) * 0.1
    const tint = index % 2 === 0 ? deep : light
    const a: Vec3 = [length * t0, y0 + w0 / 2, 0]
    const b: Vec3 = [length * t1, y1 + w1 / 2, 0]
    const c: Vec3 = [length * t1, y1 - w1 / 2, 0]
    const d: Vec3 = [length * t0, y0 - w0 / 2, 0]
    for (const corner of [a, b, c, a, c, d]) {
      positions.push(corner[0], corner[1], corner[2])
      colors.push(tint.r, tint.g, tint.b)
      flex.push(0.25 + t0 * 1.25)
    }
  }
}

/** 一条彩带：旗面那套挂法（`anchor` + `yaw` 摆出去），柔度走 `flagFlex` */
export function buildStreamer(
  pole: FlagpoleShape,
  yaw: number,
  length: number,
  deep: Color,
  light: Color,
): FlagGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const flex: number[] = []
  pushStreamer(positions, colors, flex, pole.height, length, deep, light)
  const geometry = buildingGeometryOf(positions, colors, 'festival-streamer')
  geometry.setAttribute('flagFlex', new Float32BufferAttribute(flex, 1))
  return { geometry, yaw, anchor: { x: pole.x, z: pole.z } }
}

/** 高灯杆顶的红旗 */
export function buildMaypoleFlag(): FlagGeometry {
  return buildFlagGeometry(MAYPOLE, C.flag, C.flagLight)
}

/** 高灯杆的第 `index` 条彩带：配色按 `PARTY` 轮转 */
export function buildStreamerAt(index: number): FlagGeometry {
  const streamer = STREAMERS[index]!
  return buildStreamer(
    MAYPOLE,
    MAYPOLE.yaw + streamer.yaw,
    streamer.length,
    color(PARTY[index % PARTY.length]!),
    color(PARTY[(index + 1) % PARTY.length]!),
  )
}

/** 一根矮灯杆顶的小彩旗（`index` 定配色轮的相位） */
export function buildShortPoleFlag(index: number): FlagGeometry {
  const pole = LANTERN_POLES[index]!
  return buildFlagGeometry(
    { ...pole, length: 0.24, yaw: Math.atan2(-pole.z, -pole.x) + 0.6 },
    color(PARTY[(index + 1) % PARTY.length]!),
    color(PARTY[(index + 2) % PARTY.length]!),
  )
}

// —— 以下按件拆开：建成态与施工骨架各按需取用 ——

/** 红毯：圆毯 + 金边收一圈 + 里圈一道米色纹，整场的地界 */
export function pushFestivalRug(positions: number[], colors: number[]): void {
  pushDisc(positions, colors, RUG.x, RUG.z, RUG.radius, 16, PATCH_Y, C.flag, 1, 5)
  pushRingBand(positions, colors, RUG.x, RUG.z, RUG.rim, RUG.radius, PATCH_Y + 0.002, 16, C.pennant)
  pushRingBand(positions, colors, RUG.x, RUG.z, RUG.inner, RUG.inner + 0.035, PATCH_Y + 0.002, 16, C.trim)
}

/** 礼物塔的一层盒（含蝴蝶结），码在毯心偏右的塔位上 */
export function pushTowerBox(positions: number[], colors: number[], box: TowerBox): void {
  pushGiftBox(positions, colors, [TOWER.x, box.y, TOWER.z], box.size, box.yaw, box.wrap, box.ribbon, true)
}

/** 塔顶的大灯笼：`towerTop` 是最上层盒的顶 */
export function pushTowerLantern(
  positions: number[],
  colors: number[],
  glowPositions: number[],
  glowColors: number[],
): void {
  const top = GIFT_BOXES[GIFT_BOXES.length - 1]!
  const towerTop = top.y + top.size[1]
  pushLantern(positions, colors, glowPositions, glowColors, TOWER.x, towerTop + 0.36, TOWER.z, 0.095, 'flag')
}

/** 高灯杆的杆身 + 杆脚石 + 脚下泥地（杆帽另装、旗与彩带另挂） */
export function pushMaypoleBase(positions: number[], colors: number[]): void {
  pushFlagpoleBase(positions, colors, MAYPOLE)
  pushDisc(positions, colors, MAYPOLE.x, MAYPOLE.z, 0.13, 10, PATCH_Y + 0.001, C.dirt)
}

/** 高灯杆的一条挑臂灯：挑臂 + 挂在臂端的灯 */
export function pushMaypoleArmLantern(
  positions: number[],
  colors: number[],
  glowPositions: number[],
  glowColors: number[],
  arm: number,
): void {
  pushBeam(
    positions,
    colors,
    [MAYPOLE.x, BASE_Y + arm, MAYPOLE.z],
    [MAYPOLE.x + 0.13, BASE_Y + arm - 0.02, MAYPOLE.z + 0.05],
    0.012,
    color('stick'),
    5,
  )
  pushLantern(positions, colors, glowPositions, glowColors, MAYPOLE.x + 0.13, BASE_Y + arm - 0.02, MAYPOLE.z + 0.05, 0.075, 'flag')
}

/** 一根矮灯杆：杆身 + 杆帽 + 脚下泥地（杆顶的灯与小旗另挂） */
export function pushShortLanternPole(positions: number[], colors: number[], pole: FlagpoleShape): void {
  pushBeam(positions, colors, [pole.x, BASE_Y, pole.z], [pole.x, BASE_Y + pole.height, pole.z], 0.022, color('pole'), 6)
  pushCone(positions, colors, pole.x, pole.z, 0.036, BASE_Y + pole.height - 0.01, 0.07, 6, color('cap'))
  pushDisc(positions, colors, pole.x, pole.z, 0.11, 10, PATCH_Y + 0.001, C.dirt)
}

/** 矮灯杆顶的挂灯 */
export function pushShortPoleLantern(
  positions: number[],
  colors: number[],
  glowPositions: number[],
  glowColors: number[],
  pole: FlagpoleShape,
): void {
  pushLantern(positions, colors, glowPositions, glowColors, pole.x, BASE_Y + pole.height - 0.07, pole.z, 0.085, 'flag')
}

/**
 * 一条灯串：两根矮杆之间扯一条三段垂绳，串上吊两盏小灯、挂三面彩旗。
 * 都贴着外圈，不从塔顶过；彩旗的柔度记进 `sway`，小灯的光核写进 `glow`。
 */
export function pushLanternString(
  positions: number[],
  colors: number[],
  glowPositions: number[],
  glowColors: number[],
  sway: SwayRange[],
  index: number,
): void {
  const pole = LANTERN_POLES[index]!
  const next = LANTERN_POLES[(index + 1) % LANTERN_POLES.length]!
  const top: Vec3 = [pole.x, BASE_Y + STRING_END, pole.z]
  const end: Vec3 = [next.x, BASE_Y + STRING_END, next.z]
  const length = Math.hypot(end[0] - top[0], end[2] - top[2])
  const sag = Math.min(0.16, length * 0.18)
  const point = (t: number): Vec3 => [
    top[0] + (end[0] - top[0]) * t,
    top[1] + (end[1] - top[1]) * t - Math.sin(t * Math.PI) * sag,
    top[2] + (end[2] - top[2]) * t,
  ]
  const alongX = (end[0] - top[0]) / length
  const alongZ = (end[2] - top[2]) / length
  let from = point(0)
  for (const t of [1 / 3, 2 / 3, 1]) {
    const to = point(t)
    pushBeam(positions, colors, from, to, 0.008, color('rope'), 5)
    from = to
  }
  for (const [slot, t] of [0.32, 0.68].entries()) {
    const at = point(t)
    pushLantern(
      positions,
      colors,
      glowPositions,
      glowColors,
      at[0],
      at[1] - 0.055,
      at[2],
      0.055,
      PARTY[(index * 2 + slot) % PARTY.length]!,
    )
  }
  for (const [slot, t] of [0.16, 0.5, 0.84].entries()) {
    const at = point(t)
    pushPennant(
      positions,
      colors,
      sway,
      at[0],
      at[1] - 0.012,
      at[2],
      alongX,
      alongZ,
      PARTY[(index + slot + 2) % PARTY.length]!,
    )
  }
}

/** 烟花架：一只木箱支着三支火箭，箱底压土（火箭另插） */
export function pushRocketRack(positions: number[], colors: number[]): void {
  pushSlab(positions, colors, [ROCKET_RACK.x, BASE_Y + 0.06, ROCKET_RACK.z], [0.26, 0.12, 0.22], ROCKET_RACK.yaw, color('pole'))
  pushSlab(positions, colors, [ROCKET_RACK.x, BASE_Y + 0.075, ROCKET_RACK.z], [0.27, 0.03, 0.23], ROCKET_RACK.yaw, color('stick'))
  pushDisc(positions, colors, ROCKET_RACK.x, ROCKET_RACK.z, 0.21, 10, PATCH_Y + 0.001, C.dirt)
}

/** 一支火箭：杆身 + 尖头 + 落地斜撑 */
export function pushRocket(positions: number[], colors: number[], rocket: RocketSpec): void {
  const foot: Vec3 = [ROCKET_RACK.x + rocket.dx, BASE_Y + 0.12, ROCKET_RACK.z + rocket.dz]
  const head: Vec3 = [foot[0] + rocket.lean[0], BASE_Y + 0.5, foot[2] + rocket.lean[1]]
  pushBeam(positions, colors, foot, head, 0.027, color(rocket.color), 6)
  pushCone(positions, colors, head[0], head[2], 0.034, head[1] - 0.012, 0.07, 6, color('tip'))
  pushBeam(
    positions,
    colors,
    [foot[0] - rocket.lean[0] * 0.6, BASE_Y + 0.02, foot[2] - rocket.lean[1] * 0.6],
    foot,
    0.007,
    color('stick'),
    5,
  )
}

/** 一只散落礼盒（含蝴蝶结）+ 脚下压土 */
export function pushScatteredGift(positions: number[], colors: number[], gift: ScatteredGift): void {
  pushGiftBox(positions, colors, [gift.x, BASE_Y, gift.z], gift.size, gift.yaw, gift.wrap, gift.ribbon, true)
  pushDisc(positions, colors, gift.x, gift.z, 0.15, 10, PATCH_Y + 0.001, C.dirt)
}

/** 各件的软阴影点：塔 / 高灯杆 / 烟花架各一块，矮灯杆与散落礼盒各一块 */
export const FESTIVAL_SHADOW = {
  tower: { x: TOWER.x, z: TOWER.z, radius: 0.32 },
  maypole: { x: MAYPOLE.x, z: MAYPOLE.z, radius: 0.11 },
  rocketRack: { x: ROCKET_RACK.x, z: ROCKET_RACK.z, radius: 0.22 },
} as const

/** 一根矮灯杆的软阴影点 */
export const shortPoleShadowSpot = (pole: FlagpoleShape): { x: number; z: number; radius: number } => ({
  x: pole.x,
  z: pole.z,
  radius: 0.09,
})

/** 一只散落礼盒的软阴影点 */
export const scatteredGiftShadowSpot = (gift: ScatteredGift): { x: number; z: number; radius: number } => ({
  x: gift.x,
  z: gift.z,
  radius: 0.15,
})

/** 建一座节庆中心：位置都以格心为原点 */
export function buildFestivalCenterGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const sway: SwayRange[] = []
  const shadowPositions: number[] = []
  const glowPositions: number[] = []
  const glowColors: number[] = []
  const lanternGlowPositions: number[] = []
  const lanternGlowColors: number[] = []
  const flags: FlagGeometry[] = []

  // 红毯与金边、里圈一道米色纹：整场的地界
  pushFestivalRug(bodyPositions, bodyColors)

  // 礼物塔：三层盒从小到大往上码，顶上坐一盏大灯笼
  for (const box of GIFT_BOXES) pushTowerBox(bodyPositions, bodyColors, box)
  pushTowerLantern(bodyPositions, bodyColors, lanternGlowPositions, lanternGlowColors)

  // 高灯杆：杆脚石、红旗、两盏挑臂灯，杆顶再飘三条彩带
  pushMaypoleBase(bodyPositions, bodyColors)
  pushFlagpoleCap(bodyPositions, bodyColors, MAYPOLE)
  for (const arm of [1.24, 0.98]) {
    pushMaypoleArmLantern(bodyPositions, bodyColors, lanternGlowPositions, lanternGlowColors, arm)
  }
  flags.push(buildMaypoleFlag())
  for (let index = 0; index < STREAMERS.length; index++) flags.push(buildStreamerAt(index))

  // 三根矮灯杆：各顶一盏灯、挂一面小彩旗
  for (const [index, pole] of LANTERN_POLES.entries()) {
    pushShortLanternPole(bodyPositions, bodyColors, pole)
    pushShortPoleLantern(bodyPositions, bodyColors, lanternGlowPositions, lanternGlowColors, pole)
    flags.push(buildShortPoleFlag(index))
    pushGlow(glowPositions, glowColors, pole.x, pole.z, 0.3, GLOW_Y)
  }

  // 灯串：三根矮杆两两扯一条垂线，串上吊两盏小灯、挂三面彩旗
  for (let index = 0; index < LANTERN_POLES.length; index += 1) {
    pushLanternString(bodyPositions, bodyColors, lanternGlowPositions, lanternGlowColors, sway, index)
  }

  // 烟花架：木箱支三支火箭，箱底压土
  pushRocketRack(bodyPositions, bodyColors)
  for (const rocket of ROCKETS) pushRocket(bodyPositions, bodyColors, rocket)

  // 散落的礼盒：小盒也系蝴蝶结，脚下压土
  for (const gift of SCATTERED) pushScatteredGift(bodyPositions, bodyColors, gift)

  // 夜里的光池：塔与高杆各一团，矮杆各一小团
  pushGlow(glowPositions, glowColors, TOWER.x, TOWER.z, 0.58, GLOW_Y)
  pushGlow(glowPositions, glowColors, MAYPOLE.x, MAYPOLE.z, 0.44, GLOW_Y)

  pushSoftShadow(shadowPositions, [
    FESTIVAL_SHADOW.tower,
    FESTIVAL_SHADOW.maypole,
    ...LANTERN_POLES.map(shortPoleShadowSpot),
    FESTIVAL_SHADOW.rocketRack,
    ...SCATTERED.map(scatteredGiftShadowSpot),
  ])

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'festival-center-body', sway),
      shadow: buildingGeometryOf(shadowPositions, [], 'festival-center-shadow'),
      glow: buildingGeometryOf(glowPositions, glowColors, 'festival-center-glow'),
      doorGlow: buildingGeometryOf(lanternGlowPositions, lanternGlowColors, 'festival-center-lantern-glow'),
    },
    flags,
    trees: [],
  }
}
