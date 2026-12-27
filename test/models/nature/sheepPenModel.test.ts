import { describe, expect, it } from 'vitest'
import { edgeEndpoints, tileCenter, type HexPoint } from '@src/game/core/hex/coords'
import type { SheepPenEdge } from '@src/game/core/hex/sheepPen'
import { buildSheepPenFence } from '@src/game/models/nature/sheepPenModel'
import { fencePostsOf, hasFenceRail, type FencePostSpot } from '@test/models/kit/fencePosts'

const edgeOf = (edge: number): SheepPenEdge => ({ coord: { col: 0, row: 0 }, edge })

/** 一条边的两个角与边中（世界坐标） */
function spotsOfEdge(edge: SheepPenEdge): HexPoint[] {
  const center = tileCenter(edge.coord.col, edge.coord.row)
  const [from, to] = edgeEndpoints(edge.edge)
  return [
    { x: center.x + from.x, z: center.z + from.z },
    { x: center.x + (from.x + to.x) / 2, z: center.z + (from.z + to.z) / 2 },
    { x: center.x + to.x, z: center.z + to.z },
  ]
}

/** 这些边的角点 / 边中，去重后按落点键排 */
function spotsOf(edges: readonly SheepPenEdge[]): HexPoint[] {
  const spots = new Map<string, HexPoint>()
  for (const edge of edges) {
    for (const spot of spotsOfEdge(edge)) spots.set(`${spot.x},${spot.z}`, spot)
  }
  return [...spots.values()]
}

/** 落点是不是就在给定位置上（桩身的歪斜不算越界） */
const near = (post: FencePostSpot, spot: HexPoint): boolean =>
  Math.abs(post.x - spot.x) < 0.005 && Math.abs(post.z - spot.z) < 0.005

const postAt = (posts: readonly FencePostSpot[], spot: HexPoint): FencePostSpot | undefined =>
  posts.find((post) => near(post, spot))

describe('羊圈围栏', () => {
  it('空 edges 不崩、不产出几何', () => {
    expect(buildSheepPenFence([]).getAttribute('position').count).toBe(0)
  })

  it('闭环一圈 12 根桩：每个角 / 边中一根、接缝角不叠桩，横杆逐跨绕回收口不留缺口', () => {
    const edges = [0, 1, 2, 3, 4, 5].map(edgeOf)
    const geometry = buildSheepPenFence(edges)
    const posts = fencePostsOf(geometry)
    const spots = spotsOf(edges)
    const spans = posts.map((post, index) => [post, posts[(index + 1) % posts.length]!] as const)
    expect({
      total: posts.reduce((sum, post) => sum + post.stacked, 0),
      perSpot: spots.map((spot) => postAt(posts, spot)?.stacked ?? 0),
      stray: posts.filter((post) => !spots.some((spot) => near(post, spot))).map((post) => [post.x, post.z]),
      openSpans: spans.filter(([a, b]) => !hasFenceRail(geometry, a, b)).map(([a]) => [a.x, a.z]),
    }).toEqual({
      total: 12,
      perSpot: Array(12).fill(1),
      stray: [],
      openSpans: [],
    })
  })

  it('开口链的首尾各立一根高桩：比沿路的中间桩高出一截（标出栏到哪儿为止）', () => {
    const edges = [0, 1, 2].map(edgeOf)
    const posts = fencePostsOf(buildSheepPenFence(edges))
    const ends = [spotsOfEdge(edges[0]!)[0]!, spotsOfEdge(edges[2]!)[2]!]
    const mids = edges.map((edge) => spotsOfEdge(edge)[1]!)
    const topAt = (spot: HexPoint): number => postAt(posts, spot)?.top ?? -1
    expect({
      endPosts: ends.map((spot) => postAt(posts, spot)?.stacked ?? 0),
      endsTaller: ends.every((spot) => mids.every((mid) => topAt(spot) - topAt(mid) > 0.02)),
    }).toEqual({ endPosts: [1, 1], endsTaller: true })
  })

  it('桩位都在六边形角点 / 边中，一圈与开口链都不越界', () => {
    const ring: SheepPenEdge[] = [
      ...[1, 2, 3, 4, 5].map(edgeOf),
      ...[0, 1, 2, 4, 5].map((edge) => ({ coord: { col: 1, row: 0 }, edge })),
    ]
    const chains = [[0, 1, 2].map(edgeOf), ring]
    expect(
      chains.map((edges) => {
        const posts = fencePostsOf(buildSheepPenFence(edges))
        const spots = spotsOf(edges)
        return {
          stray: posts.filter((post) => !spots.some((spot) => near(post, spot))).map((post) => [post.x, post.z]),
          unposted: spots.filter((spot) => postAt(posts, spot) === undefined).map((spot) => [spot.x, spot.z]),
        }
      }),
    ).toEqual([
      { stray: [], unposted: [] },
      { stray: [], unposted: [] },
    ])
  })
})
