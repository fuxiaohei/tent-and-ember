import { describe, expect, it } from 'vitest'
import { DEFAULT_MAP_SEED } from '@src/game/core/balance'
import { mapFrameOf } from '@src/game/core/hex/mapSize'
import { localKey } from '@src/game/core/hex/coords'
import { buildStartLand } from '@src/game/core/hex/startLand'

describe('开局那块地', () => {
  it('形状、格子表与地形逐格对齐：地块内的格都查得到，地块外是空地', () => {
    const land = buildStartLand({ seed: DEFAULT_MAP_SEED })
    const frame = mapFrameOf('small')

    expect(land.grid.frame).toEqual(frame)
    expect(land.grid.cells.length).toBeGreaterThan(0)

    for (const cell of land.grid.cells) {
      const info = land.tiles.get(cell)
      expect(info?.inside).toBe(true)
      expect(info?.terrain).toBe(land.terrain.terrainAt(cell.col, cell.row))
    }
    // 树 / 石都在地块内的格上
    for (const tree of land.props.trees) {
      expect(land.tiles.get(tree)?.inside).toBe(true)
    }
    for (const rock of land.props.rocks) {
      expect(land.tiles.get(rock)?.inside).toBe(true)
    }
    // 帧内没进形状的格是 inside=false 的空地；形状的格数与地形一致
    let outside = 0
    for (let row = 0; row < frame.rows; row++) {
      for (let col = 0; col < frame.cols; col++) {
        const info = land.tiles.get({ col, row })
        const inside = land.grid.inside.has(localKey(frame, col, row))
        expect(info?.inside).toBe(inside)
        if (!inside) outside++
      }
    }
    expect(outside).toBeGreaterThan(0)
  })

  it('同一 seed 每次合成都是同一张图', () => {
    const first = buildStartLand({ seed: 7 })
    const again = buildStartLand({ seed: 7 })
    expect(again.grid.cells).toEqual(first.grid.cells)
    expect(again.props.trees).toEqual(first.props.trees)
    expect(again.props.rocks).toEqual(first.props.rocks)
  })
})
