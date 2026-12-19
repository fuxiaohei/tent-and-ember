/**
 * 可移植资产：参数表与世界生成的黄金值。
 *
 * `npm run params` 把这里的结果写到 `docs/params.json`、`docs/params.md` 与
 * `test/fixtures/golden.json`；两个测试用同一个收集函数检查落盘文件没有过期。
 *
 * 黄金值不是快照，也不是存档：它只钉「同一个 seed 必须长出同一份地图」这条规则，
 * 换实现（另一个引擎 / 另一种语言）时逐项对照。
 */
import * as balanceModule from '@src/game/core/balance'
import { TERRAIN_KINDS, TERRAIN_PROFILES, type TerrainKind } from '@src/game/core/balance'
import * as constructionModule from '@src/game/core/construction'
import * as dayPhaseModule from '@src/game/core/dayPhase'
import * as gameTimeModule from '@src/game/core/gameTime'
import * as mapNameModule from '@src/game/core/mapName'
import * as omenModule from '@src/game/core/omen'
import * as resourcesModule from '@src/game/core/resources'
import * as seasonModule from '@src/game/core/season'
import * as villagersModule from '@src/game/core/villagers'
import * as weatherModule from '@src/game/core/weather'
import * as coordsModule from '@src/game/core/hex/coords'
import * as deliveryModule from '@src/game/core/hex/delivery'
import * as fishModule from '@src/game/core/hex/fish'
import * as harvestModule from '@src/game/core/hex/harvest'
import * as mapShapeModule from '@src/game/core/hex/mapShape'
import * as rocksModule from '@src/game/core/hex/rocks'
import * as terrainModule from '@src/game/core/hex/terrain'
import * as terrainForestModule from '@src/game/core/hex/terrainForest'
import * as terrainLakeModule from '@src/game/core/hex/terrainLake'
import * as terrainStoneModule from '@src/game/core/hex/terrainStone'
import * as treesModule from '@src/game/core/hex/trees'
import { calendarAt, advanceGameSeconds, clockAt, type GameSpeed } from '@src/game/core/gameTime'
import { mapFrameOf, type MapSize } from '@src/game/core/hex/mapSize'
import * as mapSizeModule from '@src/game/core/hex/mapSize'
import { mapNameOf } from '@src/game/core/mapName'
import { buildFish } from '@src/game/core/hex/fish'
import { buildCovers } from '@src/game/core/hex/trees'
import { buildMapProps } from '@src/game/core/hex/props'
import { shapeMap } from '@src/game/core/hex/mapShape'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import { fnv1a, hash2, hashUnit, mulberry32, valueNoise } from '@src/game/core/random'
import { villagersAt } from '@src/game/core/villagers'

// —— 参数导出 ——

/**
 * 参与导出的模块。只收「数字调完手感 / 画面就变」的模块；
 * 模块里的函数会被过滤掉，类型在运行时不存在。
 */
const PARAM_MODULES: Readonly<Record<string, () => Record<string, unknown>>> = {
  'core/balance': () => balanceModule as unknown as Record<string, unknown>,
  'core/gameTime': () => gameTimeModule as unknown as Record<string, unknown>,
  'core/omen': () => omenModule as unknown as Record<string, unknown>,
  'core/dayPhase': () => dayPhaseModule as unknown as Record<string, unknown>,
  'core/season': () => seasonModule as unknown as Record<string, unknown>,
  'core/weather': () => weatherModule as unknown as Record<string, unknown>,
  'core/resources': () => resourcesModule as unknown as Record<string, unknown>,
  'core/villagers': () => villagersModule as unknown as Record<string, unknown>,
  'core/construction': () => constructionModule as unknown as Record<string, unknown>,
  'core/mapName': () => mapNameModule as unknown as Record<string, unknown>,
  'core/hex/coords': () => coordsModule as unknown as Record<string, unknown>,
  'core/hex/terrain': () => terrainModule as unknown as Record<string, unknown>,
  'core/hex/terrainForest': () => terrainForestModule as unknown as Record<string, unknown>,
  'core/hex/terrainStone': () => terrainStoneModule as unknown as Record<string, unknown>,
  'core/hex/terrainLake': () => terrainLakeModule as unknown as Record<string, unknown>,
  'core/hex/mapShape': () => mapShapeModule as unknown as Record<string, unknown>,
  'core/hex/mapSize': () => mapSizeModule as unknown as Record<string, unknown>,
  'core/hex/trees': () => treesModule as unknown as Record<string, unknown>,
  'core/hex/rocks': () => rocksModule as unknown as Record<string, unknown>,
  'core/hex/fish': () => fishModule as unknown as Record<string, unknown>,
  'core/hex/harvest': () => harvestModule as unknown as Record<string, unknown>,
  'core/hex/delivery': () => deliveryModule as unknown as Record<string, unknown>,
}

/** `docs/params.json` 的形状：模块 → 参数名 → 值 */
export interface ParamsExport {
  readonly note: string
  readonly modules: Readonly<Record<string, Readonly<Record<string, unknown>>>>
}

