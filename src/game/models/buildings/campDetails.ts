/** 三级营地的落成件，建成态与施工骨架共用。 */
import { Float32BufferAttribute, type Color } from 'three/webgpu'
import type { FlagGeometry } from '@src/game/models/types'
import { buildingGeometryOf, localFrame, type Vec3 } from '@src/game/models/kit/geometry'
import { quadSide, tri } from '@src/game/models/kit/light'
import { BASE_Y, PALETTE as C } from '@src/game/models/kit/palette'
import { cap, oval, pushBeam, pushPebble, pushPlaneDisc, wrap } from '@src/game/models/kit/primitives'
import { tentRadius } from '@src/game/models/parts/tentModel'
import type { FlagpoleShape } from '@src/game/models/parts/flagModel'
import type { TotemShape } from '@src/game/models/parts/totemModel'
import { BASE_FABRIC, BASE_POLE, BASE_TENT, RAM_POST, TURQUOISE } from './campStyle'

/** 星纹直接拼进旗布，金边、星角与燕尾沿同一列吃风。 */
export function buildCampFlag(pole: FlagpoleShape = BASE_POLE): FlagGeometry {
  const { x, z, height, length, yaw } = pole
  const scale = length / BASE_POLE.length
  const positions: number[] = []
  const colors: number[] = []
  const flex: number[] = []
  const point = (t: number, v: number): Vec3 => [
    t * length, height + scale * (-0.17 - 0.055 * t + v * (0.134 - 0.03 * t)), 0,
  ]
  const face = (a: Vec3, b: Vec3, c: Vec3, ink: Color): void => {
    for (const p of [a, b, c]) {
      positions.push(...p)
      colors.push(ink.r, ink.g, ink.b)
      flex.push(p[0] / length)
    }
  }
  // 每列的横坐标与星纹半高，尾端从中线分叉。
  const columns = [[0, 0], [0.09, 0], [0.17, 0], [0.3, 0.21], [0.37, 0.72],
    [0.44, 0.21], [0.57, 0], [0.68, 0], [0.78, 0]] as const
  for (const side of [-1, 1]) {
    for (let i = 1; i < columns.length; i++) {
      const [a, ha] = columns[i - 1]!
      const [b, hb] = columns[i]!
      const band = (lowA: number, lowB: number, high: number, ink: Color): void => {
        const p = point(a, lowA * side)
        const q = point(b, lowB * side)
        face(p, q, point(b, high * side), ink)
        face(p, point(b, high * side), point(a, high * side), ink)
      }
      if (ha) face(point(a, 0), point(a, ha * side), point(b, hb * side), BASE_FABRIC.canvas)
      if (hb) face(point(a, 0), point(b, hb * side), point(b, 0), BASE_FABRIC.canvas)
      band(ha, hb, 0.87, i === 1 ? BASE_FABRIC.trim : BASE_FABRIC.band)
      band(0.87, 0.87, 1, BASE_FABRIC.trim)
    }
    const fork = point(0.78, 0)
    const edge = point(0.78, side * 0.87)
    const tip = point(1, side)
    face(fork, edge, point(0.96, side * 0.87), BASE_FABRIC.band)
    face(edge, point(0.96, side * 0.87), tip, BASE_FABRIC.trim)
    face(edge, tip, point(0.78, side), BASE_FABRIC.trim)
  }
  const geometry = buildingGeometryOf(positions, colors, 'camp-flag')
  geometry.setAttribute('flagFlex', new Float32BufferAttribute(flex, 1))
  return { geometry, anchor: { x, z }, yaw }
}

