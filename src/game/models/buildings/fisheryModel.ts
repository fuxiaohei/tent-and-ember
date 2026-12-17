/**
 * 渔场（建成态）：整格一块六边形木台，用一圈木桩墩子架在水面上 —— 台面就是「院子」，
 * 帐篷立在台子后侧，护栏只拦左右两侧；右前晾着渔网、左前码着鱼箱、前缘三根系缆桩上绕着绳。
 *
 * 尺寸按一格地（`HEX_SIZE = 1`）量：木台外接圆 0.84、抬到 0.14（下面一圈 8 根桩），护栏 0.78，
 * 台面上所有家当都不出台面；帐篷半径 0.36、高 0.86，把台面让给渔网和鱼箱。
 *
 * 与其它建筑同一套做法：帐篷复用 `tentModel.ts`，护栏复用 `kit/fence.ts`，
 * 明暗按三角形法线烘进顶点色，不依赖灯光。台子漂在水上，所以没有树（`trees: []`）。
 * 拆成三份几何 —— 本体、阴影、门洞暖光。全部只产出 `BufferGeometry`，不含材质与场景。
 */
import { BASE_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBarrel,
  pushBeam,
  pushCone,
  pushDisc,
  pushPebble,
  pushRingBand,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { tri, quadSide } from '@src/game/models/kit/light'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { HEX_CORNERS } from '@src/game/core/hex/coords'
import { buildingGeometryOf, localFrame } from '@src/game/models/kit/geometry'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushFish } from '@src/game/models/parts/fishModel'
import { pushTent, pushTentGlow, tentSwayRanges, type TentSway } from '@src/game/models/parts/tentModel'
import {
  BARREL,
  BOLLARDS,
  BOXES,
  CATCH,
  DECK,
  DRY,
  FISHERY_TENT,
  NET,
  RAIL,
  TENT,
} from '@src/game/models/buildings/fisheryStyle'

const C = PALETTE
const R = DECK.radius
/** 台面抬离水面多高：底下要站得下八根墩子；地基 / 建造中 / 建成态共用 */
export const DECK_LIFT = 0.2
/** 台面高度（地面 + 抬升）：台上的家当与阴影都压在这一层 */
export const DECK_TOP = BASE_Y + DECK_LIFT

/** 台面的六个角（按格子的六边形方向，尖角朝 ±z） */
const CORNERS: readonly { readonly x: number; readonly z: number }[] = HEX_CORNERS.map((point) => ({
  x: point.x * R,
  z: point.z * R,
}))

/** 台面的半宽：某个 x 上台子还能伸到多远的 z（六条斜边） */
const halfDepthAt = (x: number): number => R - Math.abs(x) * 0.5774

/** 一圈六条边往里收多深：`inset` 是缩进量，返回收进来的六个角 */
const insetCorners = (inset: number): { x: number; z: number }[] =>
  CORNERS.map((point) => ({ x: point.x * (1 - inset / R), z: point.z * (1 - inset / R) }))

/** 台子压在水上的一圈暗色：水比台面深，台子底下才立得住 */
export function pushWaterShadow(positions: number[], colors: number[]): void {
  for (let index = 0; index < 6; index++) {
    const a = CORNERS[index]!
    const b = CORNERS[(index + 1) % 6]!
    tri(
      positions,
      colors,
      [0, 0.003, 0],
      [a.x * 1.05, 0.003, a.z * 1.05],
      [b.x * 1.05, 0.003, b.z * 1.05],
      C.water,
      1,
      [0, 1, 0],
    )
  }
}

/** 八根墩子的落点：按圆周均分，尖角错开半格 */
const PILING_COUNT = 8
const PILING_SPOTS = Array.from({ length: PILING_COUNT }, (_, index) => {
  const angle = Math.PI / 8 + (index / PILING_COUNT) * Math.PI * 2
  return { x: Math.cos(angle) * R * 0.99, z: Math.sin(angle) * R * 0.99, angle }
})

