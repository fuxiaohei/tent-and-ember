import { describe, expect, it } from 'vitest'
import { GLOBAL_FRAME, buildParcelLand } from '@src/game/core/hex/parcels'
import { buildSheepPen, sheepPensOf } from '@src/game/core/hex/sheepPen'
import { inFrame, neighbors, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { isForestElement, type TileInfo, type TileMap } from '@src/game/core/hex/tiles'

const SEED = 20261113
/** 羊圈摆的那两块地：2×2 里的第三、第四块 */
const PEN_PARCELS = [3, 4] as const
const ALL_OWNED = [0, 1, 2, 3] as const

function landOf(
  terrain: 'standard' | 'forest' | 'lake' | 'stone',
  owned: readonly number[] = ALL_OWNED,
) {
  return buildParcelLand({
    seed: SEED,
    direction: 'cw',
    owned,
    terrain,
    patch: true,
    clearPath: true,
  })
}

/** 指定地块是一望无际的空草甸：没有树，不该立得到贴树林的羊圈 */
const openMeadow = (parcel: number): TileMap => {
  const map: TileMap = {
    get: (coord) =>
      inFrame(GLOBAL_FRAME, coord.col, coord.row)
        ? ({ inside: true, terrain: 'meadow', parcel } satisfies TileInfo)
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
  it('sheepPensOf：只摆已解锁的第三 / 四块，没买下的块不摆', () => {
    const { tiles } = landOf('standard')
    expect(sheepPensOf(SEED, tiles, ALL_OWNED).map((pen) => pen.parcel)).toEqual([3, 4])
    expect(sheepPensOf(SEED, tiles, [0, 1])).toEqual([])
    expect(sheepPensOf(SEED, tiles, [0, 1, 2]).map((pen) => pen.parcel)).toEqual([3])
    expect(sheepPensOf(SEED, tiles, [0, 3]).map((pen) => pen.parcel)).toEqual([4])
  })
  it('第三、第四块地各能立一个圈：4–6 格连通的草地，树墙边不立栏、其余边全立栏，6–10 只羊都在本块圈内', () => {
    for (const terrain of ['standard', 'forest', 'lake', 'stone'] as const) {
      const { tiles } = landOf(terrain)
      for (const parcel of PEN_PARCELS) {
        const pen = buildSheepPen(SEED, tiles, parcel)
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
            const tile = tiles.get(near)
            const tree =
              tile?.inside === true &&
              tile.parcel === parcel &&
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
          parcel: pen.parcel,
          cellsInRange: pen.cells.length >= 4 && pen.cells.length <= 6,
          connected: connected(pen.cells),
          allInParcel: pen.cells.every((cell) => tiles.get(cell)?.parcel === parcel),
          allPasture: pen.cells.every((cell) => {
            const tile = tiles.get(cell)
            return (
              tile?.inside === true &&
              tile.parcel === parcel &&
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
          sheep: pen.sheep.length >= 6 && pen.sheep.length <= 10,
          sheepInside: pen.sheep.every((sheep) => inPen.has(tileKey(sheep.cell))),
          centerInside: pen.cells.some((cell) => tileKey(cell) === tileKey(pen.center)),
        }).toEqual({
          parcel,
          cellsInRange: true,
          connected: true,
          allInParcel: true,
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

  it('第三、第四块各自解锁后才立圈；同一种子重复选址不变，解锁第四块不改第三块；没有树就不立圈', () => {
    const standard = landOf('standard')
    const third = buildSheepPen(SEED, standard.tiles, 3)!
    const fourth = buildSheepPen(SEED, standard.tiles, 4)!
    const thirdAgain = buildSheepPen(SEED, standard.tiles, 3)!
    const thirdBefore = buildSheepPen(SEED, landOf('standard', [0, 1, 2]).tiles, 3)!
    const cellsOf = (pen: { readonly cells: readonly TileCoord[] }): string =>
      pen.cells.map(tileKey).join('|')
    expect({
      thirdParcel: third.parcel,
      fourthParcel: fourth.parcel,
      repeatSame: cellsOf(third) === cellsOf(thirdAgain),
      thirdSheepSame:
        third.sheep.map((sheep) => sheep.seed).join('|') ===
        thirdAgain.sheep.map((sheep) => sheep.seed).join('|'),
      thirdUnchanged: cellsOf(thirdBefore) === cellsOf(third),
      thirdNotYet: buildSheepPen(SEED, landOf('standard', [0, 1]).tiles, 3),
      fourthNotYet: buildSheepPen(SEED, landOf('standard', [0, 1, 2]).tiles, 4),
      noForestThird: buildSheepPen(SEED, openMeadow(3), 3),
      noForestFourth: buildSheepPen(SEED, openMeadow(4), 4),
    }).toEqual({
      thirdParcel: 3,
      fourthParcel: 4,
      repeatSame: true,
      thirdSheepSame: true,
      thirdUnchanged: true,
      thirdNotYet: null,
      fourthNotYet: null,
      noForestThird: null,
      noForestFourth: null,
    })
  })
})
