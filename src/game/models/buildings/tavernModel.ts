/**
 * 酒馆（建成态）：精致帐篷当主帐，酒桶与酒坛、桌凳、招牌三件干活的家伙围着它 ——
 * 立桶开着出酒嘴、木杯接着新酒，桌上有杯有壶有一碟小食，桶底招牌挑在院心上空，
 * 大坛扎着布封（这院里唯一一处赤陶）。
 *
 * 与其它建筑同一套做法：帐篷复用 `tentModel.ts`、木桶复用 `kit/primitives.ts` 的 `pushBarrel`，
 * 明暗按三角形法线烘进顶点色，不依赖灯光。
 * 拆成三份几何 —— 本体、阴影、门洞暖光。全部只产出 `BufferGeometry`。
 */
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBarrel,
  pushBeam,
  pushDisc,
  pushPebble,
  pushPlaneDisc,
  pushRingBand,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { pushFence } from '@src/game/models/kit/fence'
import { buildingGeometryOf, localFrame, type Vec3 } from '@src/game/models/kit/geometry'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import {
  A_FRAME,
  BARREL,
  BARREL_LYING,
  FENCE,
  JAR,
  JAR_SMALL,
  PEBBLES,
  SIGN,
  TABLE,
  TAP_MUG,
  TENT,
  TREES,
  type SignSpot,
  type TableSpot,
} from '@src/game/models/buildings/tavernStyle'

const C = PALETTE

/** 建造态少哪几件家当：土垫脚与软阴影共用一份开关 */
export interface TavernItems {
  readonly lying: boolean
  readonly table: boolean
  readonly sign: boolean
  readonly jar: boolean
}

const ALL_ITEMS: TavernItems = { lying: true, table: true, sign: true, jar: true }

/** 局部坐标 → 世界（y 不变换）：桌凳与招牌共用一份 */
function frameOf(spot: { readonly x: number; readonly z: number; readonly yaw: number }): (
  lx: number,
  ly: number,
  lz: number,
) => Vec3 {
  const place = localFrame(spot.x, spot.z, spot.yaw)
  return (lx, ly, lz) => {
    const [x, z] = place(lx, lz)
    return [x, ly, z]
  }
}

/** 酒坛：鼓身子、细颈、扎绳布封 —— 赤陶一只，这院里唯一一处赤陶点缀；`scale` 缩出桌上的小壶 */
export function pushWineJar(
  positions: number[],
  colors: number[],
  spot: { readonly x: number; readonly z: number },
  scale = 1,
): void {
  pushBeam(positions, colors, [spot.x, BASE_Y, spot.z], [spot.x, BASE_Y + 0.1 * scale, spot.z], 0.055 * scale, C.band, 9, C.trim)
  pushBeam(positions, colors, [spot.x, BASE_Y + 0.1 * scale, spot.z], [spot.x, BASE_Y + 0.135 * scale, spot.z], 0.032 * scale, C.band, 8)
  pushRingBand(positions, colors, spot.x, spot.z, 0.032 * scale, 0.048 * scale, BASE_Y + 0.138 * scale, 9, C.rope, 1.04)
  pushDisc(positions, colors, spot.x, spot.z, 0.034 * scale, 8, BASE_Y + 0.146 * scale, C.canvasDeep, 1.05)
}

/** 立桶上的出酒嘴：桶腰伸出来一截深色木塞 */
export function pushTapSpout(positions: number[], colors: number[]): void {
  const tapY = BASE_Y + 0.1
  pushBeam(
    positions,
    colors,
    [BARREL.x + 0.09, tapY, BARREL.z],
    [BARREL.x + 0.15, tapY, BARREL.z],
    0.012,
    C.woodDark,
    6,
    C.door,
  )
}