/**
 * 只留数据：函数（行为，不是参数）扔掉，Set / Map 转成数组。
 * 导出表要能被别的语言直接读，所以比 JSON.stringify 多一层递归。
 */
function jsonData(value: unknown): unknown {
  if (typeof value === 'function' || value === undefined) return undefined
  if (Array.isArray(value)) return value.map((item) => jsonData(item) ?? null)
  if (value instanceof Set) return [...value].map((item) => jsonData(item) ?? null)
  if (value instanceof Map) return [...value.entries()].map((entry) => jsonData(entry))
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).flatMap(([key, item]) => {
        const data = jsonData(item)
        return data === undefined ? [] : [[key, data]]
      }),
    )
  }
  return value
}

export function collectParams(): ParamsExport {
  const modules: Record<string, Record<string, unknown>> = {}
  for (const [path, load] of Object.entries(PARAM_MODULES)) {
    modules[path] = jsonData(load()) as Record<string, unknown>
  }
  return { note: '自动生成：npm run params', modules }
}

/** `docs/params.md`：同一个对象排成人能读的表，按模块分节、保持源码里的顺序 */
export function paramsMarkdown(params: ParamsExport): string {
  const lines = [
    '# 参数导出',
    '',
    '自动生成，别手改。改完参数跑 `npm run params`；机器可读版在同目录 `params.json`，',
    '世界生成的黄金值在 `test/fixtures/golden.json`。',
    '',
  ]
  for (const [path, values] of Object.entries(params.modules)) {
    lines.push(`## \`${path}\``, '', '| 参数 | 值 |', '| --- | --- |')
    for (const [name, value] of Object.entries(values)) {
      lines.push(`| \`${name}\` | \`${JSON.stringify(value).replaceAll('|', '\\|')}\` |`)
    }
    lines.push('')
  }
  return `${lines.join('\n').trimEnd()}\n`
}

// —— 黄金值 ——

/** 逐项对照用的地图读数：全是整数或定长小数的哈希，换语言后能直接比 */
export interface GoldenMap {
  readonly seed: number
  /** 地图尺寸档 */
  readonly size: MapSize
  /** 地形档 */
  readonly mapType: TerrainKind
  readonly name: string
  readonly cells: number
  readonly terrain: Readonly<Record<string, number>>
  /** 按 (col,row) 排的地形串哈希：`${col},${row},${terrain}` */
  readonly tilesHash: number
  readonly cover: Readonly<Record<string, number>>
  readonly trees: number
  readonly rocks: number
  /** 树石摆位哈希：坐标与角度保留到 4 位小数 */
  readonly propsHash: number
  readonly woodTotal: number
  readonly stoneTotal: number
  readonly fishTotal: number
  readonly fishHash: number
  /** 第一棵树的全精度读数：哈希对不上时从这儿查 */
  readonly sampleTree: Readonly<Record<string, number>>
}

export interface Golden {
  readonly note: string
  readonly random: {
    readonly hash2: readonly { readonly input: readonly number[]; readonly value: number }[]
    readonly hashUnit: readonly { readonly input: readonly number[]; readonly value: number }[]
    readonly valueNoise: readonly { readonly input: readonly number[]; readonly value: number }[]
    readonly mulberry32: readonly { readonly seed: number; readonly values: readonly number[] }[]
    readonly fnv1a: readonly { readonly input: string; readonly value: number }[]
  }
  readonly time: {
    readonly clock: readonly { readonly seconds: number; readonly clock: string }[]
    readonly calendar: readonly { readonly seconds: number; readonly calendar: string }[]
    readonly advance: readonly { readonly input: readonly number[]; readonly seconds: number }[]
  }
  readonly maps: readonly GoldenMap[]
  readonly villagers: {
    readonly camp: readonly number[]
    readonly mapSeed: number
    readonly roster: readonly { readonly id: number; readonly name: string; readonly seed: number }[]
  }
}

/** 黄金值取哪几个 seed：默认图 + 一个很小的 + 一个很大的 */
export const GOLDEN_SEEDS: readonly number[] = [20261113, 1, 7777]

/** 黄金值覆盖两档尺寸：medium 保旧图兼容，small 是新局默认 */
export const GOLDEN_SIZES: readonly MapSize[] = ['medium', 'small']

/** 村民营地固定在岛内偏中，换实现时用同一格 */
const GOLDEN_CAMP = { col: 15, row: 20 } as const

/** 浮点进哈希前先收口：跨语言打印小数的位数不同，别把第 17 位也算进去 */
const round4 = (value: number): number => Math.round(value * 1e4) / 1e4

const hashOf = (text: string): number => fnv1a(text) >>> 0

const countBy = <T extends string>(values: Iterable<T>): Record<string, number> => {
  const counts: Record<string, number> = {}
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1
  return counts
}

