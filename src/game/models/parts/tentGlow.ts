/**
 * 门窗与暖光：门洞、门口光池、窗里透出的暖光，以及缝在帆布上的方窗 / 圆窗。
 */
import { Color } from 'three/webgpu'
import { quadSide } from '@src/game/models/kit/light'
import { BASE_Y } from '@src/game/models/kit/palette'
import { pushBeam, pushPlaneDisc } from '@src/game/models/kit/primitives'
import { TAU, cross, normalize, type Vec3 } from '@src/game/models/kit/geometry'
import type { TentFabric } from './tentPalette'
import { C, tentDoorAngle, tentRadius, type TentShape, type TentSway } from './tentRecipe'

/** 门洞暖光的颜色：一盏搁在地上的灯透出来的暖黄 */
export const DOOR_GLOW_TINT = new Color('#ffb066')

/** 门洞暖光贴在哪儿：水上的帐篷整顶被抬到平台上，光池也得跟着上平台面 */
export interface DoorGlowPlacement {
  /** 帐篷整顶抬高的量（默认在地上） */
  readonly lift?: number
  /** 门口那片光池画在哪个高度（默认贴在网格线之上） */
  readonly floorY?: number
}

/**
 * 帐篷透出来的光：三片加色的暖色 ——
 * - **门洞里那一片**：下亮上暗，像帐里搁着一盏低处的灯，越往上越暗；
 * - **门口地上的一片光池**：从裙边外沿往外淡出去，是灯洒在门前地上的一小滩；
 * - **窗里那一片**（有窗的两档才有）：从窗心往外淡，木头窗棂 / 麻绳十字压在光前面。
 *
 * 都用加色混合（材质那边管），白天把透明度压到 0。
 * 都不动：门帘在风里晃，灯光不跟着晃。
 */
export function pushTentGlow(
  positions: number[],
  colors: number[],
  shape: TentShape,
  tent: TentSway,
  placement: DoorGlowPlacement = {},
): void {
  const doorHalf = tent.doorHalf
  const lift = placement.lift ?? 0
  const floorY = placement.floorY ?? BASE_Y - 0.008
  const doorAngle = tentDoorAngle(shape)
  const push = (point: Vec3, level: number): void => {
    positions.push(point[0], point[1], point[2])
    colors.push(DOOR_GLOW_TINT.r * level, DOOR_GLOW_TINT.g * level, DOOR_GLOW_TINT.b * level)
  }

  // 门洞里的光：四行，往上越来越暗
  const rows = [
    { t: 0.02, half: doorHalf * 0.86, level: 1 },
    { t: 0.16, half: doorHalf * 0.85, level: 0.86 },
    { t: 0.3, half: doorHalf * 0.82, level: 0.66 },
    { t: 0.4, half: doorHalf * 0.76, level: 0.48 },
  ]
  const onWall = (t: number, offset: number): Vec3 => {
    const angle = doorAngle + offset
    const radius = tentRadius(shape, t) * (t < 0.05 ? 1.03 : 1) + 0.022
    return [
      shape.x + Math.cos(angle) * radius,
      BASE_Y + lift + t * shape.height,
      shape.z + Math.sin(angle) * radius,
    ]
  }
  for (let row = 0; row < rows.length - 1; row++) {
    const lower = rows[row]!
    const upper = rows[row + 1]!
    const bl = onWall(lower.t, -lower.half)
    const br = onWall(lower.t, lower.half)
    const tr = onWall(upper.t, upper.half)
    const tl = onWall(upper.t, -upper.half)
    push(bl, lower.level)
    push(br, lower.level)
    push(tr, upper.level)
    push(bl, lower.level)
    push(tr, upper.level)
    push(tl, upper.level)
  }

  // 门口地上的一片光池：裙边外面那一圈的亮斑，越往外越淡
  const skirt = tentRadius(shape, 0) * 1.06
  const spread = doorHalf + 0.55
  const segments = 7
  const rings = [
    { radius: skirt * 1.02, level: 0.62 },
    { radius: skirt + 0.07, level: 0.3 },
    { radius: skirt + 0.16, level: 0.04 },
  ]
  const onFloor = (ring: number, segment: number): Vec3 => {
    const angle = doorAngle - spread + (segment / segments) * spread * 2
    const radius = rings[ring]!.radius
    return [shape.x + Math.cos(angle) * radius, floorY, shape.z + Math.sin(angle) * radius]
  }
  for (let ring = 0; ring < rings.length - 1; ring++) {
    const lower = rings[ring]!
    const upper = rings[ring + 1]!
    for (let segment = 0; segment < segments; segment++) {
      const inner0 = onFloor(ring, segment)
      const inner1 = onFloor(ring, segment + 1)
      const outer0 = onFloor(ring + 1, segment)
      const outer1 = onFloor(ring + 1, segment + 1)
      push(inner0, lower.level)
      push(outer0, upper.level)
      push(outer1, upper.level)
      push(inner0, lower.level)
      push(outer1, upper.level)
      push(inner1, lower.level)
    }
  }

  if (tent.window) pushWindowGlow(positions, colors, shape, tent.window, lift)
}

