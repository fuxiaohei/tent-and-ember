import { describe, expect, it } from 'vitest'
import { STONE_ROAD_SPEED } from '@src/game/core/balance'
import { buildRoadBatch } from '@src/game/models/nature/roadModel'
import { EDGE_SECONDS, edgeSecondsOf } from '@src/game/render/villagerRoutes'

describe('石板路渲染与行走速度', () => {
  it('石板路：路面边提速、空地边不变，几何顶点色区别于土路', () => {
    const a = { col: 0, row: 0 }
    const b = { col: 1, row: 0 }
    const c = { col: 0, row: 1 }
    const roads = [{ from: a, to: b }]
    const road = [{ from: a, to: b }]
    const dirt = buildRoadBatch(road, [], 11, false)
    const stone = buildRoadBatch(road, [], 11, true)
    const colorAt = (geometry: typeof dirt): number[] => {
      const attr = geometry.getAttribute('color')
      return Array.from(attr.array.slice(0, 9) as ArrayLike<number>)
    }
    const dirtColor = colorAt(dirt)
    const stoneColor = colorAt(stone)
    expect({
      dirtSeconds: edgeSecondsOf(a, b, roads, false),
      stoneSeconds: edgeSecondsOf(a, b, roads, true),
      offRoadSeconds: edgeSecondsOf(a, c, roads, true),
      dirtCount: dirt.getAttribute('position').count > 0,
      stoneCount: stone.getAttribute('position').count > 0,
      differs: dirtColor.some((value, index) => Math.abs(value - stoneColor[index]!) > 0.01),
    }).toEqual({
      dirtSeconds: EDGE_SECONDS,
      stoneSeconds: EDGE_SECONDS / STONE_ROAD_SPEED,
      offRoadSeconds: EDGE_SECONDS,
      dirtCount: true,
      stoneCount: true,
      differs: true,
    })
    dirt.dispose()
    stone.dispose()
  })
})
