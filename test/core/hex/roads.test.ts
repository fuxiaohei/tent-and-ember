import { describe, expect, it } from 'vitest'
import { hexDistance, neighbors, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { shortestWalk } from '@src/game/core/hex/reach'
import {
  ROAD_SHORTCUT_MAX_LENGTH,
  ROAD_SHORTCUT_RATIO,
  STONE_ROAD_SPEED,
} from '@src/game/core/balance'
import {
  linkKey,
  routeTravelSeconds,
  roadPath,
  roadTilesOf,
  roadTo,
  shortcutOf,
  stoneRoadsOf,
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
    withElement: () => map,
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
  it('土路接点：第一座不铺，之后接最近且步数少的路 / 建筑，同距优先建筑', () => {
    // 附近没有路也没有建筑：第一座建筑交回空
    expect(roadTo({ col: 0, row: 0 }, { roads: [], sites: [] }, lakeMap([]))).toEqual([])

    // 一格路都没有时接最近的建筑；最近的一格就是邻居时只连这两格
    const origin = { col: 0, row: 0 }
    const camp = { col: 1, row: 0 }
    expect(roadTo(origin, { roads: [], sites: [camp] }, lakeMap([]))).toEqual([origin, camp])
    expect(roadTo(origin, { roads: [], sites: [origin] }, lakeMap([]))).toEqual([])

    // 更近的建筑就直接连过去，不绕着它走
    const hub = { col: 0, row: 0 }
    const hubRoads = chain([hub, { col: -1, row: 0 }])
    expect(roadTo({ col: 2, row: 0 }, { roads: hubRoads, sites: [hub] }, lakeMap([]))).toEqual([
      { col: 2, row: 0 },
      { col: 1, row: 0 },
      hub,
    ])
    // 路格之间选步数少的那个
    const roads = [
      ...chain([{ col: 5, row: 0 }, { col: 6, row: 0 }]),
      ...chain([{ col: 0, row: 4 }, { col: 0, row: 5 }]),
    ]
    const path = roadTo({ col: 0, row: 0 }, { roads, sites: [] }, lakeMap([]))

    expect(path[0]).toEqual({ col: 0, row: 0 })
    expect(path[path.length - 1]).toEqual({ col: 0, row: 4 })
    expect(path).toHaveLength(5)

    // 最近的建筑和最近的一格路一样近时，优先接建筑
    const tieCamp = { col: 2, row: 0 }
    // 营地与路格离原点都是两步
    const tieRoads = chain([{ col: 0, row: 2 }, { col: 0, row: 3 }])
    const tied = roadTo({ col: 0, row: 0 }, { roads: tieRoads, sites: [tieCamp] }, lakeMap([]))
    expect(tied[tied.length - 1]).toEqual(tieCamp)

    // 建筑更远时接路
    const far = { col: 5, row: 0 }
    const other = roadTo({ col: 0, row: 0 }, { roads: tieRoads, sites: [far] }, lakeMap([]))
    expect(other[other.length - 1]).toEqual({ col: 0, row: 2 })
  })

  it('土路绕行：水面挡路绕开、水上建筑从岸上接，围死交空不硬连', () => {
    {
      const tiles = lakeMap(wall([2]))
      const origin = { col: 0, row: 0 }
      const target = { col: 4, row: 0 }
      const path = roadTo(origin, { roads: chain([target, { col: 5, row: 0 }]), sites: [] }, tiles)

      expect(path[0]).toEqual(origin)
      expect(path[path.length - 1]).toEqual(target)
      expect(path.length).toBeGreaterThan(hexDistance(origin, target) + 1)
      expectTrail(path, tiles)

      // 起点是水格，第一段跨上岸
      const lakeSpot = { col: 0, row: 0 }
      const shore = lakeMap([lakeSpot])
      const fromWater = roadTo(lakeSpot, { roads: [], sites: [{ col: 3, row: 0 }] }, shore)
      expect(fromWater[0]).toEqual(lakeSpot)
      expect(shore.get(fromWater[1]!)).toMatchObject({ terrain: 'flat' })
      expectTrail(fromWater.slice(1), shore)
    }
    {
      const target = { col: 4, row: 0 }
      const roads = chain([target, { col: 5, row: 0 }])
      expect(roadTo({ col: 0, row: 0 }, { roads, sites: [] }, lakeMap(wall([])))).toEqual([])
    }
  })

})

