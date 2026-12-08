/**
 * 内湖：在陆地内部挖 2~3 片湖，按离岸环数分深浅。
 */
import type { TerrainProfile } from '@src/game/core/balance'
import {
  decodeLocalKey,
  hexDistance,
  inFrame,
  largestComponent,
  localKey,
  neighbors,
  type TileCoord,
  type TileFrame,
} from '@src/game/core/hex/coords'
import { hash2, hashUnit, valueNoise } from '@src/game/core/random'
import type { Terrain } from '@src/game/core/hex/terrain'

// —— 内湖调参区：算法沿用 little-hometown 的 carveLakesInLand，只改参数 ——

/** 单片最小格数：也是片数的容量上限（总量 / 单片下限） */
export const LAKE_PATCH_MIN = 8
/** 每片的目标格数：按它算片数（20~35 格两片、36~40 格三片） */
export const LAKE_TILES_PER_PIECE = 14
/** 片数区间：地块上至少两处水，最多三处 */
export const LAKE_PATCH_MIN_COUNT = 2
export const LAKE_PATCH_MAX = 3
/** 湖心尝试次数：第一片 / 后续片 */
export const LAKE_CENTER_ATTEMPTS = [24, 16] as const
/** 湖心之间的最小间距；多片时不互相咬合 */
export const LAKE_CENTER_DISTANCE = 6
/** 深水概率：环 1 / 环 2（环 0 恒浅、环 ≥3 恒深） */
export const LAKE_DEEP_STEP = [0.5, 0.8] as const
/** 形状闸：每格平均要有这么多「水邻居」才算圆团（圆团 ≈3、一格宽的蛇形 ≈1.7） */
export const LAKE_COMPACT_MIN = 2.5

export const LAKE_COUNT_SALT = 0x452821e6
export const LAKE_CENTER_SALT = 0xb5470917
export const LAKE_SPLIT_SALT = 0x1f83d9ab
export const LAKE_SECOND_CENTER_SALT = 0x5be0cd19

export const LAKE_ANGLE_SALT = 0xc19bf174
export const LAKE_SPECKLE_SALT = 0x9b05688c
export const LAKE_DEEP_SALT = 0x8b0e9e75

/**
 * 离「本集合边界」的距离：到最近的非本集合格 / 图外的步数。
 *
 * 两处共用：湖心筛选用它（陆地离地块边缘 ≥2 才有位置挖湖），深浅环号也用它（水格离湖岸多远）。
 * 岸边格（有非本集合邻居）是 0，往里逐圈 +1。
 */
function shoreDistances(frame: TileFrame, cells: ReadonlySet<number>): Map<number, number> {
  const distance = new Map<number, number>()
  const queue: number[] = []

  for (const key of cells) {
    const { col, row } = decodeLocalKey(frame, key)
    let shore = false
    for (const n of neighbors(col, row)) {
      if (!inFrame(frame, n.col, n.row) || !cells.has(localKey(frame, n.col, n.row))) {
        shore = true
        break
      }
    }
    if (shore) {
      distance.set(key, 0)
      queue.push(key)
    }
  }

  for (let head = 0; head < queue.length; head++) {
    const key = queue[head]!
    const next = distance.get(key)! + 1
    const { col, row } = decodeLocalKey(frame, key)
    for (const n of neighbors(col, row)) {
      if (!inFrame(frame, n.col, n.row)) continue
      const nKey = localKey(frame, n.col, n.row)
      if (!cells.has(nKey) || distance.has(nKey)) continue
      distance.set(nKey, next)
      queue.push(nKey)
    }
  }
  return distance
}

/**
 * 从湖心长出一块湖：每一步从 frontier 里挑分数最低的格子。
 *
 * 分数 = 六边距(湖心) + 角向噪声 ±0.75 − 已入湖邻居 × 0.9 + 逐格抖动 ±0.1。
 *
 * 前两项是 little-hometown 的权重（成团 + 小湾不规则）；第三项是本项目加的
 * **紧凑项**：优先填已有的凹口，长出来是「圆团带小湾」，不会伸出一根一根的单格尖角。
 * 逐格抖动压到很小，只用来打散边缘、不让轮廓规整成几何圆。
 */
