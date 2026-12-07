/**
 * 节庆中心（建成态）：红毯上一座三层礼物塔，塔前一塘篝火 —— 火光、光晕与地上几团光池是
 * 夜里那点热闹的来源；一圈灯杆扯着挂灯笼与彩旗的灯串，高灯杆顶挑红旗、飘三条彩带；
 * 塔边一架木箱支着三支烟花，毯子外散三只礼盒。只有这一态，没有工地阶段。
 * 灯串的绳是三段直梁拼的垂线；灯笼是压扁的鹅卵石加顶盖；彩旗与彩带都吃风（柔度烘进顶点）。
 * 拆三份几何 —— 本体、阴影、光池；火苗与旗面彩带各单挂一件。位置都以格心为原点。
 * 全部只产出 `BufferGeometry`，不含材质与场景。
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

/** 一盏灯笼：压扁的灯身 + 顶盖 + 底坠，`y` 是拴绳处（灯往下吊）；光核两层写进 `glow` */
function pushLantern(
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
function pushGiftBox(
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
function pushPennant(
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
function buildStreamer(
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
  pushDisc(bodyPositions, bodyColors, RUG.x, RUG.z, RUG.radius, 16, PATCH_Y, C.flag, 1, 5)
  pushRingBand(bodyPositions, bodyColors, RUG.x, RUG.z, RUG.rim, RUG.radius, PATCH_Y + 0.002, 16, C.pennant)
  pushRingBand(bodyPositions, bodyColors, RUG.x, RUG.z, RUG.inner, RUG.inner + 0.035, PATCH_Y + 0.002, 16, C.trim)

  // 礼物塔：三层盒从小到大往上码，顶上坐一盏大灯笼
  for (const box of GIFT_BOXES) {
    pushGiftBox(bodyPositions, bodyColors, [TOWER.x, box.y, TOWER.z], box.size, box.yaw, box.wrap, box.ribbon, true)
  }
  const towerTop = GIFT_BOXES[GIFT_BOXES.length - 1]!.y + GIFT_BOXES[GIFT_BOXES.length - 1]!.size[1]
  pushLantern(bodyPositions, bodyColors, lanternGlowPositions, lanternGlowColors, TOWER.x, towerTop + 0.36, TOWER.z, 0.095, 'flag')

  // 高灯杆：杆脚石、红旗、两盏挑臂灯，杆顶再飘三条彩带
  pushFlagpoleBase(bodyPositions, bodyColors, MAYPOLE)
  pushFlagpoleCap(bodyPositions, bodyColors, MAYPOLE)
  for (const arm of [1.24, 0.98]) {
    pushBeam(
      bodyPositions,
      bodyColors,
      [MAYPOLE.x, BASE_Y + arm, MAYPOLE.z],
      [MAYPOLE.x + 0.13, BASE_Y + arm - 0.02, MAYPOLE.z + 0.05],
      0.012,
      color('stick'),
      5,
    )
    pushLantern(bodyPositions, bodyColors, lanternGlowPositions, lanternGlowColors, MAYPOLE.x + 0.13, BASE_Y + arm - 0.02, MAYPOLE.z + 0.05, 0.075, 'flag')
  }
  flags.push(buildFlagGeometry(MAYPOLE, C.flag, C.flagLight))
  for (const [index, streamer] of STREAMERS.entries()) {
    const deep = color(PARTY[index % PARTY.length]!)
    const light = color(PARTY[(index + 1) % PARTY.length]!)
    flags.push(buildStreamer(MAYPOLE, MAYPOLE.yaw + streamer.yaw, streamer.length, deep, light))
  }

  // 三根矮灯杆：各顶一盏灯、挂一面小彩旗
  for (const [index, pole] of LANTERN_POLES.entries()) {
    pushBeam(bodyPositions, bodyColors, [pole.x, BASE_Y, pole.z], [pole.x, BASE_Y + pole.height, pole.z], 0.022, color('pole'), 6)
    pushCone(bodyPositions, bodyColors, pole.x, pole.z, 0.036, BASE_Y + pole.height - 0.01, 0.07, 6, color('cap'))
    pushLantern(bodyPositions, bodyColors, lanternGlowPositions, lanternGlowColors, pole.x, BASE_Y + pole.height - 0.07, pole.z, 0.085, 'flag')
    flags.push(
      buildFlagGeometry(
        { ...pole, length: 0.24, yaw: Math.atan2(-pole.z, -pole.x) + 0.6 },
        color(PARTY[(index + 1) % PARTY.length]!),
        color(PARTY[(index + 2) % PARTY.length]!),
      ),
    )
    pushGlow(glowPositions, glowColors, pole.x, pole.z, 0.3, GLOW_Y)
  }

  // 灯串：三根矮杆两两扯一条垂线，串上吊两盏小灯、挂三面彩旗 —— 都贴着外圈，不从塔顶过
  for (let index = 0; index < LANTERN_POLES.length; index += 1) {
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
      pushBeam(bodyPositions, bodyColors, from, to, 0.008, color('rope'), 5)
      from = to
    }
    for (const [slot, t] of [0.32, 0.68].entries()) {
      const at = point(t)
      pushLantern(
        bodyPositions,
        bodyColors,
        lanternGlowPositions,
        lanternGlowColors,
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
        bodyPositions,
        bodyColors,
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

  // 烟花架：木箱支三支火箭，箱底压土
  const rack: Vec3 = [ROCKET_RACK.x, BASE_Y, ROCKET_RACK.z]
  pushSlab(bodyPositions, bodyColors, [rack[0], BASE_Y + 0.06, rack[2]], [0.26, 0.12, 0.22], ROCKET_RACK.yaw, color('pole'))
  pushSlab(bodyPositions, bodyColors, [rack[0], BASE_Y + 0.075, rack[2]], [0.27, 0.03, 0.23], ROCKET_RACK.yaw, color('stick'))
  pushDisc(bodyPositions, bodyColors, rack[0], rack[2], 0.21, 10, PATCH_Y + 0.001, C.dirt)
  for (const rocket of ROCKETS) {
    const foot: Vec3 = [rack[0] + rocket.dx, BASE_Y + 0.12, rack[2] + rocket.dz]
    const head: Vec3 = [foot[0] + rocket.lean[0], BASE_Y + 0.5, foot[2] + rocket.lean[1]]
    pushBeam(bodyPositions, bodyColors, foot, head, 0.027, color(rocket.color), 6)
    pushCone(bodyPositions, bodyColors, head[0], head[2], 0.034, head[1] - 0.012, 0.07, 6, color('tip'))
    pushBeam(
      bodyPositions,
      bodyColors,
      [foot[0] - rocket.lean[0] * 0.6, BASE_Y + 0.02, foot[2] - rocket.lean[1] * 0.6],
      foot,
      0.007,
      color('stick'),
      5,
    )
  }

  // 散落的礼盒：小盒也系蝴蝶结，脚下压土
  for (const gift of SCATTERED) {
    pushGiftBox(bodyPositions, bodyColors, [gift.x, BASE_Y, gift.z], gift.size, gift.yaw, gift.wrap, gift.ribbon, true)
    pushDisc(bodyPositions, bodyColors, gift.x, gift.z, 0.15, 10, PATCH_Y + 0.001, C.dirt)
  }
  for (const pole of LANTERN_POLES) {
    pushDisc(bodyPositions, bodyColors, pole.x, pole.z, 0.11, 10, PATCH_Y + 0.001, C.dirt)
  }
  pushDisc(bodyPositions, bodyColors, MAYPOLE.x, MAYPOLE.z, 0.13, 10, PATCH_Y + 0.001, C.dirt)

  // 夜里的光池：塔与高杆各一团，矮杆各一小团
  pushGlow(glowPositions, glowColors, TOWER.x, TOWER.z, 0.58, GLOW_Y)
  pushGlow(glowPositions, glowColors, MAYPOLE.x, MAYPOLE.z, 0.44, GLOW_Y)

  pushSoftShadow(shadowPositions, [
    { x: TOWER.x, z: TOWER.z, radius: 0.32 },
    { x: MAYPOLE.x, z: MAYPOLE.z, radius: 0.11 },
    ...LANTERN_POLES.map((pole) => ({ x: pole.x, z: pole.z, radius: 0.09 })),
    { x: ROCKET_RACK.x, z: ROCKET_RACK.z, radius: 0.22 },
    ...SCATTERED.map((gift) => ({ x: gift.x, z: gift.z, radius: 0.15 })),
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
