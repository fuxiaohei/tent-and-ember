import { describe, expect, it } from 'vitest'
import { FISH_PER_TILE, FISH_RECOVER_GAME_SECONDS } from '@src/game/core/balance'
import { DEFAULT_MAP_SIZE } from '@src/game/core/hex/mapSize'
import { tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { buildFish, emptiedFish, recoverFish } from '@src/game/core/hex/fish'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { shapeMap } from '@src/game/core/hex/mapShape'
import { tileResourcesOf } from '@src/game/core/hex/props'
import { TERRAIN_PROFILES } from '@src/game/core/balance'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'

function fishOf(seed: number) {
  const shape = shapeMap(GRID_FRAME, seed)
  const terrain = buildTerrain(shape.frame, shape.inside, shape.seed, TERRAIN_PROFILES[DEFAULT_MAP_SIZE].standard)
  return { terrain, fish: buildFish(terrain, shape.seed) }
}

describe('鱼', () => {
  it('cap 落在 balance 区间、开局满、同 seed 生成一致；陆地格查不到', () => {
    const { terrain, fish } = fishOf(7)
    for (const tile of terrain.tiles) {
      const range = FISH_PER_TILE[tile.terrain]
      const stock = fish.get(tileKey(tile))
      if (range === undefined) {
        expect(stock).toBeUndefined()
        continue
      }
      expect(stock).toBeDefined()
      if (stock === undefined) continue
      expect(stock.cap >= range[0] && stock.cap <= range[1]).toBe(true)
      expect(stock.current).toBe(stock.cap)
    }

    // 同一个 seed 两次生成的鱼表一致
    expect(fishOf(7).fish).toEqual(fishOf(7).fish)
  })

  it('鱼恢复：每 7200 游戏秒 +1 到 cap，捞空重算、不足一段不补', () => {
    {
      const stocks = new Map([['a', { cap: 10, current: 7, since: 1000 }]])

      // 不足一段不补（引用不变 = 系统不写资源）
      expect(recoverFish(stocks, 1000 + FISH_RECOVER_GAME_SECONDS - 1)).toBe(stocks)
      // 整一段 +1，since 推进整段
      const once = recoverFish(stocks, 1000 + FISH_RECOVER_GAME_SECONDS)
      expect(once.get('a')).toEqual({ cap: 10, current: 8, since: 1000 + FISH_RECOVER_GAME_SECONDS })
      // 余数留给下一轮：再过不满一段不补，再满一段才 +1
      expect(recoverFish(once, 1000 + FISH_RECOVER_GAME_SECONDS * 2 - 1).get('a')?.current).toBe(8)
      expect(recoverFish(once, 1000 + FISH_RECOVER_GAME_SECONDS * 2).get('a')?.current).toBe(9)
      // 一次跨多段补到 cap 封顶
      expect(recoverFish(stocks, 1000 + 100 * FISH_RECOVER_GAME_SECONDS).get('a')?.current).toBe(10)
      // 满值一轮没变化：引用不变 = 系统不写资源
      const full = new Map([['a', { cap: 10, current: 10, since: 0 }]])
      expect(recoverFish(full, 99999)).toBe(full)
    }
    {
      const at: TileCoord = { col: 3, row: 4 }
      const other: TileCoord = { col: 4, row: 4 }
      const stocks = new Map([
        [tileKey(at), { cap: 200, current: 60, since: 0 }],
        [tileKey(other), { cap: 150, current: 150, since: 0 }],
      ])
      const emptied = emptiedFish(stocks, at, 50_000)
      expect(emptied.get(tileKey(at))).toEqual({ cap: 200, current: 0, since: 50_000 })
      // 别的湖原样（引用同一个对象）
      expect(emptied.get(tileKey(other))).toBe(stocks.get(tileKey(other)))
      // 已经空了的 / 没这一格的：原样交回同一份
      expect(emptiedFish(emptied, at, 90_000)).toBe(emptied)
      expect(emptiedFish(stocks, { col: 9, row: 9 }, 1)).toBe(stocks)
    }
  })

  it('格子合计里的鱼 = 现值 / 上限，没鱼是 0/0', () => {
    const emptyProps = { trees: [], rocks: [] }
    const at: TileCoord = { col: 3, row: 4 }
    const fish = new Map([[tileKey(at), { cap: 200, current: 140, since: 0 }]])
    expect(tileResourcesOf(emptyProps, fish, at)).toEqual({
      wood: 0,
      stone: 0,
      clay: 0,
      iron: 0,
      fish: { current: 140, cap: 200 },
    })
    expect(tileResourcesOf(emptyProps, fish, { col: 0, row: 0 }).fish).toEqual({ current: 0, cap: 0 })
  })
})

describe('年景的鱼恢复倍率', () => {
  it('rate 换算回补步长：越大回得越快，到 cap 封顶', () => {
    const stocks = new Map([['a', { cap: 20, current: 7, since: 1000 }]])
    const at = 1000 + 6 * 3600
    const boom = recoverFish(stocks, at, 1.5)
    const plain = recoverFish(stocks, at)
    const famine = recoverFish(stocks, at, 0.7)
    // 6 小时：鱼汛 4 步（1.33h/步）、平常 3 步、鱼荒 2 步（2.86h/步）
    expect({
      boom: boom.get('a')!.current,
      plain: plain.get('a')!.current,
      famine: famine.get('a')!.current,
    }).toEqual({ boom: 11, plain: 10, famine: 9 })
  })
})