/** 一根墩子：木桩从水里撑到台面底下，桩顶一圈垫木 —— 施工动画一根根打桩时用 */
export function pushPilingAt(positions: number[], colors: number[], index: number): void {
  const spot = PILING_SPOTS[index]
  if (spot === undefined) return
  const bottom = 0.004
  const top = DECK_TOP - DECK.thickness + 0.02
  pushBeam(
    positions,
    colors,
    [spot.x, bottom, spot.z],
    [spot.x, top + 0.02, spot.z],
    0.038,
    index % 2 === 0 ? C.woodDark : C.wood,
    6,
    C.endGrain,
  )
  // 桩顶的一圈垫木：台面压在它上面
  pushDisc(positions, colors, spot.x, spot.z, 0.05, 6, top, C.wood, 1.02)
}

/** 墩子的横撑：相邻两根桩之间一道，离水一掌高 */
export function pushPilingBraces(positions: number[], colors: number[]): void {
  for (let index = 0; index < PILING_COUNT; index++) {
    const a = PILING_SPOTS[index]!
    const b = PILING_SPOTS[(index + 1) % PILING_COUNT]!
    pushBeam(
      positions,
      colors,
      [a.x, 0.1, a.z],
      [b.x, 0.1, b.z],
      0.011,
      C.woodDark,
      5,
    )
  }
}

/** 墩子：八根木桩从水里撑到台面底下，桩腰拉一道横撑 —— 台子是架空的，不是浮着的 */
export function pushPilings(positions: number[], colors: number[]): void {
  for (let index = 0; index < PILING_COUNT; index++) pushPilingAt(positions, colors, index)
  pushPilingBraces(positions, colors)
}

/** 爬梯：挂在台子前右那条边上，两轨三档 —— 一眼就看出台面离水有多高 */
export function pushLadder(positions: number[], colors: number[]): void {
  const angle = Math.PI / 3
  const nx = Math.cos(angle)
  const nz = Math.sin(angle)
  const tx = -Math.sin(angle)
  const tz = Math.cos(angle)
  const radius = R * 1.02
  const at = (side: number, y: number): [number, number, number] => [
    nx * radius + tx * side * 0.08,
    y,
    nz * radius + tz * side * 0.08,
  ]
  for (const side of [-1, 1]) {
    const [x0, , z0] = at(side, 0.01)
    const [x1, , z1] = at(side, DECK_TOP + 0.02)
    pushBeam(positions, colors, [x0, 0.01, z0], [x1, DECK_TOP + 0.02, z1], 0.01, C.woodLight, 5, C.endGrain)
  }
  for (const y of [0.07, 0.13, 0.19]) {
    const [ax, , az] = at(-1, y)
    const [bx, , bz] = at(1, y)
    pushBeam(positions, colors, [ax, y, az], [bx, y, bz], 0.008, C.wood, 5)
  }
}

/** 木台：台面 + 边缘压条 + 侧裙 + 板缝（画在 BASE_Y 上，整块随台面一起抬） */
export function pushDeck(positions: number[], colors: number[]): void {
  const y = BASE_Y

  // 台面：一条条木板顺着 z 铺过去，深浅两色交替，缝就是板缝
  const plankWidth = 0.12
  const strips = Math.round((R * 2) / plankWidth)
  for (let index = 0; index < strips; index++) {
    const x0 = -R + (index / strips) * R * 2
    const x1 = -R + ((index + 1) / strips) * R * 2
    const z0 = halfDepthAt(x0)
    const z1 = halfDepthAt(x1)
    quadSide(
      positions,
      colors,
      [x0, y, -z0],
      [x1, y, -z1],
      [x1, y, z1],
      [x0, y, z0],
      index % 2 === 0 ? C.wood : C.woodLight,
      1,
      [0, 1, 0],
    )
  }

  // 边缘压条：往里收一圈的深色带
  const inner = insetCorners(DECK.edge)
  for (let index = 0; index < 6; index++) {
    const a = CORNERS[index]!
    const b = CORNERS[(index + 1) % 6]!
    const ia = inner[index]!
    const ib = inner[(index + 1) % 6]!
    quadSide(
      positions,
      colors,
      [a.x, y + 0.001, a.z],
      [b.x, y + 0.001, b.z],
      [ib.x, y + 0.001, ib.z],
      [ia.x, y + 0.001, ia.z],
      C.woodDark,
      1,
      [0, 1, 0],
    )
  }

  // 侧裙：台面的厚度，底下接着墩子
  for (let index = 0; index < 6; index++) {
    const a = CORNERS[index]!
    const b = CORNERS[(index + 1) % 6]!
    quadSide(
      positions,
      colors,
      [a.x, y - DECK.thickness, a.z],
      [b.x, y - DECK.thickness, b.z],
      [b.x, y, b.z],
      [a.x, y, a.z],
      C.woodDark,
      0.9,
      [a.x, 0, a.z],
    )
  }

  // 两道横板压在台面上：台子不是一根根拼的，是几段板钉起来的
  for (const z of [-0.42, 0.34]) {
    const half = R
    pushBeam(positions, colors, [-half * 0.82, y + 0.002, z], [half * 0.82, y + 0.002, z], 0.008, C.woodDark, 5)
  }
}

