import { describe, expect, it } from 'vitest'
import { buildDeposits, type DepositBuildOptions } from '@src/game/core/hex/deposits'
import { isWaterTerrain, type Terrain, type TerrainMap, type TerrainTile } from '@src/game/core/hex/terrain'
import { localKey, neighbors, type TileFrame } from '@src/game/core/hex/coords'

const FRAME: TileFrame = { cols: 24, rows: 24 }

interface Fixture {
  readonly options: DepositBuildOptions
  readonly land: ReadonlySet<number>
}

function fixture(opts: { water?: boolean; stone?: boolean; secondWater?: boolean } = {}): Fixture {
  const tiles: TerrainTile[] = []
  const land = new Set<number>()
  for (let row = 4; row < 20; row++) {
    for (let col = 4; col < 20; col++) {
      let terrain: Terrain = 'meadow'
      if (opts.water === true && col >= 8 && col < 12 && row >= 8 && row < 12) terrain = 'lake'
      if (opts.secondWater === true && col >= 15 && col < 18 && row >= 15 && row < 18) terrain = 'lake'
      if (opts.stone === true && col >= 16 && col < 19 && row >= 5 && row < 9) {
        terrain = col === 16 && row === 5 ? 'rocky' : 'gravel'
      }
      tiles.push({ col, row, terrain })
      land.add(localKey(FRAME, col, row))
    }
  }
  const byKey = new Map(tiles.map((tile) => [localKey(FRAME, tile.col, tile.row), tile.terrain]))
  const terrain: TerrainMap = {
    tiles,
    terrainAt: (col, row) =>
      col >= 4 && col < 20 && row >= 4 && row < 20
        ? byKey.get(localKey(FRAME, col, row))
        : undefined,
  }
  return {
    land,
    options: {
      frame: FRAME,
      size: 'medium',
      terrain,
      covers: new Map(),
      land,
      forbidden: new Set([localKey(FRAME, 5, 5)]),
      seed: 20261113,
    },
  }
}

function waterNear(map: TerrainMap, col: number, row: number): boolean {
  return neighbors(col, row).some((near) => isWaterTerrain(map.terrainAt(near.col, near.row)))
}

/** 黏土允许从岸边再向内长一圈 */
function withinTwoOfWater(map: TerrainMap, col: number, row: number): boolean {
  return waterNear(map, col, row) ||
    neighbors(col, row).some((near) => waterNear(map, near.col, near.row))
}

describe('新土地矿点', () => {
  it('黏土贴湖、铁矿占石滩，且都在陆地内且可复现', () => {
    const { options } = fixture({ water: true, stone: true })
    const deposits = buildDeposits(options)
    const clay = deposits.filter((deposit) => deposit.kind === 'clay')
    const iron = deposits.filter((deposit) => deposit.kind === 'iron-ore')

    expect(clay.length).toBeGreaterThanOrEqual(10)
    expect(iron.length).toBeGreaterThanOrEqual(8)
    for (const deposit of deposits) {
      expect(options.land.has(localKey(FRAME, deposit.col, deposit.row))).toBe(true)
      expect(options.forbidden.has(localKey(FRAME, deposit.col, deposit.row))).toBe(false)
    }
    for (const deposit of clay) {
      expect(withinTwoOfWater(options.terrain, deposit.col, deposit.row)).toBe(true)
    }
    for (const deposit of iron) {
      const terrain = options.terrain.terrainAt(deposit.col, deposit.row)
      expect(terrain === 'rocky' || terrain === 'gravel').toBe(true)
    }
    expect(buildDeposits(options)).toEqual(deposits)
  })

  it('没有湖和石滩时仍各长一片且不重叠；多个湖时每湖都分到黏土，且一大一小', () => {
    const { options } = fixture()
    const deposits = buildDeposits(options)
    expect(new Set(deposits.map((deposit) => deposit.kind))).toEqual(new Set(['clay', 'iron-ore']))
    expect(new Set(deposits.map((deposit) => `${deposit.col},${deposit.row}`)).size).toBe(
      deposits.length,
    )

    const small = fixture({ water: true, stone: true }).options
    const smallDeposits = buildDeposits({ ...small, size: 'small' })
    expect({
      clayInRange:
        smallDeposits.filter((deposit) => deposit.kind === 'clay').length >= 7 &&
        smallDeposits.filter((deposit) => deposit.kind === 'clay').length <= 12,
      ironInRange:
        smallDeposits.filter((deposit) => deposit.kind === 'iron-ore').length >= 6 &&
        smallDeposits.filter((deposit) => deposit.kind === 'iron-ore').length <= 11,
    }).toEqual({ clayInRange: true, ironInRange: true })

    const lakes = fixture({ water: true, secondWater: true })
    const clay = buildDeposits(lakes.options).filter((deposit) => deposit.kind === 'clay')
    const first = clay.filter((deposit) => deposit.col < 13 && deposit.row < 13).length
    const second = clay.filter((deposit) => deposit.col >= 13 && deposit.row >= 13).length
    expect({ first: first > 0, second: second > 0, differ: first !== second }).toEqual({
      first: true,
      second: true,
      differ: true,
    })
  })
})
