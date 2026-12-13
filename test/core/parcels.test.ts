import { describe, expect, it } from 'vitest'
import { TERRAIN_PROFILES } from '@src/game/core/balance'
import {
  GLOBAL_FRAME,
  buildParcelLand,
  expansionOf,
  expansionOrder,
  parcelGeometry,
  unlockCells,
  unlockReveal,
} from '@src/game/core/hex/parcels'
import { localKey, tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { shapeMap } from '@src/game/core/hex/mapShape'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import { buildTileMap } from '@src/game/core/hex/tiles'
import { buildCovers } from '@src/game/core/hex/trees'

const keyOf = (coord: TileCoord): number => localKey(GLOBAL_FRAME, coord.col, coord.row)

describe('拓土几何', () => {
  it('方向由 seed 定：同 seed 永远同向，一批 seed 里顺逆都有', () => {
    const first = Array.from({ length: 20 }, (_, seed) => expansionOf(seed + 1))
    const second = Array.from({ length: 20 }, (_, seed) => expansionOf(seed + 1))
    return expect({
      stable: first.every((direction, index) => direction === second[index]),
      both: new Set(first).size,
    }).toEqual({ stable: true, both: 2 })
  })

  it('补丁只填空地：不碰任何 base，且把两块地接上；解锁格 = base + 自己的补丁', () => {
    const geometry = parcelGeometry(3, 'cw')
    const bases = new Set<number>()
    for (const base of geometry.bases) for (const key of base) bases.add(key)
    const patch = geometry.patchSteps[0]!
    const focus = unlockCells(geometry, 1)
    const second = geometry.bases[expansionOrder('cw')[1]!]!
    return expect({
      patchHitsBase: [...patch].filter((key) => bases.has(key)).length,
      patchSize: patch.size,
      focusCoversSecond: [...second].every((key) => focus.has(key)),
      focusHasPatch: [...patch].every((key) => focus.has(key)),
      focusSize: focus.size,
    }).toEqual({
      patchHitsBase: 0,
      patchSize: patch.size,
      focusCoversSecond: true,
      focusHasPatch: true,
      focusSize: second.size + patch.size,
    })
  })

  it('显形序从接缝长出去：新格全在 (0,1] 序里，旧图的格恒 -1', () => {
    const geometry = parcelGeometry(3, 'cw')
    const reveal = unlockReveal(geometry, 1)
    const focus = unlockCells(geometry, 1)
    const covered = new Set(reveal.newCells.map(keyOf))
    const probe = (key: number): number => {
      const { x, z } = tileCenter(key % GLOBAL_FRAME.cols, Math.floor(key / GLOBAL_FRAME.cols))
      return reveal.revealOf(x, z)
    }
    const oldCell = geometry.bases[0]!.values().next().value!
    const orders = [...focus].map(probe)
    return expect({
      covers: [...focus].every((key) => covered.has(key)),
      oldOrder: probe(oldCell),
      freshIn: orders.every((order) => order > 0 && order <= 1),
      centerInFocus: focus.has(keyOf(reveal.center)),
    }).toEqual({ covers: true, oldOrder: -1, freshIn: true, centerInFocus: true })
  })
})

describe('拓土土地合成', () => {
  it('主岛与单块图逐格一致：地形 / 元素都一样（黄金值 / 旧档不变靠它）', () => {
    const expanded = buildParcelLand({ seed: 3, direction: 'cw', owned: [0], terrain: 'standard' })
    const grid = shapeMap(GRID_FRAME, 3)
    const terrain = buildTerrain(grid.frame, grid.inside, grid.seed, TERRAIN_PROFILES.standard)
    const covers = buildCovers(terrain, grid.seed)
    const single = buildTileMap(grid.frame, terrain, covers)
    const same = grid.cells.every((cell) => {
      const a = expanded.tiles.get(cell)
      const b = single.get(cell)
      return a?.terrain === b?.terrain && a?.element === b?.element
    })
    return expect({
      same,
      sameCells:
        expanded.grid.cells.length === grid.cells.length &&
        grid.cells.every((cell) => expanded.grid.cells.some((other) => other.col === cell.col && other.row === cell.row)),
    }).toEqual({ same: true, sameCells: true })
  })
})
