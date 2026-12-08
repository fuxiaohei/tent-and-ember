/**
 * 石滩：在林间空地上落 3 片石滩，片心岩床、其余砾石边。
 */
import type { TerrainProfile } from '@src/game/core/balance'
import {
  decodeLocalKey,
  hexDistance,
  inFrame,
  localKey,
  neighbors,
  type TileCoord,
  type TileFrame,
} from '@src/game/core/hex/coords'
import { hash2, hashUnit, mixSeed, mulberry32, shuffle, valueNoise } from '@src/game/core/random'
import { isWaterTerrain, landNeighborCount, type Terrain } from '@src/game/core/hex/terrain'

// —— 石滩调参区：算法沿用 little-hometown 的 rocks.ts，只改参数 ——

/** 石片片数：固定 3 处，不随 seed 变 */
export const STONE_PATCH_COUNT = 3
/** 每片格数下限：片心占 1 格岩床，剩下至少 2 格才排得出砾石边 */
export const STONE_PATCH_MIN = 3
/** 片心之间的最小间距；凑不满时依次放宽（空格避免两片粘成一条石头带） */
export const STONE_CENTER_DISTANCE_STEPS = [7, 6, 5, 4] as const

export const STONE_COUNT_SALT = 0x510e527f
export const STONE_CENTER_SALT = 0x243f6a88
export const STONE_GROW_SALT = 0xb7e15162
export const STONE_SPECKLE_SALT = 0xdeadbeef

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
 * 总数抽一次哈希（`stoneTiles` 区间），按 3 片均分、余数给前列；每片找一个片心，
 * 从片心长出目标格数 —— 长不满 `STONE_PATCH_MIN` 就放宽间距、下调目标，再换下一个中心。
 * 片心那一格是 `rocky`（露头的岩床），其余是 `gravel`（砾石边）。
 * 片心挑「陆地内部、不是密林」的格：石滩开在林间空地上，不把整片林子掏空。
 * 选定后把周围一圈标记为 blocked，两片之间至少空一格。
 *
 * 返回片心列表；地形改写进 `terrain`（片心 `rocky`、其余 `gravel`）。
 */
export function carveStones(
  frame: TileFrame,
  tiles: readonly TileCoord[],
  land: ReadonlySet<number>,
  terrain: Map<number, Terrain>,
  seed: number,
  profile: TerrainProfile,
): TileCoord[] {
  if (tiles.length < profile.stoneTiles[0]) return []

  const [minTiles, maxTiles] = profile.stoneTiles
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