/** 晾网架的架身：两根立柱、一根横梁 */
export function pushNetRackFrame(
  positions: number[],
  colors: number[],
  spot: typeof NET,
): void {
  const at = localFrame(spot.x, spot.z, spot.yaw)
  const half = spot.width / 2
  const top = BASE_Y + spot.height

  for (const side of [-1, 1]) {
    const [x, z] = at(side * half, 0)
    pushBeam(positions, colors, [x, BASE_Y, z], [x, top, z], 0.014, C.wood, 6, C.endGrain)
    pushCone(positions, colors, x, z, 0.017, top - 0.002, 0.02, 6, C.woodLight)
  }
  const [bx0, bz0] = at(-half - 0.02, 0)
  const [bx1, bz1] = at(half + 0.02, 0)
  pushBeam(positions, colors, [bx0, top, bz0], [bx1, top, bz1], 0.011, C.woodDark, 6)
}

/** 晾网架上挂的网：五根竖线、三根横线，脚上缀着两个浮子 */
export function pushNetRackNet(
  positions: number[],
  colors: number[],
  spot: typeof NET,
): void {
  const at = localFrame(spot.x, spot.z, spot.yaw)
  const half = spot.width / 2
  const top = BASE_Y + spot.height

  // 网：五根竖线、三根横线，绳色比木头浅一点
  for (let index = 0; index < 6; index++) {
    const lx = -half + (index / 5) * spot.width
    const [x, z] = at(lx, 0)
    pushBeam(positions, colors, [x, top, z], [x, BASE_Y + 0.03, z], 0.0035, C.rope, 4)
  }
  for (let index = 0; index < 3; index++) {
    const y = top - 0.05 - index * 0.055
    const [x0, z0] = at(-half + 0.02, 0)
    const [x1, z1] = at(half - 0.02, 0)
    pushBeam(positions, colors, [x0, y, z0], [x1, y, z1], 0.0035, C.rope, 4)
  }
  // 浮子：网脚的两颗木球
  pushPebble(positions, colors, at(-half + 0.02, 0)[0], at(-half + 0.02, 0)[1], 0.02, 0.016, C.woodLight, BASE_Y + 0.004)
  pushPebble(positions, colors, at(half - 0.02, 0)[0], at(half - 0.02, 0)[1], 0.02, 0.016, C.woodLight, BASE_Y + 0.004)
}

/** 晒鱼架的架身：两根矮柱拉一根微微下垂的绳 */
export function pushDryRackFrame(
  positions: number[],
  colors: number[],
  spot: typeof DRY,
): void {
  const at = localFrame(spot.x, spot.z, spot.yaw)
  const half = spot.width / 2
  const top = BASE_Y + spot.height
  for (const side of [-1, 1]) {
    const [x, z] = at(side * half, 0)
    pushBeam(positions, colors, [x, BASE_Y, z], [x, top, z], 0.012, C.wood, 6, C.endGrain)
  }
  // 绳：两头系在柱顶，中间微微下垂（两段折线）
  const [ax, az] = at(-half, 0)
  const [cx, cz] = at(0, 0)
  const [bx, bz] = at(half, 0)
  pushBeam(positions, colors, [ax, top, az], [cx, top - 0.02, cz], 0.004, C.rope, 4)
  pushBeam(positions, colors, [cx, top - 0.02, cz], [bx, top, bz], 0.004, C.rope, 4)
}

