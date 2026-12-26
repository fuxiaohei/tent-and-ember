/** 岩床与砾石：灰岩切面、石肩地衣、脚边碎片。雪盖只改变顶点色。 */
import { Color } from 'three/webgpu'
import type { RockPlacement } from '@src/game/core/hex/rocks'
import { mulberry32 } from '@src/game/core/random'
import { makeShading } from '@src/game/models/kit/light'
import { PALETTE } from '@src/game/models/kit/palette'
import { pushPebble } from '@src/game/models/kit/primitives'
import { SHADOW_LAYER_Y } from '@src/game/models/layers'
import { pushShadowDisc } from '@src/game/models/kit/shadow'
import { localFrame, type Vec3 } from '@src/game/models/kit/geometry'

/** 四档石头色（深 → 浅）：冷石板灰，比地面深一档，压得住 */
export const ROCK_COLORS: readonly Color[] = [
  '#454f5a',
  '#5d6771',
  '#7a8285',
  '#989c95',
].map((hex) => new Color(hex))

/** 浅灰暖石皮与冷灰石根。 */
const ROCK_TOP_TINT = new Color('#c6cbc4')
const LICHEN = new Color('#8fa85f')
const ROCK_FOOT = new Color('#3f3e4d')

/** 石头比树更平：环境光压低一档、直射略提，折面才读得出 */
const { tri } = makeShading(0.6, 0.46)

/** 石头离地高度（世界单位）：底面压在格子面片之上、网格线附近，避免 z-fighting */
const ROCK_BASE_Y = SHADOW_LAYER_Y + 0.002
/** 石心最远离格心 0.506，最大缩放下主石与碎片仍收在六边形内切圆里。 */
const ROCK_REACH = 0.65
/** 石影颜色与透明度（中性冷灰，不是树影的绿） */
export const ROCK_SHADOW_COLOR = '#3c3e4a'
export const ROCK_SHADOW_OPACITY = 0.22

const PHI = (1 + Math.sqrt(5)) / 2
const ROCK_BASE: Vec3[] = [
  [-1, PHI, 0],
  [1, PHI, 0],
  [-1, -PHI, 0],
  [1, -PHI, 0],
  [0, -1, PHI],
  [0, 1, PHI],
  [0, -1, -PHI],
  [0, 1, -PHI],
  [PHI, 0, -1],
  [PHI, 0, 1],
  [-PHI, 0, -1],
  [-PHI, 0, 1],
]
const ROCK_FACES: readonly [number, number, number][] = [
  [0, 11, 5],
  [0, 5, 1],
  [0, 1, 7],
  [0, 7, 10],
  [0, 10, 11],
  [1, 5, 9],
  [5, 11, 4],
  [11, 10, 2],
  [10, 7, 6],
  [7, 1, 8],
  [3, 9, 4],
  [3, 4, 2],
  [3, 2, 6],
  [3, 6, 8],
  [3, 8, 9],
  [4, 9, 5],
  [2, 4, 11],
  [6, 2, 10],
  [8, 6, 7],
  [9, 8, 1],
]

/**
 * 细分一次的二十面体（42 顶点 / 80 面）：每条棱取中点，再推回球面 ——
 * 这就是标准 icosahedron 细分，轮廓比原版的「中点留在棱上」圆一档，
 * 20 个大面的硬棱被磨成 80 个小面，远看是块鹅卵石、近看仍有棱。
 */
