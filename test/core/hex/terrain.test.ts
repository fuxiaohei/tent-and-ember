import { describe, expect, it } from 'vitest'
import { FLAT_SHARE_MAX, FLAT_SHARE_MIN, TERRAIN_PROFILES } from '@src/game/core/balance'
import { DEFAULT_MAP_SIZE } from '@src/game/core/hex/mapSize'
import {
  hexDistance,
  inFrame,
  largestComponent,
  localKey,
  neighbors,
  type TileCoord,
} from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { shapeMap } from '@src/game/core/hex/mapShape'
import {
  isWaterTerrain,
  TERRAIN_ORDER,
  type Terrain,
  type TerrainMap,
} from '@src/game/core/hex/terrain'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'

/** 默认地图：先按 seed 生成地块，再交给地形分布 */
function terrainOf(seed: number) {
  const shape = shapeMap(GRID_FRAME, seed)
  return { shape, map: buildTerrain(shape.frame, shape.inside, shape.seed, TERRAIN_PROFILES[DEFAULT_MAP_SIZE].standard) }
}

/** 按六边形相邻把格子分成连通块：石片、湖片都按它数「片」 */
function connectedPieces<T extends TileCoord>(tiles: readonly T[]): T[][] {
  const left = new Map(tiles.map((tile) => [`${tile.col},${tile.row}`, tile]))
  const pieces: T[][] = []
  while (left.size > 0) {
    const start = left.values().next().value!
    left.delete(`${start.col},${start.row}`)
    const group = [start]
    const queue = [start]
    while (queue.length > 0) {
      const tile = queue.pop()!
      for (const n of neighbors(tile.col, tile.row)) {
        const key = `${n.col},${n.row}`
        const next = left.get(key)
        if (next === undefined) continue
        left.delete(key)
        group.push(next)
        queue.push(next)
      }
    }
    pieces.push(group)
  }
  return pieces
}

function countOf(map: TerrainMap): Map<Terrain, number> {
  const counts = new Map<Terrain, number>()
  for (const tile of map.tiles) counts.set(tile.terrain, (counts.get(tile.terrain) ?? 0) + 1)
  return counts
}

