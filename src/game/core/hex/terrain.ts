/**
 * 地表地形分布：白底上一片一片的绿地，藕断丝连；上面再落 3 片石滩。
 *
 * 绿地算法照搬 little-hometown 的 `core/terrain/forest.ts`（林片中心 → 密/疏 → 小径 → 光晕），
 * 石滩照搬同项目的 `core/terrain/rocks.ts`（总数/片数 → 挑片心 → 评分生长 → 间隔环），
 * 内湖照搬同项目的 `core/hex/island.ts`（离边缘筛内部 → 湖心评分 → 评分生长 → 连通校验），
 * 但产物不是「森林覆盖 + 树木 + 石头模型」，而是**每格一个地形**：
 *
 *   forest  深绿：密林核心       ← 到最近林片中心 ≤ 密林半径（原 密林底板）
 *   grass   中绿：疏林带 / 小径   ← ≤ 疏林半径（原 疏林底板）
 *   meadow  浅绿：光晕区         ← 林地外 1~2 圈里评分够低的格（原 光晕 lv2）
 *   rocky   深暖灰：岩床         ← 石滩片心那一格（原 石头 cover = many）
 *   gravel  浅暖灰：砾石边       ← 石片里其余所有格（原 cover = few）
 *   lake    浅蓝：浅水           ← 湖岸一圈 + 环 1 / 2 里没转深的格（原版 lake 的浅色档）
 *   deeplake 深蓝：深水          ← 湖内按离岸环数 50% / 80% / 100% 转深
 *   flat    白底：其余地块（项目现有默认地形，颜色不变）
 *
 * 原版光晕有 3 圈，这里只用 2 圈：第三圈留在 flat 白底上，地块才有空地。
 * 只产出数据，不依赖 three / DOM；同一个 seed 永远同一张图（无 `Math.random`）。
 */

import {
  decodeLocalKey,
  hexDistance,
  inFrame,
  largestComponent,
  localKey,
  neighborCoord,
  neighbors,
  type TileCoord,
  type TileFrame,
} from '@src/game/core/hex/coords'
import { hash2, hashUnit, mixSeed, mulberry32, shuffle, valueNoise } from '@src/game/core/random'

/**
 * 地形：前四档是由疏到密的绿阶，后两档是石滩（岩床 / 砾石边），最后两档是湖。
 */
export type Terrain =
  | 'flat'
  | 'meadow'
  | 'grass'
  | 'forest'
  | 'rocky'
  | 'gravel'
  | 'lake'
  | 'deeplake'

/**
 * 由疏到密的唯一顺序：前四档是绿阶，石头、水接在后面（不参与绿阶的档位比较）。
 */
export const TERRAIN_ORDER: readonly Terrain[] = [
  'flat',
  'meadow',
  'grass',
  'forest',
  'rocky',
  'gravel',
  'lake',
  'deeplake',
]

/** 是不是水：浅湖与深湖在树、石头、光晕、地面元素里一视同仁 */
export function isWaterTerrain(terrain: Terrain | undefined): boolean {
  return terrain === 'lake' || terrain === 'deeplake'
}

// —— 地形调参区：改分布先动这里，全部沿用 little-hometown 的值 ——

/** 平均多少个陆地格选一个林片中心 */
const LAND_PER_PATCH = 90

/** 林片数下限 / 上限 */
const PATCH_MIN = 5
const PATCH_MAX = 16

/** 林片中心之间至少隔几格；凑不满时依次放宽 */
const CENTER_DISTANCE_STEPS = [7, 6, 5] as const

/** 每片最多连出几条小径 */
const LINKS_PER_PATCH = 2
/** 超过这个距离的林片不再连线，避免横穿整块地的长线 */
const MAX_LINK_DISTANCE = 10
/** 小径最长绕行格数，超过就放弃这条边 */
const MAX_LINK_PATH = 16

/** 密林半径 = 基础 + 噪声幅度，让林缘不规则 */
const DENSE_RADIUS = 1.0
const DENSE_NOISE = 1.3
/** 疏林半径（含小径所在的环） */
const SPARSE_RADIUS = 2.15
const SPARSE_NOISE = 1.45

