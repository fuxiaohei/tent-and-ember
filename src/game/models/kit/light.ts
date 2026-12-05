/**
 * 假光照：按三角形法线算一次明暗、烘进顶点色，不依赖灯光。
 *
 * 光向量全模型共用一束；环境光 / 直射强度按族给一档（建筑、树、石各有调法）。
 */
import { Color, Vector3 } from 'three/webgpu'
import type { Vec3 } from '@src/game/models/kit/geometry'

/** 假光照的定向光（与 little-hometown 同一束，已归一化） */
const MODEL_LIGHT = new Vector3(-0.45, 0.85, -0.3).normalize()

/** 半球渐变的天光：朝上的面亮一点、偏冷白 */
export const SKY_LIFT = { gain: 0.05, cool: 0.015 } as const
/** 半球渐变的地反：朝下的面暗一点、偏暖 */
export const GROUND_DROP = { gain: 0.04, warm: 0.015 } as const

/**
 * 一个三角形：按法线算明暗，三个顶点写同一个颜色。
 * `hint` 给出外法线朝向，省得每个面都抠绕序；`unlit` 跳过假光照，火焰这类自发光件用。
 */
export type Tri = (
  positions: number[],
  colors: number[],
  a: Vec3,
  b: Vec3,
  c: Vec3,
  base: Color,
  bias?: number,
  hint?: Vec3,
  unlit?: boolean,
) => void

/** 一条从底边到顶边的四边形（底边 b0→b1、顶边 t0→t1），柱身与锥身的斜侧面都走它 */
export type QuadSide = (
  positions: number[],
  colors: number[],
  b0: Vec3,
  b1: Vec3,
  t1: Vec3,
  t0: Vec3,
  base: Color,
  bias: number,
  hint: Vec3,
  unlit?: boolean,
) => void

export interface Shading {
  readonly tri: Tri
  readonly quadSide: QuadSide
}

/** 一档假光照：环境光下限 + 直射强度，同族的件共用同一档 */
export function makeShading(ambient: number, diffuse: number): Shading {
  const tri: Tri = (positions, colors, a, b, c, base, bias = 1, hint, unlit = false) => {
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
    nx /= length
    ny /= length
    nz /= length
    if (hint !== undefined && nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) {
      nx = -nx
      ny = -ny
      nz = -nz
    }
    const light = Math.max(0, nx * MODEL_LIGHT.x + ny * MODEL_LIGHT.y + nz * MODEL_LIGHT.z)
    // 半球渐变：朝上的面吃天光（亮一点、偏冷白），朝下的面吃地反（暗一点、偏暖）
    const up = Math.max(0, ny)
    const down = Math.max(0, -ny)
    const gain = 1 + SKY_LIFT.gain * up - GROUND_DROP.gain * down
    const warm = 1 + GROUND_DROP.warm * down - SKY_LIFT.cool * up
    const cool = 1 + SKY_LIFT.cool * up - GROUND_DROP.warm * down
    const shade = unlit ? bias : (ambient + diffuse * light) * bias
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2])
    for (let vertex = 0; vertex < 3; vertex++) {
      colors.push(
        base.r * shade * gain * warm,
        base.g * shade * gain,
        base.b * shade * gain * cool,
      )
    }
  }
  const quadSide: QuadSide = (positions, colors, b0, b1, t1, t0, base, bias, hint, unlit = false) => {
    tri(positions, colors, b0, t0, t1, base, bias, hint, unlit)
    tri(positions, colors, b0, t1, b1, base, bias, hint, unlit)
  }
  return { tri, quadSide }
}

/** 建筑一档：环境光高一点、直射弱一点，帆布才不会一半发黑 —— 帐篷 / 营地 / 地基 / 旗 / 图腾共用 */
export const { tri, quadSide } = makeShading(0.74, 0.36)
