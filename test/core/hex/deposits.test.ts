import { describe, expect, it } from 'vitest'
import { hexDistance, localKey, tileKey, type TileFrame } from '@src/game/core/hex/coords'
import {
  buildDeposits,
  type DepositBuildOptions,
  type DepositPlacement,
} from '@src/game/core/hex/deposits'
import {
  isWaterTerrain,
  type Terrain,
  type TerrainMap,
  type TerrainTile,
} from '@src/game/core/hex/terrain'

/** 手摆小地形：一字符一格；`.` 空地、`~` 湖、`f` 密林、`#` 岩床、`s` 砾石 */
const TERRAIN_OF: Readonly<Record<string, Terrain>> = {
  '.': 'flat',
  '~': 'lake',
  f: 'forest',
  '#': 'rocky',
  s: 'gravel',
}

/** 一整片空地：没湖、没石滩，两种矿都走退到空地那条路 */
const FLAT_ROWS: readonly string[] = [
  '............',
  '............',
  '............',
  '............',
  '............',
  '............',
  '............',
  '............',
]

/** 一小片湖，四周围满森林：湖岸没有可用的空地 */
const FOREST_SHORE_ROWS: readonly string[] = [
  '............',
  '..ffff......',
  '..f~~~f.....',
  '..f~~~f.....',
  '..fffff.....',
  '............',
  '............',
  '............',
]

/** 一小片湖，左岸是森林、右岸是空地：黏土该贴着空地那侧的湖岸 */
const SHORE_ROWS: readonly string[] = [
  '............',
  '..fff.......',
  '..f~~~......',
  '..f~~~......',
  '..ffff......',
  '............',
  '............',
  '............',
]

/** 一片够大的石滩（rocky + gravel）压在空地上 */
const BEACH_ROWS: readonly string[] = [
  '............',
  '............',
  '..####......',
  '..ssss......',
  '............',
  '............',
  '............',
  '............',
]

function optionsOf(
  rows: readonly string[],
  overrides: Partial<DepositBuildOptions> = {},
): DepositBuildOptions {
  const frame: TileFrame = { cols: rows[0]!.length, rows: rows.length }
  const tiles: TerrainTile[] = []
  const land = new Set<number>()
  rows.forEach((line, row) => {
    for (let col = 0; col < line.length; col++) {
      const terrain = TERRAIN_OF[line[col]!]
      if (terrain === undefined) throw new Error(`不认识的地形字符：${line[col]}`)
      tiles.push({ col, row, terrain })
      land.add(localKey(frame, col, row))
    }
  })
  const terrain: TerrainMap = {
    tiles,
    terrainAt: (col, row) => tiles.find((tile) => tile.col === col && tile.row === row)?.terrain,
  }
  return {
    frame,
    terrain,
    covers: new Map(),
    land,
    seed: 7,
    ...overrides,
  }
}

const clayOf = (deposits: readonly DepositPlacement[]): DepositPlacement[] =>
  deposits.filter((deposit) => deposit.kind === 'clay')
const ironOf = (deposits: readonly DepositPlacement[]): DepositPlacement[] =>
  deposits.filter((deposit) => deposit.kind === 'iron-ore')

/** 矿点落在哪种地形上 */
const terrainsOf = (
  options: DepositBuildOptions,
  deposits: readonly DepositPlacement[],
): (Terrain | undefined)[] =>
  deposits.map((deposit) => options.terrain.terrainAt(deposit.col, deposit.row))

describe('新土地的矿点', () => {
  it('空 land 交回空矿表', () => {
    expect(buildDeposits(optionsOf(FLAT_ROWS, { land: new Set<number>() }))).toEqual([])
  })

  it('黏土挑不到湖岸时退到全场空地：没湖、湖岸全是森林，都只落在空地上', () => {
    const scenarios = [
      { name: '没湖', options: optionsOf(FLAT_ROWS) },
      { name: '湖岸全是森林', options: optionsOf(FOREST_SHORE_ROWS) },
    ].map(({ name, options }) => {
      const clay = clayOf(buildDeposits(options))
      return {
        name,
        landed: clay.length > 0,
        onOpenOnly: terrainsOf(options, clay).every((terrain) => terrain === 'flat'),
      }
    })
    expect(scenarios).toEqual([
      { name: '没湖', landed: true, onOpenOnly: true },
      { name: '湖岸全是森林', landed: true, onOpenOnly: true },
    ])
  })

  it('有空地湖岸时黏土贴湖岸 1~2 层，且不占水面 / 密林', () => {
    const options = optionsOf(SHORE_ROWS)
    const clay = clayOf(buildDeposits(options))
    const lakeTiles = options.terrain.tiles.filter((tile) => isWaterTerrain(tile.terrain))
    const lakeLayers = (deposit: DepositPlacement): number =>
      Math.min(...lakeTiles.map((tile) => hexDistance(deposit, tile)))
    expect({
      landed: clay.length > 0,
      onShore: clay.some((deposit) => lakeLayers(deposit) === 1),
      withinTwoLayers: clay.every((deposit) => lakeLayers(deposit) <= 2),
      onWaterOrForest: terrainsOf(options, clay).some(
        (terrain) => isWaterTerrain(terrain) || terrain === 'forest',
      ),
    }).toEqual({ landed: true, onShore: true, withinTwoLayers: true, onWaterOrForest: false })
  })

  it('有石滩时铁矿只落在 rocky / gravel，不退到空地', () => {
    const options = optionsOf(BEACH_ROWS)
    const iron = ironOf(buildDeposits(options))
    expect({
      landed: iron.length > 0,
      onStoneOnly: terrainsOf(options, iron).every(
        (terrain) => terrain === 'rocky' || terrain === 'gravel',
      ),
    }).toEqual({ landed: true, onStoneOnly: true })
  })

  it('没有石滩时铁矿才退到空地', () => {
    const options = optionsOf(FLAT_ROWS)
    const iron = ironOf(buildDeposits(options))
    expect({
      landed: iron.length > 0,
      onOpenOnly: terrainsOf(options, iron).every((terrain) => terrain === 'flat'),
    }).toEqual({ landed: true, onOpenOnly: true })
  })

  it('同一块地里黏土与铁矿不重叠', () => {
    const options = optionsOf(FLAT_ROWS)
    const deposits = buildDeposits(options)
    const clay = new Set(clayOf(deposits).map(tileKey))
    const iron = new Set(ironOf(deposits).map(tileKey))
    expect({
      bothLanded: clay.size > 0 && iron.size > 0,
      overlap: [...clay].filter((key) => iron.has(key)),
    }).toEqual({ bothLanded: true, overlap: [] })
  })
})