/** 一块填空位的小石头：`index` 按 `PEBBLES` 表 —— 施工动画一块块落位时用 */
export function pushTavernPebble(positions: number[], colors: number[], index: number): void {
  const pebble = PEBBLES[index]
  if (pebble === undefined) return
  pushPebble(positions, colors, pebble.x, pebble.z, pebble.radius, pebble.radius * 0.8, C.stone, BASE_Y)
}

/** 一只木杯：杯身、口沿一圈、杯把，杯里一点酒沫 */
export function pushMug(
  positions: number[],
  colors: number[],
  x: number,
  z: number,
  y: number,
  yaw: number,
): void {
  pushBeam(positions, colors, [x, y, z], [x, y + 0.05, z], 0.022, C.woodLight, 8, C.endGrain)
  pushRingBand(positions, colors, x, z, 0.018, 0.027, y + 0.05, 8, C.woodDark, 1)
  pushPlaneDisc(positions, colors, [x, y + 0.051, z], [0, 1, 0], 0.019, 8, C.trim)
  // 杯把：两小截弯成半圈
  const hx = Math.cos(yaw)
  const hz = Math.sin(yaw)
  pushBeam(positions, colors, [x + hx * 0.022, y + 0.038, z + hz * 0.022], [x + hx * 0.04, y + 0.03, z + hz * 0.04], 0.005, C.woodDark, 4)
  pushBeam(positions, colors, [x + hx * 0.04, y + 0.03, z + hz * 0.04], [x + hx * 0.022, y + 0.014, z + hz * 0.022], 0.005, C.woodDark, 4)
}

/** 桌腿与横撑：先把架子立起来，桌面与凳子后上 */
export function pushTableFrame(positions: number[], colors: number[], spot: TableSpot): void {
  const at = frameOf(spot)
  for (const side of [-1, 1]) {
    const [x, , z] = at(side * 0.12, 0, 0)
    pushBeam(positions, colors, [x, BASE_Y, z], [x, BASE_Y + 0.15, z], 0.018, C.wood, 5, C.woodDark)
  }
  pushBeam(positions, colors, at(-0.12, BASE_Y + 0.05, 0), at(0.12, BASE_Y + 0.05, 0), 0.011, C.woodDark, 5)
}

/** 桌面三块厚板拼成：缝里看得出是拼的 */
export function pushTableTop(positions: number[], colors: number[], spot: TableSpot): void {
  const at = frameOf(spot)
  for (const off of [-0.062, 0, 0.062]) {
    const [x, , z] = at(0, 0, off)
    pushSlab(positions, colors, [x, BASE_Y + 0.155, z], [0.32, 0.022, 0.058], spot.yaw, C.woodLight)
  }
}

/** 一条长凳：沿桌长边摆在一侧，垫两条凳腿 */
export function pushTableBench(positions: number[], colors: number[], spot: TableSpot, side: -1 | 1): void {
  const at = frameOf(spot)
  const [x, , z] = at(0, 0, side * 0.19)
  pushSlab(positions, colors, [x, BASE_Y + 0.085, z], [0.28, 0.02, 0.06], spot.yaw, C.wood)
  for (const lx of [-0.1, 0.1]) {
    const [fx, , fz] = at(lx, 0, side * 0.19)
    pushBeam(positions, colors, [fx, BASE_Y, fz], [fx, BASE_Y + 0.08, fz], 0.014, C.woodDark, 5)
  }
}

/** 桌上的酒局：三只木杯、一只小壶、一碟小食 */
export function pushTableware(positions: number[], colors: number[], spot: TableSpot): void {
  const at = frameOf(spot)
  const top = BASE_Y + 0.166
  for (const [lx, lz, yaw] of [
    [-0.11, -0.03, 0.6],
    [0.1, 0.02, 2.3],
    [-0.02, 0.06, 4],
  ] as const) {
    const [mx, , mz] = at(lx, 0, lz)
    pushMug(positions, colors, mx, mz, top, spot.yaw + yaw)
  }
  const [jx, , jz] = at(0.05, 0, -0.05)
  pushWineJar(positions, colors, { x: jx, z: jz }, 0.55)
  const [px, , pz] = at(0.1, 0, -0.05)
  pushDisc(positions, colors, px, pz, 0.045, 8, top, C.woodLight, 1.05)
  pushPebble(positions, colors, px - 0.012, pz, 0.014, 0.012, C.fruit, top + 0.002)
  pushPebble(positions, colors, px + 0.014, pz + 0.008, 0.013, 0.011, C.fruitDark, top + 0.002)
  pushPebble(positions, colors, px, pz - 0.016, 0.013, 0.011, C.sprout, top + 0.002)
}

