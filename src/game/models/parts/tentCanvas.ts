/**
 * 帆布本体：落地堆出来的裙边褶，以及一幅幅布之间的竖缝。
 */
import { quadSide } from '@src/game/models/kit/light'
import { BASE_Y } from '@src/game/models/kit/palette'
import { TAU, type Vec3 } from '@src/game/models/kit/geometry'
import type { TentFabric } from './tentPalette'
import { tentRadius, type TentShape } from './tentRecipe'

/** 布脚吃地面暖反光，向上过渡到日光；同一高度的花边、拼片与缝线一起着色。 */
export function shadeCanvas(positions: number[], colors: number[], start: number, shape: TentShape): void {
  for (let i = start * 3; i < positions.length; i += 3) {
    const t = Math.max(0, (positions[i + 1]! - BASE_Y) / shape.height)
    const foot = Math.max(0, 1 - t / 0.4)
    const light = 1.08 - 0.12 * (positions[i]! - shape.x) / shape.radius
    colors[i] = colors[i]! * (light - 0.29 * foot)
    colors[i + 1] = colors[i + 1]! * (light - 0.36 * foot)
    colors[i + 2] = colors[i + 2]! * (light - 0.42 * foot)
  }
}

/** 帆布竖缝的分段高度：从裙边到烟口，一段一段压上去 */
export const SEAM_RINGS = [0.03, 0.22, 0.42, 0.62, 0.8, 0.92] as const

/**
 * 裙边：帆布落地时堆出来的一圈褶 —— 底沿一高一低，贴地还折回来薄薄一层。
 * 建成态的整幅布、建造态的半幅布都落在同一圈地上，所以这条褶只画这一处；
 * 裙边压在地上，不吃风。
 */
export function pushTentSkirt(
  positions: number[],
  colors: number[],
  shape: TentShape,
  fabric: TentFabric,
): void {
  const sides = shape.sides
  const baseRadius = tentRadius(shape, 0)
  const outer = (angle: number, scale: number, y: number): Vec3 => [
    shape.x + Math.cos(angle) * baseRadius * scale,
    y,
    shape.z + Math.sin(angle) * baseRadius * scale,
  ]
  for (let index = 0; index < sides; index++) {
    const angle = (index / sides) * TAU
    const nextAngle = ((index + 1) / sides) * TAU
    const low = BASE_Y - 0.014
    const high = BASE_Y - 0.004
    quadSide(
      positions,
      colors,
      outer(angle, 1.05, index % 2 === 0 ? low : high),
      outer(nextAngle, 1.05, index % 2 === 0 ? high : low),
      outer(nextAngle, 1.005, BASE_Y + 0.01),
      outer(angle, 1.005, BASE_Y + 0.01),
      fabric.canvasShade,
      0.96,
      [Math.cos(angle), 0.2, Math.sin(angle)],
    )
    // 压在地上的第二道褶：布不是一片片摊平，落地那一截还折回来薄薄一层
    quadSide(
      positions,
      colors,
      outer(angle, 1.06, index % 2 === 0 ? BASE_Y - 0.017 : BASE_Y - 0.012),
      outer(nextAngle, 1.06, index % 2 === 0 ? BASE_Y - 0.012 : BASE_Y - 0.017),
      outer(nextAngle, 1.05, index % 2 === 0 ? low : high),
      outer(angle, 1.05, index % 2 === 0 ? high : low),
      fabric.canvasDeep,
      0.94,
      [Math.cos(angle), 0.12, Math.sin(angle)],
    )
  }
}

/**
 * 帆布的竖缝：相邻两个面之间的一道道压条 —— 布是一幅幅缝起来的，不是一张无缝的锥。
 * 只往面外浮 4 毫米，远看是一道道竖棱，近看才认得出是压条；
 * 它是布自己的结构，不是贴上去的装饰，所以跟着帆布一起吃风。
 */
export function pushCanvasSeams(
  positions: number[],
  colors: number[],
  shape: TentShape,
  rings: readonly number[],
  fabric: TentFabric,
): void {
  const sides = shape.sides
  const half = (TAU / sides) * 0.045
  for (let index = 0; index < sides; index++) {
    const angle = (index / sides) * TAU
    const hint: Vec3 = [Math.cos(angle), 0.28, Math.sin(angle)]
    const at = (a: number, t: number): Vec3 => {
      const radius = tentRadius(shape, t) + 0.004
      return [
        shape.x + Math.cos(a) * radius,
        BASE_Y + t * shape.height,
        shape.z + Math.sin(a) * radius,
      ]
    }
    for (let level = 0; level < rings.length - 1; level++) {
      const t0 = rings[level]!
      const t1 = rings[level + 1]!
      quadSide(
        positions,
        colors,
        at(angle - half, t0),
        at(angle + half, t0),
        at(angle + half, t1),
        at(angle - half, t1),
        fabric.canvasDeep,
        0.94,
        hint,
      )
    }
  }
}
