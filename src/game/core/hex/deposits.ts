/**
 * 新土地上的矿点：黏土贴湖岸，铁矿借石滩。只在新块生成，主岛不调用。
 *
 * 生成顺序在湖 / 林 / 石之后：黏土挑湖岸空地（清掉滩上树），铁矿挑一片石滩的内圈；
 * 两块都不盖水面、不盖密林、不占连接主岛的补丁走廊。
 */
import { CLAY_PER_DEPOSIT, IRON_ORE_PER_DEPOSIT } from '@src/game/core/balance'
import { DEFAULT_MAP_SIZE, type MapSize } from '@src/game/core/hex/mapSize'
import { clamp } from '@src/game/core/math'
import {
  decodeLocalKey,
  hexDistance,
  localKey,
  neighbors,
  tileCenter,
  tileKey,
  type TileCoord,
  type TileFrame,
} from '@src/game/core/hex/coords'
import { isWaterTerrain, type TerrainMap } from '@src/game/core/hex/terrain'
import type { TreeCover } from '@src/game/core/hex/trees'
import { hash2, hashUnit, mixSeed, mulberry32 } from '@src/game/core/random'

export type DepositKind = 'clay' | 'iron-ore'

/** 一格新矿点：坐标 + 表现参数；矿量 / 采集留给生产切片 */
export interface DepositPlacement extends TileCoord {
  readonly kind: DepositKind
  readonly x: number
  readonly z: number
  readonly scale: number
  readonly yaw: number
  readonly variant: number
  /** 这一格矿点的可采数量 */
  readonly amount: number
}

export interface DepositBuildOptions {
  readonly frame: TileFrame
  /** 地图尺寸档：矿点数量上下限按它取；缺省 small */
  readonly size?: MapSize
  readonly terrain: TerrainMap
  readonly covers: ReadonlyMap<string, TreeCover>
  readonly land: ReadonlySet<number>
  readonly forbidden: ReadonlySet<number>
  readonly seed: number
}

/** 黏土 / 铁矿石各自独立盐值：加矿点不会挪树、石、湖 */
const CLAY_PICK_SALT = 0x6a09e667
const CLAY_PLACE_SALT = 0xbb67ae85
const IRON_PICK_SALT = 0x3c6ef372
const IRON_PLACE_SALT = 0xa54ff53a
const AMOUNT_SALT = 0x510e527f
const CLAY_SHARE = 0.024
const IRON_SHARE = 0.021

interface DepositTuning {
  readonly clayMin: number
  readonly clayMax: number
  readonly ironMin: number
  readonly ironMax: number
  readonly clayPatchMin: number
  readonly clayLocalRadius: number
}

const DEPOSIT_TUNING: Readonly<Record<MapSize, DepositTuning>> = {
  medium: { clayMin: 15, clayMax: 27, ironMin: 12, ironMax: 24, clayPatchMin: 4, clayLocalRadius: 3 },
  small: { clayMin: 11, clayMax: 18, ironMin: 9, ironMax: 17, clayPatchMin: 3, clayLocalRadius: 3 },
}

function tuningOf(options: DepositBuildOptions): DepositTuning {
  return DEPOSIT_TUNING[options.size ?? DEFAULT_MAP_SIZE]
}

/** 一片连续矿区的目标格数：按新块陆地面积缩放，再夹到可读的上下限 */
function targetOf(landSize: number, share: number, min: number, max: number): number {
  return clamp(Math.round(landSize * share), min, max)
}

function coordOf(frame: TileFrame, key: number): TileCoord {
  return decodeLocalKey(frame, key)
}

function hasCover(coord: TileCoord, covers: ReadonlyMap<string, TreeCover>): boolean {
  return covers.has(tileKey(coord))
}

function terrainAt(options: DepositBuildOptions, coord: TileCoord) {
  return options.terrain.terrainAt(coord.col, coord.row)
}

function waterNeighbors(options: DepositBuildOptions, coord: TileCoord): number {
  let count = 0
  for (const near of neighbors(coord.col, coord.row)) {
    if (isWaterTerrain(terrainAt(options, near))) count++
  }
  return count
}