describe('路上走人', () => {
  it('沿路网走不抄近道；同格交回一格，不连通或不认识就交回空', () => {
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

    // 同格交回一格；不连通 / 不认识这两格交回空
    const splitRoads = chain([
      { col: 0, row: 0 },
      { col: 1, row: 0 },
    ])
    const far = chain([
      { col: 6, row: 6 },
      { col: 7, row: 6 },
    ])
    expect(roadPath({ col: 0, row: 0 }, { col: 0, row: 0 }, splitRoads)).toEqual([
      { col: 0, row: 0 },
    ])
    expect(roadPath({ col: 0, row: 0 }, { col: 7, row: 6 }, [...splitRoads, ...far])).toEqual([])
    expect(roadPath({ col: 0, row: 0 }, { col: 1, row: 1 }, splitRoads)).toEqual([])
    expect(roadPath({ col: 0, row: 0 }, { col: 1, row: 0 }, [])).toEqual([])
  })
})

describe('近道', () => {
  /** 空地上两点之间的直走线：用它绕出来的路一定每段相邻 */
  const walk = (from: TileCoord, to: TileCoord, tiles: TileMap): readonly TileCoord[] =>
    shortestWalk(from, [to], tiles)
  /** 绕一个路点走：路网比直走多绕一段 */
  const via = (from: TileCoord, waypoint: TileCoord, to: TileCoord, tiles: TileMap) => [
    ...walk(from, waypoint, tiles),
    ...walk(waypoint, to, tiles).slice(1),
  ]
  /** 同一行的直走线：不借生产函数当期望值 */
  const straight = (from: TileCoord, to: TileCoord): readonly TileCoord[] =>
    Array.from({ length: to.col - from.col + 1 }, (_, offset) => ({
      col: from.col + offset,
      row: from.row,
    }))

  it('近道补线：绕行过半才补并缩短路网，超上限不放宽，不通 / 同格 / 相邻交空', () => {
    {
      const tiles = lakeMap([])
      const from = { col: 0, row: 0 }
      const to = { col: 8, row: 0 }
      const detour = chain(via(from, { col: 4, row: 8 }, to, tiles))
      const before = roadPath(from, to, detour)!
      const direct = straight(from, to)
      expect(before.length).toBeGreaterThan(direct.length)

      const shortcut = shortcutOf(from, to, detour, tiles, ROAD_SHORTCUT_MAX_LENGTH)
      expect(shortcut).toEqual(direct)
      const merged = withLinks(detour, shortcut)
      expect(roadPath(from, to, merged)!.length).toBeLessThanOrEqual(direct.length)

      // 路网就是直走本身；只绕一格也不够门槛
      expect(
        shortcutOf(from, to, chain(straight(from, to)), tiles, ROAD_SHORTCUT_MAX_LENGTH),
      ).toEqual([])
      const nearly = chain(via(from, { col: 0, row: 1 }, to, tiles))
      expect(shortcutOf(from, to, nearly, tiles, ROAD_SHORTCUT_MAX_LENGTH)).toEqual([])
    }
    {
      const tiles = lakeMap([])
      const from = { col: 0, row: 0 }
      const to = { col: 13, row: 0 }
      const direct = straight(from, to)
      const detour = chain(via(from, { col: 6, row: 12 }, to, tiles))
      // 前提：直走线超过通用上限，绕行又够得上绕行门槛
      expect(direct.length - 1).toBeGreaterThan(ROAD_SHORTCUT_MAX_LENGTH)
      expect(detour.length).toBeGreaterThanOrEqual(direct.length * ROAD_SHORTCUT_RATIO)

      // 刚好放到直走线那么长的上限：补；通用上限（10 段）：不补
      expect(shortcutOf(from, to, detour, tiles, direct.length - 1)).toEqual(direct)
      expect(shortcutOf(from, to, detour, tiles, ROAD_SHORTCUT_MAX_LENGTH)).toEqual([])

      {
        const nearTo = { col: 8, row: 0 }
        const around = (): TileCoord[] => [
          { col: 0, row: 0 },
          { col: 0, row: 1 },
          { col: 0, row: -1 },
          ...neighbors(0, 0),
        ]
        // 起点被水围死：直走线不存在
        const trapped = lakeMap(around())
        expect(
          shortcutOf(
            from,
            nearTo,
            chain(via(from, { col: 4, row: 8 }, nearTo, trapped)),
            trapped,
            ROAD_SHORTCUT_MAX_LENGTH,
          ),
        ).toEqual([])

        // 路网里没有这两格：没有可比的绕行
        const broken = lakeMap([])
        expect(
          shortcutOf(
            from,
            nearTo,
            chain([{ col: 20, row: 20 }, { col: 21, row: 20 }]),
            broken,
            ROAD_SHORTCUT_MAX_LENGTH,
          ),
        ).toEqual([])

        // 同格 / 相邻：不用踩
        const roads = chain(via(from, { col: 4, row: 8 }, nearTo, broken))
        expect(shortcutOf(from, from, roads, broken, ROAD_SHORTCUT_MAX_LENGTH)).toEqual([])
        expect(shortcutOf(from, { col: 1, row: 0 }, roads, broken, ROAD_SHORTCUT_MAX_LENGTH)).toEqual(
          [],
        )
      }
    }
  })

})

