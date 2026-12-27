/**
 * 火：火焰与地面光池 —— 火堆共用这一份画法（抄 tiny-town 的 `models/parts/fire.ts`）。
 * 只往调用方给的数组里推顶点，几何交给各自的摆件。
 *
 * 火焰不写颜色：渐变与明灭在 `render/fireMaterial.ts` 的 shader 里算，
 * 这里推顶点加两份着色属性 —— `flameH`（0 根 ~ 1 尖，摇曳按高度加权）与
 * `flameCore`（外焰 0 / 火舌 1，内焰在 shader 里亮一档）。
 * 坐标以火苗根部为原点 —— 调用方把它摆在火堆位置上，缩放跳动都从根部起。
 */
import { BufferGeometry, Float32BufferAttribute } from 'three/webgpu'
import { quadSide, tri } from '@src/game/models/kit/light'
import { GLOW_TINT, PALETTE } from '@src/game/models/kit/palette'
import { buildingGeometryOf, TAU, type Vec3 } from '@src/game/models/kit/geometry'

const C = PALETTE
/** 丢弃用的颜色桶：光照助手要写色，火焰的颜色在 shader 里，收完就扔 */
const INK: number[] = []

/** 火焰剪影的圈：根细、中鼓、往上收 —— 每簇锥体四圈 + 尖，摇曳才有的动 */
const CONE_RINGS = [
  { y: 0, scale: 0.66 },
  { y: 0.28, scale: 1.12 },
  { y: 0.52, scale: 0.92 },
  { y: 0.75, scale: 0.55 },
] as const

/**
 * 火焰：三簇锥体（外焰 + 内焰 + 两簇偏心的火舌），下窄中鼓上尖。
 * 颜色不进顶点色（渐变在 shader 里），`quadSide` / `tri` 照旧推三角形。
 */
export function pushFlame(positions: number[], heights: number[], cores: number[]): void {
  const sides = 5
  // 颜色由 fireMaterial 的渐变给：这里只要三角形，给光照助手一份随手丢弃的色板
  INK.length = 0
  const cone = (cx: number, cz: number, radius: number, height: number, core: number): void => {
    const start = positions.length / 3
    const at = (scale: number, y: number, index: number): Vec3 => {
      const angle = (index / sides) * TAU
      return [cx + Math.cos(angle) * radius * scale, y * height, cz + Math.sin(angle) * radius * scale]
    }
    const apex: Vec3 = [cx, height, cz]
    for (let ring = 0; ring < CONE_RINGS.length - 1; ring++) {
      const low = CONE_RINGS[ring]!
      const high = CONE_RINGS[ring + 1]!
      for (let index = 0; index < sides; index++) {
        const hint: Vec3 = [Math.cos(((index + 0.5) / sides) * TAU), 0.8, Math.sin(((index + 0.5) / sides) * TAU)]
        quadSide(
          positions,
          INK,
          at(low.scale, low.y, index),
          at(low.scale, low.y, index + 1),
          at(high.scale, high.y, index + 1),
          at(high.scale, high.y, index),
          C.flame,
          1.02,
          hint,
          true,
        )
      }
    }
    for (let index = 0; index < sides; index++) {
      tri(
        positions,
        INK,
        apex,
        at(CONE_RINGS[CONE_RINGS.length - 1]!.scale, CONE_RINGS[CONE_RINGS.length - 1]!.y, index),
        at(CONE_RINGS[CONE_RINGS.length - 1]!.scale, CONE_RINGS[CONE_RINGS.length - 1]!.y, index + 1),
        C.flame,
        1.06,
        [0, 1, 0],
        true,
      )
    }
    // 高度因子按本簇的高度归一：根 0 尖 1；内焰标记整簇同值
    for (let index = start; index < positions.length / 3; index++) {
      heights.push(positions[index * 3 + 1]! / height)
      cores.push(core)
    }
  }
  cone(0, 0, 0.09, 0.28, 0)
  cone(0, 0, 0.05, 0.19, 1)
  cone(0.05, 0.036, 0.04, 0.15, 1)
  cone(-0.045, -0.03, 0.036, 0.13, 1)
}

/**
 * 火焰几何：顶点 + `flameH` / `flameCore` 两份着色属性，不带颜色。
 * `flameBase` 是这簇火的根（缩放 / 摇曳都绕它算）：单簇挂件留原点，
 * 由渲染层把它摆在火堆位置上。
 */
export function flameGeometryOf(
  positions: number[],
  heights: number[],
  cores: number[],
  name: string,
): BufferGeometry {
  const geometry = buildingGeometryOf(positions, [], name)
  geometry.setAttribute('flameH', new Float32BufferAttribute(heights, 1))
  geometry.setAttribute('flameCore', new Float32BufferAttribute(cores, 1))
  geometry.setAttribute('flameBase', new Float32BufferAttribute(positions.length, 3))
  return geometry
}

/**
 * 地面光池：一圈圈圆盘，颜色不变、透明度按半径衰减 —— 加色混合后就是
 * 「地上被火照亮的一片」。衰减指数越大，亮斑越集中在火心。
 */
export function pushGlow(
  positions: number[],
  colors: number[],
  cx: number,
  cz: number,
  radius: number,
  y: number,
): void {
  const rings = [0, 0.28, 0.55, 0.8, 1] as const
  const segments = 12
  const vertex = (ring: number, segment: number): Vec3 => {
    const r = rings[ring]!
    const angle = (segment / segments) * TAU
    return [cx + Math.cos(angle) * r * radius, y, cz + Math.sin(angle) * r * radius]
  }
  const pushVertex = (ring: number, segment: number): void => {
    const point = vertex(ring, segment)
    const falloff = (1 - rings[ring]!) ** 2.6
    positions.push(point[0], point[1], point[2])
    // 颜色保持满亮，第四位是透明度：加色混合按透明度衰减，
    // 边缘渐隐，透明画布上也不会留下一圈黑边
    colors.push(GLOW_TINT.r, GLOW_TINT.g, GLOW_TINT.b, falloff)
  }
  for (let ring = 0; ring < rings.length - 1; ring++) {
    for (let segment = 0; segment < segments; segment++) {
      pushVertex(ring, segment)
      pushVertex(ring + 1, segment)
      pushVertex(ring + 1, segment + 1)
      if (ring === 0) continue
      pushVertex(ring, segment)
      pushVertex(ring + 1, segment + 1)
      pushVertex(ring, segment + 1)
    }
  }
}