/** 桌凳：桌面三块厚板拼成 + 横撑 + 两条长凳；桌上三只木杯、一只小壶、一碟小食 */
export function pushTable(positions: number[], colors: number[], spot: TableSpot): void {
  pushTableFrame(positions, colors, spot)
  pushTableTop(positions, colors, spot)
  pushTableBench(positions, colors, spot, -1)
  pushTableBench(positions, colors, spot, 1)
  pushTableware(positions, colors, spot)
}

/** 一面桶底招牌：圆板 + 一圈桶箍浮雕，`normal` 是牌面朝向 */
function pushSignBoard(positions: number[], colors: number[], center: Vec3, normal: Vec3): void {
  pushBeam(
    positions,
    colors,
    [center[0] - normal[0] * 0.008, center[1] - normal[1] * 0.008, center[2] - normal[2] * 0.008],
    [center[0] + normal[0] * 0.008, center[1] + normal[1] * 0.008, center[2] + normal[2] * 0.008],
    0.11,
    C.wood,
    12,
    C.woodLight,
  )
  const face: Vec3 = [
    center[0] + normal[0] * 0.009,
    center[1] + normal[1] * 0.009,
    center[2] + normal[2] * 0.009,
  ]
  pushPlaneDisc(positions, colors, face, normal, 0.056, 9, C.woodDark)
  pushPlaneDisc(
    positions,
    colors,
    [face[0] + normal[0] * 0.001, face[1] + normal[1] * 0.001, face[2] + normal[2] * 0.001],
    normal,
    0.038,
    8,
    C.endGrain,
  )
}

/** 招牌杆：一根杆挑一条短臂 */
export function pushSignPost(positions: number[], colors: number[], spot: SignSpot): void {
  const at = frameOf(spot)
  const top = BASE_Y + spot.height
  pushBeam(positions, colors, [spot.x, BASE_Y * 0.6, spot.z], [spot.x, top, spot.z], 0.022, C.woodDark, 6, C.endGrain)
  const [ax, , az] = at(spot.arm, 0, 0)
  pushBeam(positions, colors, [spot.x, top - 0.02, spot.z], [ax, top - 0.02, az], 0.014, C.woodDark, 6)
}

/** 挂上臂下的桶底招牌：两根吊绳把牌吊住，绳头各打一个结 */
export function pushSignBoardHanging(positions: number[], colors: number[], spot: SignSpot): void {
  const at = frameOf(spot)
  const top = BASE_Y + spot.height
  const [ax, , az] = at(spot.arm, 0, 0)
  const boardY = top - 0.28
  const board: Vec3 = [ax, boardY, az]
  const normal: Vec3 = [-Math.sin(spot.yaw), 0, Math.cos(spot.yaw)]
  for (const side of [-1, 1]) {
    const [rx, , rz] = at(spot.arm - 0.02, top - 0.02, side * 0.07)
    pushBeam(positions, colors, [rx, top - 0.02, rz], [ax + normal[0] * side * 0.001, boardY + 0.085, az], 0.005, C.rope, 4)
    pushPebble(positions, colors, rx, rz, 0.013, 0.012, C.rope, top - 0.02)
  }
  pushSignBoard(positions, colors, board, normal)
}