/** 晒鱼架上倒挂的一条鱼：尾巴挂在绳上，头朝下；`index` 按左中右 */
export function pushDryRackFish(
  positions: number[],
  colors: number[],
  spot: typeof DRY,
  index: number,
): void {
  const side = ([-1, 0, 1] as const)[index]
  if (side === undefined) return
  const at = localFrame(spot.x, spot.z, spot.yaw)
  const top = BASE_Y + spot.height
  const [x, z] = at((side * spot.width) / 2.6, 0)
  const ropeY = top - 0.02 - (index === 1 ? 0.012 : 0)
  const length = 0.12
  pushFish(positions, colors, {
    x,
    z,
    y: ropeY - length * 0.62,
    yaw: spot.yaw + Math.PI / 2,
    length,
    width: 0.05,
    tone: index === 1 ? 1 : 0,
    vertical: true,
  })
}

/** 鱼箱：敞口的矮木箱，里头两条鱼只露出尾巴 */
export function pushFishBox(
  positions: number[],
  colors: number[],
  spot: { readonly x: number; readonly z: number; readonly yaw: number },
): void {
  const size = 0.17
  const height = 0.085
  const at = localFrame(spot.x, spot.z, spot.yaw)
  const half = size / 2
  // 底板与四壁
  const [bx, bz] = at(0, 0)
  pushSlab(positions, colors, [bx, BASE_Y + 0.008, bz], [size, 0.012, size], spot.yaw, C.woodDark)
  for (const side of [-1, 1]) {
    const [fx, fz] = at(0, side * half)
    pushSlab(positions, colors, [fx, BASE_Y + height / 2 + 0.01, fz], [size, height, 0.012], spot.yaw, C.wood)
    const [sx, sz] = at(side * half, 0)
    pushSlab(positions, colors, [sx, BASE_Y + height / 2 + 0.01, sz], [0.012, height, size], spot.yaw, C.wood)
  }
  // 鱼：箱里躺着两条，尾巴翘过箱沿
  for (const [index, side] of [-0.03, 0.03].entries()) {
    const [x, z] = at(side, (index - 0.5) * 0.02)
    pushFish(positions, colors, {
      x,
      z,
      y: BASE_Y + 0.036,
      yaw: spot.yaw + (index === 0 ? 0.35 : -0.4),
      length: 0.13,
      width: 0.055,
      tone: index === 0 ? 0 : 1,
    })
  }
}

/** 摊在台面上的一条渔获：身子是一个扁圆、尾巴翘起来；`index` 按 `CATCH` 表 */
export function pushCatchAt(positions: number[], colors: number[], index: number): void {
  const spot = CATCH[index]
  if (spot === undefined) return
  pushFish(positions, colors, {
    x: spot.x,
    z: spot.z,
    y: BASE_Y + 0.014,
    yaw: spot.yaw,
    length: 0.11,
    width: 0.05,
    tone: spot.tone,
  })
}

/** 鱼桶：木桶里插着两条鱼，桶腰两道箍 */
export function pushFishBarrel(positions: number[], colors: number[], spot: typeof BARREL): void {
  pushBarrel(positions, colors, { ...spot, top: 'none' })
  // 桶口的鱼：横在桶沿上，尾巴搭在外头
  pushFish(positions, colors, {
    x: spot.x,
    z: spot.z,
    y: BASE_Y + 0.003 + BARREL.height + 0.012,
    yaw: 0.6,
    length: 0.12,
    width: 0.05,
    tone: 0,
  })
}

