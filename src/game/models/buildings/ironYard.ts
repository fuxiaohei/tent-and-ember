import { Color } from 'three/webgpu'
import { localFrame, polarPoint, TAU, type Vec3 } from '@src/game/models/kit/geometry'
import { BASE_Y, PALETTE as C } from '@src/game/models/kit/palette'
import { cap, pushBeam, wrap } from '@src/game/models/kit/primitives'
import { IRON_COLORS } from '@src/game/models/nature/depositModel'
import { tentFabricOf } from '@src/game/models/parts/tentPalette'

export const IRON_TENT = tentFabricOf({
  canvas: new Color('#fff7da'), canvasShade: new Color('#62d7d7'), canvasDeep: new Color('#233e64'),
  band: new Color('#126d8e'), trim: new Color('#ffce49'), rope: C.rope,
})
export const METAL = {
  dark: new Color('#23334f'), steel: new Color('#536f90'), edge: new Color('#d4edf6'),
  copper: new Color('#ff914b'), grip: new Color('#e84931'),
}

export function ironFrame(spot: { x: number; z: number; yaw: number }) {
  const place = localFrame(spot.x, spot.z, spot.yaw)
  return (u: number, y: number, v: number): Vec3 => {
    const [x, z] = place(u, v)
    return [x, BASE_Y + y, z]
  }
}

/** 矿井边的碎矿和两座院子的筐中矿料共用灰铁断面与橙锈层。 */
export function pushOre(p: number[], c: number[], center: Vec3, r: number, i: number) {
  const [x, y, z] = center
  const ring = (scale: number, height: number) => Array.from({ length: 5 }, (_, j) =>
    polarPoint(x + r * height * 0.17, z, r * scale, TAU * j / 5 + i, y + height * r))
  const base = ring(1, 0), top = ring(0.64, 0.83)
  const color = IRON_COLORS[i % IRON_COLORS.length]!
  if (r < 0.05) {
    wrap(p, c, base, top, color)
  } else {
    const belt = ring(0.87, 0.53)
    wrap(p, c, base, belt, color)
    wrap(p, c, belt, top, i % 2 ? METAL.copper : METAL.steel)
  }
  cap(p, c, top, [x, y + r * 1.13, z], i % 2 ? IRON_TENT.trim : METAL.edge)
}

export function pushOreBasket(p: number[], c: number[], spot: { x: number; z: number; yaw: number }, bottom = 0) {
  const at = ironFrame(spot)
  const ring = (h: number, r: number) => Array.from({ length: 8 }, (_, i) =>
    at(r * Math.cos(TAU * i / 8), bottom + h, r * Math.sin(TAU * i / 8)))
  const foot = ring(0, 0.091), heel = ring(0.028, 0.102), rim = ring(0.134, 0.125), lip = ring(0.166, 0.126)
  wrap(p, c, foot, heel, METAL.dark)
  wrap(p, c, heel, rim, C.woodLight)
  wrap(p, c, rim, lip, IRON_TENT.band)
  cap(p, c, foot, at(0, bottom, 0), C.woodDark, [0, -1, 0])
  cap(p, c, lip, at(0, bottom + 0.14, 0), METAL.dark)
  for (const side of [-1, 1]) {
    pushBeam(p, c, at(side * 0.117, bottom + 0.146, 0), at(side * 0.137, bottom + 0.146, 0),
      0.022, METAL.dark, 6, IRON_TENT.trim)
  }
  pushOre(p, c, at(-0.05, bottom + 0.15, 0.016), 0.064, 0)
  pushOre(p, c, at(0.038, bottom + 0.15, -0.044), 0.068, 1)
  pushOre(p, c, at(0.044, bottom + 0.157, 0.047), 0.049, 2)
}

/** 两端弯下的镐刃，矿脉上的大镐与工具架上的成品同形。 */
export function pushPickHead(p: number[], c: number[], at: ReturnType<typeof ironFrame>) {
  for (const side of [-1, 1]) {
    const section = (x: number, y: number, size: number) => [
      at(side * x, y + size, size), at(side * x, y + size, -size),
      at(side * x, y - size, -size), at(side * x, y - size, size),
    ]
    const eye = section(0, 0, 0.046), bend = section(0.117, -0.022, 0.033)
    const bevel = section(0.174, -0.066, 0.021)
    wrap(p, c, eye, bend, METAL.dark)
    wrap(p, c, bend, bevel, METAL.steel)
    cap(p, c, bevel, at(side * 0.212, -0.122, 0), METAL.edge)
  }
  pushBeam(p, c, at(0, 0, -0.05), at(0, 0, 0.05), 0.022, C.woodDark, 6, IRON_TENT.trim)
}
