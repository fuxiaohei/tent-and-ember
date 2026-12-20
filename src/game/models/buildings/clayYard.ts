import { Color } from 'three/webgpu'
import { localFrame } from '@src/game/models/kit/geometry'
import { BASE_Y, PALETTE as C } from '@src/game/models/kit/palette'
import { pushSlab } from '@src/game/models/kit/primitives'
import { CLAY_COLORS } from '@src/game/models/nature/depositModel'
import { tentFabricOf } from '@src/game/models/parts/tentPalette'

export const CLAY_TENT = tentFabricOf({
  canvas: new Color('#fff8df'), canvasShade: new Color('#ffad68'), canvasDeep: new Color('#b4392b'),
  trim: new Color('#ffda59'), band: new Color('#ec5031'), rope: C.rope,
})
export const GLAZE = new Color('#159b9d')

/** 晒泥架和窑前的晾板装同一排三块生坯。 */
export function pushRawBrick(p: number[], c: number[], spot: { x: number; z: number; yaw: number },
  level: number, slot: number, offset = 0): void {
  const [x, z] = localFrame(spot.x, spot.z, spot.yaw)((slot - 1) * 0.121, offset)
  pushSlab(p, c, [x, BASE_Y + level + 0.03, z], [0.11, 0.06, 0.091], spot.yaw, CLAY_COLORS[slot === 1 ? 2 : 3]!)
}