/**
 * 招牌：一根杆挑一条短臂，一面桶底招牌用两根吊绳挂在臂下，牌面朝着来路。
 * `built` 为 false 牌还没挂，斜靠在杆脚。
 */
export function pushSign(positions: number[], colors: number[], spot: SignSpot, built = true): void {
  const at = frameOf(spot)
  pushSignPost(positions, colors, spot)
  if (!built) {
    // 牌还没挂：斜靠在杆脚
    const [bx, , bz] = at(0.16, 0, 0.12)
    const tilt: Vec3 = [0.42, 0.62, 0.66]
    const length = Math.hypot(...tilt)
    pushSignBoard(
      positions,
      colors,
      [bx, BASE_Y + 0.1, bz],
      [tilt[0] / length, tilt[1] / length, tilt[2] / length],
    )
    return
  }
  pushSignBoardHanging(positions, colors, spot)
}

/** A 字酒牌的一面板：斜立着，板面朝着来路 */
export function pushAFramePanel(
  positions: number[],
  colors: number[],
  spot: { readonly x: number; readonly z: number; readonly yaw: number },
  side: -1 | 1,
): void {
  const at = frameOf(spot)
  const [x, , z] = at(0, 0, side * 0.08)
  pushSlab(positions, colors, [x, BASE_Y + 0.12, z], [0.2, 0.014, 0.28], spot.yaw, C.woodLight, side * 0.95)
}

/** A 字酒牌的横档：把两面板拴住 */
export function pushAFrameBrace(
  positions: number[],
  colors: number[],
  spot: { readonly x: number; readonly z: number; readonly yaw: number },
): void {
  const at = frameOf(spot)
  pushBeam(positions, colors, at(-0.1, BASE_Y + 0.05, 0.05), at(-0.1, BASE_Y + 0.05, -0.05), 0.008, C.woodDark, 4)
}

/**
 * 院口的酒牌：两块板架成 A 字，横档拴着，板面朝着来路。
 * `built` 为 false 只立起一块板，另一块还躺在旁边。
 */
export function pushAFrameSign(
  positions: number[],
  colors: number[],
  spot: { readonly x: number; readonly z: number; readonly yaw: number },
  built = true,
): void {
  const at = frameOf(spot)
  pushAFramePanel(positions, colors, spot, -1)
  if (!built) {
    // 第二块板还平躺在旁边
    const [x, , z] = at(0.14, 0, 0.22)
    pushSlab(positions, colors, [x, BASE_Y + 0.01, z], [0.2, 0.014, 0.28], spot.yaw + 0.9, C.woodLight)
    return
  }
  pushAFramePanel(positions, colors, spot, 1)
  pushAFrameBrace(positions, colors, spot)
}

/** 家当脚下的踩实的土：只压在物件脚边，空地留草；`needs` 是这块土等哪件家当到场 */
export const TAVERN_PATCHES: readonly {
  readonly x: number
  readonly z: number
  readonly radius: number
  readonly sides: number
  readonly seed: number
  readonly needs?: 'table' | 'jar' | 'sign'
}[] = [
  { x: -0.36, z: 0.26, radius: 0.3, sides: 12, seed: 3, needs: 'table' },
  { x: 0.52, z: 0.2, radius: 0.2, sides: 12, seed: 5 },
  { x: 0.66, z: 0.12, radius: 0.12, sides: 10, seed: 11 },
  { x: 0.3, z: 0.52, radius: 0.17, sides: 10, seed: 7, needs: 'jar' },
  { x: SIGN.x - 0.08, z: SIGN.z + 0.06, radius: 0.13, sides: 10, seed: 9, needs: 'sign' },
]

/** 一片踩实的土：`index` 按 `TAVERN_PATCHES` 表 —— 施工动画一片片踩出时用 */
export function pushTavernPatch(positions: number[], colors: number[], index: number): void {
  const patch = TAVERN_PATCHES[index]
  if (patch === undefined) return
  pushDisc(positions, colors, patch.x, patch.z, patch.radius, patch.sides, PATCH_Y, C.dirt, 1, patch.seed)
}