function isSoftLand(options: DepositBuildOptions, key: number): boolean {
  if (options.forbidden.has(key)) return false
  const terrain = terrainAt(options, coordOf(options.frame, key))
  return terrain !== undefined && !isWaterTerrain(terrain) && terrain !== 'forest' &&
    terrain !== 'rocky' && terrain !== 'gravel'
}

function isOpenLand(options: DepositBuildOptions, key: number): boolean {
  return isSoftLand(options, key) && !hasCover(coordOf(options.frame, key), options.covers)
}

function isStoneLand(options: DepositBuildOptions, key: number): boolean {
  if (options.forbidden.has(key)) return false
  const terrain = terrainAt(options, coordOf(options.frame, key))
  return terrain === 'rocky' || terrain === 'gravel'
}

/** 从起点沿允许格做 BFS：返回一片连通的格，顺序本身就是由内向外的 */
function floodOrder(start: number, allowed: ReadonlySet<number>, frame: TileFrame): number[] {
  const seen = new Set<number>([start])
  const queue = [start]
  for (let head = 0; head < queue.length; head++) {
    const key = queue[head]!
    const coord = coordOf(frame, key)
    for (const near of neighbors(coord.col, coord.row)) {
      const nearKey = localKey(frame, near.col, near.row)
      if (!allowed.has(nearKey) || seen.has(nearKey)) continue
      seen.add(nearKey)
      queue.push(nearKey)
    }
  }
  return queue
}

/** 一片矿区的候选：打分后从高到低试，先试到的连通片只要够大就收 */
interface Pick {
  readonly key: number
  readonly score: number
}

function pickZone(
  options: DepositBuildOptions,
  allowed: ReadonlySet<number>,
  target: number,
  min: number,
  scoreOf: (coord: TileCoord) => number,
): number[] | null {
  const picks: Pick[] = [...allowed].map((key) => {
    const coord = coordOf(options.frame, key)
    return { key, score: scoreOf(coord) }
  })
  picks.sort((a, b) => b.score - a.score || a.key - b.key)
  for (const pick of picks) {
    const order = floodOrder(pick.key, allowed, options.frame)
    if (order.length < min) continue
    return order.slice(0, Math.min(target, order.length))
  }
  return null
}

/** 同一片候选里，从起点只取半径内的连通格：黏土因此落在一侧，不绕湖一圈 */
function pickLocalZone(
  options: DepositBuildOptions,
  allowed: ReadonlySet<number>,
  target: number,
  min: number,
  radius: number,
  scoreOf: (coord: TileCoord) => number,
): number[] | null {
  const picks: Pick[] = [...allowed].map((key) => {
    const coord = coordOf(options.frame, key)
    return { key, score: scoreOf(coord) }
  })
  picks.sort((a, b) => b.score - a.score || a.key - b.key)
  for (const pick of picks) {
    const center = coordOf(options.frame, pick.key)
    const local = new Set<number>()
    for (const key of allowed) {
      const coord = coordOf(options.frame, key)
      if (hexDistance(center, coord) <= radius) local.add(key)
    }
    const order = floodOrder(pick.key, local, options.frame)
    if (order.length < min) continue
    return order.slice(0, Math.min(target, order.length))
  }
  return null
}

/** 新块里所有连通的湖：每个湖单独找一块岸边，不把一整块地只绑在一个湖上 */
function lakeComponents(options: DepositBuildOptions): number[][] {
  const water = new Set<number>()
  for (const key of options.land) {
    if (isWaterTerrain(terrainAt(options, coordOf(options.frame, key)))) water.add(key)
  }
  const lakes: number[][] = []
  const seen = new Set<number>()
  for (const key of water) {
    if (seen.has(key)) continue
    const lake = floodOrder(key, water, options.frame)
    for (const part of lake) seen.add(part)
    lakes.push(lake)
  }
  return lakes
}

