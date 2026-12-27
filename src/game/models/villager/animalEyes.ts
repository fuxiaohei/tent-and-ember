import { Color } from 'three/webgpu'
import type { Vec3 } from '@src/game/models/kit/geometry'
import { cap } from '@src/game/models/kit/primitives'

const EYE = new Color('#271923')
const HIGHLIGHT = new Color('#ffffff')

/** 两只眼睛共用一根骨，沿眼中线一起眨动。眼面顺着脸颊斜向两侧。 */
export function pushAnimalEyes(
  positions: number[], colors: number[], x: number, z: number, size = 1,
): void {
  for (const side of [-1, 1]) {
    const face: Vec3 = [side, 0, 1]
    const eye = (u: number, y: number, lift = 0): Vec3 => [
      side * (x + (u + lift) * size), y * size, z + (lift - u) * size,
    ]
    cap(positions, colors, [
      eye(-0.014, 0), eye(-0.01, 0.016), eye(0, 0.023), eye(0.01, 0.016),
      eye(0.014, 0), eye(0.01, -0.016), eye(0, -0.022), eye(-0.01, -0.016),
    ], eye(0, 0, 0.008), EYE, face)
    cap(positions, colors, [
      eye(-0.009, 0.008, 0.005), eye(-0.004, 0.015, 0.005),
      eye(0.001, 0.008, 0.007), eye(-0.004, 0.001, 0.007),
    ], eye(-0.004, 0.008, 0.008), HIGHLIGHT, face)
  }
}
