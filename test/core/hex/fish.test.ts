import { describe, expect, it } from 'vitest'
import { FISH_PER_TILE, TERRAIN_PROFILES } from '@src/game/core/balance'
import { DEFAULT_MAP_SIZE } from '@src/game/core/hex/mapSize'
import { tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { buildFish, type FishStock } from '@src/game/core/hex/fish'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { shapeMap } from '@src/game/core/hex/mapShape'
import { tileResourcesOf } from '@src/game/core/hex/props'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'

function fishOf(seed: number) {
  const shape = shapeMap(GRID_FRAME, seed)
  const terrain = buildTerrain(shape.frame, shape.inside, shape.seed, TERRAIN_PROFILES[DEFAULT_MAP_SIZE].standard)
  return { terrain, fish: buildFish(terrain, shape.seed) }
}

const fishText = (fish: ReadonlyMap<string, FishStock>): string =>
  [...fish.entries()].map(([key, stock]) => `${key}:${stock.cap},${stock.current}`).join(';')

describe('鱼', () => {
  it('只给 lake / deeplake 发鱼：cap 落 balance 区间、开局满，同 seed 生成一致', () => {
    const { terrain, fish } = fishOf(7)
    const perTile = terrain.tiles.map((tile) => {
      const range = FISH_PER_TILE[tile.terrain]
      const stock = fish.get(tileKey(tile))
      return range === undefined
        ? stock === undefined
        : stock !== undefined &&
          stock.cap >= range[0] &&
          stock.cap <= range[1] &&
          stock.current === stock.cap
    })
    expect({
      perTile: perTile.every(Boolean),
      repeatSame: fishText(fish) === fishText(fishOf(7).fish),
    }).toEqual({ perTile: true, repeatSame: true })
  })

  it('格子合计里的鱼 = 现值 / 上限，没鱼是 0/0', () => {
    const emptyProps = { trees: [], rocks: [] }
    const at: TileCoord = { col: 3, row: 4 }
    const fish = new Map([[tileKey(at), { cap: 200, current: 140 }]])
    expect({
      withFish: tileResourcesOf(emptyProps, fish, at),
      noFish: tileResourcesOf(emptyProps, fish, { col: 0, row: 0 }).fish,
    }).toEqual({
      withFish: { wood: 0, stone: 0, clay: 0, iron: 0, fish: { current: 140, cap: 200 } },
      noFish: { current: 0, cap: 0 },
    })
  })
})
