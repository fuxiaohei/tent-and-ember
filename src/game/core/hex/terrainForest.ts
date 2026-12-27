/**
 * 林地与光晕：林片中心的挑选、小径连接，以及林地外圈的光晕铺色。
 */
import {
  FLAT_SHARE_MAX,
  FLAT_SHARE_MIN,
  type TerrainProfile,
} from '@src/game/core/balance'
import {
  decodeLocalKey,
  hexDistance,
  inFrame,
  localKey,
  neighborCoord,
  neighbors,
  type TileCoord,
  type TileFrame,
} from '@src/game/core/hex/coords'
import { hash2, mixSeed, mulberry32, shuffle, valueNoise } from '@src/game/core/random'
import { isWaterTerrain, landNeighborCount, type Terrain } from '@src/game/core/hex/terrain'

// —— 地形调参区：改分布先动这里，全部沿用 little-hometown 的值。
//     密度与构成数量（每片林、石滩 / 湖的总格数、白地占比）在 `core/balance.ts` ——

/** 林片中心之间至少隔几格；凑不满时依次放宽 */
export const CENTER_DISTANCE_STEPS = [7, 6, 5] as const

/** 每片最多连出几条小径 */
export const LINKS_PER_PATCH = 2
/** 超过这个距离的林片不再连线，避免横穿整块地的长线 */
export const MAX_LINK_DISTANCE = 10
/** 小径最长绕行格数，超过就放弃这条边 */
export const MAX_LINK_PATH = 16

/** 密林半径 = 基础 + 噪声幅度，让林缘不规则 */
export const DENSE_RADIUS = 1.0
export const DENSE_NOISE = 1.3
/** 疏林半径（含小径所在的环） */
export const SPARSE_RADIUS = 2.15
export const SPARSE_NOISE = 1.45

/** 光晕评分阈值：低于它算 meadow。2.8 最多自然铺到林地外第 3 圈 */
export const HALO_MEADOW = 2.8

// 各域盐值：换任一个都等于换一张图
export const CENTER_SALT = 0x1f123bb5
export const EDGE_SALT = 0x3c6ef372
export const PATH_SALT = 0x6a09e667
export const HALO_BLOB_A_SALT = 0x9e3779b9
export const HALO_BLOB_B_SALT = 0x51ed270b
export const HALO_SPECKLE_SALT = 0x85ebca6b

/** 在陆地上选林片中心：优先内部格，随机打散后按最小间距贪心挑 */
export function placeCenters(
  frame: TileFrame,
  tiles: readonly TileCoord[],
  land: ReadonlySet<number>,
  seed: number,
  profile: TerrainProfile,
): TileCoord[] {
  const target = Math.max(
    profile.forestPatchMin,
    Math.min(profile.forestPatchMax, Math.round(tiles.length / profile.forestPerPatch)),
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
export function linkCenters(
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
 * 林地外圈光晕：距离定基准，再用低频噪声 + 逐格抖动打散同心圈。
 *
 * 先按固定阈值铺满「自然地长出来」的浅绿；白底还超过地块留白上限时，
 * 再按同一套评分从低到高补格子 —— 补的位置都贴着已有的绿，形状仍是噪声咬边，
 * 不会是一圈规规矩矩的外扩。这样每块地的白色空地占比都落在 `FLAT_SHARE_MIN`~`FLAT_SHARE_MAX`。
 */
export function applyHalo(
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
