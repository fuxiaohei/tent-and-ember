import { describe, expect, it } from 'vitest'
import { TERRAIN_KINDS, type TerrainKind } from '@src/game/core/balance'
import { inFrame, localKey, neighbors, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { ringCells } from '@src/game/core/hex/expand'
import { buildGrandLand, type GrandLand } from '@src/game/core/hex/grandLand'
import { DEFAULT_MAP_SIZE, globalFrameOf } from '@src/game/core/hex/mapSize'
import { buildSheepPen } from '@src/game/core/hex/sheepPen'
import { isForestElement, type TileInfo, type TileMap } from '@src/game/core/hex/tiles'

const SEED = 20261113
const FRAME = globalFrameOf(DEFAULT_MAP_SIZE)
/** 羊圈摆的那两个扩大环 */
const PEN_TIERS = [1, 2] as const

const landOf = (terrain: TerrainKind): GrandLand => buildGrandLand({ seed: SEED, terrain })

/** 指定扩大环（起始窗外圈起）里的格键 */
function regionOf(land: GrandLand, tier: number): Set<number> {
  const region = new Set<number>()
  for (const key of ringCells(tier)) if (land.grid.inside.has(key)) region.add(key)
  return region
}

/** 一望无际的空草甸：没有树，不该立得到贴树林的羊圈 */
const openMeadow = (): TileMap => {
  const map: TileMap = {
    get: (coord) =>
      inFrame(FRAME, coord.col, coord.row)
        ? ({ inside: true, terrain: 'meadow' } satisfies TileInfo)
        : undefined,
    withoutElement: () => map,
    withElement: () => map,
  }
  return map
}

/** 连通：从第一格沿圈内相邻格走，能走遍每一格 */
function connected(cells: readonly TileCoord[]): boolean {
  const keys = new Set(cells.map(tileKey))
  const seen = new Set([tileKey(cells[0]!)])
  const queue = [cells[0]!]
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head]!
    for (const near of neighbors(cell.col, cell.row)) {
      const key = tileKey(near)
      if (!keys.has(key) || seen.has(key)) continue
      seen.add(key)
      queue.push(near)
    }
  }
  return seen.size === cells.length
}

describe('羊圈选址', () => {
  it('两个扩大环各能立一个圈：4–6 格连通的草地，树墙边不立栏、其余边全立栏，5–8 只羊都在本环圈内', () => {
    for (const terrain of TERRAIN_KINDS) {
      const land = landOf(terrain)
      for (const tier of PEN_TIERS) {
        const region = regionOf(land, tier)
        const pen = buildSheepPen(SEED, land.tiles, region)
        expect(pen).not.toBeNull()
        if (pen === null) continue
        const inPen = new Set(pen.cells.map(tileKey))
        const boundary: { coord: TileCoord; tree: boolean; edge: number }[] = []
        let treeEdges = 0
        let fenceEdges = 0
        for (const cell of pen.cells) {
          for (let edge = 0; edge < 6; edge++) {
            const near = neighbors(cell.col, cell.row)[edge]!
            if (inPen.has(tileKey(near))) continue
            const tile = land.tiles.get(near)
            const tree =
              tile?.inside === true &&
              region.has(localKey(FRAME, near.col, near.row)) &&
              isForestElement(tile.element)
            boundary.push({ coord: cell, edge, tree })
            if (tree) treeEdges++
            else fenceEdges++
          }
        }
        const labeled = new Set(
          pen.treeEdges.map((side) => `${tileKey(side.coord)}:${side.edge}`),
        )
        const fenced = new Set(
          pen.fenceEdges.map((side) => `${tileKey(side.coord)}:${side.edge}`),
        )
        expect({
          tier,
          cellsInRange: pen.cells.length >= 4 && pen.cells.length <= 6,
          connected: connected(pen.cells),
          allInRegion: pen.cells.every((cell) =>
            region.has(localKey(FRAME, cell.col, cell.row)),
          ),
          allPasture: pen.cells.every((cell) => {
            const tile = land.tiles.get(cell)
            return (
              tile?.inside === true &&
              region.has(localKey(FRAME, cell.col, cell.row)) &&
              (tile.terrain === 'meadow' || tile.terrain === 'grass') &&
              tile.element === undefined
            )
          }),
          treeSide: treeEdges >= 2 && treeEdges === pen.treeEdges.length,
          fenceSide: fenceEdges >= 3 && fenceEdges === pen.fenceEdges.length,
          edgeSets:
            boundary.every(
              ({ coord, edge, tree }) =>
                labeled.has(`${tileKey(coord)}:${edge}`) === tree &&
                fenced.has(`${tileKey(coord)}:${edge}`) === !tree,
            ),
          sheep: pen.sheep.length >= 5 && pen.sheep.length <= 8,
          sheepInside: pen.sheep.every((sheep) => inPen.has(tileKey(sheep.cell))),
          centerInside: pen.cells.some((cell) => tileKey(cell) === tileKey(pen.center)),
        }).toEqual({
          tier,
          cellsInRange: true,
          connected: true,
          allInRegion: true,
          allPasture: true,
          treeSide: true,
          fenceSide: true,
          edgeSets: true,
          sheep: true,
          sheepInside: true,
          centerInside: true,
        })
      }
    }
  })

  it('同一种子重复选址不变；空区域不立圈；没有树就不立圈，放宽条件才立得起来', () => {
    const land = landOf('standard')
    const region = regionOf(land, 1)
    const first = buildSheepPen(SEED, land.tiles, region)!
    const again = buildSheepPen(SEED, land.tiles, region)!
    const cellsOf = (pen: { readonly cells: readonly TileCoord[] }): string =>
      pen.cells.map(tileKey).join('|')
    expect({
      repeatSame: cellsOf(first) === cellsOf(again),
      sheepSame:
        first.sheep.map((sheep) => sheep.seed).join('|') ===
        again.sheep.map((sheep) => sheep.seed).join('|'),
      emptyRegion: buildSheepPen(SEED, land.tiles, new Set()),
      noForest: buildSheepPen(SEED, openMeadow(), region),
      relaxed: buildSheepPen(SEED, openMeadow(), region, undefined, true) !== null,
    }).toEqual({
      repeatSame: true,
      sheepSame: true,
      emptyRegion: null,
      noForest: null,
      relaxed: true,
    })
  })

  it('taken 的格不进圈：同区再立的圈与上一圈不重叠，全被占掉就立不出圈', () => {
    const land = landOf('standard')
    const region = regionOf(land, 2)
    const first = buildSheepPen(SEED, land.tiles, region, FRAME)!
    const taken = new Set(first.cells.map((cell) => localKey(FRAME, cell.col, cell.row)))
    const second = buildSheepPen(SEED + 1, land.tiles, region, FRAME, false, taken)
    expect({
      second: second !== null,
      disjoint: second !== null && second.cells.every((cell) => !taken.has(localKey(FRAME, cell.col, cell.row))),
      exhausted: buildSheepPen(SEED, land.tiles, region, FRAME, false, new Set(region)),
    }).toEqual({ second: true, disjoint: true, exhausted: null })
  })
})
