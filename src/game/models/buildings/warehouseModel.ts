import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE as C } from '@src/game/models/kit/palette'
import { pushBarrel, pushBeam, pushDisc, pushSlab, type BarrelSpot } from '@src/game/models/kit/primitives'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf, localFrame, TAU, type Vec3 } from '@src/game/models/kit/geometry'
import { quadSide, tri } from '@src/game/models/kit/light'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import {
  BARRELS, CRATE, CRATES, crateTop, FENCE, FENCE_TONE, HOIST, KNOT_Y, LOAD, PALLET, PULLEY_Y,
  SACKS, TENT, TREES, WAREHOUSE_TENT as FABRIC, type CrateSpot,
} from './warehouseStyle'

/** 市场用原木压条，仓库用彩箍。 */
export function pushCrate(p: number[], c: number[], spot: CrateSpot, strap = C.woodDark): void {
  const { x, z, size, yaw } = spot
  const height = size * CRATE.heightRatio
  const top = crateTop(spot), y = top - height / 2
  pushSlab(p, c, [x, y, z], [size, height, size], yaw, C.woodLight)
  const at = localFrame(x, z, yaw)
  const width = size * 0.1
  for (const side of [-1, 1]) {
    const offset = side * size * CRATE.strapOffset
    const [tx, tz] = at(offset, 0)
    pushSlab(p, c, [tx, top, tz], [width, 2 * CRATE.lidRise, size + 0.01], yaw, strap)
    for (const end of [-1, 1]) {
      const [sx, sz] = at(offset, end * size / 2)
      pushSlab(p, c, [sx, y, sz], [width, height, 0.01], yaw, strap)
    }
    const [ex, ez] = at(side * size / 2, 0)
    for (const level of [-0.35, 0.35]) {
      pushSlab(p, c, [ex, y + height * level, ez], [0.01, width, size], yaw, C.wood)
    }
  }
}

export function pushCargoCrate(p: number[], c: number[], spot: CrateSpot, strap = FABRIC.band): void {
  const { x, z, yaw, size } = spot
  pushCrate(p, c, spot, strap)
  const at = localFrame(x, z, yaw)
  for (const side of [-1, 1]) {
    const [u, v] = at(0, side * (size / 2 + 0.004))
    const y = crateTop(spot) - size * 0.35
    pushSlab(p, c, [u, y, v], [size * 0.36, size * 0.25, 0.01], yaw, C.trim)
    const [sx, sz] = at(-size * 0.065, side * (size / 2 + 0.01))
    pushSlab(p, c, [sx, y, sz], [size * 0.108, size * 0.115, 0.004], yaw, C.flag)
  }
}

export function pushPallet(p: number[], c: number[]): void {
  const { x, z, width, depth, height, yaw } = PALLET
  const at = localFrame(x, z, yaw)
  for (const side of [-1, 1]) {
    const [u, v] = at(side * width * 0.32, 0)
    pushSlab(p, c, [u, CRATE.base + height * 0.25, v], [0.05, height / 2, depth], yaw, C.woodDark)
  }
  for (const side of [-1, 0, 1]) {
    const [u, v] = at(0, side * depth / 3)
    pushSlab(p, c, [u, CRATE.base + height * 0.75, v], [width, height / 2, depth * 0.3], yaw, C.wood)
  }
}

export function pushSack(p: number[], c: number[], sack: typeof SACKS[number]): void {
  const { x, z, radius, height, tie } = sack
  const at = (i: number, t: number, r: number): Vec3 => {
    const a = TAU * i / 8
    return [x + radius * (r * Math.cos(a) + 0.1 * t), BASE_Y + height * t, z + radius * r * Math.sin(a)]
  }
  for (let i = 0; i < 8; i++) {
    const angle = TAU * (i + 0.5) / 8
    const normal: Vec3 = [Math.cos(angle), 0, Math.sin(angle)]
    const strip = (a: number, ra: number, b: number, rb: number, color: typeof tie) =>
      quadSide(p, c, at(i, a, ra), at(i + 1, a, ra), at(i + 1, b, rb), at(i, b, rb), color, 1, normal)
    strip(0, 0.76, 0.32, 1, C.canvasShade)
    strip(0.32, 1, 0.59, 0.85, C.canvas)
    strip(0.59, 0.85, 0.76, 0.32, C.canvas)
    strip(0.76, 0.32, 0.84, 0.32, tie)
    const lip = (j: number) => at(j, j % 2 ? 0.94 : 1, j % 2 ? 0.36 : 0.56)
    quadSide(p, c, at(i, 0.84, 0.32), at(i + 1, 0.84, 0.32), lip(i + 1), lip(i), C.canvas, 1, normal)
    tri(p, c, lip(i), lip(i + 1), at(i, 0.87, 0), C.canvasDeep, 1, [0, 1, 0])
  }
  for (const side of [-1, 1]) {
    const tail = 1 + side * 0.68
    quadSide(p, c, at(tail - 0.12, 0.54, 0.93), at(tail + 0.12, 0.57, 0.93), at(1.25, 0.807, 0.35),
      at(0.75, 0.807, 0.35), tie, 1, [1, 1, 1])
  }
}

