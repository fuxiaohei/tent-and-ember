/** 驮货以底面为原点，行进时在鞍上，扎营后卸到行帐旁。 */
import { Color } from 'three/webgpu'
import type { Vec3 } from '@src/game/models/kit/geometry'
import { quadSide, tri } from '@src/game/models/kit/light'
import { PALETTE as C } from '@src/game/models/kit/palette'
import { cap, oval, pushBarrel, pushBeam, pushSlab, wrap } from '@src/game/models/kit/primitives'

export type DonkeyLoad = 'crate' | 'bedroll' | 'barrel'
export const DONKEY_LOADS: readonly DonkeyLoad[] = ['crate', 'bedroll', 'barrel']

/** 两道深色捆带绕过箱盖。 */
export function pushTravelCrate(positions: number[], colors: number[], base: Vec3, size: Vec3): void {
  const [x, y, z] = base
  const [w, h, d] = size
  pushSlab(positions, colors, [x, y + (h - 0.012) / 2, z], [w, h - 0.012, d], 0, C.wood)
  pushSlab(positions, colors, [x, y + h - 0.006, z], [w + 0.004, 0.012, d + 0.004], 0, C.endGrain)
  for (const side of [-1, 1]) {
    pushSlab(positions, colors, [x + side * w * 0.29, y + h / 2 + 0.002, z], [w * 0.105, h + 0.004, d + 0.009], 0, C.woodDark)
  }
}

export function pushBedroll(positions: number[], colors: number[], base: Vec3, width: number, radius: number): void {
  const [x, y, z] = base
  const at = (dx: number): Vec3 => [x + dx, y + radius, z]
  pushBeam(positions, colors, at(-width / 2), at(width / 2), radius, C.band, 8, C.canvas)
  for (const side of [-1, 1]) {
    const tie = side * width * 0.29
    pushBeam(positions, colors, at(tie - 0.009), at(tie + 0.009), radius * 1.06, C.woodDark, 8)
  }
}

const SADDLE_TOP = 0.14

const SADDLE_TEAL = new Color('#358d8b')
const SADDLE_CORAL = new Color('#da6044')

/** 鞍毯顺着背脊披下去，奶白滚边上绣琥珀色菱纹。 */
export function pushSaddle(positions: number[], colors: number[], load: DonkeyLoad): void {
  const cloth = load === 'barrel' ? SADDLE_CORAL : SADDLE_TEAL
  pushSlab(positions, colors, [0, SADDLE_TOP - 0.009, -0.028], [0.224, 0.018, 0.35], 0, cloth)
  for (const side of [-1, 1]) {
    const hint: Vec3 = [side, 0, 0]
    const edge = (x: number, y: number, length: number): [Vec3, Vec3] => [
      [x * side, y, -0.028 - length], [x * side, y, -0.028 + length],
    ]
    const back = edge(0.112, SADDLE_TOP, 0.175)
    const bend = edge(0.157, 0.067, 0.171)
    const hem = edge(0.164, -0.035, 0.161)
    const rim = edge(0.164, -0.055, 0.148)
    quadSide(positions, colors, ...bend, back[1], back[0], cloth, 1, hint)
    quadSide(positions, colors, ...hem, bend[1], bend[0], cloth, 1, hint)
    quadSide(positions, colors, ...rim, hem[1], hem[0], C.trim, 1, hint)
    for (const z of [-0.117, 0.066]) {
      const x = side * 0.167
      quadSide(positions, colors, [x, -0.025, z], [x, 0.012, z + 0.033],
        [x, 0.049, z], [x, 0.012, z - 0.033], C.pennantLight, 1, hint)
    }
  }
  // 皮带从腹带经两侧扣到货顶，沿货物的外缘收紧。
  const [width, height, z] = pushLoad(positions, colors, load, SADDLE_TOP)
  for (const side of [-1, 1]) {
    const buckle: Vec3 = [side * 0.166, 0.058, -0.016]
    pushBeam(positions, colors, [side * 0.166, -0.054, -0.016], buckle, 0.013, C.woodDark, 4)
    pushBeam(positions, colors, buckle, [side * width, height, z], 0.012, C.woodDark, 4)
    const x = side * 0.178
    cap(positions, colors, [
      [x, 0.037, -0.038], [x, 0.037, 0.006], [x, 0.076, 0.006], [x, 0.076, -0.038],
    ], [side * 0.186, 0.057, -0.016], C.pennant, [side, 0, 0])
  }
  pushBeam(positions, colors, [-width, height, z], [width, height, z], 0.01, C.bark, 5)
}

/** 顶部外缘的系带点，左侧沿 x 镜像。 */
export function pushLoad(positions: number[], colors: number[], load: DonkeyLoad, y: number): Vec3 {
  if (load === 'crate') {
    const size: Vec3 = [0.23, 0.137, 0.166]
    const z = -0.114
    pushTravelCrate(positions, colors, [0, y, z], size)
    const base = oval(y, 0.084, 0.058, 0.06)
    const middle = oval(y + 0.046, 0.112, 0.077, 0.06)
    const fold = oval(y + 0.099, 0.076, 0.055, 0.06)
    wrap(positions, colors, base, middle, C.fruitDark)
    wrap(positions, colors, middle, fold, C.fruit)
    cap(positions, colors, fold, [0, y + 0.135, 0.06], C.fruit)
    pushBeam(positions, colors, [0, y + 0.113, 0.06], [0, y + 0.147, 0.06], 0.026, C.rope, 6, C.fruitDark)
    return [size[0] / 2, y + size[1], z]
  }
  if (load === 'bedroll') {
    const width = 0.29
    const radius = 0.08
    const z = -0.115
    pushBedroll(positions, colors, [0, y, z], width, radius)
    pushTravelCrate(positions, colors, [0, y, 0.055], [0.215, 0.133, 0.154])
    return [width / 2, y + 2 * radius, z]
  }
  const barrel = { x: 0, z: -0.07, radius: 0.085, height: 0.296, lying: true }
  pushBarrel(positions, colors, barrel, y)
  for (const side of [-1, 1]) {
    const bag = oval(y + 0.041, 0.059, 0.055, 0.08, side * 0.068)
    wrap(positions, colors, oval(y, 0.05, 0.044, 0.08, side * 0.068), bag, C.canvasShade)
    cap(positions, colors, bag, [side * 0.068, y + 0.12, 0.08], C.canvas)
    pushBeam(positions, colors, [side * 0.068, y + 0.093, 0.08], [side * 0.068, y + 0.11, 0.08], 0.02, C.rope, 5)
  }
  return [barrel.height / 2, y + 2 * barrel.radius, barrel.z]
}

/** 领队驮架上的琥珀色三角旗。 */
export function pushPennant(positions: number[], colors: number[]): void {
  pushBeam(positions, colors, [0.12, 0.105, -0.16], [0.12, 0.45, -0.16], 0.011, C.woodDark, 5)
  const top: Vec3 = [0.12, 0.444, -0.16]
  const fold: Vec3 = [0.205, 0.423, -0.124]
  const bottom: Vec3 = [0.12, 0.33, -0.16]
  tri(positions, colors, top, fold, bottom, C.pennant, 1, [0, 0, 1])
  tri(positions, colors, fold, [0.307, 0.39, -0.184], bottom, C.pennantLight, 1, [0, 0, 1])
}
