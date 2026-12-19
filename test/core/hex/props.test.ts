import { describe, expect, it } from 'vitest'
import { STONE_PER_ROCK, WOOD_PER_TREE } from '@src/game/core/balance'
import { DEFAULT_MAP_SIZE } from '@src/game/core/hex/mapSize'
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
import { TERRAIN_PROFILES } from '@src/game/core/balance'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import { buildCovers } from '@src/game/core/hex/trees'

function propsOf(seed: number) {
  const shape = shapeMap(GRID_FRAME, seed)
  const terrain = buildTerrain(shape.frame, shape.inside, shape.seed, TERRAIN_PROFILES[DEFAULT_MAP_SIZE].standard)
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

  it('格子资源量：单体量落 balance 区间，合计等于单体量之和并单列矿点黏土 / 铁矿石', () => {
    {
      const { props } = propsOf(7)
      expect(props.trees.every((tree) => tree.wood >= WOOD_PER_TREE[0] && tree.wood <= WOOD_PER_TREE[1])).toBe(true)
      expect(props.rocks.every((rock) => rock.stone >= STONE_PER_ROCK[0] && rock.stone <= STONE_PER_ROCK[1])).toBe(true)
    }
    {
      const { terrain, props } = propsOf(7)
      const noFish = new Map()
      const treeCell = props.trees[0]!
      const wood = props.trees
        .filter((tree) => tree.col === treeCell.col && tree.row === treeCell.row)
        .reduce((sum, tree) => sum + tree.wood, 0)
      expect(wood).toBeGreaterThan(0)
      expect(tileResourcesOf(props, noFish, treeCell)).toEqual({
        wood,
        stone: 0,
        clay: 0,
        iron: 0,
        fish: { current: 0, cap: 0 },
      })

      const rockCell = props.rocks[0]!
      const stone = props.rocks
        .filter((rock) => rock.col === rockCell.col && rock.row === rockCell.row)
        .reduce((sum, rock) => sum + rock.stone, 0)
      expect(stone).toBeGreaterThan(0)
      expect(tileResourcesOf(props, noFish, rockCell)).toEqual({
        wood: 0,
        stone,
        clay: 0,
        iron: 0,
        fish: { current: 0, cap: 0 },
      })

      const busy = new Set([...props.trees, ...props.rocks].map(tileKey))
      const emptyTiles = terrain.tiles.filter((tile) => !busy.has(tileKey(tile)))
      expect(emptyTiles.length).toBeGreaterThan(0)
      expect(tileResourcesOf(props, noFish, emptyTiles[0])).toEqual({
        wood: 0,
        stone: 0,
        clay: 0,
        iron: 0,
        fish: { current: 0, cap: 0 },
      })
    }
    {
      const at: TileCoord = { col: 3, row: 4 }
      const deposit = (coord: TileCoord, kind: 'clay' | 'iron-ore', amount: number) => ({
        ...coord,
        kind,
        amount,
        x: 0,
        z: 0,
        scale: 1,
        yaw: 0,
        variant: 0,
      })
      const props: MapProps = {
        trees: [],
        rocks: [],
        deposits: [deposit(at, 'clay', 230), deposit({ col: 5, row: 6 }, 'iron-ore', 540)],
      }
      const noFish = new Map()
      expect(tileResourcesOf(props, noFish, at)).toEqual({
        wood: 0,
        stone: 0,
        clay: 230,
        iron: 0,
        fish: { current: 0, cap: 0 },
      })
      expect(tileResourcesOf(props, noFish, { col: 5, row: 6 })).toEqual({
        wood: 0,
        stone: 0,
        clay: 0,
        iron: 540,
        fish: { current: 0, cap: 0 },
      })
    }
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

    // 一格石头量按块相加；去掉一格石头不动别的格与树
    const rock = (coord: TileCoord, stone: number) =>
      ({ ...coord, x: 0, z: 0, stone }) as unknown as RockPlacement
    const stoneProps: MapProps = {
      trees: [{ col: 1, row: 0, x: 0, z: 0, wood: 60 }] as unknown as MapProps['trees'],
      rocks: [
        rock({ col: 0, row: 0 }, 200),
        rock({ col: 0, row: 0 }, 40),
        rock({ col: 1, row: 0 }, 240),
      ],
    }
    expect(tileStoneOf(stoneProps, { col: 0, row: 0 })).toBe(240)
    expect(tileStoneOf(stoneProps, { col: 2, row: 0 })).toBe(0)

    const trimmed = withoutRocks(stoneProps, { col: 0, row: 0 })
    expect(trimmed.rocks.map((entry) => entry.col)).toEqual([1])
    expect(trimmed.trees).toBe(stoneProps.trees)
    // 本来就没石头：同一份对象，世界不用写回
    expect(withoutRocks(trimmed, { col: 0, row: 0 })).toBe(trimmed)
  })
})
