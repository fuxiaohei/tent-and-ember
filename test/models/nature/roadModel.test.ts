import { describe, expect, it } from 'vitest'
import { Float32BufferAttribute } from 'three/webgpu'
import { tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import type { RoadLink } from '@src/game/core/hex/roads'
import { PATCH_Y } from '@src/game/models/kit/palette'
import { buildRoadBatch } from '@src/game/models/nature/roadModel'
import { FIELD_TOP_Y } from '@src/game/models/terrain/terrainField'

/** 几何的顶点位置数组 */
function positionsOf(
  roads: readonly RoadLink[],
  yards: readonly TileCoord[] = [],
  seed = 7,
): number[] {
  const geometry = buildRoadBatch(roads, yards, seed)
  return Array.from((geometry.getAttribute('position') as Float32BufferAttribute).array)
}

/** 每个三角面的中点：看泥痕撒在哪儿 */
function triangleCenters(positions: readonly number[]): number[][] {
  const centers: number[][] = []
  for (let index = 0; index < positions.length; index += 9) {
    centers.push([
      (positions[index]! + positions[index + 3]! + positions[index + 6]!) / 3,
      (positions[index + 2]! + positions[index + 5]! + positions[index + 8]!) / 3,
    ])
  }
  return centers
}

/** 点到线段（两格格心的连线）的距离 */
function distanceToTrail(x: number, z: number, from: TileCoord, to: TileCoord): number {
  const a = tileCenter(from.col, from.row)
  const b = tileCenter(to.col, to.row)
  const dx = b.x - a.x
  const dz = b.z - a.z
  const length = Math.hypot(dx, dz)
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (length * length)))
  return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t))
}

const link = (from: TileCoord, to: TileCoord): RoadLink => ({ from, to })

describe('土路几何', () => {
  it('没有路段就不铺面', () => {
    expect(positionsOf([])).toHaveLength(0)
  })

  it('路面夹在地表草皮之上、泥地之下：与草皮共面会 z-fighting 闪烁', () => {
    const positions = positionsOf([link({ col: 0, row: 0 }, { col: 1, row: 0 })])
    const heights = positions.filter((_, index) => index % 3 === 1)
    // 留半毫米余量：0.002 落成 float32 后两面同值，贴着比大小会被舍入骗过
    expect(Math.min(...heights) - FIELD_TOP_Y).toBeGreaterThanOrEqual(0.0005)
    expect(PATCH_Y - Math.max(...heights)).toBeGreaterThanOrEqual(0.0005)
  })

  it('一段路撒一串泥痕，整段贴着两格连线；修到院子边就停', () => {
    const from = { col: 0, row: 0 }
    const to = { col: 1, row: 0 }
    const positions = positionsOf([link(from, to)])

    expect(positions.length).toBeGreaterThan(0)
    expect(positions.length % 9).toBe(0)
    const centers = triangleCenters(positions)
    expect(centers.length).toBeGreaterThan(3)
    for (const [x, z] of centers) {
      expect(distanceToTrail(x!, z!, from, to)).toBeLessThan(0.6)
    }

    // 路修到院子边上就停：泥痕不进有建筑的格
    const yard = { col: 1, row: 0 }
    const yardPositions = positionsOf([link({ col: 0, row: 0 }, yard)], [yard])
    const yardCenter = tileCenter(yard.col, yard.row)

    expect(yardPositions.length).toBeGreaterThan(0)
    for (let index = 0; index < yardPositions.length; index += 3) {
      expect(
        Math.hypot(yardPositions[index]! - yardCenter.x, yardPositions[index + 2]! - yardCenter.z),
      ).toBeGreaterThan(0.8)
    }
  })

  it('院子可以穿过去；三岔口中间只铺一块泥', () => {
    const yard = { col: 1, row: 0 }
    const west = link({ col: 0, row: 0 }, yard)
    const east = link(yard, { col: 1, row: 1 })
    const both = positionsOf([west, east], [yard])
    const center = tileCenter(yard.col, yard.row)

    // 两段都铺全了，顺序与入参一致
    expect(both).toEqual([...positionsOf([west], [yard]), ...positionsOf([east], [yard])])
    for (let index = 0; index < both.length; index += 3) {
      expect(
        Math.hypot(both[index]! - center.x, both[index + 2]! - center.z),
      ).toBeGreaterThan(0.8)
    }

    // 三岔口：几条路都停在中间那块边上，不叠成两层路面
    const fork = { col: 0, row: 0 }
    const roads = [
      link(fork, { col: 1, row: 0 }),
      link(fork, { col: -1, row: 1 }),
      link(fork, { col: -1, row: -1 }),
    ]
    const middle = tileCenter(fork.col, fork.row)
    const atMiddle = triangleCenters(positionsOf(roads)).filter(
      ([x, z]) => Math.hypot(x! - middle.x, z! - middle.z) < 0.22,
    )

    // 一块泥 = DASH_SIDES 个三角面；多一块就是叠了
    expect(atMiddle).toHaveLength(10)
  })

  it('同一组路段重画一次一模一样；重复记同一段也只铺一层', () => {
    const roads = [
      link({ col: 0, row: 0 }, { col: 1, row: 0 }),
      link({ col: 1, row: 0 }, { col: 1, row: 1 }),
    ]
    expect(positionsOf(roads)).toEqual(positionsOf(roads))

    // 重复记了同一段也只铺一层：不会叠出 z-fighting
    const dupRoads = [link({ col: 0, row: 0 }, { col: 1, row: 0 })]
    expect(positionsOf([...dupRoads, ...dupRoads])).toEqual(positionsOf(dupRoads))
  })
})