/** 光晕评分阈值：低于它算 meadow。2.8 最多自然铺到林地外第 3 圈 */
const HALO_MEADOW = 2.8
/** 地块留白上限：白色空地超过这个比例，就按光晕评分从近到远补成 meadow */
const FLAT_SHARE_MAX = 0.32
/** 地块留白下限：石滩会吃掉白地，白地不足这个比例时把最外缘的 meadow 还回 flat */
const FLAT_SHARE_MIN = 0.25

// —— 石滩调参区：算法沿用 little-hometown 的 rocks.ts，只改参数 ——

/** 石片总格数区间（陆地 ~590 格时约 4.2%~5.9%，3 片均分成每片 8~12 格） */
const STONE_TILES: readonly [number, number] = [25, 35]
/** 石片片数：固定 3 处，不随 seed 变 */
const STONE_PATCH_COUNT = 3
/** 每片格数下限：片心占 1 格岩床，剩下至少 2 格才排得出砾石边 */
const STONE_PATCH_MIN = 3
/** 片心之间的最小间距；凑不满时依次放宽（空格避免两片粘成一条石头带） */
const STONE_CENTER_DISTANCE_STEPS = [7, 6, 5, 4] as const

// —— 内湖调参区：算法沿用 little-hometown 的 carveLakesInLand，只改参数 ——

/** 湖总格数区间（陆地 ~590 格时约 3.4%~6.8%） */
const LAKE_TILES: readonly [number, number] = [20, 40]
/** 单片最小格数：也是片数的容量上限（总量 / 单片下限） */
const LAKE_PATCH_MIN = 8
/** 每片的目标格数：按它算片数（20~35 格两片、36~40 格三片） */
const LAKE_TILES_PER_PIECE = 14
/** 片数区间：地块上至少两处水，最多三处 */
const LAKE_PATCH_MIN_COUNT = 2
const LAKE_PATCH_MAX = 3
/** 湖心尝试次数：第一片 / 后续片 */
const LAKE_CENTER_ATTEMPTS = [24, 16] as const
/** 湖心之间的最小间距；多片时不互相咬合 */
const LAKE_CENTER_DISTANCE = 6
/** 深水概率：环 1 / 环 2（环 0 恒浅、环 ≥3 恒深） */
const LAKE_DEEP_STEP = [0.5, 0.8] as const
/** 形状闸：每格平均要有这么多「水邻居」才算圆团（圆团 ≈3、一格宽的蛇形 ≈1.7） */
const LAKE_COMPACT_MIN = 2.5

// 各域盐值：换任一个都等于换一张图
const CENTER_SALT = 0x1f123bb5
const EDGE_SALT = 0x3c6ef372
const PATH_SALT = 0x6a09e667
const HALO_BLOB_A_SALT = 0x9e3779b9
const HALO_BLOB_B_SALT = 0x51ed270b
const HALO_SPECKLE_SALT = 0x85ebca6b
const STONE_COUNT_SALT = 0x510e527f
const STONE_CENTER_SALT = 0x243f6a88
const STONE_GROW_SALT = 0xb7e15162
const STONE_SPECKLE_SALT = 0xdeadbeef
const LAKE_COUNT_SALT = 0x452821e6
const LAKE_CENTER_SALT = 0xb5470917
const LAKE_SPLIT_SALT = 0x1f83d9ab
const LAKE_SECOND_CENTER_SALT = 0x5be0cd19

const LAKE_ANGLE_SALT = 0xc19bf174
const LAKE_SPECKLE_SALT = 0x9b05688c
const LAKE_DEEP_SALT = 0x8b0e9e75

export interface TerrainTile extends TileCoord {
  readonly terrain: Terrain
}

export interface TerrainMap {
  /** 地块内的地形格，按坐标升序 */
  readonly tiles: readonly TerrainTile[]
  /** 按坐标取地形；地块外与帧外返回 undefined */
  terrainAt(col: number, row: number): Terrain | undefined
}

