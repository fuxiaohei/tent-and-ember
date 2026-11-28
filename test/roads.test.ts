import { describe, expect, it } from 'vitest'
import { hexDistance, neighbors, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import {
  linkKey,
  roadPath,
  roadTilesOf,
  roadTo,
  withLinks,
  type RoadLink,
} from '@src/game/core/hex/roads'
import type { TileInfo, TileMap } from '@src/game/core/hex/tiles'

const FLAT: TileInfo = { inside: true, terrain: 'flat' }
const LAKE: TileInfo = { inside: true, terrain: 'lake' }

/** 一张以原点为中心的空地小图：`blocked` 里的格换成水面，图外当作不存在 */
function lakeMap(blocked: readonly TileCoord[], size = 24): TileMap {
  const keys = new Set(blocked.map(tileKey))
  const map: TileMap = {
    get: (coord) => {
      if (Math.abs(coord.col) >= size || Math.abs(coord.row) >= size) return undefined
      return keys.has(tileKey(coord)) ? LAKE : FLAT
    },
    withoutElement: () => map,
  }
  return map
}

/** 一道竖着的水墙：`gapRows` 里的行留口子 */
function wall(gapRows: readonly number[], col = 2): TileCoord[] {
  const cells: TileCoord[] = []
  // 一直铺到小图的边上，只在留口的行断开
  for (let row = -24; row <= 24; row++) {
    if (gapRows.includes(row)) continue
    cells.push({ col, row })
  }
  return cells
}

/** 一串相邻的格子 → 一串路段 */
function chain(cells: readonly TileCoord[]): RoadLink[] {
  const links: RoadLink[] = []
  for (let index = 1; index < cells.length; index++) {
    links.push({ from: cells[index - 1]!, to: cells[index]! })
  }
  return links
}

/** 路线两两相邻、每一格都是空地 */
function expectTrail(path: readonly TileCoord[], tiles: TileMap): void {
  for (let index = 1; index < path.length; index++) {
    expect(neighbors(path[index - 1]!.col, path[index - 1]!.row)).toContainEqual(path[index])
  }
  for (const cell of path) expect(tiles.get(cell)?.terrain).toBe('flat')
}

describe('土路路线', () => {
  it('附近没有路也没有建筑就没得铺：第一座建筑交回空', () => {
    expect(roadTo({ col: 0, row: 0 }, { roads: [], sites: [] }, lakeMap([]))).toEqual([])
  })

  it('一格路都没有时接最近的建筑（第二座建筑），最近的一格就是邻居时只连这两格', () => {
    const origin = { col: 0, row: 0 }
    const camp = { col: 1, row: 0 }
    expect(roadTo(origin, { roads: [], sites: [camp] }, lakeMap([]))).toEqual([origin, camp])
    expect(roadTo(origin, { roads: [], sites: [origin] }, lakeMap([]))).toEqual([])
  })

  it('接最近的一格路或建筑：更近的建筑就直接连过去，不绕着它走', () => {
    const camp = { col: 0, row: 0 }
    // 营地往西一条路；营地自己那格也在路上
    const roads = chain([camp, { col: -1, row: 0 }])
    const path = roadTo({ col: 2, row: 0 }, { roads, sites: [camp] }, lakeMap([]))

    // 最近的接点就是营地：直着连过去
    expect(path).toEqual([{ col: 2, row: 0 }, { col: 1, row: 0 }, camp])
  })

  it('路格之间选步数少的那个', () => {
    const roads = [...chain([{ col: 5, row: 0 }, { col: 6, row: 0 }]), ...chain([{ col: 0, row: 4 }, { col: 0, row: 5 }])]
    const path = roadTo({ col: 0, row: 0 }, { roads, sites: [] }, lakeMap([]))

    expect(path[0]).toEqual({ col: 0, row: 0 })
    expect(path[path.length - 1]).toEqual({ col: 0, row: 4 })
    expect(path).toHaveLength(5)
  })

  it('最近的建筑和最近的一格路一样近时，优先接建筑', () => {
    const camp = { col: 2, row: 0 }
    // 营地与路格离原点都是两步
    const roads = chain([{ col: 0, row: 2 }, { col: 0, row: 3 }])
    const path = roadTo({ col: 0, row: 0 }, { roads, sites: [camp] }, lakeMap([]))
    expect(path[path.length - 1]).toEqual(camp)

    // 建筑更远时接路
    const far = { col: 5, row: 0 }
    const other = roadTo({ col: 0, row: 0 }, { roads, sites: [far] }, lakeMap([]))
    expect(other[other.length - 1]).toEqual({ col: 0, row: 2 })
  })

  it('水面挡路就绕开：路线比直线长，但仍贴着实走得到的空地', () => {
    const tiles = lakeMap(wall([2]))
    const origin = { col: 0, row: 0 }
    const target = { col: 4, row: 0 }
    const path = roadTo(origin, { roads: chain([target, { col: 5, row: 0 }]), sites: [] }, tiles)

    expect(path[0]).toEqual(origin)
    expect(path[path.length - 1]).toEqual(target)
    expect(path.length).toBeGreaterThan(hexDistance(origin, target) + 1)
    expectTrail(path, tiles)
  })

  it('水上的建筑从岸上接路：起点是水格，第一段跨上岸', () => {
    const lakeSpot = { col: 0, row: 0 }
    const tiles = lakeMap([lakeSpot])
    const path = roadTo(lakeSpot, { roads: [], sites: [{ col: 3, row: 0 }] }, tiles)

    expect(path[0]).toEqual(lakeSpot)
    expect(tiles.get(path[1]!)).toMatchObject({ terrain: 'flat' })
    expectTrail(path.slice(1), tiles)
  })

  it('围死就走不过去：交回空，不当成直线硬连', () => {
    const target = { col: 4, row: 0 }
    const roads = chain([target, { col: 5, row: 0 }])
    expect(roadTo({ col: 0, row: 0 }, { roads, sites: [] }, lakeMap(wall([])))).toEqual([])
  })
})

describe('路上走人', () => {
  it('沿路网走：只走已有路段，不抄空地的近道', () => {
    // 路绕了个弯：从 (0,0) 到 (2,1) 直着走只要两格，但路是 (0,0)-(1,0)-(2,0)-(2,1)
    const roads = chain([
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 2, row: 0 },
      { col: 2, row: 1 },
    ])
    expect(roadPath({ col: 0, row: 0 }, { col: 2, row: 1 }, roads)).toEqual([
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 2, row: 0 },
      { col: 2, row: 1 },
    ])
    expect(roadPath({ col: 2, row: 1 }, { col: 0, row: 0 }, roads)[0]).toEqual({ col: 2, row: 1 })
  })

  it('同格交回一格；路网不连通或不认识这两格就交回空', () => {
    const roads = chain([
      { col: 0, row: 0 },
      { col: 1, row: 0 },
    ])
    const far = chain([
      { col: 6, row: 6 },
      { col: 7, row: 6 },
    ])
    expect(roadPath({ col: 0, row: 0 }, { col: 0, row: 0 }, roads)).toEqual([{ col: 0, row: 0 }])
    expect(roadPath({ col: 0, row: 0 }, { col: 7, row: 6 }, [...roads, ...far])).toEqual([])
    expect(roadPath({ col: 0, row: 0 }, { col: 1, row: 1 }, roads)).toEqual([])
    expect(roadPath({ col: 0, row: 0 }, { col: 1, row: 0 }, [])).toEqual([])
  })
})

