import { describe, expect, it } from 'vitest'
import { TERRAIN_PROFILES } from '@src/game/core/balance'
import { DEFAULT_MAP_SIZE } from '@src/game/core/hex/mapSize'
import {
  GLOBAL_FRAME,
  buildParcelLand,
  expansionOf,
  expansionOrder,
  parcelGeometry,
  unlockCells,
  unlockReveal,
} from '@src/game/core/hex/parcels'
import { decodeLocalKey, localKey, neighbors, tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import { scopedTiles } from '@src/game/core/hex/tiles'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { MAP_SIZE_IDS } from '@src/game/core/hex/mapSize'
import { shapeMap } from '@src/game/core/hex/mapShape'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import { buildTileMap } from '@src/game/core/hex/tiles'
import { buildCovers } from '@src/game/core/hex/trees'

const keyOf = (coord: TileCoord): number => localKey(GLOBAL_FRAME, coord.col, coord.row)

describe('拓土几何', () => {
  it('方向由 seed 定；补丁只填空地、把两块地接上，解锁格 = base + 自己的补丁', () => {
    {
      const first = Array.from({ length: 20 }, (_, seed) => expansionOf(seed + 1))
      const second = Array.from({ length: 20 }, (_, seed) => expansionOf(seed + 1))
      expect({
        stable: first.every((direction, index) => direction === second[index]),
        allCw: first.every((direction) => direction === 'cw'),
      }).toEqual({ stable: true, allCw: true })
    }

    const geometry = parcelGeometry(3, 'cw')
    const bases = new Set<number>()
    for (const base of geometry.bases) for (const key of base) bases.add(key)
    const patch = geometry.patchSteps[0]!
    const focus = unlockCells(geometry, 1)
    const second = geometry.bases[expansionOrder('cw')[1]!]!
    return expect({
      patchHitsBase: [...patch].filter((key) => bases.has(key)).length,
      patchSize: patch.size > 0,
      focusCoversSecond: [...second].every((key) => focus.has(key)),
      focusHasPatch: [...patch].every((key) => focus.has(key)),
      focusSize: focus.size,
    }).toEqual({
      patchHitsBase: 0,
      patchSize: true,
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
      const { col, row } = decodeLocalKey(GLOBAL_FRAME, key)
      const { x, z } = tileCenter(col, row)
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
  it('地块序号按解锁次序：主岛 1、第二块 2（补丁跟新块），砍 / 种不丢号，锁格也照实记', () => {
    const geometry = parcelGeometry(3, 'cw')
    const land = buildParcelLand({ seed: 3, direction: 'cw', owned: [0, 1], terrain: 'standard' })
    const coord = (key: number): TileCoord => decodeLocalKey(GLOBAL_FRAME, key)
    const numberAt = (key: number): number | undefined => land.tiles.get(coord(key))?.parcel
    const mainCell = geometry.bases[0]!.values().next().value!
    const secondCell = geometry.bases[1]!.values().next().value!
    // 补丁里挑一格伸进主岛矩形的：也得记 2（不能按矩形判）
    const patchCell = [...geometry.patchSteps[0]!].find((key) => {
      const { col, row } = coord(key)
      return col < 32 && row < 40
    })!
    const chopCell = [...geometry.bases[0]!].find(
      (key) => land.tiles.get(coord(key))?.element !== undefined,
    )!
    const bareCell = [...geometry.bases[0]!].find(
      (key) => land.tiles.get(coord(key))?.element === undefined,
    )!
    // 只放行主岛的壳：锁着的第二块格子照实记它的号
    const shell = scopedTiles(GLOBAL_FRAME, new Set(geometry.bases[0]!), land.tiles)
    return expect({
      main: numberAt(mainCell),
      second: numberAt(secondCell),
      patch: numberAt(patchCell),
      afterChop: land.tiles.withoutElement(coord(chopCell)).get(coord(chopCell))?.parcel,
      afterPlant: land.tiles
        .withElement(coord(bareCell), 'sparse-forest')
        .get(coord(bareCell))?.parcel,
      lockedShown: shell.get(coord(secondCell))?.parcel,
    }).toEqual({
      main: 1,
      second: 2,
      patch: 2,
      afterChop: 1,
      afterPlant: 1,
      lockedShown: 2,
    })
  })

  it('后三块 base 按补丁量预缩：两档尺寸下解锁地块总面积都与主岛差在 ±5% 内', () => {
    const seeds = [3, 42, 777, 999, 2026, 314159, 123456, 221745, 356368, 20261113]
    const bad: string[] = []
    const disconnected: string[] = []
    for (const size of MAP_SIZE_IDS) {
      for (const seed of seeds) {
        const geometry = parcelGeometry(seed, expansionOf(seed), size)
        const areas = geometry.order.map((_, step) => unlockCells(geometry, step).size)
        for (let step = 1; step < geometry.order.length; step++) {
          if (20 * areas[step]! >= 21 * areas[0]! || 20 * areas[step]! <= 19 * areas[0]!) {
            bad.push(`${size}:${seed}:${step}:${areas[step]}/${areas[0]}`)
          }
        }
        const all = new Set<number>()
        for (let step = 0; step < geometry.order.length; step++) {
          for (const key of unlockCells(geometry, step)) all.add(key)
        }
        const start = all.values().next().value!
        const seen = new Set<number>([start])
        const queue = [start]
        for (let head = 0; head < queue.length; head++) {
          const cell = decodeLocalKey(geometry.frame, queue[head]!)
          for (const near of neighbors(cell.col, cell.row)) {
            const key = localKey(geometry.frame, near.col, near.row)
            if (!all.has(key) || seen.has(key)) continue
            seen.add(key)
            queue.push(key)
          }
        }
        if (seen.size !== all.size) disconnected.push(`${size}:${seed}`)
      }
    }
    return expect({ bad, disconnected }).toEqual({ bad: [], disconnected: [] })
  })

  it('主岛与单块图逐格一致：地形 / 元素都一样（黄金值 / 旧档不变靠它）', () => {
    const expanded = buildParcelLand({ seed: 3, direction: 'cw', owned: [0], terrain: 'standard' })
    const grid = shapeMap(GRID_FRAME, 3)
    const terrain = buildTerrain(grid.frame, grid.inside, grid.seed, TERRAIN_PROFILES[DEFAULT_MAP_SIZE].standard)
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