/** 黏土总量分给几个湖：第一个湖多些，其余均分；太小的份额留空 */
function clayShares(total: number, lakeCount: number, patchMin: number): number[] {
  if (lakeCount <= 1) return [total]
  const shares: number[] = []
  let remaining = total
  for (let index = 0; index < lakeCount; index++) {
    const left = lakeCount - index
    if (left === 1) {
      shares.push(remaining)
      break
    }
    const share = index === 0
      ? Math.max(patchMin, Math.round(total * 0.6))
      : Math.max(patchMin, Math.floor(remaining / left))
    shares.push(Math.min(share, remaining))
    remaining -= shares[index]!
  }
  return shares
}

/** 黏土：每个湖找一侧 1~2 层岸；多个湖时一个多一个少 */
function clayZones(options: DepositBuildOptions): number[][] {
  const tuning = tuningOf(options)
  const total = targetOf(options.land.size, CLAY_SHARE, tuning.clayMin, tuning.clayMax)
  const lakes = lakeComponents(options)
  const zones: number[][] = []
  const used = new Set<number>()

  const sorted = lakes
    .map((lake) => {
      const lakeSet = new Set(lake)
      let shore = 0
      for (const key of options.land) {
        if (!isSoftLand(options, key)) continue
        const coord = coordOf(options.frame, key)
        if (neighbors(coord.col, coord.row).some((near) => lakeSet.has(localKey(options.frame, near.col, near.row)))) shore++
      }
      return { lake: lakeSet, shore }
    })
    .filter((entry) => entry.shore > 0)
    .sort((a, b) => b.shore - a.shore)

  const shares = clayShares(total, sorted.length, tuning.clayPatchMin)
  sorted.forEach((entry, index) => {
    const share = shares[index] ?? 0
    if (share < tuning.clayPatchMin) return
    const soft = new Set<number>()
    const shore = new Set<number>()
    for (const key of options.land) {
      if (!isSoftLand(options, key) || used.has(key)) continue
      soft.add(key)
      const coord = coordOf(options.frame, key)
      if (neighbors(coord.col, coord.row).some((near) => entry.lake.has(localKey(options.frame, near.col, near.row)))) {
        shore.add(key)
      }
    }
    const allowed = new Set<number>(shore)
    for (const key of shore) {
      const coord = coordOf(options.frame, key)
      for (const near of neighbors(coord.col, coord.row)) {
        const nearKey = localKey(options.frame, near.col, near.row)
        if (soft.has(nearKey)) allowed.add(nearKey)
      }
    }
    const score = (coord: TileCoord): number => {
      const terrain = terrainAt(options, coord)
      return (
        waterNeighbors(options, coord) * 3 +
        (terrain === 'meadow' ? 1.4 : terrain === 'grass' ? 0.8 : 0) +
        hash2(coord.col, coord.row, options.seed ^ CLAY_PICK_SALT) * 1.8
      )
    }
    const zone = pickLocalZone(options, allowed, share, tuning.clayPatchMin, tuning.clayLocalRadius, score)
    if (zone === null) return
    for (const key of zone) used.add(key)
    zones.push(zone)
  })

  if (zones.length > 0) return zones

  // 没有湖（或湖岸全是树）时，退到靠边的低地；仍然只在新块内
  const fallback = new Set<number>()
  for (const key of options.land) if (isOpenLand(options, key)) fallback.add(key)
  const zone = pickLocalZone(options, fallback, total, tuning.clayMin, tuning.clayLocalRadius, (coord) =>
    hash2(coord.col, coord.row, options.seed ^ CLAY_PICK_SALT) * 2 +
    (terrainAt(options, coord) === 'meadow' ? 0.6 : 0),
  )
  return zone === null ? [] : [zone]
}

