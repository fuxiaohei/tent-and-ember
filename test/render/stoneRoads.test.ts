import { describe, expect, it } from 'vitest'
import { STONE_ROAD_SPEED } from '@src/game/core/balance'
import { buildRoadBatch } from '@src/game/models/nature/roadModel'
import { EDGE_SECONDS, edgeSecondsOf } from '@src/game/render/villagerRoutes'

describe('石板路渲染与行走速度', () => {
  it('路面上的边场景秒除以加速倍率，空地边不变', () => {
    const a = { col: 0, row: 0 }
    const b = { col: 1, row: 0 }
    const c = { col: 0, row: 1 }
    const roads = [{ from: a, to: b }]
    expect({
      dirt: edgeSecondsOf(a, b, roads, false),
      stone: edgeSecondsOf(a, b, roads, true),
      offRoad: edgeSecondsOf(a, c, roads, true),
      base: EDGE_SECONDS,
    }).toEqual({
      dirt: EDGE_SECONDS,
      stone: EDGE_SECONDS / STONE_ROAD_SPEED,
      offRoad: EDGE_SECONDS,
      base: EDGE_SECONDS,
    })
  })

  it('石板路几何与土路不同：同一组路段生成不同顶点色', () => {
    const road = [{ from: { col: 0, row: 0 }, to: { col: 1, row: 0 } }]
    const dirt = buildRoadBatch(road, [], 11, false)
    const stone = buildRoadBatch(road, [], 11, true)
    const colorAt = (geometry: typeof dirt): number[] => {
      const attr = geometry.getAttribute('color')
      return Array.from(attr.array.slice(0, 9) as ArrayLike<number>)
    }
    expect({
      dirtCount: dirt.getAttribute('position').count > 0,
      stoneCount: stone.getAttribute('position').count > 0,
      differs: colorAt(dirt).some((value, index) => Math.abs(value - colorAt(stone)[index]!) > 0.01),
    }).toEqual({ dirtCount: true, stoneCount: true, differs: true })
    dirt.dispose()
    stone.dispose()
  })
})