const ROCK_MESH = (() => {
  const radius = Math.hypot(1, PHI)
  const vertices: Vec3[] = ROCK_BASE.map((v) => [v[0] / radius, v[1] / radius, v[2] / radius])
  const midCache = new Map<string, number>()
  const midpoint = (a: number, b: number): number => {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`
    const cached = midCache.get(key)
    if (cached !== undefined) return cached
    const va = vertices[a]!
    const vb = vertices[b]!
    const mx = (va[0] + vb[0]) / 2
    const my = (va[1] + vb[1]) / 2
    const mz = (va[2] + vb[2]) / 2
    // 推回球面（三个角都在球面上，中点一定在球内）：圆润感的来源就这一步
    const length = Math.hypot(mx, my, mz) || 1
    vertices.push([mx / length, my / length, mz / length])
    midCache.set(key, vertices.length - 1)
    return vertices.length - 1
  }
  const faces: [number, number, number][] = []
  for (const [a, b, c] of ROCK_FACES) {
    const ab = midpoint(a, b)
    const bc = midpoint(b, c)
    const ca = midpoint(c, a)
    faces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca])
  }
  return { vertices, faces, cornerCount: ROCK_BASE.length }
})()

interface RockShape {
  readonly x: number
  readonly z: number
  readonly scale: number
  readonly yaw: number
  readonly seed: number
  readonly flatTop: boolean
  readonly lichen: boolean
}

/** 一块低多边形石头：底部压平嵌进地面，朝上面提亮、朝下面压暗，棱角清楚；`snow` 把顶面往雪色烘 */
function pushBoulder(
  positions: number[],
  colors: number[],
  shape: RockShape,
  color: Color,
  snow: number,
): void {
  const rng = mulberry32(shape.seed)
  const sx = shape.scale * (0.58 + rng() * 0.1)
  const sy = shape.scale * (0.3 + rng() * 0.29)
  const sz = shape.scale * (0.46 + rng() * 0.13)
  const frame = localFrame(shape.x, shape.z, shape.yaw)
  // 二十面体的角大幅扰动定轮廓，棱中点小幅扰动凿出小面
  const jitter = ROCK_MESH.vertices.map((_, index) =>
    index < ROCK_MESH.cornerCount ? 0.9 + rng() * 0.18 : 0.92 + rng() * 0.09,
  )
  const lean: [number, number] = [(rng() - 0.5) * 0.25, (rng() - 0.5) * 0.25]
  const floorY = -sy * 0.55
  const roofY = shape.flatTop ? sy * 0.6 : sy
  const roofAt = (x: number) => roofY + x * 0.13
  const place = (x: number, y: number, z: number): Vec3 => {
    const h = y - floorY
    const lx = x + lean[0] * h
    const lz = z + lean[1] * h
    const k = Math.min(1, shape.scale * ROCK_REACH / Math.max(1e-6, Math.hypot(lx, lz)))
    const [px, pz] = frame(lx * k, lz * k)
    return [px, ROCK_BASE_Y + h, pz]
  }
  const vertices = ROCK_MESH.vertices.map((vertex, index) => {
    // 一侧沿断口削平，上缘留一点斜度。
    const x = Math.min(vertex[0] * jitter[index]!, 0.69 - vertex[1] * 0.17) * sx
    const y = Math.min(roofAt(x), Math.max(floorY, vertex[1] * jitter[index]! * sy))
    const z = vertex[2] * jitter[index]! * sz
    return place(x, y, z)
  })

  const top = ROCK_BASE_Y + roofY - floorY
  const shaded = new Color()
  for (const [a, b, c] of ROCK_MESH.faces) {
    const va = vertices[a]!
    const vb = vertices[b]!
    const vc = vertices[c]!
    const height = Math.max(
      0,
      Math.min(1, ((va[1] + vb[1] + vc[1]) / 3 - ROCK_BASE_Y) / Math.max(1e-4, top - ROCK_BASE_Y)),
    )
    shaded.copy(ROCK_FOOT).lerp(color, Math.min(1, height * 1.7)).lerp(ROCK_TOP_TINT, height ** 3 * 0.4)
    // 雪盖：越靠顶盖得越满，下面留出原石色
    if (snow > 0) shaded.lerp(PALETTE.snow, height * height * 0.8 * snow)
    // 每个面一点确定性的明暗抖动，背光的几个面也能分出棱
    const facet = (rng() - 0.5) * 0.1
    tri(positions, colors, va, vb, vc, shaded, 0.77 + height * 0.28 + facet)
  }
  if (shape.flatTop && shape.lichen) {
    // 地衣贴着削平的斜面，一大两小聚在石肩上。
    const moss = LICHEN.clone().lerp(PALETTE.snow, snow * 0.86)
    const surface = (u: number, v: number) => place(u * sx, roofAt(u * sx) + 0.002, v * sz)
    for (const [u, v, size] of [[-0.27, 0.15, 0.19], [-0.09, 0.37, 0.095], [0.04, 0.16, 0.06]] as const) {
      const center = surface(u, v)
      const edge = (i: number) => surface(u + Math.cos(i * Math.PI / 3) * size, v + Math.sin(i * Math.PI / 3) * size * 0.85)
      for (let i = 0; i < 6; i++) tri(positions, colors, center, edge(i), edge(i + 1), moss, 1 - size, [0, 1, 0])
    }
  }
}

/** 一块指定颜色的石头 + 脚边碎石；矿点模型复用它的轮廓与摆法 */
export function pushTintedRock(
  positions: number[],
  colors: number[],
  rock: { readonly x: number; readonly z: number; readonly scale: number; readonly yaw: number; readonly variant: number },
  color: Color,
  snow: number,
  kind: 'stone' | 'ore',
): void {
  const rng = mulberry32(rock.variant ^ 0x5bd1e995)
  pushBoulder(
    positions,
    colors,
    {
      x: rock.x,
      z: rock.z,
      scale: rock.scale,
      yaw: rock.yaw,
      seed: rock.variant,
      flatTop: rng() < 0.5,
      lichen: kind === 'stone',
    },
    color,
    snow,
  )

  // 碎片落在主石短轴一侧，大小错开。
  const bearing = rock.yaw + Math.PI / 2 + (rng() < 0.5 ? 0 : Math.PI)
  const pebbles = kind === 'stone' ? 2 : 1
  for (let index = 0; index < pebbles; index++) {
    const angle = bearing + index * 0.42 + rng() * 0.1
    const radius = rock.scale * (index === 0 ? 0.125 : 0.075)
    const distance = rock.scale * ROCK_REACH - radius * 1.1
    const chip = color.clone().lerp(ROCK_TOP_TINT, index * 0.35).lerp(PALETTE.snow, snow * 0.55)
    const x = rock.x + Math.cos(angle) * distance
    const z = rock.z + Math.sin(angle) * distance
    pushPebble(positions, colors, x, z, radius, radius * 0.95, chip, ROCK_BASE_Y)
  }
}

/** 碎石跟着主石的 `variant` 走。 */
export function pushRock(
  positions: number[],
  colors: number[],
  rock: RockPlacement,
  snow = 0,
): void {
  // 色档已经由 `buildRocks` 夹在 0~3，这里直接取
  pushTintedRock(positions, colors, rock, ROCK_COLORS[rock.colorIndex]!, snow, 'stone')
}

/**
 * 一片石头的顶点色：换季重算用（与 `collectTreeColors` 同一用法）。
 * 位置照旧写进临时数组丢掉 —— 同一批石头、同一摆位，顶点布局确定不变。
 */
export function collectRockColors(rocks: readonly RockPlacement[], snow: number): number[] {
  const positions: number[] = []
  const colors: number[] = []
  for (const rock of rocks) pushRock(positions, colors, rock, snow)
  return colors
}

/** 石头脚下的软阴影：两层同色圆盘叠出渐隐的边（大小随石头缩放） */
export function pushRockShadow(
  positions: number[],
  ox: number,
  oz: number,
  y: number,
  scale: number,
): void {
  pushShadowDisc(positions, ox + 0.06 * scale, oz + 0.04 * scale, y, scale * 0.8, 12)
  pushShadowDisc(positions, ox, oz, y, scale * 0.61)
}