/** 湖内离岸的环号：岸边 0，往里逐圈 +1（只沿水格走） */
function lakeRings(map: TerrainMap): Map<string, number> {
  const water = new Set(
    map.tiles
      .filter((tile) => isWaterTerrain(tile.terrain))
      .map((tile) => `${tile.col},${tile.row}`),
  )
  const rings = new Map<string, number>()
  const queue: string[] = []
  for (const key of water) {
    const [col, row] = key.split(',').map(Number) as [number, number]
    if (neighbors(col, row).some((n) => !water.has(`${n.col},${n.row}`))) {
      rings.set(key, 0)
      queue.push(key)
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const key = queue[head]!
    const [col, row] = key.split(',').map(Number) as [number, number]
    for (const n of neighbors(col, row)) {
      const next = `${n.col},${n.row}`
      if (!water.has(next) || rings.has(next)) continue
      rings.set(next, rings.get(key)! + 1)
      queue.push(next)
    }
  }
  return rings
}

describe('地表地形分布', () => {
  it('地表地形：同 seed 结果全等且与输入顺序无关，绿阶 / 石头 / 空地分布落在约束内', () => {
    const shape = shapeMap(GRID_FRAME, 7)
    const first = buildTerrain(GRID_FRAME, shape.inside, 7, TERRAIN_PROFILES[DEFAULT_MAP_SIZE].standard)
    const second = buildTerrain(GRID_FRAME, shape.inside, 7, TERRAIN_PROFILES[DEFAULT_MAP_SIZE].standard)
    expect(second.tiles).toEqual(first.tiles)

    const reversed = new Set([...shape.inside].reverse())
    expect(buildTerrain(GRID_FRAME, reversed, 7, TERRAIN_PROFILES[DEFAULT_MAP_SIZE].standard).tiles).toEqual(first.tiles)

    // 空地块没有地形；单格地块自己就是密林；地块外查不到
    const empty = buildTerrain(GRID_FRAME, new Set(), 1, TERRAIN_PROFILES[DEFAULT_MAP_SIZE].standard)
    expect(empty.tiles).toEqual([])
    expect(empty.terrainAt(0, 0)).toBeUndefined()

    const key = localKey(GRID_FRAME, 10, 12)
    const single = buildTerrain(GRID_FRAME, new Set([key]), 1, TERRAIN_PROFILES[DEFAULT_MAP_SIZE].standard)
    expect(single.tiles).toEqual([{ col: 10, row: 12, terrain: 'forest' }])
    expect(single.terrainAt(10, 12)).toBe('forest')

    // 帧内但不在块里 / 帧外都是「没有地形」
    expect(single.terrainAt(0, 0)).toBeUndefined()
    for (const [col, row] of [
      [GRID_FRAME.cols, 10],
      [-1, 10],
      [10, GRID_FRAME.rows],
      [10, -1],
    ] as const) {
      expect(single.terrainAt(col, row)).toBeUndefined()
    }
    for (let seed = 1; seed <= 12; seed++) {
      const { shape, map } = terrainOf(seed)
      const counts = countOf(map)

      const missing = TERRAIN_ORDER.filter(
        (terrain) => !isWaterTerrain(terrain) && (counts.get(terrain) ?? 0) === 0,
      )
      expect(missing).toEqual([])

      const share = (terrain: Terrain): number => (counts.get(terrain) ?? 0) / shape.inside.size
      expect(share('flat')).toBeGreaterThanOrEqual(FLAT_SHARE_MIN)
      expect(share('flat')).toBeLessThanOrEqual(FLAT_SHARE_MAX)
      expect(share('forest')).toBeGreaterThan(0.03)
      expect(share('forest')).toBeLessThan(0.2)
      expect(share('grass')).toBeGreaterThan(0.1)
    }

    // 绿阶相邻差不超过 2，深绿不会直接贴白色
    const { map } = terrainOf(13)
    const rank = new Map<Terrain, number>(
      TERRAIN_ORDER.slice(0, 4).map((terrain, index) => [terrain, index]),
    )
    const jumps: string[] = []
    for (const tile of map.tiles) {
      const from = rank.get(tile.terrain)
      if (from === undefined) continue
      for (const n of neighbors(tile.col, tile.row)) {
        if (!inFrame(GRID_FRAME, n.col, n.row)) continue
        const to = map.terrainAt(n.col, n.row)
        const toRank = to === undefined ? undefined : rank.get(to)
        if (toRank === undefined) continue
        // 小径跨一档是设计；深绿直接贴白底（跨 3 档）一定是算错
        if (Math.abs(from - toRank) > 2) jumps.push(`${tile.col},${tile.row} ${tile.terrain} → ${to}`)
      }
    }
    expect(jumps).toEqual([])
  })

  it('光晕贴着绿地，最远铺到林地外 4 格，且都在地块内', () => {
    const { shape, map } = terrainOf(9)
    const green = map.tiles.filter(
      (tile) => tile.terrain === 'forest' || tile.terrain === 'grass',
    )
    expect(green.length).toBeGreaterThan(0)

    const wrong: string[] = []
    for (const tile of map.tiles) {
      if (tile.terrain !== 'meadow') continue
      if (!shape.inside.has(localKey(GRID_FRAME, tile.col, tile.row))) {
        wrong.push(`(${tile.col},${tile.row}) 不在块内`)
        continue
      }
      const nearest = Math.min(...green.map((tree) => hexDistance(tree, tile)))
      if (nearest > 4) wrong.push(`(${tile.col},${tile.row}) 距林地 ${nearest}`)
      // 光晕是成片的：每格浅绿都要挨着一格非白底的地形
      const touching = neighbors(tile.col, tile.row).some(
        (n) => map.terrainAt(n.col, n.row) !== 'flat',
      )
      if (!touching) wrong.push(`(${tile.col},${tile.row}) 孤零零一格浅绿`)
    }
    expect(wrong).toEqual([])
  })

  it('石滩固定 3 片：每片段数落在尺寸档区间、只有片心一格岩床', () => {
    const profile = TERRAIN_PROFILES[DEFAULT_MAP_SIZE].standard
    for (let seed = 1; seed <= 12; seed++) {
      const { map } = terrainOf(seed)
      const stone = map.tiles.filter(
        (tile) => tile.terrain === 'rocky' || tile.terrain === 'gravel',
      )
      const patches = connectedPieces(stone)

      expect(patches.length).toBe(3)
      expect(stone.length).toBeGreaterThanOrEqual(profile.stoneTiles[0])
      expect(stone.length).toBeLessThanOrEqual(profile.stoneTiles[1])

      for (const patch of patches) {
        expect(patch.length).toBeGreaterThanOrEqual(Math.floor(profile.stoneTiles[0] / 3))
        expect(patch.length).toBeLessThanOrEqual(Math.ceil(profile.stoneTiles[1] / 3))
        expect(patch.filter((tile) => tile.terrain === 'rocky').length).toBe(1)
        expect(patch.some((tile) => tile.terrain === 'gravel')).toBe(true)
      }
    }
  })
})

describe('尺寸档地形配方（small 默认）', () => {
  it('四档地形的湖 / 石总格数落在各自 profile 区间，不因缩小而翻出占比上限', () => {
    const profiles = TERRAIN_PROFILES[DEFAULT_MAP_SIZE]
    for (const seed of [1, 7, 42, 777, 20261113]) {
      const shape = shapeMap(GRID_FRAME, seed)
      for (const kind of ['standard', 'forest', 'lake', 'stone'] as const) {
        const profile = profiles[kind]
        const map = buildTerrain(GRID_FRAME, shape.inside, seed, profile)
        const counts = countOf(map)
        const water = (counts.get('lake') ?? 0) + (counts.get('deeplake') ?? 0)
        const stone = (counts.get('rocky') ?? 0) + (counts.get('gravel') ?? 0)
        expect({
          seed,
          kind,
          lakeInRange: water >= profile.lakeTiles[0] && water <= profile.lakeTiles[1],
          stoneInRange: stone >= profile.stoneTiles[0] && stone <= profile.stoneTiles[1],
          flatShareOk:
            (counts.get('flat') ?? 0) / shape.inside.size >= FLAT_SHARE_MIN &&
            (counts.get('flat') ?? 0) / shape.inside.size <= FLAT_SHARE_MAX,
        }).toEqual({ seed, kind, lakeInRange: true, stoneInRange: true, flatShareOk: true })
      }
    }
  })
})

describe('内湖', () => {
  it('地块内 2~3 片湖、总量落在 balance 区间、离边缘 ≥2、挖完仍连通；湖深按离岸环数', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { shape, map } = terrainOf(seed)
      const water = map.tiles.filter((tile) => isWaterTerrain(tile.terrain))
      const pieces = connectedPieces(water)

      expect(pieces.length).toBeGreaterThanOrEqual(2)
      expect(pieces.length).toBeLessThanOrEqual(3)
      expect(water.length).toBeGreaterThanOrEqual(TERRAIN_PROFILES[DEFAULT_MAP_SIZE].standard.lakeTiles[0])
      expect(water.length).toBeLessThanOrEqual(TERRAIN_PROFILES[DEFAULT_MAP_SIZE].standard.lakeTiles[1])
      for (const piece of pieces) {
        expect(piece.length).toBeGreaterThanOrEqual(TERRAIN_PROFILES[DEFAULT_MAP_SIZE].standard.lakePatchMin)
      }

      // 离地块边缘 ≥2：水格的邻居全都是块内陆地
      const nearEdge = water.filter((tile) =>
        neighbors(tile.col, tile.row).some(
          (n) =>
            !inFrame(GRID_FRAME, n.col, n.row) ||
            !shape.inside.has(localKey(GRID_FRAME, n.col, n.row)),
        ),
      )
      expect(nearEdge).toEqual([])

      const remaining = new Set(shape.inside)
      for (const tile of water) remaining.delete(localKey(GRID_FRAME, tile.col, tile.row))
      expect(largestComponent(remaining, GRID_FRAME).size).toBe(remaining.size)
    }

    // 湖深：岸边全浅、环 3 以上全深，中间两环斑驳
    const rings = new Map<number, { total: number; deep: number }>()
    for (let seed = 1; seed <= 12; seed++) {
      const { map: depthMap } = terrainOf(seed)
      const depth = lakeRings(depthMap)
      for (const tile of depthMap.tiles) {
        if (!isWaterTerrain(tile.terrain)) continue
        const ring = depth.get(`${tile.col},${tile.row}`)!
        const entry = rings.get(ring) ?? { total: 0, deep: 0 }
        entry.total++
        if (tile.terrain === 'deeplake') entry.deep++
        rings.set(ring, entry)
      }
    }

    expect(rings.get(0)!.deep).toBe(0)
    const ring1 = rings.get(1)!
    expect(ring1.deep / ring1.total).toBeGreaterThan(0.35)
    expect(ring1.deep / ring1.total).toBeLessThan(0.65)
    const ring2 = rings.get(2)
    if (ring2 !== undefined) expect(ring2.deep / ring2.total).toBeGreaterThanOrEqual(0.6)
    for (const [ring, entry] of rings) {
      if (ring >= 3) expect(entry.deep).toBe(entry.total)
    }
  })
})
