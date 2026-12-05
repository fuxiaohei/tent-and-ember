/**
 * 一串烟：烧鱼堆上那串会冒的烟 —— 五团合一份几何（一串一个 mesh），
 * 每个顶点带 `smokeT` 相位（团与团错开）；升腾 / 摆动 / 大小包络都在
 * `render/smokeMaterial.ts` 的 shader 里按时间走，这里只推形状。
 * 团是低多边形的圆疙瘩，明暗烘顶点色。
 */
import { Float32BufferAttribute } from 'three/webgpu'
import { buildingGeometryOf, TAU, wobble, type Vec3 } from '@src/game/models/kit/geometry'
import { tri, quadSide } from '@src/game/models/kit/light'
import { PALETTE } from '@src/game/models/kit/palette'
import type { SmokeColumn } from '@src/game/models/types'

const C = PALETTE

/** 一团烟：底口收进去、身上最宽、顶上扣个圆尖；几何建在原点，shader 按相位挪它 */
function pushSmokePuff(positions: number[], colors: number[], size: number, seed: number): void {
  const sides = 7
  const levels: readonly { readonly level: number; readonly scale: number }[] = [
    { level: 0, scale: 0.6 },
    { level: 0.32, scale: 0.95 },
    { level: 0.64, scale: 1 },
    { level: 0.88, scale: 0.68 },
  ]
  const ring = (index: number, li: number): Vec3 => {
    const { level, scale } = levels[li]!
    const angle = (((index % sides) + sides) % sides / sides) * TAU
    const wob = 0.86 + wobble(index + seed * 11 + li * 5, 7) * 0.26
    return [
      Math.cos(angle) * size * scale * wob,
      level * size * 1.2,
      Math.sin(angle) * size * scale * wob,
    ]
  }
  for (let li = 0; li < levels.length - 1; li++) {
    for (let index = 0; index < sides; index++) {
      const next = index + 1
      const angle = (((index + 0.5) / sides) * TAU)
      quadSide(
        positions,
        colors,
        ring(index, li),
        ring(next, li),
        ring(next, li + 1),
        ring(index, li + 1),
        C.smoke,
        1,
        [Math.cos(angle), 0.35, Math.sin(angle)],
      )
    }
  }
  // 顶上扣一个圆尖、底口收一个暗尖
  const top: Vec3 = [0, size * 1.26, 0]
  const bottom: Vec3 = [0, -size * 0.1, 0]
  for (let index = 0; index < sides; index++) {
    tri(positions, colors, ring(index, levels.length - 1), ring(index + 1, levels.length - 1), top, C.smoke, 1.08, [0, 1, 0])
    tri(positions, colors, ring(index + 1, 0), ring(index, 0), bottom, C.smoke, 0.82, [0, -1, 0])
  }
}

/** 一串烟的烟团大小（一串五团，大小错开） */
const PUFF_SIZES = [0.115, 0.1, 0.125, 0.105, 0.118] as const

/** 烧鱼堆上一串烟：五团合一份几何，逐顶点带 `smokeT` 相位，烟根交给渲染层 */
export function buildSmokeColumn(at: {
  readonly x: number
  readonly y: number
  readonly z: number
}): SmokeColumn {
  const positions: number[] = []
  const colors: number[] = []
  const phases: number[] = []
  for (const [index, size] of PUFF_SIZES.entries()) {
    const start = positions.length / 3
    pushSmokePuff(positions, colors, size, index)
    for (let vertex = start; vertex < positions.length / 3; vertex++) {
      phases.push(index / PUFF_SIZES.length)
    }
  }
  const geometry = buildingGeometryOf(positions, colors, 'smoke-column')
  geometry.setAttribute('smokeT', new Float32BufferAttribute(phases, 1))
  return { geometry, at }
}