describe('路段', () => {
  it('路线上相邻的两格各是一段，按路线顺序追加', () => {
    const path = [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 1, row: 1 }]
    expect(withLinks([], path)).toEqual([
      { from: { col: 0, row: 0 }, to: { col: 1, row: 0 } },
      { from: { col: 1, row: 0 }, to: { col: 1, row: 1 } },
    ])
    expect(withLinks([], [{ col: 0, row: 0 }])).toEqual([])
  })

  it('只新增路线上的路段：旁边挨着的旧路不会多出一段', () => {
    const existing = chain([{ col: 0, row: 0 }, { col: 1, row: 0 }])
    // 新路线从 (0,1) 走到 (1,0)：起点挨着旧路那头，但它们之间不该连一段
    const grown = withLinks(existing, [{ col: 0, row: 1 }, { col: 1, row: 1 }, { col: 1, row: 0 }])

    expect(grown).toHaveLength(3)
    const chord = linkKey({ from: { col: 0, row: 1 }, to: { col: 0, row: 0 } })
    expect(grown.filter((link) => linkKey(link) === chord)).toHaveLength(0)
  })

  it('同一段不重复记：反着走也算同一段，没有新路段时交回同一份数组', () => {
    const roads = chain([{ col: 0, row: 0 }, { col: 1, row: 0 }])
    expect(withLinks(roads, [{ col: 1, row: 0 }, { col: 0, row: 0 }])).toBe(roads)
    expect(withLinks(roads, [])).toBe(roads)
  })

  it('路段两端的格子去重后交回', () => {
    const roads = chain([
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 1, row: 1 },
    ])
    expect(roadTilesOf(roads)).toEqual([
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 1, row: 1 },
    ])
  })
})
