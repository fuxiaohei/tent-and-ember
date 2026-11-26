/**
 * 石头几何：从 little-hometown 的 `models/nature/rockMeshes.ts` 搬入，
 * 只保留石头本体（巨石 + 脚边碎石）与软阴影。
 *
 * 雪盖、采空区间、石面底板都不要 —— 底板已经由地形色（`rocky` / `gravel`）承担，
 * 再铺一层会把格子压暗两次。
 *
 * 石头 = 细分一次的二十面体（42 顶点 / 80 面）：原十二面体的角大幅扰动定轮廓、
 * 棱中点小幅扰动凿出小面；底部压平嵌进地面、约一半削出平顶；朝上的面提亮。
 * 明暗按三角形法线做一次假光照烘进顶点色，不依赖灯光，也不需要法线属性。
 * 整片石滩合成两张几何：石头 + 阴影，只多 2 个 draw call。
 */
import { Color, Vector3 } from 'three/webgpu'
import type { RockPlacement } from '@src/game/core/hex/rocks'
import { mulberry32 } from '@src/game/core/random'

/** 四档石头色（深 → 浅）：冷石板灰，比地面深一档，压得住 */
export const ROCK_COLORS: readonly Color[] = [
  '#55606b',
  '#65707c',
  '#76818d',
  '#88939f',
].map((hex) => new Color(hex))

/** 朝上的面向这个冷浅灰靠拢，读出受光的石顶 */
const ROCK_TOP_TINT = new Color('#b4bec8')

/** 假光照的定向光（与树同一束，已归一化） */
const MODEL_LIGHT = new Vector3(-0.45, 0.85, -0.3).normalize()
/** 石头比树更平：环境光高一点、直射弱一点 */
const AMBIENT = 0.7
const DIFFUSE = 0.4

/** 石头离地高度（世界单位）：底面压在格子面片之上、网格线附近，避免 z-fighting */
const ROCK_BASE_Y = 0.022
/** 石影颜色与透明度（中性冷灰，不是树影的绿） */
export const ROCK_SHADOW_COLOR = '#3c434c'
export const ROCK_SHADOW_OPACITY = 0.16

type Vec3 = readonly [number, number, number]

/** 一个三角形：按法线算明暗，三个顶点写同一个颜色 */
function tri(
  positions: number[],
  colors: number[],
  a: Vec3,
  b: Vec3,
  c: Vec3,
  base: Color,
  bias = 1,
): void {
  const e1x = b[0] - a[0]
  const e1y = b[1] - a[1]
  const e1z = b[2] - a[2]
  const e2x = c[0] - a[0]
  const e2y = c[1] - a[1]
  const e2z = c[2] - a[2]
  let nx = e1y * e2z - e1z * e2y
  let ny = e1z * e2x - e1x * e2z
  let nz = e1x * e2y - e1y * e2x
  const length = Math.hypot(nx, ny, nz) || 1
  const light = Math.max(
    0,
    (nx / length) * MODEL_LIGHT.x + (ny / length) * MODEL_LIGHT.y + (nz / length) * MODEL_LIGHT.z,
  )
  const shade = (AMBIENT + DIFFUSE * light) * bias
  positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2])
  for (let vertex = 0; vertex < 3; vertex++) {
    colors.push(base.r * shade, base.g * shade, base.b * shade)
  }
}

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
  /** 约一半石头削出平顶，另一半保持尖棱 */
  readonly flatTop: boolean
}

