import { describe, expect, it } from 'vitest'
import { tileKey } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { shapeMap } from '@src/game/core/hex/mapShape'
import { buildMapProps } from '@src/game/core/hex/props'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import { buildCovers } from '@src/game/core/hex/trees'

function propsOf(seed: number) {
  const shape = shapeMap(GRID_FRAME, seed)
  const terrain = buildTerrain(shape.frame, shape.inside, shape.seed)
  const covers = buildCovers(terrain, shape.seed)
  return { terrain, covers, props: buildMapProps(terrain, shape.seed, covers) }
}

describe('地图上的树与石头', () => {
  it('树只长在有覆盖的格子上，石头只落在岩床 / 砾石边，结果确定', () => {
    const { terrain, covers, props } = propsOf(7)

    expect(props).toEqual(buildMapProps(terrain, 7, covers))

    const treeCells = new Set(props.trees.map(tileKey))
    for (const tree of props.trees) {
      expect(covers.get(tileKey(tree))).toBe(tree.cover)
    }
    // 每个有覆盖的格子都要摆出树，不能漏格
    for (const key of covers.keys()) expect(treeCells.has(key)).toBe(true)

    const rockCells = new Set(props.rocks.map(tileKey))
    for (const rock of props.rocks) {
      const kind = terrain.terrainAt(rock.col, rock.row)
      expect(kind === 'rocky' || kind === 'gravel').toBe(true)
    }
    // 岩床 / 砾石边每格都有石头，别的地形一块也没有
    for (const tile of terrain.tiles) {
      const hasRock = rockCells.has(tileKey(tile))
      expect(hasRock).toBe(tile.terrain === 'rocky' || tile.terrain === 'gravel')
    }

    expect(props.trees.length).toBeGreaterThan(0)
    expect(props.rocks.length).toBeGreaterThan(0)
  })
})