function growLake(
  frame: TileFrame,
  available: ReadonlySet<number>,
  center: TileCoord,
  target: number,
  seed: number,
): Set<number> {
  const selected = new Set<number>()
  const frontier = new Set<number>()
  const add = (tile: TileCoord): void => {
    const key = localKey(frame, tile.col, tile.row)
    if (!available.has(key) || selected.has(key)) return
    selected.add(key)
    for (const n of neighbors(tile.col, tile.row)) {
      if (!inFrame(frame, n.col, n.row)) continue
      const nKey = localKey(frame, n.col, n.row)
      if (!available.has(nKey) || selected.has(nKey)) continue
      frontier.add(nKey)
    }
  }
  add(center)

  while (selected.size < target && frontier.size > 0) {
    let bestKey = -1
    let bestScore = Infinity
    for (const key of frontier) {
      const tile = decodeLocalKey(frame, key)
      const distance = hexDistance(center, tile)
      const angle = Math.atan2(tile.row - center.row, tile.col - center.col)
      const angular = valueNoise(
        Math.cos(angle) * 2.2 + 13.7,
        Math.sin(angle) * 2.2 + 7.1,
        seed ^ LAKE_ANGLE_SALT,
      )
      const speckle = hash2(tile.col, tile.row, seed ^ LAKE_SPECKLE_SALT)
      // 已经有几个邻居在湖里：越多越优先 —— 填凹口，不长尖角
      let inside = 0
      for (const n of neighbors(tile.col, tile.row)) {
        if (selected.has(localKey(frame, n.col, n.row))) inside++
      }
      const score = distance + (angular - 0.5) * 1.5 - inside * 0.9 + (speckle - 0.5) * 0.2
      if (score < bestScore) {
        bestScore = score
        bestKey = key
      }
    }
    if (bestKey < 0) break
    frontier.delete(bestKey)
    add(decodeLocalKey(frame, bestKey))
  }
  return selected
}

/**
 * 长出来的湖够不够「胖」：按水格间的相邻次数判定。
 *
 * 圆团每格平均有 3 个以上的邻居（7 格花 ≈ 3.4），一条一格宽的蛇形只有 1.7 左右。
 * 卡在窄缝里长出来的蛇形湖看起来像一道沟，不如退回换个湖心再长。
 */
function isCompactLake(frame: TileFrame, lake: ReadonlySet<number>): boolean {
  let links = 0
  for (const key of lake) {
    const { col, row } = decodeLocalKey(frame, key)
    for (const n of neighbors(col, row)) {
      if (lake.has(localKey(frame, n.col, n.row))) links++
    }
  }
  return links >= lake.size * LAKE_COMPACT_MIN
}

/** 湖外一圈：第二片湖不能贴着第一片 */
function blockedLakeCells(frame: TileFrame, lakes: readonly ReadonlySet<number>[]): Set<number> {
  const blocked = new Set<number>()
  for (const lake of lakes) {
    for (const key of lake) {
      blocked.add(key)
      const { col, row } = decodeLocalKey(frame, key)
      for (const n of neighbors(col, row)) {
        if (inFrame(frame, n.col, n.row)) blocked.add(localKey(frame, n.col, n.row))
      }
    }
  }
  return blocked
}

/** 挖掉这几片湖之后，陆地仍是一整块 */
function keepsLandWhole(
  frame: TileFrame,
  land: ReadonlySet<number>,
  lakes: readonly ReadonlySet<number>[],
): boolean {
  const remaining = new Set(land)
  for (const lake of lakes) for (const key of lake) remaining.delete(key)
  return largestComponent(remaining, frame).size === remaining.size
}

/** 总量按 0.4~0.6 的随机份额切给各片，剩余不足时保每片 ≥ LAKE_PATCH_MIN */
function lakeSplitTargets(count: number, total: number, seed: number): number[] {
  const targets: number[] = []
  let remaining = total
  for (let index = 0; index < count; index++) {
    const left = count - index
    if (left === 1) {
      targets.push(remaining)
      break
    }
    const fraction = 0.4 + hashUnit(seed ^ Math.imul(index, 0x9e3779b9), LAKE_SPLIT_SALT) * 0.2
    const target = Math.max(
      LAKE_PATCH_MIN,
      Math.min(
        remaining - LAKE_PATCH_MIN * (left - 1),
        Math.round(remaining * fraction),
      ),
    )
    targets.push(target)
    remaining -= target
  }
  return targets
}

/** 环号 → 深水概率：岸边恒浅，环 1 / 2 按 LAKE_DEEP_STEP，更深的环全深 */
function deepChance(ring: number): number {
  if (ring === 0) return 0
  if (ring === 1) return LAKE_DEEP_STEP[0]
  if (ring === 2) return LAKE_DEEP_STEP[1]
  return 1
}

/**
 * 在陆地上挖 2~3 片内湖，把深浅写进地形。
 *
 * 湖心只取离海岸 ≥2 的格（湖不贴着地块边缘破口），按「离岸远 + 近地块重心 + 噪声」排序；
 * 从湖心用 `growLake` 长到目标格数，长不满就换下一个湖心；每片放完都要校验
 * 「挖掉之后陆地仍连通」。多片时后一片绕开前一片及其一圈隔离带，片心相距 ≥6。
 *
 * 深浅在湖内按离岸环号分：环 0 恒 `lake`，环 1 / 2 分别有 50% / 80% 的格转 `deeplake`，
 * 环 ≥3 全深 —— 岸边浅、越往里越深，中间两环是斑驳的交界。
 */