describe('路段', () => {
  it('路段按路线顺序追加：不重复、不连旁支，端点去重', () => {
    const path = [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 1, row: 1 }]
    expect(withLinks([], path)).toEqual([
      { from: { col: 0, row: 0 }, to: { col: 1, row: 0 } },
      { from: { col: 1, row: 0 }, to: { col: 1, row: 1 } },
    ])
    expect(withLinks([], [{ col: 0, row: 0 }])).toEqual([])

    // 只新增路线上的路段：旁边挨着的旧路不会多出一段
    const existing = chain([{ col: 0, row: 0 }, { col: 1, row: 0 }])
    const grown = withLinks(existing, [{ col: 0, row: 1 }, { col: 1, row: 1 }, { col: 1, row: 0 }])
    expect(grown).toHaveLength(3)
    const chord = linkKey({ from: { col: 0, row: 1 }, to: { col: 0, row: 0 } })
    expect(grown.filter((link) => linkKey(link) === chord)).toHaveLength(0)

    // 同一段不重复记：反着走也算同一段，没有新路段时交回同一份数组
    const roads = chain([{ col: 0, row: 0 }, { col: 1, row: 0 }])
    expect(withLinks(roads, [{ col: 1, row: 0 }, { col: 0, row: 0 }])).toBe(roads)
    expect(withLinks(roads, [])).toBe(roads)

    // 路段两端的格子去重后交回
    const linkRoads = chain([
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 1, row: 1 },
    ])
    expect(roadTilesOf(linkRoads)).toEqual([
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 1, row: 1 },
    ])
  })
})

describe('石板路计时', () => {
  it('只在石板路科技下对路面边提速；混合路径逐边累计，空地兜底保持原速', () => {
    const from = { col: 0, row: 0 }
    const mid = { col: 1, row: 0 }
    const to = { col: 2, row: 0 }
    const route = [from, mid, to]
    const roads: RoadLink[] = [{ from, to: mid }]
    const per = 600
    expect({
      dirt: routeTravelSeconds(route, from, to, roads, per, false),
      stone: routeTravelSeconds(route, from, to, roads, per, true),
      fallback: routeTravelSeconds([], from, { col: 4, row: 0 }, roads, per, true),
      same: routeTravelSeconds([from], from, from, roads, per, true),
      tech: [stoneRoadsOf(undefined), stoneRoadsOf(['bricks']), stoneRoadsOf(['stone-roads'])],
    }).toEqual({
      dirt: per * 2,
      stone: per / STONE_ROAD_SPEED + per,
      fallback: per * 4,
      same: 0,
      tech: [false, false, true],
    })
  })
})
