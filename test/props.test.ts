import { describe, expect, it } from 'vitest'
import { STONE_PER_ROCK, WOOD_PER_TREE } from '@src/game/core/balance'
import { tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { shapeMap } from '@src/game/core/hex/mapShape'
import type { RockPlacement } from '@src/game/core/hex/rocks'
import {
  buildMapProps,
  tileResourcesOf,
  tileStoneOf,
  tileWoodOf,
  withoutRocks,
  withoutTrees,
  type MapProps,
} from '@src/game/core/hex/props'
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

  it('每棵树 / 每块石头的资源量落在 balance 的闭区间里', () => {
    const { props } = propsOf(7)
    expect(props.trees.every((tree) => tree.wood >= WOOD_PER_TREE[0] && tree.wood <= WOOD_PER_TREE[1])).toBe(true)
    expect(props.rocks.every((rock) => rock.stone >= STONE_PER_ROCK[0] && rock.stone <= STONE_PER_ROCK[1])).toBe(true)
  })

  it('格子资源合计 = 该格单体量之和，空格是 0', () => {
    const { terrain, props } = propsOf(7)
    const noFish = new Map()
    const wood = props.trees
      .filter((tree) => tree.col === 19 && tree.row === 1)
      .reduce((sum, tree) => sum + tree.wood, 0)
    expect(wood).toBeGreaterThan(0)
    expect(tileResourcesOf(props, noFish, { col: 19, row: 1 })).toEqual({
      wood,
      stone: 0,
      fish: { current: 0, cap: 0 },
    })

    const stone = props.rocks
      .filter((rock) => rock.col === 13 && rock.row === 6)
      .reduce((sum, rock) => sum + rock.stone, 0)
    expect(stone).toBeGreaterThan(0)
    expect(tileResourcesOf(props, noFish, { col: 13, row: 6 })).toEqual({
      wood: 0,
      stone,
      fish: { current: 0, cap: 0 },
    })

    const busy = new Set([...props.trees, ...props.rocks].map(tileKey))
    const emptyTiles = terrain.tiles.filter((tile) => !busy.has(tileKey(tile)))
    expect(emptyTiles.length).toBeGreaterThan(0)
    expect(tileResourcesOf(props, noFish, emptyTiles[0])).toEqual({
      wood: 0,
      stone: 0,
      fish: { current: 0, cap: 0 },
    })
  })

  it('资源量不动摆位：固定 seed 的树位 / 石位与加资源量前一致', () => {
    const { props } = propsOf(7)
    expect(
      props.trees.slice(0, 3).map((tree) => [tree.col, tree.row, tree.x, tree.z, tree.scale, tree.yaw, tree.variant]),
    ).toEqual([
      [19, 1, 33.677507852491516, 1.5144472879913484, 0.9714651585556567, 0.6494006730018065, 0],
      [19, 1, 33.49535880915696, 1.0231693381140938, 0.8663470197562129, 1.541327436668766, 0],
      [19, 1, 34.27897833710632, 1.4057556734718, 1.0566306185815484, 6.1454290630219335, 1],
    ])
    expect(
      props.rocks.slice(0, 2).map((rock) => [rock.col, rock.row, rock.x, rock.z, rock.scale, rock.yaw, rock.variant]),
    ).toEqual([
      [13, 6, 22.767784512667802, 9.05900673515661, 0.43174474832601845, 6.248034501750305, 1336452519],
      [13, 6, 22.267766555952615, 9.068677219378603, 0.4659522545011714, 1.0217228741045201, 1797501395],
    ])
  })

  it('砍掉一格：只去掉这一格的树、石头不动；没树时交回同一个对象', () => {
    const { props } = propsOf(7)
    const tree = props.trees[0]!
    const wood = tileWoodOf(props, tree)
    expect(wood).toBeGreaterThan(0)

    const count = props.trees.filter(
      (item) => item.col === tree.col && item.row === tree.row,
    ).length
    const next = withoutTrees(props, tree)
    expect(next).not.toBe(props)
    expect(next.trees).toHaveLength(props.trees.length - count)
    expect(next.trees.some((item) => item.col === tree.col && item.row === tree.row)).toBe(false)
    expect(next.rocks).toBe(props.rocks)
    expect(tileWoodOf(next, tree)).toBe(0)
    // 别的格的木头一点没少
    const other = props.trees.find((item) => item.col !== tree.col || item.row !== tree.row)!
    expect(tileWoodOf(next, other)).toBe(tileWoodOf(props, other))

    expect(withoutTrees(props, { col: -1, row: -1 })).toBe(props)
  })
})

describe('石头', () => {
  it('一格石头量按块相加；去掉一格石头不动别的格与树', () => {
    const rock = (coord: TileCoord, stone: number) =>
      ({ ...coord, x: 0, z: 0, stone }) as unknown as RockPlacement
    const props: MapProps = {
      trees: [{ col: 1, row: 0, x: 0, z: 0, wood: 60 }] as unknown as MapProps['trees'],
      rocks: [rock({ col: 0, row: 0 }, 200), rock({ col: 0, row: 0 }, 40), rock({ col: 1, row: 0 }, 240)],
    }
    expect(tileStoneOf(props, { col: 0, row: 0 })).toBe(240)
    expect(tileStoneOf(props, { col: 2, row: 0 })).toBe(0)

    const trimmed = withoutRocks(props, { col: 0, row: 0 })
    expect(trimmed.rocks.map((entry) => entry.col)).toEqual([1])
    expect(trimmed.trees).toBe(props.trees)
    // 本来就没石头：同一份对象，世界不用写回
    expect(withoutRocks(trimmed, { col: 0, row: 0 })).toBe(trimmed)
  })
})