/** 一格有几个陆地邻居（越靠地块内部越像林片中心） */
function landNeighborCount(
  frame: TileFrame,
  land: ReadonlySet<number>,
  tile: TileCoord,
): number {
  let count = 0
  for (const n of neighbors(tile.col, tile.row)) {
    if (inFrame(frame, n.col, n.row) && land.has(localKey(frame, n.col, n.row))) count++
  }
  return count
}

/** 在陆地上选林片中心：优先内部格，随机打散后按最小间距贪心挑 */
function placeCenters(
  frame: TileFrame,
  tiles: readonly TileCoord[],
  land: ReadonlySet<number>,
  seed: number,
): TileCoord[] {
  const target = Math.max(
    PATCH_MIN,
    Math.min(PATCH_MAX, Math.round(tiles.length / LAND_PER_PATCH)),
  )
  const interior = tiles.filter((tile) => landNeighborCount(frame, land, tile) >= 4)
  const pool = interior.length >= target ? interior : tiles
  const ordered = shuffle(pool, mulberry32(mixSeed(seed, CENTER_SALT)))

  const centers: TileCoord[] = []
  for (const minDistance of CENTER_DISTANCE_STEPS) {
    for (const tile of ordered) {
      if (centers.length >= target) return centers
      if (centers.some((center) => hexDistance(center, tile) < minDistance)) continue
      centers.push(tile)
    }
  }
  return centers
}

/** 陆地上的最短路径（同长度时按格子哈希轮转邻居方向，小径不会全是直线） */
function findLandPath(
  frame: TileFrame,
  from: TileCoord,
  to: TileCoord,
  land: ReadonlySet<number>,
  seed: number,
): TileCoord[] {
  const start = localKey(frame, from.col, from.row)
  const goal = localKey(frame, to.col, to.row)
  if (!land.has(start) || !land.has(goal)) return []

  const parent = new Map<number, number>()
  const queue = [start]
  parent.set(start, -1)

  for (let head = 0; head < queue.length; head++) {
    const key = queue[head]!
    if (key === goal) break
    const { col, row } = decodeLocalKey(frame, key)
    const rotation = Math.floor(hash2(col, row, seed ^ PATH_SALT) * 6)
    for (let i = 0; i < 6; i++) {
      const n = neighborCoord(col, row, (rotation + i) % 6)
      if (!inFrame(frame, n.col, n.row)) continue
      const nKey = localKey(frame, n.col, n.row)
      if (!land.has(nKey) || parent.has(nKey)) continue
      parent.set(nKey, key)
      queue.push(nKey)
    }
  }

  if (!parent.has(goal)) return []
  const path: TileCoord[] = []
  for (let key: number | undefined = goal; key !== undefined && key !== -1; key = parent.get(key)) {
    path.push(decodeLocalKey(frame, key))
  }
  return path.reverse()
}

/** 用一格宽的中绿小径连接相邻林片：藕断丝连的那根丝 */
function linkCenters(
  frame: TileFrame,
  centers: readonly TileCoord[],
  land: ReadonlySet<number>,
  terrain: Map<number, Terrain>,
  seed: number,
): void {
  const edges = new Set<string>()
  for (let i = 0; i < centers.length; i++) {
    const nearest = centers
      .map((center, index) => ({ center, index, distance: hexDistance(centers[i]!, center) }))
      .filter((entry) => entry.index !== i && entry.distance <= MAX_LINK_DISTANCE)
      .sort((a, b) => a.distance - b.distance || a.index - b.index)
      .slice(0, LINKS_PER_PATCH)

    for (const { index } of nearest) {
      const a = Math.min(i, index)
      const b = Math.max(i, index)
      const edgeKey = `${a}:${b}`
      if (edges.has(edgeKey)) continue
      edges.add(edgeKey)

      const path = findLandPath(frame, centers[a]!, centers[b]!, land, mixSeed(seed, a, b))
      if (path.length === 0 || path.length > MAX_LINK_PATH + 1) continue
      // 小径是中间那档；穿过密林核心时保持深绿（小径在深林里断开）
      for (const tile of path) {
        const key = localKey(frame, tile.col, tile.row)
        if (terrain.get(key) !== 'forest') terrain.set(key, 'grass')
      }
    }
  }
}