/** 家当脚下的踩实的土：只压在物件脚边，空地留草；建造态只垫已到场的那几件 */
export function pushTavernDirt(positions: number[], colors: number[], items: TavernItems): void {
  TAVERN_PATCHES.forEach((patch, index) => {
    if (patch.needs === 'table' && !items.table) return
    if (patch.needs === 'jar' && !items.jar) return
    if (patch.needs === 'sign' && !items.sign) return
    pushTavernPatch(positions, colors, index)
  })
}

/** 脚下每件立着的家当各自的软阴影（树影由树那套自己画），位置与建成态共用 */
export const TAVERN_SHADOW = {
  tent: { x: TENT.x, z: TENT.z, radius: 1 },
  barrel: { x: BARREL.x, z: BARREL.z, radius: 0.32 },
  lying: { x: BARREL_LYING.x, z: BARREL_LYING.z, radius: 0.3 },
  table: { x: TABLE.x, z: TABLE.z, radius: 0.55 },
  sign: { x: SIGN.x, z: SIGN.z, radius: 0.3 },
  aframe: { x: A_FRAME.x, z: A_FRAME.z, radius: 0.26 },
  jar: { x: JAR.x, z: JAR.z, radius: 0.24 },
} as const

/**
 * 建造态只给工地上已经有的那几件，位置与建成态共用。
 */
export function pushTavernShadow(positions: number[], items: TavernItems = ALL_ITEMS): void {
  pushSoftShadow(positions, [
    TAVERN_SHADOW.tent,
    TAVERN_SHADOW.barrel,
    ...(items.lying ? [TAVERN_SHADOW.lying] : []),
    ...(items.table ? [TAVERN_SHADOW.table] : []),
    ...(items.sign ? [TAVERN_SHADOW.sign] : []),
    TAVERN_SHADOW.aframe,
    ...(items.jar ? [TAVERN_SHADOW.jar] : []),
  ])
}

/** 建一座酒馆（建成态）：位置都以格心为原点 */
export function buildTavernGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'living')
  // 立桶开着出酒嘴，木杯接着新酒
  pushBarrel(bodyPositions, bodyColors, BARREL)
  pushTapSpout(bodyPositions, bodyColors)
  pushMug(bodyPositions, bodyColors, TAP_MUG.x, TAP_MUG.z, BASE_Y, 2.6)
  // 横倒的酒桶，杯搁在桶腰上
  pushBarrel(bodyPositions, bodyColors, BARREL_LYING)
  pushMug(bodyPositions, bodyColors, BARREL_LYING.x, BARREL_LYING.z, BASE_Y + 2 * BARREL_LYING.radius, 1.4)
  pushWineJar(bodyPositions, bodyColors, JAR)
  pushWineJar(bodyPositions, bodyColors, JAR_SMALL, 0.62)
  pushTable(bodyPositions, bodyColors, TABLE)
  pushSign(bodyPositions, bodyColors, SIGN)
  pushAFrameSign(bodyPositions, bodyColors, A_FRAME)
  for (let index = 0; index < PEBBLES.length; index++) pushTavernPebble(bodyPositions, bodyColors, index)
  pushTavernDirt(bodyPositions, bodyColors, ALL_ITEMS)
  pushFence(bodyPositions, bodyColors, FENCE)

  const doorGlowPositions: number[] = []
  const doorGlowColors: number[] = []
  pushTentGlow(doorGlowPositions, doorGlowColors, TENT, tentSway, { floorY: GLOW_Y })

  const shadowPositions: number[] = []
  pushTavernShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'tavern-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'tavern-shadow'),
      doorGlow: buildingGeometryOf(doorGlowPositions, doorGlowColors, 'tavern-door-glow'),
    },
    flags: [],
    trees: TREES,
  }
}