/** 一根系缆桩：矮桩顶上削圆，绳绕两圈在桩腰 */
export function pushBollardAt(positions: number[], colors: number[], index: number): void {
  const spot = BOLLARDS[index]
  if (spot === undefined) return
  const top = BASE_Y + 0.1
  pushBeam(positions, colors, [spot.x, BASE_Y, spot.z], [spot.x, top, spot.z], 0.016, C.wood, 6, C.endGrain)
  pushCone(positions, colors, spot.x, spot.z, 0.019, top - 0.002, 0.022, 6, C.woodLight)
  for (const level of [0.03, 0.05]) {
    pushRingBand(positions, colors, spot.x, spot.z, 0.016, 0.028, BASE_Y + level, 8, C.rope)
  }
}

/** 台面上的软阴影：帐篷、网架、鱼箱各一小片，压在台面往上一点 */
export const FISHERY_SHADOW = {
  tent: { x: TENT.x, z: TENT.z, radius: 0.8 },
  net: { x: NET.x, z: NET.z, radius: 0.3 },
  boxes: { x: -0.4, z: 0.22, radius: 0.3 },
} as const

export function pushFisheryShadow(positions: number[], scope: { net?: boolean; boxes?: boolean } = {}): void {
  const spots: readonly { readonly x: number; readonly z: number; readonly radius: number }[] = [
    FISHERY_SHADOW.tent,
    ...(scope.net === false ? [] : [FISHERY_SHADOW.net]),
    ...(scope.boxes === false ? [] : [FISHERY_SHADOW.boxes]),
  ]
  pushSoftShadow(positions, spots, DECK_TOP + 0.002)
}

/** 把一段顶点的 y 整体抬高：台面及其上的家当都按 BASE_Y 画，最后一起抬到墩子上 */
export function liftVertices(positions: number[], fromVertex: number, lift: number): void {
  for (let index = fromVertex * 3 + 1; index < positions.length; index += 3) {
    positions[index]! += lift
  }
}

/** 门洞暖光：跟着帐篷的摆动顶点走，整块抬到台面上 */
export function pushFisheryGlow(positions: number[], colors: number[], tentSway: TentSway): void {
  pushTentGlow(positions, colors, TENT, tentSway, { lift: DECK_LIFT, floorY: DECK_TOP - 0.006 })
}

/** 建一座渔场（建成态）：位置都以格心为原点 */
export function buildFisheryGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  // 水面与墩子留在水面高度，剩下的整块台子最后一起抬上去
  pushWaterShadow(bodyPositions, bodyColors)
  pushPilings(bodyPositions, bodyColors)
  pushLadder(bodyPositions, bodyColors)
  const deckStart = bodyPositions.length / 3

  pushDeck(bodyPositions, bodyColors)
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'work4', FISHERY_TENT)
  pushFence(bodyPositions, bodyColors, RAIL)
  pushNetRackFrame(bodyPositions, bodyColors, NET)
  pushNetRackNet(bodyPositions, bodyColors, NET)
  pushDryRackFrame(bodyPositions, bodyColors, DRY)
  for (let index = 0; index < 3; index++) pushDryRackFish(bodyPositions, bodyColors, DRY, index)
  for (const box of BOXES) pushFishBox(bodyPositions, bodyColors, box)
  for (let index = 0; index < CATCH.length; index++) pushCatchAt(bodyPositions, bodyColors, index)
  pushFishBarrel(bodyPositions, bodyColors, BARREL)
  for (let index = 0; index < BOLLARDS.length; index++) pushBollardAt(bodyPositions, bodyColors, index)
  liftVertices(bodyPositions, deckStart, DECK_LIFT)

  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushFisheryGlow(glowPositions, glowColors, tentSway)

  const shadowPositions: number[] = []
  pushFisheryShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'fishery-body', [
        ...tentSwayRanges(tentSway, TENT, DECK_LIFT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'fishery-shadow'),
      doorGlow: buildingGeometryOf(glowPositions, glowColors, 'fishery-door-glow'),
    },
    flags: [],
    trees: [],
  }
}
