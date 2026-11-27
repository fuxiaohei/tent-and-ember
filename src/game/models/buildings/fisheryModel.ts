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
import { BASE_Y, GLOW_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBeam,
  pushCone,
  pushDisc,
  pushPebble,
  pushRingBand,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { tri, quadSide } from '@src/game/models/kit/light'
import { pushFence } from '@src/game/models/kit/fence'
import { pushShadowDisc } from '@src/game/models/kit/shadow'
import { HEX_CORNERS } from '@src/game/core/hex/coords'
import { buildingGeometryOf, type Vec3 } from '@src/game/models/kit/geometry'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import {
  BARREL,
  BOLLARDS,
  BOXES,
  CATCH,
  DECK,
  DRY,
  NET,
  RAIL,
  TENT,
} from '@src/game/models/buildings/fisheryStyle'

const C = PALETTE
const R = DECK.radius
/** 台面抬离水面多高：底下要站得下八根墩子 */
const DECK_LIFT = 0.2
const DECK_TOP = BASE_Y + DECK_LIFT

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

/** 墩子：八根木桩从水里撑到台面底下，桩腰拉一道横撑 —— 台子是架空的，不是浮着的 */
export function pushPilings(positions: number[], colors: number[]): void {
  const bottom = 0.004
  const top = DECK_TOP - DECK.thickness + 0.02
  const count = 8
  const spots = Array.from({ length: count }, (_, index) => {
    const angle = Math.PI / 8 + (index / count) * Math.PI * 2
    return { x: Math.cos(angle) * R * 0.99, z: Math.sin(angle) * R * 0.99, angle }
  })
  for (const [index, spot] of spots.entries()) {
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
  // 横撑：相邻两根桩之间一道，离水一掌高
  for (let index = 0; index < count; index++) {
    const a = spots[index]!
    const b = spots[(index + 1) % count]!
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
    const half = R - Math.abs(z) * 0.0
    pushBeam(positions, colors, [-half * 0.82, y + 0.002, z], [half * 0.82, y + 0.002, z], 0.008, C.woodDark, 5)
  }
}

/** 晾网架：两根立柱、一根横梁，网挂在梁下，脚上缀着两个浮子 */
export function pushNetRack(
  positions: number[],
  colors: number[],
  spot: typeof NET,
): void {
  const cos = Math.cos(spot.yaw)
  const sin = Math.sin(spot.yaw)
  const at = (lx: number, lz: number): [number, number] => [
    spot.x + lx * cos - lz * sin,
    spot.z + lx * sin + lz * cos,
  ]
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

/**
 * 一条鱼：纺锤形的身子（鼻尖 → 头 → 最宽处 → 尾柄）+ 背鳍 + 分叉的尾鳍。
 * 身子是六棱的：从上面看是个细长的椭圆，不再是一个菱形片。
 * 默认平摊在台面上；`vertical` 时头朝下、尾巴挂在绳上。
 */
export function pushFish(
  positions: number[],
  colors: number[],
  spot: {
    readonly x: number
    readonly z: number
    readonly y: number
    readonly yaw: number
    readonly length: number
    readonly width: number
    readonly tone?: 0 | 1
    readonly vertical?: boolean
  },
): void {
  const dx = Math.cos(spot.yaw)
  const dz = Math.sin(spot.yaw)
  const dir: Vec3 = spot.vertical ? [0, -1, 0] : [dx, 0, dz]
  const side: Vec3 = spot.vertical ? [dx, 0, dz] : [dz, 0, -dx]
  const up: Vec3 = spot.vertical ? [-dz, 0, dx] : [0, 1, 0]
  const half = spot.width / 2
  const thick = spot.width * 0.5
  const at = (along: number, off: number, lift: number): Vec3 => [
    spot.x + dir[0] * along + side[0] * off + up[0] * lift,
    spot.y + dir[1] * along + side[1] * off + up[1] * lift,
    spot.z + dir[2] * along + side[2] * off + up[2] * lift,
  ]
  const L = spot.length
  const sides = 6
  const ring = (along: number, widthScale: number, thickScale: number): Vec3[] =>
    Array.from({ length: sides }, (_, index) => {
      const angle = (index / sides) * Math.PI * 2
      return at(along, Math.cos(angle) * half * widthScale, Math.sin(angle) * thick * thickScale)
    })
  const body = spot.tone === 1 ? C.fishDark : C.fish
  const hintAt = (index: number): Vec3 => {
    const angle = (index / sides) * Math.PI * 2
    return [
      side[0] * Math.cos(angle) + up[0] * Math.sin(angle),
      side[1] * Math.cos(angle) + up[1] * Math.sin(angle),
      side[2] * Math.cos(angle) + up[2] * Math.sin(angle),
    ]
  }

  const nose = at(L * 0.5, 0, 0)
  const head = ring(L * 0.32, 0.62, 0.68)
  const wide = ring(L * 0.04, 1, 1)
  const rear = ring(-L * 0.26, 0.46, 0.5)
  const stem = at(-L * 0.4, 0, 0)

  for (let index = 0; index < sides; index++) {
    const next = (index + 1) % sides
    // 鼻尖 → 头
    tri(positions, colors, nose, head[index]!, head[next]!, body, 1, dir)
    // 头 → 最宽 → 尾柄
    quadSide(positions, colors, head[index]!, head[next]!, wide[next]!, wide[index]!, body, 1, hintAt(index))
    quadSide(positions, colors, wide[index]!, wide[next]!, rear[next]!, rear[index]!, body, 0.94, hintAt(index))
    tri(positions, colors, rear[index]!, stem, rear[next]!, body, 0.9, [-dir[0], -dir[1], -dir[2]])
  }

  // 尾鳍：分叉的两片，顺着身子所在的平面铺开
  const tailLeft = at(-L * 0.66, half * 1.1, 0)
  const tailRight = at(-L * 0.66, -half * 1.1, 0)
  const notch = at(-L * 0.5, 0, 0)
  tri(positions, colors, stem, tailLeft, notch, C.fishDark, 1, up)
  tri(positions, colors, stem, notch, tailRight, C.fishDark, 1, up)

  // 背鳍：最宽处背后立一片小三角
  const finFront = at(L * 0.12, 0, thick * 0.92)
  const finBack = at(-L * 0.12, 0, thick * 0.9)
  const finTop = at(-L * 0.02, 0, thick + L * 0.12)
  tri(positions, colors, finFront, finTop, finBack, C.fishDark, 1, up)
}

/** 晒鱼架：两根矮柱、一根绳，三条鱼倒挂在绳上晾着 */
export function pushDryRack(
  positions: number[],
  colors: number[],
  spot: typeof DRY,
): void {
  const cos = Math.cos(spot.yaw)
  const sin = Math.sin(spot.yaw)
  const at = (lx: number, lz: number): [number, number] => [
    spot.x + lx * cos - lz * sin,
    spot.z + lx * sin + lz * cos,
  ]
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
  // 三条鱼倒挂着：尾巴挂在绳上，头朝下
  for (const [index, side] of [-1, 0, 1].entries()) {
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
}

/** 鱼箱：敞口的矮木箱，里头两条鱼只露出尾巴 */
export function pushFishBox(
  positions: number[],
  colors: number[],
  spot: { readonly x: number; readonly z: number; readonly yaw: number },
): void {
  const size = 0.17
  const height = 0.085
  const cos = Math.cos(spot.yaw)
  const sin = Math.sin(spot.yaw)
  const at = (lx: number, lz: number): [number, number] => [
    spot.x + lx * cos - lz * sin,
    spot.z + lx * sin + lz * cos,
  ]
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

/** 渔获：几条鱼摊在台面上，身子是一个扁圆、尾巴翘起来 */
export function pushCatch(
  positions: number[],
  colors: number[],
  spots: typeof CATCH,
): void {
  for (const spot of spots) {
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
}

/** 鱼桶：木桶里插着两条鱼，桶腰两道箍 */
export function pushFishBarrel(positions: number[], colors: number[], spot: typeof BARREL): void {
  const y0 = BASE_Y + 0.003
  const top = y0 + spot.height
  pushBeam(positions, colors, [spot.x, y0, spot.z], [spot.x, top, spot.z], spot.radius, C.wood, 10, C.endGrain)
  for (const level of [0.24, 0.72]) {
    pushBeam(
      positions,
      colors,
      [spot.x, y0 + spot.height * level, spot.z],
      [spot.x, y0 + spot.height * (level + 0.08), spot.z],
      spot.radius * 1.05,
      C.woodDark,
      10,
    )
  }
  // 桶口的鱼：横在桶沿上，尾巴搭在外头
  pushFish(positions, colors, {
    x: spot.x,
    z: spot.z,
    y: top + 0.012,
    yaw: 0.6,
    length: 0.12,
    width: 0.05,
    tone: 0,
  })
}

/** 系缆桩：一根矮桩、顶上削圆，绳绕两圈在桩腰 */
export function pushBollards(
  positions: number[],
  colors: number[],
  spots: typeof BOLLARDS,
): void {
  for (const spot of spots) {
    const top = BASE_Y + 0.1
    pushBeam(positions, colors, [spot.x, BASE_Y, spot.z], [spot.x, top, spot.z], 0.016, C.wood, 6, C.endGrain)
    pushCone(positions, colors, spot.x, spot.z, 0.019, top - 0.002, 0.022, 6, C.woodLight)
    for (const level of [0.03, 0.05]) {
      pushRingBand(positions, colors, spot.x, spot.z, 0.016, 0.028, BASE_Y + level, 8, C.rope)
    }
  }
}

/** 台面上的软阴影：帐篷、网架、鱼箱各一小片，压在台面往上一点 */
export function pushFisheryShadow(positions: number[], scope: { net?: boolean; boxes?: boolean } = {}): void {
  const spots = [{ x: TENT.x, z: TENT.z, radius: 0.8 }]
  if (scope.net !== false) spots.push({ x: NET.x, z: NET.z, radius: 0.3 })
  if (scope.boxes !== false) spots.push({ x: -0.4, z: 0.22, radius: 0.3 })
  for (const spot of spots) {
    for (const scale of [1, 0.62]) {
      pushShadowDisc(positions, spot.x, spot.z, DECK_TOP + 0.002, 0.46 * spot.radius * scale)
    }
  }
}

/** 把一段顶点的 y 整体抬高：台面及其上的家当都按 BASE_Y 画，最后一起抬到墩子上 */
function liftVertices(positions: number[], fromVertex: number, lift: number): void {
  for (let index = fromVertex * 3 + 1; index < positions.length; index += 3) {
    positions[index]! += lift
  }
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
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'work4')
  pushFence(bodyPositions, bodyColors, RAIL)
  pushNetRack(bodyPositions, bodyColors, NET)
  pushDryRack(bodyPositions, bodyColors, DRY)
  for (const box of BOXES) pushFishBox(bodyPositions, bodyColors, box)
  pushCatch(bodyPositions, bodyColors, CATCH)
  pushFishBarrel(bodyPositions, bodyColors, BARREL)
  pushBollards(bodyPositions, bodyColors, BOLLARDS)
  liftVertices(bodyPositions, deckStart, DECK_LIFT)

  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushTentGlow(glowPositions, glowColors, TENT, tentSway, { lift: DECK_LIFT, floorY: DECK_TOP - 0.006 })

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
