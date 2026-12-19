import { describe, expect, it } from 'vitest'
import { localKey, tileKey } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { shapeMap } from '@src/game/core/hex/mapShape'
import { TERRAIN_PROFILES } from '@src/game/core/balance'
import { DEFAULT_MAP_SIZE } from '@src/game/core/hex/mapSize'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import { buildTileMap } from '@src/game/core/hex/tiles'
import { buildCovers } from '@src/game/core/hex/trees'

function mapOf(seed: number) {
  const shape = shapeMap(GRID_FRAME, seed)
  const terrain = buildTerrain(shape.frame, shape.inside, shape.seed, TERRAIN_PROFILES[DEFAULT_MAP_SIZE].standard)
  const covers = buildCovers(terrain, shape.seed)
  return { shape, terrain, covers, tiles: buildTileMap(shape.frame, terrain, covers) }
}

describe('格子数据表', () => {
  it('地块内读到地形与地面元素，地块外是 inside=false 的空地，帧外查不到', () => {
    const { shape, terrain, covers, tiles } = mapOf(7)

    for (const cell of shape.cells) {
      const info = tiles.get(cell)
      expect(info?.inside).toBe(true)
      expect(info?.terrain).toBe(terrain.terrainAt(cell.col, cell.row))

      const cover = covers.get(tileKey(cell))
      if (info?.terrain === 'rocky') expect(info.element).toBe('many-stones')
      else if (info?.terrain === 'gravel') expect(info.element).toBe('few-stones')
      else if (cover === 'dense') expect(info?.element).toBe('dense-forest')
      else if (cover === 'sparse') expect(info?.element).toBe('sparse-forest')
      else expect(info?.element).toBeUndefined()
    }

    let outside: { col: number; row: number } | null = null
    for (let row = 0; row < GRID_FRAME.rows && outside === null; row++) {
      for (let col = 0; col < GRID_FRAME.cols; col++) {
        if (!shape.inside.has(localKey(GRID_FRAME, col, row))) {
          outside = { col, row }
          break
        }
      }
    }
    expect(outside).not.toBeNull()
    expect(tiles.get(outside!)).toEqual({ inside: false, terrain: 'flat', parcel: 1 })

    for (const [col, row] of [
      [-1, 0],
      [0, -1],
      [GRID_FRAME.cols, 0],
      [0, GRID_FRAME.rows],
    ] as const) {
      expect(tiles.get({ col, row })).toBeUndefined()
    }
  })

  it('去掉地面元素换一张新表；帧内每个坐标都查得到', () => {
    const { shape, tiles } = mapOf(7)
    const forest = shape.cells.find((cell) => tiles.get(cell)?.element === 'dense-forest')!
    const before = tiles.get(forest)!
    const other = shape.cells.find(
      (cell) => tileKey(cell) !== tileKey(forest) && tiles.get(cell)?.element === undefined,
    )!

    const cleared = tiles.withoutElement(forest)
    expect(cleared).not.toBe(tiles)
    expect(cleared.get(forest)).toEqual({
      inside: before.inside,
      terrain: before.terrain,
      parcel: before.parcel,
    })
    expect(cleared.get(other)).toBe(tiles.get(other))
    // 原表还是原来那一格
    expect(tiles.get(forest)).toBe(before)
    // 本来就没元素的格不用换表
    expect(cleared.withoutElement(other)).toBe(cleared)

    // 帧内每个坐标都能查到一格，地块内数量与形状一致
    const { shape: fullShape, tiles: fullTiles } = mapOf(11)

    let inside = 0
    for (let row = 0; row < GRID_FRAME.rows; row++) {
      for (let col = 0; col < GRID_FRAME.cols; col++) {
        const info = fullTiles.get({ col, row })
        expect(info).toBeDefined()
        if (info!.inside) inside++
      }
    }
    expect(inside).toBe(fullShape.inside.size)
  })
})
