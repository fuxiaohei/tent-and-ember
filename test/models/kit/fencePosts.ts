/**
 * 从栏的几何里数桩：桩身两端的端面中心是每根桩 6 个重合顶点、落在 `BASE_Y` 之下，
 * 别的顶点都没有这种重合 —— 同一处叠了几根桩重合就是几倍，重叠的桩也数得出来。
 * 桩顶取落点旁最高的顶点（含桩顶的小圆头）。
 */
import type { BufferGeometry } from 'three/webgpu'
import { BASE_Y } from '@src/game/models/kit/palette'

export interface FencePostSpot {
  /** 桩的落点（端面中心，不受桩身歪斜影响） */
  readonly x: number
  readonly z: number
  /** 桩顶高度 */
  readonly top: number
  /** 这一处叠了几根桩 */
  readonly stacked: number
}

export function fencePostsOf(geometry: BufferGeometry): FencePostSpot[] {
  const position = geometry.getAttribute('position')
  const feet = new Map<string, { x: number; z: number; count: number }>()
  for (let index = 0; index < position.count; index++) {
    const y = position.getY(index)
    if (y >= BASE_Y) continue
    const x = position.getX(index)
    const z = position.getZ(index)
    const key = `${x},${y},${z}`
    const hit = feet.get(key)
    if (hit === undefined) feet.set(key, { x, z, count: 1 })
    else hit.count++
  }
  const spots: FencePostSpot[] = []
  for (const foot of feet.values()) {
    if (foot.count < 6) continue
    let top = 0
    for (let index = 0; index < position.count; index++) {
      const dx = position.getX(index) - foot.x
      const dz = position.getZ(index) - foot.z
      if (dx * dx + dz * dz > 0.03 * 0.03) continue
      top = Math.max(top, position.getY(index))
    }
    spots.push({ x: foot.x, z: foot.z, top, stacked: foot.count / 6 })
  }
  return spots
}

/** 两根桩之间拉没拉横杆：有三角形一头贴着一根桩、另一头贴着另一根 —— 只有横杆跨这么远 */
export function hasFenceRail(
  geometry: BufferGeometry,
  a: { readonly x: number; readonly z: number },
  b: { readonly x: number; readonly z: number },
): boolean {
  const position = geometry.getAttribute('position')
  const near = (x: number, z: number, p: { readonly x: number; readonly z: number }): boolean =>
    (x - p.x) ** 2 + (z - p.z) ** 2 < 0.03 ** 2
  for (let index = 0; index + 2 < position.count; index += 3) {
    const x = [position.getX(index), position.getX(index + 1), position.getX(index + 2)]
    const z = [position.getZ(index), position.getZ(index + 1), position.getZ(index + 2)]
    const touch = (p: { readonly x: number; readonly z: number }): boolean =>
      x.some((vx, at) => near(vx, z[at]!, p))
    if (touch(a) && touch(b)) return true
  }
  return false
}
