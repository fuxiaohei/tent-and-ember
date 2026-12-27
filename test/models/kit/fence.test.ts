import { describe, expect, it } from 'vitest'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushFenceLine, type FenceLineShape } from '@src/game/models/kit/fence'
import { fencePostsOf, type FencePostSpot } from '@test/models/kit/fencePosts'

/** 拉一条栏，数出它实际立的桩 */
function postsOf(line: FenceLineShape): FencePostSpot[] {
  const positions: number[] = []
  const colors: number[] = []
  pushFenceLine(positions, colors, line)
  return fencePostsOf(buildingGeometryOf(positions, colors, 'fence'))
}

describe('折线栏', () => {
  it('桩数 = 段数 ×（每段桩数 - 1）+ 1：转折桩两段共用一根，接缝不叠桩', () => {
    const lines: FenceLineShape[] = [
      { points: [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }], posts: 3, height: 0.2 },
      { points: [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }, { x: 2, z: 1 }], posts: 4, height: 0.3 },
      { points: [{ x: 0, z: 0 }, { x: 2, z: 0 }], posts: 2, height: 0.2 },
    ]
    expect(
      lines.map((line) => {
        const posts = postsOf(line)
        return {
          count: posts.reduce((sum, post) => sum + post.stacked, 0),
          doubled: posts.filter((post) => post.stacked !== 1).length,
        }
      }),
    ).toEqual([
      { count: 2 * (3 - 1) + 1, doubled: 0 },
      { count: 3 * (4 - 1) + 1, doubled: 0 },
      { count: 1 * (2 - 1) + 1, doubled: 0 },
    ])
  })

  it('points 空 / 单点不崩、不立桩', () => {
    expect(
      [[], [{ x: 1, z: 1 }]].map((points) =>
        postsOf({ points, posts: 3, height: 0.2 }).length,
      ),
    ).toEqual([0, 0])
  })
})