/** 木雕羊首：奶白的宽脸、卷角与一条蓝绿领巾。 */
export function pushRam(positions: number[], colors: number[], post: TotemShape = RAM_POST): void {
  const { x, z, yaw, height } = post
  const scale = height / RAM_POST.height
  const frame = localFrame(x, z, yaw)
  const at = (u: number, v: number, w: number): Vec3 => {
    const [px, pz] = frame(u * height, w * height)
    return [px, BASE_Y + v * height, pz]
  }
  const ring = (y: number, width: number, depth: number) => oval(y, width, depth).map(p => at(...p))
  const chin = ring(0.46, 0.1, 0.1)
  const cheeks = ring(0.56, 0.168, 0.145)
  const brow = ring(0.75, 0.172, 0.145)
  const crown = ring(0.84, 0.12, 0.11)
  wrap(positions, colors, chin, cheeks, C.canvasShade)
  wrap(positions, colors, cheeks, brow, BASE_FABRIC.canvas)
  wrap(positions, colors, brow, crown, C.trim)
  cap(positions, colors, crown, at(0, 0.88, 0), BASE_FABRIC.canvas)
  cap(positions, colors, chin, at(0, 0.42, 0), C.canvasDeep, [0, -1, 0])
  pushBeam(positions, colors, at(0, 0.37, 0), at(0, 0.47, 0), 0.074 * scale, TURQUOISE, 8, TURQUOISE)
  for (const u of [-0.087, 0.087, 0]) {
    const [px, py, pz] = at(u, 0.8, 0.067)
    pushPebble(positions, colors, px, pz, 0.048 * scale, (u === 0 ? 0.06 : 0.045) * scale, BASE_FABRIC.canvas, py)
  }
  const front: Vec3 = [-Math.sin(yaw), 0, Math.cos(yaw)]
  for (const side of [-1, 1]) {
    // 两只角沿脸颊向内打卷，每段共用截面。
    const horn = (i: number, spin: number, size = 0.079 - i * 0.008): Vec3 => {
      const arc = 2.86 - i * 0.78
      const r = 0.127 - i * 0.009 + Math.cos(spin) * size
      return at(side * (0.228 + r * Math.cos(arc)), 0.724 + r * Math.sin(arc), i * 0.021 + size * Math.sin(spin))
    }
    const section = (i: number) => Array.from({ length: 6 }, (_, j) => horn(i, j * Math.PI / 3))
    let prev = section(0)
    for (let i = 1; i <= 7; i++) {
      const next = section(i)
      const [cx, cy, cz] = horn(i, 0, 0)
      for (let j = 0; j < next.length; j++) {
        const k = (j + 1) % next.length
        const [px, py, pz] = next[j]!
        quadSide(positions, colors, prev[j]!, prev[k]!, next[k]!, next[j]!,
          i % 2 ? C.wood : C.woodLight, 1, [px - cx, py - cy, pz - cz])
      }
      prev = next
    }
    cap(positions, colors, prev, horn(7.5, 0, 0), C.endGrain)
    pushPlaneDisc(positions, colors, at(side * 0.072, 0.655, 0.149), front, 0.019 * scale, 8, C.door)
    pushPlaneDisc(positions, colors, at(side * 0.078, 0.666, 0.151), front, 0.006 * scale, 5, C.trim)
    pushPlaneDisc(positions, colors, at(side * 0.095, 0.596, 0.148), front, 0.012 * scale, 6, BASE_FABRIC.accent[0])
  }
  tri(positions, colors, at(-0.035, 0.59, 0.15), at(0.035, 0.59, 0.15), at(0, 0.55, 0.15), C.door, 1, front)
  pushPlaneDisc(positions, colors, at(0, 0.415, 0.132), front, 0.023 * scale, 8, BASE_FABRIC.trim)
}

/** 门口的小织毯在门洞光池下方。 */
export function pushDoorMat(positions: number[], colors: number[], tent = BASE_TENT): void {
  const frame = localFrame(tent.x, tent.z, tent.yaw)
  const radius = tentRadius(tent, 0)
  const scale = tent.radius / BASE_TENT.radius
  const at = (u: number, v: number): Vec3 => {
    const [x, z] = frame(u * scale, radius + v * scale)
    return [x, 0.008, z]
  }
  const strip = (u: number, w: number, a: number, b: number, ink: Color): void => {
    quadSide(positions, colors, at(u, a), at(u + w, a), at(u + w, b), at(u, b), ink, 1, [0, 1, 0])
  }
  strip(-0.132, 0.264, 0, 0.12, TURQUOISE)
  strip(-0.132, 0.264, 0.12, 0.14, BASE_FABRIC.trim)
  strip(-0.132, 0.264, 0.14, 0.16, TURQUOISE)
  for (let i = 0; i < 9; i++) strip(-0.127 + 0.029 * i, 0.02, 0.16, 0.186, C.trim)
}