/**
 * 从片心长出一片石滩：每一步从 frontier 里挑分数最低的格子。
 *
 * 分数 = 六边距 + 噪声 ±0.55 + 逐格抖动 ±0.175（沿用 little-hometown 的权重）：
 * 距离主导保证成片，噪声和抖动把边缘咬出豁口 —— 长出来是毛糙的一坨，不是一个圆。
 */
function growStonePatch(
  frame: TileFrame,
  land: ReadonlySet<number>,
  terrain: ReadonlyMap<number, Terrain>,
  blocked: ReadonlySet<number>,
  center: TileCoord,
  target: number,
  seed: number,
): Set<number> {
  /** 石滩只吃空地：密林与水格不选、也不作为邻居扩展 —— 不掏空林子、不填湖 */
  const usable = (key: number): boolean =>
    land.has(key) &&
    !blocked.has(key) &&
    terrain.get(key) !== 'forest' &&
    !isWaterTerrain(terrain.get(key))
  const selected = new Set<number>()
  const frontier = new Set<number>()
  const add = (tile: TileCoord): void => {
    const key = localKey(frame, tile.col, tile.row)
    if (!usable(key) || selected.has(key)) return
    selected.add(key)
    for (const n of neighbors(tile.col, tile.row)) {
      if (!inFrame(frame, n.col, n.row)) continue
      const nKey = localKey(frame, n.col, n.row)
      if (!usable(nKey) || selected.has(nKey)) continue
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
      const noise = valueNoise(tile.col * 0.52 + 4.1, tile.row * 0.52 + 7.3, seed ^ STONE_GROW_SALT)
      const speckle = hash2(tile.col, tile.row, seed ^ STONE_SPECKLE_SALT)
      const score = distance + (noise - 0.5) * 1.1 + (speckle - 0.5) * 0.35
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
 * 在陆地上落下 3 片石滩，盖过已有的绿地。
 *
 * 总数抽一次哈希（`STONE_TILES` 区间），按 3 片均分、余数给前列；每片找一个片心，
 * 从片心长出目标格数 —— 长不满 `STONE_PATCH_MIN` 就放宽间距、下调目标，再换下一个中心。
 * 片心那一格是 `rocky`（露头的岩床），其余是 `gravel`（砾石边）。
 * 片心挑「陆地内部、不是密林」的格：石滩开在林间空地上，不把整片林子掏空。
 * 选定后把周围一圈标记为 blocked，两片之间至少空一格。
 *
 * 返回片心列表；地形改写进 `terrain`（片心 `rocky`、其余 `gravel`）。
 */
function carveStones(
  frame: TileFrame,
  tiles: readonly TileCoord[],
  land: ReadonlySet<number>,
  terrain: Map<number, Terrain>,
  seed: number,
): TileCoord[] {
  if (tiles.length < STONE_TILES[0]) return []

  const [minTiles, maxTiles] = STONE_TILES
  const total =
    minTiles + Math.floor(hashUnit(seed, STONE_COUNT_SALT) * (maxTiles - minTiles + 1))
  // 目标格数按片均分，余数分给前列（25 → 9/8/8，35 → 12/12/11，31 → 11/10/10）
  const base = Math.floor(total / STONE_PATCH_COUNT)
  const extra = total % STONE_PATCH_COUNT
  const targets = Array.from({ length: STONE_PATCH_COUNT }, (_, index) => base + (index < extra ? 1 : 0))

  /** 不是密林、不是水：石滩开在林间空地上，长的时候也无法穿过 forest 与湖 */
  const open = tiles.filter((tile) => {
    const value = terrain.get(localKey(frame, tile.col, tile.row))
    return value !== 'forest' && !isWaterTerrain(value)
  })
  // 优先内部格（≥4 个陆地邻居），片子才好摊开；地块太碎就退到全部空地格
  const interior = open.filter((tile) => landNeighborCount(frame, land, tile) >= 4)
  const candidates = shuffle(
    interior.length >= STONE_PATCH_COUNT ? interior : open,
    mulberry32(mixSeed(seed, STONE_CENTER_SALT)),
  )

  const blocked = new Set<number>()
  const centers: TileCoord[] = []

  for (const target of targets) {
    let placed: Set<number> | null = null
    let placedCenter: TileCoord | null = null

    // 目标格数可以逐格下调到下限；间距逐级放宽 —— 都不行就少一片
    for (let size = target; size >= STONE_PATCH_MIN && placed === null; size--) {
      for (const minDistance of STONE_CENTER_DISTANCE_STEPS) {
        for (const center of candidates) {
          const centerKey = localKey(frame, center.col, center.row)
          if (blocked.has(centerKey)) continue
          if (centers.some((chosen) => hexDistance(chosen, center) < minDistance)) continue
          const patch = growStonePatch(frame, land, terrain, blocked, center, size, seed)
          if (patch.size < size) continue
          placed = patch
          placedCenter = center
          break
        }
        if (placed !== null) break
      }
    }

    if (placed === null || placedCenter === null) continue
    centers.push(placedCenter)
    for (const key of placed) {
      const { col, row } = decodeLocalKey(frame, key)
      const distance = hexDistance(placedCenter, { col, row })
      terrain.set(key, distance === 0 ? 'rocky' : 'gravel')
      blocked.add(key)
    }
    // 留一格空隙：两片石滩之间至少隔一格绿地，不粘成一条石头带
    for (const key of placed) {
      const { col, row } = decodeLocalKey(frame, key)
      for (const n of neighbors(col, row)) {
        if (inFrame(frame, n.col, n.row)) blocked.add(localKey(frame, n.col, n.row))
      }
    }
  }

  return centers
}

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
function carveLakes(
  frame: TileFrame,
  land: ReadonlySet<number>,
  terrain: Map<number, Terrain>,
  seed: number,
): void {
  const [minTiles, maxTiles] = LAKE_TILES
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

/**
 * 林地外圈光晕：距离定基准，再用低频噪声 + 逐格抖动打散同心圈。
 *
 * 先按固定阈值铺满「自然地长出来」的浅绿；白底还超过地块留白上限时，
 * 再按同一套评分从低到高补格子 —— 补的位置都贴着已有的绿，形状仍是噪声咬边，
 * 不会是一圈规规矩矩的外扩。这样每块地的白色空地都落在 25%~35%。
 */
function applyHalo(
  frame: TileFrame,
  land: ReadonlySet<number>,
  terrain: Map<number, Terrain>,
  seed: number,
): void {
  // 石滩与湖面都是成片的地面：既不作为光晕的种子，也不让光晕从它们身上穿过去
  const isBlocked = (key: number): boolean => {
    const value = terrain.get(key)
    return value === 'rocky' || value === 'gravel' || isWaterTerrain(value)
  }

  const distance = new Map<number, number>()
  const queue: number[] = []
  for (const [key, value] of terrain) {
    if (value !== 'forest' && value !== 'grass') continue
    distance.set(key, 0)
    queue.push(key)
  }

  // BFS 不限圈数：离林地多远都记下来，白底补绿时要按距离排序
  for (let head = 0; head < queue.length; head++) {
    const key = queue[head]!
    const next = distance.get(key)! + 1
    const { col, row } = decodeLocalKey(frame, key)
    for (const n of neighbors(col, row)) {
      if (!inFrame(frame, n.col, n.row)) continue
      const nKey = localKey(frame, n.col, n.row)
      if (!land.has(nKey) || distance.has(nKey) || isBlocked(nKey)) continue
      distance.set(nKey, next)
      queue.push(nKey)
    }
  }

  const scores: Array<[number, number]> = []
  for (const [key, d] of distance) {
    if (d === 0) continue
    const { col, row } = decodeLocalKey(frame, key)
    const blob =
      valueNoise(col * 0.26 + 3.1, row * 0.26 + 5.7, seed ^ HALO_BLOB_A_SALT) * 0.72 +
      valueNoise(col * 0.61 + 1.9, row * 0.61 + 8.3, seed ^ HALO_BLOB_B_SALT) * 0.28
    const speckle = hash2(col, row, seed ^ HALO_SPECKLE_SALT)
    const score = d + (blob - 0.5) * 1.5 + (speckle - 0.5) * 0.6
    scores.push([key, score])
    if (score < HALO_MEADOW) terrain.set(key, 'meadow')
  }

  let flat = 0
  for (const key of land) if (terrain.get(key) === 'flat') flat++
  const limit = Math.floor(land.size * FLAT_SHARE_MAX)
  // 离林地最近、噪声也最偏绿的白底先补：补出来的仍是成片的浅绿，不是散点
  scores.sort((a, b) => a[1] - b[1])
  if (flat > limit) {
    for (const [key] of scores) {
      if (flat <= limit) break
      if (terrain.get(key) !== 'flat') continue
      terrain.set(key, 'meadow')
      flat--
    }
  }

  // 石滩会吃掉白地，白地不足下限时把最外缘（评分最高）的 meadow 还回 flat
  const floor = Math.ceil(land.size * FLAT_SHARE_MIN)
  for (let index = scores.length - 1; index >= 0 && flat < floor; index--) {
    const key = scores[index]![0]
    if (terrain.get(key) !== 'meadow') continue
    terrain.set(key, 'flat')
    flat++
  }
}

/**
 * 构建地形分布：地块格集合（帧内局部键）→ 每格一个地形。
 *
 * 输入顺序不影响结果：内部按局部键排序，ECS 查询顺序与测试传参顺序都无所谓。
 */
export function buildTerrain(
  frame: TileFrame,
  land: ReadonlySet<number>,
  seed: number,
): TerrainMap {
  const tiles: TileCoord[] = [...land]
    .sort((a, b) => a - b)
    .map((key) => decodeLocalKey(frame, key))
  if (tiles.length === 0) {
    return { tiles: [], terrainAt: () => undefined }
  }

  const landSet = new Set(tiles.map((tile) => localKey(frame, tile.col, tile.row)))
  const centers = placeCenters(frame, tiles, landSet, seed)
  const terrain = new Map<number, Terrain>()

  for (const tile of tiles) {
    let nearest = Infinity
    for (const center of centers) nearest = Math.min(nearest, hexDistance(center, tile))

    const edgeNoise = valueNoise(tile.col * 0.42 + 3.7, tile.row * 0.42 + 8.2, seed ^ EDGE_SALT)
    const denseRadius = DENSE_RADIUS + DENSE_NOISE * edgeNoise
    const sparseRadius = SPARSE_RADIUS + SPARSE_NOISE * edgeNoise
    const key = localKey(frame, tile.col, tile.row)
    if (nearest <= denseRadius) terrain.set(key, 'forest')
    else if (nearest <= sparseRadius) terrain.set(key, 'grass')
    else terrain.set(key, 'flat')
  }

  linkCenters(frame, centers, landSet, terrain, seed)
  // 内湖盖过绿地：石滩与光晕都要绕开水格
  carveLakes(frame, landSet, terrain, seed)
  // 石滩盖过绿地：先落石滩，光晕和白地补绿都要绕开它
  carveStones(frame, tiles, landSet, terrain, seed)
  applyHalo(frame, landSet, terrain, seed)

  const output: TerrainTile[] = tiles.map((tile) => ({
    ...tile,
    terrain: terrain.get(localKey(frame, tile.col, tile.row)) ?? 'flat',
  }))

  return {
    tiles: output,
    terrainAt: (col, row) => {
      if (!inFrame(frame, col, row)) return undefined
      const key = localKey(frame, col, row)
      return landSet.has(key) ? (terrain.get(key) ?? 'flat') : undefined
    },
  }
}