/**
 * 窗里透出来的光：从窗心往外淡，压在窗框后面 ——
 * 方窗是一块暖起来的窗布（木格压在光前面），圆窗是一个亮起来的窗洞（麻绳十字压在光前面）。
 */
export function pushWindowGlow(
  positions: number[],
  colors: number[],
  shape: TentShape,
  kind: 'square' | 'round',
  lift = 0,
): void {
  const push = (point: Vec3, level: number): void => {
    positions.push(point[0], point[1], point[2])
    colors.push(DOOR_GLOW_TINT.r * level, DOOR_GLOW_TINT.g * level, DOOR_GLOW_TINT.b * level)
  }
  const { outward, at } = windowFrame(shape, lift)
  const inner = 0.45
  if (kind === 'square') {
    // 方窗：两圈，心亮边淡（浮在窗布上、木格后面）
    const corners = (scale: number): Vec3[] => [
      at(-WINDOW_HALF * scale, -WINDOW_HALF * scale, 0.008),
      at(WINDOW_HALF * scale, -WINDOW_HALF * scale, 0.008),
      at(WINDOW_HALF * scale, WINDOW_HALF * scale, 0.008),
      at(-WINDOW_HALF * scale, WINDOW_HALF * scale, 0.008),
    ]
    const center = at(0, 0, 0.008)
    const ring = corners(inner)
    for (let index = 0; index < 4; index++) {
      push(center, 1)
      push(ring[(index + 1) % 4]!, 0.7)
      push(ring[index]!, 0.7)
    }
    const edge = corners(1)
    const bleed = corners(1.6)
    for (let index = 0; index < 4; index++) {
      const next = (index + 1) % 4
      quadSide(positions, colors, ring[index]!, ring[next]!, edge[next]!, edge[index]!, DOOR_GLOW_TINT, 1, outward)
      // 漏到窗框外面的一圈柔光：夜里整扇窗读成一个亮点，而不是四个小格
      quadSide(positions, colors, edge[index]!, edge[next]!, bleed[next]!, bleed[index]!, DOOR_GLOW_TINT, 0.22, outward)
    }
    return
  }
  // 圆窗：一圈心（亮）+ 一圈边（淡），圆盘比木圈小一点
  const segments = 12
  const disc = (scale: number, index: number): Vec3 => {
    const angle = (index / segments) * TAU
    return at(Math.cos(angle) * WINDOW_HALF * scale, Math.sin(angle) * WINDOW_HALF * scale, 0.012)
  }
  const center = at(0, 0, 0.012)
  for (let index = 0; index < segments; index++) {
    push(center, 1)
    push(disc(inner, index + 1), 0.72)
    push(disc(inner, index), 0.72)
    quadSide(
      positions,
      colors,
      disc(inner, index),
      disc(inner, index + 1),
      disc(0.98, index + 1),
      disc(0.98, index),
      DOOR_GLOW_TINT,
      1,
      outward,
    )
    // 漏到木圈外面的一圈柔光：夜里窗洞周围那一圈帆布也是暖的
    quadSide(
      positions,
      colors,
      disc(0.98, index),
      disc(0.98, index + 1),
      disc(1.7, index + 1),
      disc(1.7, index),
      DOOR_GLOW_TINT,
      0.2,
      outward,
    )
  }
}