/** 一块低多边形石头：底部压平嵌进地面，朝上面提亮、朝下面压暗，棱角清楚 */
function pushBoulder(
  positions: number[],
  colors: number[],
  shape: RockShape,
  color: Color,
): void {
  const rng = mulberry32(shape.seed)
  const sx = shape.scale * (0.72 + rng() * 0.24)
  const sy = shape.scale * (0.42 + rng() * 0.12)
  const sz = shape.scale * (0.72 + rng() * 0.24)
  const cos = Math.cos(shape.yaw)
  const sin = Math.sin(shape.yaw)
  // 十二面体的角大幅扰动定轮廓，棱中点小幅扰动凿出小面
  const jitter = ROCK_MESH.vertices.map((_, index) =>
    index < ROCK_MESH.cornerCount ? 0.8 + rng() * 0.4 : 0.88 + rng() * 0.14,
  )
  const lean: [number, number] = [(rng() - 0.5) * 0.25, (rng() - 0.5) * 0.25]
  const floorY = -sy * 0.62
  const roofY = shape.flatTop ? sy * 0.72 : Infinity
  const vertices = ROCK_MESH.vertices.map((vertex, index) => {
    const x = vertex[0] * jitter[index]! * sx
    const y = Math.min(roofY, Math.max(floorY, vertex[1] * jitter[index]! * sy))
    const z = vertex[2] * jitter[index]! * sz
    // 越高越往一侧歪一点，石头不再正襟危坐
    const h = y - floorY
    const lx = x + lean[0] * h
    const lz = z + lean[1] * h
    return [
      shape.x + lx * cos - lz * sin,
      ROCK_BASE_Y + h,
      shape.z + lx * sin + lz * cos,
    ] as Vec3
  })

  const top = ROCK_BASE_Y + (Math.min(roofY, sy) - floorY)
  const shaded = new Color()
  for (const [a, b, c] of ROCK_MESH.faces) {
    const va = vertices[a]!
    const vb = vertices[b]!
    const vc = vertices[c]!
    const height = Math.max(
      0,
      Math.min(1, ((va[1] + vb[1] + vc[1]) / 3 - ROCK_BASE_Y) / Math.max(1e-4, top - ROCK_BASE_Y)),
    )
    shaded.copy(color).lerp(ROCK_TOP_TINT, height * height * 0.32)
    // 每个面一点确定性的明暗抖动，背光的几个面也能分出棱
    const facet = (rng() - 0.5) * 0.16
    tri(positions, colors, va, vb, vc, shaded, 0.86 + height * 0.18 + facet)
  }
}

/** 一块石头 + 脚边 2~3 颗碎石；碎石跟着主石的 `variant` 走，结果确定 */
export function pushRock(positions: number[], colors: number[], rock: RockPlacement): void {
  // 色档已经由 `buildRocks` 夹在 0~3，这里直接取
  const color = ROCK_COLORS[rock.colorIndex]!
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
    },
    color,
  )
  // 素材页的石头只带一颗碎石：三角形预算压在原模型的 60%–70%
  const pebbles = 1

  for (let index = 0; index < pebbles; index++) {
    const angle = rock.yaw + (index / pebbles) * Math.PI * 2 + rng() * 0.8
    const distance = rock.scale * (0.5 + rng() * 0.2)
    pushBoulder(
      positions,
      colors,
      {
        x: rock.x + Math.cos(angle) * distance,
        z: rock.z + Math.sin(angle) * distance,
        scale: rock.scale * (0.16 + rng() * 0.1),
        yaw: rng() * Math.PI * 2,
        seed: Math.floor(rng() * 0x7fffffff),
        flatTop: false,
      },
      color,
    )
  }
}

/** 石头脚下的软阴影：两层同色圆盘叠出渐隐的边（大小随石头缩放） */
export function pushRockShadow(
  positions: number[],
  ox: number,
  oz: number,
  y: number,
  scale: number,
): void {
  const segments = 8
  for (const radius of [0.34, 0.23].map((r) => r * scale)) {
    for (let index = 0; index < segments; index++) {
      const a0 = (index / segments) * Math.PI * 2
      const a1 = ((index + 1) / segments) * Math.PI * 2
      positions.push(ox, y, oz)
      positions.push(ox + Math.cos(a1) * radius, y, oz + Math.sin(a1) * radius)
      positions.push(ox + Math.cos(a0) * radius, y, oz + Math.sin(a0) * radius)
    }
  }
}