export function carveLakes(
  frame: TileFrame,
  land: ReadonlySet<number>,
  terrain: Map<number, Terrain>,
  seed: number,
  profile: TerrainProfile,
): void {
  const [minTiles, maxTiles] = profile.lakeTiles
  const total = minTiles + Math.floor(hashUnit(seed, LAKE_COUNT_SALT) * (maxTiles - minTiles + 1))

  const distances = shoreDistances(frame, land)
  const interior = [...land]
    .filter((key) => (distances.get(key) ?? 0) >= 2)
    .sort((a, b) => a - b)
  if (interior.length < LAKE_PATCH_MIN) return
  const interiorSet = new Set(interior)

  let sumCol = 0
  let sumRow = 0
  for (const key of land) {
    const { col, row } = decodeLocalKey(frame, key)
    sumCol += col
    sumRow += row
  }
  const centroid = { col: sumCol / land.size, row: sumRow / land.size }

  const candidates = interior
    .map((key) => {
      const tile = decodeLocalKey(frame, key)
      const score =
        (distances.get(key) ?? 0) * 1.4 -
        hexDistance(tile, centroid) * 0.35 +
        (hash2(tile.col, tile.row, seed ^ LAKE_CENTER_SALT) - 0.5) * 2.2
      return { key, tile, score }
    })
    .sort((a, b) => b.score - a.score)
  const firstCandidates = candidates.slice(0, LAKE_CENTER_ATTEMPTS[0])

  const count = Math.max(
    LAKE_PATCH_MIN_COUNT,
    Math.min(
      LAKE_PATCH_MAX,
      Math.round(total / LAKE_TILES_PER_PIECE),
      Math.floor(total / LAKE_PATCH_MIN),
    ),
  )

  /** n 片布局；第一片换湖心重试（后面的片会被第一片的位置限制住） */
  const tryLayout = (pieces: number): Set<number>[] | null => {
    const targets = lakeSplitTargets(pieces, total, seed)
    for (const first of firstCandidates) {
      const placed: Set<number>[] = []
      let ok = true

      for (let index = 0; index < pieces && ok; index++) {
        const target = targets[index]!
        if (index === 0) {
          const lake = growLake(frame, interiorSet, first.tile, target, seed)
          if (lake.size !== target || !isCompactLake(frame, lake) || !keepsLandWhole(frame, land, [lake])) {
            ok = false
            break
          }
          placed.push(lake)
          continue
        }

        const blocked = blockedLakeCells(frame, placed)
        const available = new Set(interior.filter((key) => !blocked.has(key)))
        const ordered = interior
          .filter((key) => !blocked.has(key))
          .map((key) => {
            const tile = decodeLocalKey(frame, key)
            let gap = Infinity
            for (const lake of placed) {
              for (const placedKey of lake) {
                gap = Math.min(gap, hexDistance(tile, decodeLocalKey(frame, placedKey)))
              }
            }
            const score =
              gap * 0.8 +
              (distances.get(key) ?? 0) * 0.4 +
              (hash2(tile.col, tile.row, seed ^ LAKE_SECOND_CENTER_SALT) - 0.5) * 2
            return { tile, gap, score }
          })
          .filter((candidate) => candidate.gap >= LAKE_CENTER_DISTANCE)
          .sort((a, b) => b.score - a.score)

        let done: Set<number> | null = null
        for (const candidate of ordered.slice(0, LAKE_CENTER_ATTEMPTS[1])) {
          const lake = growLake(frame, available, candidate.tile, target, seed)
          if (
            lake.size !== target ||
            !isCompactLake(frame, lake) ||
            !keepsLandWhole(frame, land, [...placed, lake])
          ) {
            continue
          }
          done = lake
          break
        }
        if (!done) ok = false
        else placed.push(done)
      }

      if (ok && placed.length === pieces) return placed
    }
    return null
  }

  // 片数凑不齐就逐级退片；一片都放不下就这块地没有湖
  for (let pieces = count; pieces >= 1; pieces--) {
    const lakes = tryLayout(pieces)
    if (!lakes) continue
    for (const lake of lakes) {
      const rings = shoreDistances(frame, lake)
      let deepest: { key: number; ring: number } | null = null
      let deepCount = 0
      for (const key of lake) {
        const ring = rings.get(key) ?? 0
        const chance = deepChance(ring)
        const { col, row } = decodeLocalKey(frame, key)
        const deep = chance > 0 && hash2(col, row, seed ^ LAKE_DEEP_SALT) < chance
        terrain.set(key, deep ? 'deeplake' : 'lake')
        if (deep) deepCount++
        if (deepest === null || ring > deepest.ring) deepest = { key, ring }
      }
      // 整片都没抽到深水时，把最里面那一格压成深水：湖心总得有点深色，
      // 否则小湖看起来就是一滩平水（环概率本身照旧，只兜这一格）
      if (deepCount === 0 && deepest !== null && deepest.ring > 0) {
        terrain.set(deepest.key, 'deeplake')
      }
    }
    return
  }
}
