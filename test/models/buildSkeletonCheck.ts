/**
 * 施工骨架守卫测试的共用读值：进度那一刻可见件的顶点数与位置 / 颜色无序校验和。
 *
 * 只比顶点数抓不到同形不同内容（配色、阴影落点 / 半径）的回归；
 * 校验和按顶点累加，与骨怎么拆、顶点先后无关。
 */
import { Vector3, type BufferGeometry, type Ray } from 'three/webgpu'
import { bonePoseAt } from '@src/game/core/buildMotion'
import { HEX_SIZE } from '@src/game/core/hex/coords'
import type { BuildBone, BuildingParts, FlagGeometry, TreeItem } from '@src/game/models/types'

export function hits(body: BufferGeometry, ray: Ray) {
  const pos = body.getAttribute('position')
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), hit = new Vector3()
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i)
    b.fromBufferAttribute(pos, i + 1)
    c.fromBufferAttribute(pos, i + 2)
    if (ray.intersectTriangle(a, b, c, false, hit)) return true
  }
  return false
}

export function outsideTiles(
  parts: readonly BuildingParts[],
  centers: readonly (readonly [number, number])[],
): string[] {
  const limit = HEX_SIZE * Math.sqrt(3) / 2
  const outside: string[] = []
  for (const item of parts) {
    for (const geometry of [item.body, item.shadow]) {
      const p = geometry.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i)
        const inside = centers.some(([cx, cz]) => {
          const dx = Math.abs(x - cx), dz = Math.abs(z - cz)
          if (centers.length === 1) return Math.hypot(dx, dz) <= limit
          return Math.max(dx, (dx + dz * Math.sqrt(3)) / 2) <= limit
        })
        if (inside) continue
        outside.push(geometry.name)
        break
      }
    }
  }
  return outside
}

export function outsideTile(parts: readonly BuildingParts[]): string[] {
  return outsideTiles(parts, [[0, 0]])
}

export interface GeometryDigest {
  readonly vertices: number
  readonly positions: number
  readonly colors: number
}

export interface PartsGeometry {
  readonly body: GeometryDigest
  readonly shadow: GeometryDigest
  readonly doorGlow: GeometryDigest
  readonly flame: GeometryDigest
  readonly glow: GeometryDigest
}

const EMPTY: GeometryDigest = { vertices: 0, positions: 0, colors: 0 }

const hash = (value: number): number => {
  let h = Math.imul(value ^ 0x9e3779b9, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

function digestGeometry(geometry: BufferGeometry | undefined): GeometryDigest {
  if (geometry === undefined) return EMPTY
  const position = geometry.getAttribute('position')
  if (position === undefined) return EMPTY
  const color = geometry.getAttribute('color')
  let positions = 0
  let colors = 0
  for (let index = 0; index < position.count; index++) {
    const px = Math.round(position.getX(index) * 10000)
    const py = Math.round(position.getY(index) * 10000)
    const pz = Math.round(position.getZ(index) * 10000)
    positions = (positions + hash(px + py * 31 + pz * 997)) >>> 0
    if (color !== undefined) {
      let packed = color.itemSize
      packed = (packed * 1000003 + Math.round(color.getX(index) * 10000)) >>> 0
      packed = (packed * 1000003 + Math.round(color.getY(index) * 10000)) >>> 0
      packed = (packed * 1000003 + Math.round(color.getZ(index) * 10000)) >>> 0
      if (color.itemSize > 3) {
        packed = (packed * 1000003 + Math.round(color.getW(index) * 10000)) >>> 0
      }
      colors = (colors + hash(packed)) >>> 0
    }
  }
  return { vertices: position.count, positions, colors }
}

const add = (a: GeometryDigest, b: GeometryDigest): GeometryDigest => ({
  vertices: a.vertices + b.vertices,
  positions: (a.positions + b.positions) >>> 0,
  colors: (a.colors + b.colors) >>> 0,
})

export function partsGeometryOf(parts: BuildingParts): PartsGeometry {
  return {
    body: digestGeometry(parts.body),
    shadow: digestGeometry(parts.shadow),
    doorGlow: digestGeometry(parts.doorGlow),
    flame: digestGeometry(parts.flame),
    glow: digestGeometry(parts.glow),
  }
}

/** 进度那一刻可见的件（揭开线裁掉的骨架不计）合出的几何量 */
export function visibleGeometry(bones: readonly BuildBone[], progress: number): PartsGeometry {
  const result = {
    body: EMPTY,
    shadow: EMPTY,
    doorGlow: EMPTY,
    flame: EMPTY,
    glow: EMPTY,
  }
  for (const bone of bones) {
    if (bone.kind !== 'parts') continue
    if (!bonePoseAt(bone.enter, progress).visible) continue
    if (bone.enter.reveal === 'above') continue
    const geometry = partsGeometryOf(bone.parts)
    result.body = add(result.body, geometry.body)
    result.shadow = add(result.shadow, geometry.shadow)
    result.doorGlow = add(result.doorGlow, geometry.doorGlow)
    result.flame = add(result.flame, geometry.flame)
    result.glow = add(result.glow, geometry.glow)
  }
  return result
}

export function visibleFlags(bones: readonly BuildBone[], progress: number): FlagGeometry[] {
  return bones
    .filter((bone) => bone.kind === 'flag' && bonePoseAt(bone.enter, progress).visible)
    .map((bone) => (bone.kind === 'flag' ? bone.flag : null)!)
}

export function visibleTrees(bones: readonly BuildBone[], progress: number): readonly TreeItem[] {
  return bones
    .filter((bone) => bone.kind === 'trees' && bonePoseAt(bone.enter, progress).visible)
    .flatMap((bone) => (bone.kind === 'trees' ? bone.trees : []))
}
