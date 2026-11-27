import { describe, expect, it } from 'vitest'
import { Float32BufferAttribute } from 'three/webgpu'
import { tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import type { RoadLink } from '@src/game/core/hex/roads'
import { buildRoadBatch } from '@src/game/models/nature/roadModel'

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

  it('一段路撒一串泥痕：整段都贴着两格连线，不甩到别的格上', () => {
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
  })

  it('路修到院子边上就停：泥痕不进有建筑的格', () => {
    const yard = { col: 1, row: 0 }
    const positions = positionsOf([link({ col: 0, row: 0 }, yard)], [yard])
    const center = tileCenter(yard.col, yard.row)

    expect(positions.length).toBeGreaterThan(0)
    for (let index = 0; index < positions.length; index += 3) {
      expect(
        Math.hypot(positions[index]! - center.x, positions[index + 2]! - center.z),
      ).toBeGreaterThan(0.8)
    }
  })

  it('路可以从院子这头穿到那头：两头都铺，院子里那截由建筑挡着', () => {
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
  })

  it('三岔口中间只铺一块泥：几条路都停在它边上，不叠成两层路面', () => {
    const center = { col: 0, row: 0 }
    const roads = [
      link(center, { col: 1, row: 0 }),
      link(center, { col: -1, row: 1 }),
      link(center, { col: -1, row: -1 }),
    ]
    const middle = tileCenter(center.col, center.row)
    const atMiddle = triangleCenters(positionsOf(roads)).filter(
      ([x, z]) => Math.hypot(x! - middle.x, z! - middle.z) < 0.22,
    )

    // 一块泥 = DASH_SIDES 个三角面；多一块就是叠了
    expect(atMiddle).toHaveLength(10)
  })

  it('同一组路段重画一次一模一样：偏移来自格子，不靠随机', () => {
    const roads = [
      link({ col: 0, row: 0 }, { col: 1, row: 0 }),
      link({ col: 1, row: 0 }, { col: 1, row: 1 }),
    ]
    expect(positionsOf(roads)).toEqual(positionsOf(roads))
  })

  it('重复记了同一段也只铺一层：不会叠出 z-fighting', () => {
    const roads = [link({ col: 0, row: 0 }, { col: 1, row: 0 })]
    expect(positionsOf([...roads, ...roads])).toEqual(positionsOf(roads))
  })
})
