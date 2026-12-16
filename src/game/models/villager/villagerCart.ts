/** 村民脚下为原点，车向 +z 走。两轮共用车轴局部坐标，车板和握把跟人走。 */
import type { BufferGeometry } from 'three/webgpu'
import { buildingGeometryOf, TAU, type Vec3 } from '@src/game/models/kit/geometry'
import { quadSide } from '@src/game/models/kit/light'
import { PALETTE as C } from '@src/game/models/kit/palette'
import { pushBeam, pushSlab } from '@src/game/models/kit/primitives'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { pushBedroll, pushTravelCrate } from './donkeyLoad'

export interface VillagerCart {
  readonly body: BufferGeometry
  readonly wheels: BufferGeometry
  readonly shadow: BufferGeometry
}

export const CART_RADIUS = 0.116
export const CART_AXLE_Z = 0.49
const TRACK = 0.185

function buildWheels(): BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const inner = CART_RADIUS - 0.023
  for (const side of [-1, 1]) {
    const x = side * TRACK
    const rim = (angle: number, radius: number, dx: number): Vec3 => [
      x + dx, Math.cos(angle) * radius, Math.sin(angle) * radius,
    ]
    const half = 0.019
    for (let i = 0; i < 12; i++) {
      const a = TAU * i / 12
      const b = TAU * (i + 1) / 12
      const at = (angle: number, dx: number) => rim(angle, CART_RADIUS, dx)
      const hint: Vec3 = [0, Math.cos(a), Math.sin(a)]
      quadSide(positions, colors, at(a, -half), at(b, -half), at(b, half), at(a, half), C.door, 1, hint)
      quadSide(positions, colors, rim(a, inner, -half), rim(b, inner, -half), rim(b, inner, half), rim(a, inner, half), C.woodDark, 1, hint)
      for (const dx of [-half, half]) {
        quadSide(positions, colors, rim(a, inner, dx), rim(b, inner, dx), at(b, dx), at(a, dx), C.wood, 1, [dx, 0, 0])
      }
    }
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI / 3
      pushBeam(positions, colors, rim(a, inner + 0.003, 0), rim(a + Math.PI, inner + 0.003, 0), 0.01, C.woodLight, 5)
    }
    pushBeam(positions, colors, [x - 0.03, 0, 0], [x + 0.03, 0, 0], 0.029, C.woodDark, 8, C.endGrain)
  }
  return buildingGeometryOf(positions, colors, 'villager-cart-wheels')
}

export function buildVillagerCart(): VillagerCart {
  const positions: number[] = []
  const colors: number[] = []
  const deck = 0.19
  pushBeam(positions, colors, [-TRACK, CART_RADIUS, CART_AXLE_Z], [TRACK, CART_RADIUS, CART_AXLE_Z], 0.017, C.woodDark, 6)
  for (let i = -2; i <= 2; i++) {
    pushSlab(positions, colors, [i * 0.06, deck - 0.012, CART_AXLE_Z], [0.058, 0.024, 0.34], 0, i % 2 ? C.woodLight : C.wood)
  }
  for (const side of [-1, 1]) {
    const x = side * 0.145
    pushSlab(positions, colors, [side * 0.11, 0.144, CART_AXLE_Z], [0.037, 0.052, 0.32], 0, C.bark)
    for (const z of [0.34, 0.64]) {
      pushBeam(positions, colors, [x, 0.17, z], [x, 0.276, z], 0.012, C.woodDark, 5, C.endGrain)
    }
    pushSlab(positions, colors, [x, 0.235, CART_AXLE_Z], [0.014, 0.042, 0.32], 0, C.woodLight)
    const grip: Vec3 = [side * 0.129, 0.294, 0.217]
    pushBeam(positions, colors, grip, [side * 0.11, 0.145, 0.37], 0.014, C.wood, 6)
    pushBeam(positions, colors, [side * 0.129, 0.308, 0.148], grip, 0.016, C.woodDark, 6, C.endGrain)
    pushTravelCrate(positions, colors, [side * 0.066, deck, 0.424], [0.124, 0.108, 0.163])
  }
  pushSlab(positions, colors, [0, 0.235, 0.646], [0.29, 0.043, 0.014], 0, C.wood)
  pushTravelCrate(positions, colors, [0, deck + 0.108, 0.424], [0.15, 0.086, 0.126])
  pushBedroll(positions, colors, [0, deck, 0.573], 0.24, 0.056)

  const shadowPositions: number[] = []
  pushSoftShadow(shadowPositions, [
    { x: 0, z: CART_AXLE_Z, radius: 0.66 },
    { x: TRACK, z: CART_AXLE_Z, radius: 0.18 },
    { x: -TRACK, z: CART_AXLE_Z, radius: 0.18 },
  ])
  return {
    body: buildingGeometryOf(positions, colors, 'villager-cart'),
    wheels: buildWheels(),
    shadow: buildingGeometryOf(shadowPositions, [], 'villager-cart-shadow'),
  }
}
