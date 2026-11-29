/**
 * 村民几何不许有两块面贴在同一个平面上 —— 差 0 的面在深度缓冲里判不出谁前谁后，会 z-fighting 狂闪。
 * 这条测试把每个村民的轴对齐面搬到世界坐标（绑定位姿），按平面分组，检查重叠面积；
 * 间距小于 0.8mm 也算，改坐标时留够余量。
 */
import { describe, expect, it } from 'vitest'
import { buildVillagerGeometry } from '@src/game/models/villager/villagerModel'
import { villagerRecipe } from '@src/game/models/villager/villagerRecipe'

/** 同一平面上的一块三角形：平面（轴 + 偏移）与平面内的三个点 */
interface Face {
  bone: string
  axis: number
  offset: number
  pts: [number, number][]
}

/** 两个凸多边形的交叠面积（Sutherland–Hodgman 裁剪） */
function overlapArea(a: [number, number][], b: [number, number][]): number {
  let out = a
  for (let i = 0; i < b.length; i++) {
    const p = b[i]!
    const q = b[(i + 1) % b.length]!
    const side = (pt: [number, number]): number =>
      (q[0] - p[0]) * (pt[1] - p[1]) - (q[1] - p[1]) * (pt[0] - p[0])
    const cut = (from: [number, number], to: [number, number]): [number, number] => {
      const den = side(from) - side(to)
      const t = den === 0 ? 0 : side(from) / den
      return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]
    }
    const next: [number, number][] = []
    for (let j = 0; j < out.length; j++) {
      const cur = out[j]!
      const prev = out[(j + out.length - 1) % out.length]!
      if (side(cur) >= 0) {
        if (side(prev) < 0) next.push(cut(prev, cur))
        next.push(cur)
      } else if (side(prev) >= 0) {
        next.push(cut(prev, cur))
      }
    }
    out = next
    if (out.length < 3) return 0
  }
  let area = 0
  for (let i = 0; i < out.length; i++) {
    const cur = out[i]!
    const next = out[(i + 1) % out.length]!
    area += cur[0] * next[1] - next[0] * cur[1]
  }
  return Math.abs(area) / 2
}

/** 一根骨头的世界平移（绑定位姿，各关节都不转） */
function boneOffsets(figure: ReturnType<typeof buildVillagerGeometry>): Map<string, [number, number, number]> {
  const offsets = new Map<string, [number, number, number]>()
  const walk = (name: string): [number, number, number] => {
    const cached = offsets.get(name)
    if (cached !== undefined) return cached
    const bone = figure.bones.find((spec) => spec.name === name)!
    const parent = bone.parent === null ? [0, 0, 0] : walk(bone.parent)
    const offset: [number, number, number] = [
      parent[0] + bone.pivot[0],
      parent[1] + bone.pivot[1],
      parent[2] + bone.pivot[2],
    ]
    offsets.set(name, offset)
    return offset
  }
  figure.bones.forEach((bone) => walk(bone.name))
  return offsets
}

/** 一个村民所有轴对齐面（圆柱侧面这类斜面不参与） */
function facesOf(seed: number): Face[] {
  const figure = buildVillagerGeometry(villagerRecipe(seed))
  const offsets = boneOffsets(figure)
  const faces: Face[] = []
  for (const part of figure.parts) {
    const offset = offsets.get(part.bone)!
    const position = part.geometry.getAttribute('position')
    for (let i = 0; i < position.count; i += 3) {
      const points = [0, 1, 2].map(
        (k) =>
          [
            position.getX(i + k) + offset[0],
            position.getY(i + k) + offset[1],
            position.getZ(i + k) + offset[2],
          ] as const,
      )
      const e1 = [points[1]![0] - points[0]![0], points[1]![1] - points[0]![1], points[1]![2] - points[0]![2]]
      const e2 = [points[2]![0] - points[0]![0], points[2]![1] - points[0]![1], points[2]![2] - points[0]![2]]
      const normal = [
        e1[1]! * e2[2]! - e1[2]! * e2[1]!,
        e1[2]! * e2[0]! - e1[0]! * e2[2]!,
        e1[0]! * e2[1]! - e1[1]! * e2[0]!,
      ]
      const length = Math.hypot(normal[0]!, normal[1]!, normal[2]!) || 1
      const axis = normal.findIndex((value) => Math.abs(value / length) > 0.999)
      if (axis < 0) continue
      const [u, v] = axis === 0 ? [1, 2] : axis === 1 ? [0, 2] : [0, 1]
      faces.push({
        bone: part.bone,
        axis,
        offset: points[0]![axis]!,
        pts: points.map((point) => [point[u]!, point[v]!] as [number, number]),
      })
    }
  }
  return faces
}

/** 同轴向上间距小于 `gap` 且投影重叠的面 → 会闪 */
function conflicts(faces: Face[], gap: number): string[] {
  const found: string[] = []
  for (const axis of [0, 1, 2]) {
    const sorted = faces.filter((face) => face.axis === axis).sort((a, b) => a.offset - b.offset)
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const a = sorted[i]!
        const b = sorted[j]!
        if (b.offset - a.offset > gap) break
        if (overlapArea(a.pts, b.pts) < 0.0001) continue
        found.push(
          `${a.bone}/${b.bone} 轴${'xyz'[axis]} ${a.offset.toFixed(4)} 与 ${b.offset.toFixed(4)}` +
            `（间距 ${(b.offset - a.offset).toFixed(4)}）`,
        )
      }
    }
  }
  return found
}

describe('村民几何', () => {
  it('没有两块面贴在同一平面上（会 z-fighting 闪烁）', () => {
    const hits = new Set<string>()
    for (let seed = 1; seed <= 60; seed++) {
      for (const description of conflicts(facesOf(seed), 0.0008)) hits.add(description)
    }
    expect([...hits]).toEqual([])
  })
})