/**
 * 帆布上的一面窗：几顶干活帐篷一眼分得出是哪家 ——
 * `work2` 是一方**浅色窗布**（关着，四道木框加一根竖棂、一根横棂，四格），
 * `work3` 是一面**深色圆窗**（木圈 + 麻绳十字）。
 * 窗是缝在布上的，所以跟帆布一起吃风。
 */
/** 窗的半径（方窗的半边 / 圆窗的内圈）：窗与窗里的光都按它画 */
const WINDOW_HALF = 0.03

/**
 * 窗的平面：正对镜头那一面（跟补丁隔着门各站一边），整扇窗落在一个平面上，
 * 不会跨过帆布的竖缝；挂在腰带与剪齿下面，不被腰带的齿吃掉。
 */
function windowFrame(
  shape: TentShape,
  lift = 0,
): {
  readonly outward: Vec3
  readonly at: (sx: number, sy: number, out: number) => Vec3
} {
  const angle = (shape.windowAngle ?? 0.62) + (shape.yaw ?? 0)
  const t = 0.25
  const radius = tentRadius(shape, t)
  const center: Vec3 = [
    shape.x + Math.cos(angle) * radius,
    BASE_Y + lift + t * shape.height,
    shape.z + Math.sin(angle) * radius,
  ]
  const outward = normalize([Math.cos(angle), 0.5, Math.sin(angle)])
  const across: Vec3 = [-Math.sin(angle), 0, Math.cos(angle)]
  const up = cross(across, outward)
  return {
    outward,
    at: (sx, sy, out) => [
      center[0] + across[0] * sx + up[0] * sy + outward[0] * out,
      center[1] + across[1] * sx + up[1] * sy + outward[1] * out,
      center[2] + across[2] * sx + up[2] * sy + outward[2] * out,
    ],
  }
}

export function pushWorkWindow(
  positions: number[],
  colors: number[],
  shape: TentShape,
  kind: 'square' | 'round',
  fabric: TentFabric,
): void {
  const { outward, at } = windowFrame(shape)

  if (kind === 'square') {
    // 窗布：一块缝上去的浅色帆布，关着 —— 一眼看过去是一方亮窗
    const half = WINDOW_HALF
    const cloth = 0.007
    quadSide(
      positions,
      colors,
      at(-half, -half, cloth),
      at(half, -half, cloth),
      at(half, half, cloth),
      at(-half, half, cloth),
      fabric.canvasShade,
      1.02,
      outward,
    )
    // 木框：四道边框 + 一竖一横两根窗棂 —— 四个格子
    const edge = half + 0.008
    const bar = 0.009
    for (const [from, to] of [
      [at(-edge, -edge, bar), at(edge, -edge, bar)],
      [at(-edge, edge, bar), at(edge, edge, bar)],
      [at(-edge, -edge, bar), at(-edge, edge, bar)],
      [at(edge, -edge, bar), at(edge, edge, bar)],
      [at(0, -edge, bar), at(0, edge, bar)],
      [at(-edge, 0, bar), at(edge, 0, bar)],
    ] as const) {
      pushBeam(positions, colors, from, to, 0.0035, C.woodDark, 6)
    }
    return
  }

  // 圆窗：一圈木框 + 深色窗洞 + 麻绳十字
  const segments = 12
  const inner = WINDOW_HALF
  const outer = WINDOW_HALF + 0.012
  const ringAt = (r: number, index: number): Vec3 => {
    const a = (index / segments) * TAU
    return at(Math.cos(a) * r, Math.sin(a) * r, 0.01)
  }
  for (let index = 0; index < segments; index++) {
    quadSide(
      positions,
      colors,
      ringAt(inner, index),
      ringAt(inner, index + 1),
      ringAt(outer, index + 1),
      ringAt(outer, index),
      C.wood,
      1,
      outward,
    )
  }
  pushPlaneDisc(
    positions,
    colors,
    at(0, 0, 0.008),
    outward,
    inner,
    segments,
    C.door,
  )
  pushBeam(positions, colors, at(-inner, 0, 0.013), at(inner, 0, 0.013), 0.0032, C.rope, 6)
  pushBeam(positions, colors, at(0, -inner, 0.013), at(0, inner, 0.013), 0.0032, C.rope, 6)
}