export function pushWarehouseBarrel(p: number[], c: number[], barrel: BarrelSpot): void {
  pushBarrel(p, c, { ...barrel, top: 'lid' })
}

const tip: Vec3 = [LOAD.x, PULLEY_Y, LOAD.z]
const knot: Vec3 = [LOAD.x, KNOT_Y, LOAD.z]

export function pushCargoHoistPost(p: number[], c: number[]): void {
  const { x, z, height } = HOIST
  pushBeam(p, c, [x, BASE_Y * 0.5, z], [x, height, z], 0.046, C.bark, 8, C.endGrain)
  pushBeam(p, c, [x, BASE_Y, z], [x, 0.148, z], 0.073, C.wood, 8, C.woodLight)
  for (const y of [0.121, 0.512, 0.86]) {
    pushBeam(p, c, [x, y, z], [x, y + 0.04, z], 0.052, FABRIC.band, 8)
  }
}

export function pushCargoHoistArm(p: number[], c: number[]): void {
  const { x, z, height } = HOIST
  const shoulder = height - 0.122
  pushBeam(p, c, [x, shoulder, z], tip, 0.034, C.woodLight, 6, C.woodDark)
  pushBeam(p, c, [x, 0.53, z], [(x + LOAD.x) / 2, (shoulder + PULLEY_Y) / 2, (z + LOAD.z) / 2], 0.023, C.wood, 6)
  const wheel = (d: number): Vec3 => [LOAD.x + d * 1.4, PULLEY_Y, LOAD.z + d * 0.32]
  pushBeam(p, c, wheel(-0.023), wheel(0.023), 0.067, C.woodDark, 10, FABRIC.trim)
  pushBeam(p, c, wheel(-0.029), wheel(0.029), 0.027, C.bark, 8, C.flag)
}

export function pushCargoCable(p: number[], c: number[]): void {
  pushBeam(p, c, tip, knot, 0.009, C.rope, 5)
}

export function pushCargoHoistLoad(p: number[], c: number[]): void {
  const at = localFrame(LOAD.x, LOAD.z, LOAD.yaw)
  for (const side of [-1, 1]) {
    const [x, z] = at(side * LOAD.size * CRATE.strapOffset, 0)
    pushBeam(p, c, knot, [x, crateTop(LOAD), z], 0.008, C.rope, 5)
  }
  pushCargoCrate(p, c, LOAD, C.flag)
}

export function pushLoadingPath(p: number[], c: number[]): void {
  pushDisc(p, c, 0.183, 0.208, 0.167, 10, PATCH_Y, C.dirt, 1, 6)
  pushDisc(p, c, 0.073, 0.115, 0.128, 9, PATCH_Y + 0.0002, C.dirt, 1, 2)
  for (let i = 0; i < 3; i++) {
    pushSlab(p, c, [0.075 + i * 0.061, 0.016, 0.117 + i * 0.056], [0.25, 0.02, 0.073], TENT.yaw, i === 1 ? C.wood : C.woodLight)
  }
}

export const WAREHOUSE_SHADOW = {
  tent: { ...TENT, radius: 0.986 },
  hoist: { ...HOIST, radius: 0.198 },
  pallet: { ...PALLET, radius: 0.463 },
}
export const goodsShadow = ({ x, z, radius }: { x: number; z: number; radius: number }) => ({ x, z, radius: radius * 2.36 })

export function buildWarehouseGeometry(): FinishedBuilding {
  const p: number[] = [], c: number[] = [], shadow: number[] = []
  const tent = pushTent(p, c, TENT, 'work2', FABRIC)
  pushFence(p, c, FENCE, FENCE_TONE)
  pushLoadingPath(p, c)
  pushPallet(p, c)
  for (const crate of CRATES) pushCargoCrate(p, c, crate)
  for (const barrel of BARRELS) pushWarehouseBarrel(p, c, barrel)
  for (const sack of SACKS) pushSack(p, c, sack)
  pushCargoHoistPost(p, c)
  pushCargoHoistArm(p, c)
  pushCargoCable(p, c)
  pushCargoHoistLoad(p, c)
  pushSoftShadow(shadow, [...Object.values(WAREHOUSE_SHADOW), ...BARRELS.map(goodsShadow), ...SACKS.map(goodsShadow)])
  const glow: number[] = [], tint: number[] = []
  pushTentGlow(glow, tint, TENT, tent, { floorY: GLOW_Y })
  return {
    parts: {
      body: buildingGeometryOf(p, c, 'warehouse-body', tentSwayRanges(tent, TENT)),
      shadow: buildingGeometryOf(shadow, [], 'warehouse-shadow'),
      doorGlow: buildingGeometryOf(glow, tint, 'warehouse-door-glow'),
    },
    flags: [], trees: TREES,
  }
}
