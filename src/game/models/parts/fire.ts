/**
 * 火：火焰与地面光池 —— 营地、居住营地的火塘共用这一份画法。
 * 只往调用方给的数组里推顶点，几何交给各自的建筑。
 */
import type { Color } from 'three/webgpu'
import { quadSide, tri } from '@src/game/models/kit/light'
import { GLOW_TINT, PALETTE } from '@src/game/models/kit/palette'

const C = PALETTE
import { TAU, type Vec3 } from '@src/game/models/kit/geometry'

/**
 * 火焰：三簇锥体（外焰 + 内焰 + 两簇偏心的火舌），下窄中鼓上尖。
 * 颜色直接写满、不烘明暗 —— 火是自发光，锥体背面也不会翻出一圈暗红边。
 * 坐标以火苗根部为原点 —— 展示格把它摆在火堆位置上，缩放跳动都从根部起。
 */
export function pushFlame(positions: number[], colors: number[]): void {
  const sides = 5
  const cone = (cx: number, cz: number, radius: number, height: number, base: Color): void => {
    const belly = height * 0.28
    const at = (r: number, y: number, index: number): Vec3 => {
      const angle = (index / sides) * TAU
      return [cx + Math.cos(angle) * r, y, cz + Math.sin(angle) * r]
    }
    const apex: Vec3 = [cx, height, cz]
    for (let index = 0; index < sides; index++) {
      quadSide(
        positions,
        colors,
        at(radius * 0.66, 0, index),
        at(radius * 0.66, 0, index + 1),
        at(radius * 1.12, belly, index + 1),
        at(radius * 1.12, belly, index),
        base,
        1.02,
        [Math.cos((index / sides) * TAU), 0.8, Math.sin((index / sides) * TAU)],
        true,
      )
      tri(
        positions,
        colors,
        apex,
        at(radius * 1.12, belly, index),
        at(radius * 1.12, belly, index + 1),
        base,
        1.06,
        [0, 1, 0],
        true,
      )
    }
  }
  cone(0, 0, 0.09, 0.28, C.flame)
  cone(0, 0, 0.05, 0.19, C.flameLight)
  cone(0.05, 0.036, 0.04, 0.15, C.flameLight)
  cone(-0.045, -0.03, 0.036, 0.13, C.flameLight)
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

