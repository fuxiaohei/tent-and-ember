/** 田里的阔叶、禾叶与刚出土的嫩芽。 */
import { Color } from 'three/webgpu'
import { TAU, type Vec3 } from '@src/game/models/kit/geometry'
import { quadSide, tri } from '@src/game/models/kit/light'
import { PALETTE as C } from '@src/game/models/kit/palette'
import { pushBeam, pushPebble } from '@src/game/models/kit/primitives'
import { SEED_Y } from '@src/game/models/fields/bed'

const BUD = new Color('#bbe951')
const BUD_SHADE = new Color('#70c34a')
const MOUND = new Color('#c9986d')

export type LeafShape = 'broad' | 'blade'

/** 叶脉从根到尖分三段；阔叶的肩靠前，禾叶在中段拱起。 */
export function pushLeaf(
  positions: number[], colors: number[],
  x: number, y: number, z: number, yaw: number,
  length: number, width: number, tilt: number, base: Color,
  shape: LeafShape = 'broad',
): void {
  const blade = shape === 'blade'
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  const point = (t: number, side: number): Vec3 => {
    const cross = width * 0.5 * side
    const arch = 4 * t * (1 - t) * length * (blade ? 0.33 : 0.16)
    return [
      x + cos * length * t - sin * cross,
      y + tilt * t + arch - Math.abs(cross) * 0.32,
      z + sin * length * t + cos * cross,
    ]
  }
  const a = blade ? 0.29 : 0.44
  const b = blade ? 0.66 : 0.8
  const root: Vec3 = [x, y, z]
  const mid = point(a, 0)
  const ridge = point(b, 0)
  const tip = point(1, 0)
  const up: Vec3 = [0, 1, 0]
  for (const side of [-1, 1]) {
    const left = point(a, side)
    const right = point(b, side * (blade ? 0.75 : 0.83))
    tri(positions, colors, root, left, mid, base, 0.8, up)
    quadSide(positions, colors, mid, left, right, ridge, base, 1.02 + side * 0.07, up)
    tri(positions, colors, ridge, right, tip, base, 1.21, up)
  }
}

/** 子叶共用一根短茎，叶型和开合随作物变化。 */
export function pushSprout(
  positions: number[], colors: number[],
  { x, z, seed }: { x: number; z: number; seed: number },
  { mound, leaves, length, width, rise }: { mound: number; leaves: number; length: number; width: number; rise: number },
  shape: LeafShape,
): void {
  pushPebble(positions, colors, x, z, mound, 0.03, MOUND, SEED_Y)
  const y = SEED_Y + 0.05
  pushBeam(positions, colors, [x, SEED_Y, z], [x, y, z], 0.013, C.sproutDark, 4)
  for (let i = 0; i < leaves; i++) {
    const angle = seed * 2.4 + i * TAU / leaves
    const size = i === 0 ? 1 : i === 1 ? 0.86 : 0.66
    pushLeaf(positions, colors, x, y, z, angle, length * size, width * size,
      rise * (i === 0 ? 0.76 : 1), i === 1 ? BUD_SHADE : BUD, shape)
  }
}