/** 铁矿：优先一片石滩的 rocky 片心 + 内圈 gravel；没有石滩才退到空地 */
function ironZone(options: DepositBuildOptions): number[] | null {
  const stone = new Set<number>()
  for (const key of options.land) if (isStoneLand(options, key)) stone.add(key)

  const components: { keys: number[]; rocky: number; score: number }[] = []
  const seen = new Set<number>()
  for (const key of stone) {
    if (seen.has(key)) continue
    const keys = floodOrder(key, stone, options.frame)
    for (const part of keys) seen.add(part)
    let rocky = 0
    for (const part of keys) {
      if (terrainAt(options, coordOf(options.frame, part)) === 'rocky') rocky++
    }
    const coord = coordOf(options.frame, key)
    components.push({
      keys,
      rocky,
      score: rocky * 8 + keys.length + hash2(coord.col, coord.row, options.seed ^ IRON_PICK_SALT) * 3,
    })
  }
  components.sort((a, b) => b.score - a.score || b.keys.length - a.keys.length)
  const tuning = tuningOf(options)
  const target = targetOf(options.land.size, IRON_SHARE, tuning.ironMin, tuning.ironMax)
  for (const component of components) {
    if (component.keys.length < 4) continue
    const allowed = new Set(component.keys)
    const rocky = component.keys.filter(
      (key) => terrainAt(options, coordOf(options.frame, key)) === 'rocky',
    )
    const starts = rocky.length > 0 ? rocky : component.keys
    const start = starts.sort((a, b) => {
      const ca = coordOf(options.frame, a)
      const cb = coordOf(options.frame, b)
      return hash2(cb.col, cb.row, options.seed ^ IRON_PICK_SALT) -
        hash2(ca.col, ca.row, options.seed ^ IRON_PICK_SALT)
    })[0]!
    // 只占石滩本身；不再向草地 / 白地扩，矿点必须落在石头地形里
    return floodOrder(start, allowed, options.frame).slice(
      0,
      Math.min(target, component.keys.length),
    )
  }

  // 没有石滩：选离水最远、没有树的一块空地，做一条小铁脊
  const fallback = new Set<number>()
  for (const key of options.land) if (isOpenLand(options, key)) fallback.add(key)
  return pickZone(options, fallback, target, tuning.ironMin, (coord) =>
    (6 - Math.min(6, waterNeighbors(options, coord))) * 1.2 +
    hash2(coord.col, coord.row, options.seed ^ IRON_PICK_SALT) * 1.5,
  )
}

function placeDeposits(
  options: DepositBuildOptions,
  keys: readonly number[],
  kind: DepositKind,
): DepositPlacement[] {
  const salt = kind === 'clay' ? CLAY_PLACE_SALT : IRON_PLACE_SALT
  return [...keys]
    .sort((a, b) => a - b)
    .map((key) => {
      const coord = coordOf(options.frame, key)
      const rng = mulberry32(mixSeed(options.seed, salt, coord.col, coord.row))
      const center = tileCenter(coord.col, coord.row)
      return {
        kind,
        col: coord.col,
        row: coord.row,
        x: center.x + (rng() - 0.5) * 0.14,
        z: center.z + (rng() - 0.5) * 0.14,
        scale: kind === 'clay' ? (0.40 + rng() * 0.16) * 0.8 : (0.58 + rng() * 0.16) * 1.3,
        yaw: rng() * Math.PI * 2,
        variant: Math.floor(rng() * 0x7fffffff),
        amount: (() => {
          const [min, max] = kind === 'clay' ? CLAY_PER_DEPOSIT : IRON_ORE_PER_DEPOSIT
          const roll = hashUnit(mixSeed(options.seed, AMOUNT_SALT, coord.col, coord.row), AMOUNT_SALT)
          return min + Math.floor(roll * (max - min + 1))
        })(),
      }
    })
}

/** 生成一块新土地的矿点：黏土一片、铁矿一片；主岛不要调用 */
export function buildDeposits(options: DepositBuildOptions): DepositPlacement[] {
  if (options.land.size === 0) return []
  const deposits: DepositPlacement[] = []
  const clay = clayZones(options).flat()
  if (clay.length > 0) deposits.push(...placeDeposits(options, clay, 'clay'))

  const clayKeys = new Set(clay)
  const ironOptions: DepositBuildOptions = {
    ...options,
    forbidden: new Set([...options.forbidden, ...clayKeys]),
  }
  const iron = ironZone(ironOptions)
  if (iron !== null) deposits.push(...placeDeposits(options, iron, 'iron-ore'))
  return deposits.sort((a, b) => a.row - b.row || a.col - b.col)
}
