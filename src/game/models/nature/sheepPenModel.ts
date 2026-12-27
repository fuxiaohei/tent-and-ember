/**
 * 羊圈的木围栏：沿羊圈外侧、避开背靠树林的那一面，把剩下的边连成木栏。
 * 六边形相邻的边共用角点，这里按角点接成折线再交给栅栏套件，转角处只立一根桩。
 */
import type { BufferGeometry } from 'three/webgpu'
import { edgeEndpoints, tileCenter } from '@src/game/core/hex/coords'
import type { SheepPenEdge } from '@src/game/core/hex/sheepPen'
import { pushFenceLine } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'

interface Point {
  readonly x: number
  readonly z: number
}

interface FenceSegment {
  readonly a: number
  readonly b: number
}

/** 木栏高度与每格外边中间的桩数（含两头的转角桩） */
const FENCE_HEIGHT = 0.2
const POSTS_PER_EDGE = 3

const pointKeyOf = (point: Point): string =>
  `${Math.round(point.x * 10000)}:${Math.round(point.z * 10000)}`

/** 把一条条边接成折线：能接成整圈就整圈，断开的就一段段拉栏 */
function fenceChains(edges: readonly SheepPenEdge[]): Point[][] {
  const vertices: Point[] = []
  const vertexIds = new Map<string, number>()
  const vertexIdOf = (point: Point): number => {
    const key = pointKeyOf(point)
    const existing = vertexIds.get(key)
    if (existing !== undefined) return existing
    const id = vertices.length
    vertices.push(point)
    vertexIds.set(key, id)
    return id
  }
  const segments: FenceSegment[] = []
  for (const edge of edges) {
    const center = tileCenter(edge.coord.col, edge.coord.row)
    const [from, to] = edgeEndpoints(edge.edge)
    const a = vertexIdOf({ x: center.x + from.x, z: center.z + from.z })
    const b = vertexIdOf({ x: center.x + to.x, z: center.z + to.z })
    segments.push({ a, b })
  }
  const around = new Map<number, number[]>()
  segments.forEach((segment, index) => {
    for (const vertex of [segment.a, segment.b]) {
      const list = around.get(vertex)
      if (list === undefined) around.set(vertex, [index])
      else list.push(index)
    }
  })

  const used = new Set<number>()
  const nextAt = (vertex: number): number | null => {
    const segment = around.get(vertex)?.find((index) => !used.has(index))
    if (segment === undefined) return null
    used.add(segment)
    const found = segments[segment]!
    return found.a === vertex ? found.b : found.a
  }
  const chainFrom = (start: number): Point[] => {
    const points = [vertices[start]!]
    let at = start
    for (;;) {
      const next = nextAt(at)
      if (next === null) break
      at = next
      points.push(vertices[at]!)
      if (at === start) break
    }
    return points
  }

  const chains: Point[][] = []
  // 断开的栏先从两头出发，才能把整条栏一次连成折线
  for (const [vertex, list] of around) {
    if (list.length !== 1) continue
    if (list.every((index) => used.has(index))) continue
    chains.push(chainFrom(vertex))
  }
  // 剩下的是一整圈：随便挑一条还没用的边起头
  for (let index = 0; index < segments.length; index++) {
    if (used.has(index)) continue
    chains.push(chainFrom(segments[index]!.a))
  }
  return chains
}

/** 羊圈围栏的一条几何：`edges` 来自 `core/hex/sheepPen` 的 `fenceEdges` */
export function buildSheepPenFence(edges: readonly SheepPenEdge[]): BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  for (const points of fenceChains(edges)) {
    pushFenceLine(positions, colors, {
      points,
      posts: POSTS_PER_EDGE,
      height: FENCE_HEIGHT,
    })
  }
  return buildingGeometryOf(positions, colors, 'sheep-pen-fence')
}
