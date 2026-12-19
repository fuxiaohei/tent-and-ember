/**
 * 地形四档的生成验证：每档 × 三个黄金种子都成片、营地落得下、商队点有解；
 * 档位生效可测 —— 多林更密、多湖水更多、多石滩更广。
 */
import { describe, expect, it } from 'vitest'
import { TERRAIN_KINDS, TERRAIN_PROFILES, type TerrainKind } from '@src/game/core/balance'
import { DEFAULT_MAP_SIZE } from '@src/game/core/hex/mapSize'
import { neighbors } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { shapeMap } from '@src/game/core/hex/mapShape'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { createGameWorld } from '@src/game/world/gameWorld'
import { GOLDEN_SEEDS } from '../../scripts/collect'
import { freeSpot, openCamp, placeCamp } from './harness'

/** 按六边相邻数连通块 */
function piecesOf(tiles: readonly { readonly col: number; readonly row: number }[]): number {
  const left = new Set(tiles.map((tile) => `${tile.col},${tile.row}`))
  let pieces = 0
  while (left.size > 0) {
    pieces += 1
    const start = left.values().next().value as string
    left.delete(start)
    const queue = [start]
    while (queue.length > 0) {
      const [col, row] = queue.pop()!.split(',').map(Number) as [number, number]
      for (const next of neighbors(col, row)) {
        const key = `${next.col},${next.row}`
        if (left.delete(key)) queue.push(key)
      }
    }
  }
  return pieces
}

/** 一档一种子的地形读数 */
function countsOf(seed: number, kind: TerrainKind) {
  const shape = shapeMap(GRID_FRAME, seed)
  const map = buildTerrain(shape.frame, shape.inside, seed, TERRAIN_PROFILES[DEFAULT_MAP_SIZE][kind])
  const forest = map.tiles.filter((tile) => tile.terrain === 'forest')
  return {
    landPieces: piecesOf(map.tiles.filter((tile) => !isWaterTerrain(tile.terrain))),
    forest: forest.length,
    forestPieces: piecesOf(forest),
    water: map.tiles.filter((tile) => isWaterTerrain(tile.terrain)).length,
    stone: map.tiles.filter((tile) => tile.terrain === 'rocky' || tile.terrain === 'gravel')
      .length,
  }
}

describe('地形四档（世界）', () => {
  it('四档 × 三个黄金种子：陆地单连通、营地落得下、市场放得下、商队点有解', () => {
    for (const kind of TERRAIN_KINDS) {
      for (const seed of GOLDEN_SEEDS) {
        const world = createGameWorld({
          seed,
          terrain: kind,
          resources: { ...EMPTY_RESOURCES, wood: 1000, stone: 1000, food: 1000, fish: 1000 },
        })
        const campSpot = openCamp(world.view())
        placeCamp(world, campSpot)
        const marketSpot = freeSpot(world.view(), 'market')
        if (marketSpot !== undefined) {
          world.input.place = { building: 'market', coord: marketSpot }
          world.tick()
        }
        expect({
          kind,
          seed,
          landPieces: countsOf(seed, kind).landPieces,
          camp: campSpot !== undefined,
          market: marketSpot !== undefined,
          post: world.view().caravanPost !== null,
        }).toEqual({
          kind,
          seed,
          landPieces: 1,
          camp: true,
          market: true,
          post: true,
        })
      }
    }
  })

  it('档位生效：多林更密、多湖水更多、多石滩更广（同种子比标准档）', () => {
    for (const seed of GOLDEN_SEEDS) {
      const standard = countsOf(seed, 'standard')
      const forest = countsOf(seed, 'forest')
      const lake = countsOf(seed, 'lake')
      const stone = countsOf(seed, 'stone')
      expect({
        seed,
        forest: forest.forest > standard.forest,
        forestPieces: forest.forestPieces > standard.forestPieces,
        lake: lake.water > standard.water,
        stone: stone.stone > standard.stone,
      }).toEqual({ seed, forest: true, forestPieces: true, lake: true, stone: true })
    }
  })
})