function goldenMapOf(seed: number, mapType: TerrainKind, size: MapSize): GoldenMap {
  const frame = mapFrameOf(size)
  const shape = shapeMap(frame, seed)
  const terrain = buildTerrain(frame, shape.inside, seed, TERRAIN_PROFILES[size][mapType])
  const covers = buildCovers(terrain, seed)
  const props = buildMapProps(terrain, seed, covers)
  const fish = buildFish(terrain, seed)

  const tiles = [...terrain.tiles].sort((a, b) => a.col - b.col || a.row - b.row)
  const tilesText = tiles.map((tile) => `${tile.col},${tile.row},${tile.terrain}`).join(';')

  const propsText = [
    ...props.trees.map((tree) =>
      [tree.col, tree.row, tree.x, tree.z, tree.scale, tree.yaw, tree.tone, tree.variant, tree.wood]
        .map((value) => (typeof value === 'number' ? round4(value) : value))
        .join(','),
    ),
    ...props.rocks.map((rock) =>
      [rock.col, rock.row, rock.x, rock.z, rock.scale, rock.yaw, rock.colorIndex, rock.variant, rock.stone]
        .map((value) => (typeof value === 'number' ? round4(value) : value))
        .join(','),
    ),
  ].join(';')

  const fishEntries = [...fish.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  const fishCaps = fishEntries.map(([, stock]) => stock.cap)
  const sample = props.trees[0]

  return {
    seed,
    size,
    mapType,
    name: mapNameOf(seed),
    cells: shape.cells.length,
    terrain: countBy(tiles.map((tile) => tile.terrain)),
    tilesHash: hashOf(tilesText),
    cover: countBy([...covers.values()]),
    trees: props.trees.length,
    rocks: props.rocks.length,
    propsHash: hashOf(propsText),
    woodTotal: props.trees.reduce((sum, tree) => sum + tree.wood, 0),
    stoneTotal: props.rocks.reduce((sum, rock) => sum + rock.stone, 0),
    fishTotal: fishCaps.reduce((sum, cap) => sum + cap, 0),
    fishHash: hashOf(fishEntries.map(([key, stock]) => `${key}:${stock.cap}`).join(';')),
    sampleTree: {
      col: sample?.col ?? -1,
      row: sample?.row ?? -1,
      x: sample?.x ?? 0,
      z: sample?.z ?? 0,
      scale: sample?.scale ?? 0,
      yaw: sample?.yaw ?? 0,
      wood: sample?.wood ?? 0,
    },
  }
}

export function collectGolden(): Golden {
  return {
    note: '世界生成的黄金值：换实现时必须逐项一致（含 PRNG 的位运算语义）',
    random: {
      hash2: [
        [0, 0, 20261113],
        [3, 7, 20261113],
        [-5, 12, 1],
        [1000, 2000, 7777],
      ].map((input) => ({ input, value: hash2(input[0]!, input[1]!, input[2]!) })),
      hashUnit: [
        [0, 1],
        [7, 20261113],
        [123456, 0],
      ].map((input) => ({ input, value: hashUnit(input[0]!, input[1]!) })),
      valueNoise: [
        [0.5, 0.5, 20261113],
        [3.25, 7.75, 1],
      ].map((input) => ({ input, value: valueNoise(input[0]!, input[1]!, input[2]!) })),
      mulberry32: [20261113, 1].map((seed) => {
        const rng = mulberry32(seed)
        return { seed, values: Array.from({ length: 5 }, () => rng()) }
      }),
      fnv1a: ['cove', '20261113', 'tent-and-ember'].map((input) => ({
        input,
        value: fnv1a(input),
      })),
    },
    time: {
      clock: [0, 1800, 8 * 3600, 86399, 86400 + 3600].map((seconds) => {
        const clock = clockAt(seconds)
        return { seconds, clock: `${clock.hours}:${String(clock.minutes).padStart(2, '0')}` }
      }),
      calendar: [0, 86400 * 4, 86400 * 5, 86400 * 20, 86400 * 365].map((seconds) => {
        const calendar = calendarAt(seconds)
        return {
          seconds,
          calendar: `${calendar.season} d${calendar.day} y${calendar.year}`,
        }
      }),
      advance: [
        [100, 1, 1],
        [100, 0.5, 2],
        [100, 1, 0],
        [0, -1, 1],
      ].map((input) => ({
        input,
        seconds: advanceGameSeconds(input[0]!, input[1]!, input[2]! as GameSpeed),
      })),
    },
    maps: GOLDEN_SIZES.flatMap((size) =>
      TERRAIN_KINDS.flatMap((kind) =>
        GOLDEN_SEEDS.map((seed) => goldenMapOf(seed, kind, size)),
      ),
    ),
    villagers: {
      camp: [GOLDEN_CAMP.col, GOLDEN_CAMP.row],
      mapSeed: 20261113,
      roster: villagersAt(GOLDEN_CAMP, 20261113).map((villager) => ({
        id: villager.id,
        name: villager.name,
        seed: villager.seed,
      })),
    },
  }
}
