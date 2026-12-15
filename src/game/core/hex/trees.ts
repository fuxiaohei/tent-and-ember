/**
 * 树木分布：地形 → 这一格种不种树、种的是密林还是疏林。
 *
 *   forest  整片都长树：90% 密林（深色）、10% 疏林（浅色）—— 每格几棵见 `core/balance.ts`
 *   grass   70% 有疏林，30% 空地
 *   meadow  20% 有疏林，80% 空地
 *   rocky   岩床，不种
 *   gravel  砾石边，不种
 *   flat    不种
 *
 * 比例不变，但**按片长、不按格掷骰子**：草地/草甸从随机一格起头，
 * 之后每一步都有 GROW_CHANCE 的概率接着长在已选中格的旁边（深度优先，
 * 优先沿同一条线走），凑够目标格数再换下一片。于是树会连成串 / 一片，
 * 不会从空地中间突然窜出一棵孤树。
 *
 * 孤立的单格（六邻没有同地形格子）永远不会被选为起点 —— 那种位置长一棵树
 * 就是「突然冒出来」的观感，宁可空着。
 *
 * 只产出数据，不依赖 three / DOM；同一个 seed 永远同一片林子。
 */
import { TREES_PER_TILE, WOOD_PER_TREE } from '@src/game/core/balance'
import { hashUnit, mixSeed, mulberry32 } from '@src/game/core/random'
import { neighbors, tileCenter, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import type { Terrain, TerrainMap } from '@src/game/core/hex/terrain'

/** 树木覆盖类型：密林 / 疏林 */
export type TreeCover = 'dense' | 'sparse'

/** 一种地形上长树的格子比例（森林必长，密 / 疏在 FOREST_SPARSE 里分；石滩与湖里不长树） */
export const COVER_CHANCE: Record<Terrain, number> = {
  forest: 1,
  grass: 0.7,
  meadow: 0.2,
  rocky: 0,
  gravel: 0,
  lake: 0,
  deeplake: 0,
  flat: 0,
}

/** 森林里疏林占的比例：剩下的是密林 */
export const FOREST_SPARSE = 0.1

/**
 * 长片时每一步「接着旁边的格子长」的概率。
 * 越高越连片、越大块；剩下那部分是另起一片。0.85 时草地基本长成一两块，
 * 草甸沿光晕环断成一条条短串。
 */
export const GROW_CHANCE = 0.85

/**
 * 树心离格心的最大距离。六边形内切圆半径 0.87、树冠半径约 0.3~0.39，
 * 0.56 时最外一棵的冠只探出格边一点（密林连成片靠的就是这点入户），
 * 再大就会看到一棵树明显站在格子外面。
 */
export const TREE_SPREAD = 0.56
/**
 * 同一格里两棵树心至少隔开这么远。
 * 树冠半径 0.29~0.39，0.44 时两顶冠还叠着一点（密林该叠），只是不再长进对方里。
 */
export const MIN_GAP = 0.44
/**
 * 每棵树试几个候选位：有到达 MIN_GAP 的就用，全都不行才取最开的那个。
 * 不是网格也不是硬性排斥 —— 只是把「两棵树几乎重叠」这种摆法筛掉。
 */
export const PLACE_TRIES = 8
/** 缩放区间，与 little-hometown 一致 */
export const SCALE_MIN = 0.8
export const SCALE_SPREAD = 0.28
/** 树的最大缩放：素材页取景按它算树顶，别在别处再抄一个 1.08 */
export const TREE_SCALE_MAX = SCALE_MIN + SCALE_SPREAD
/**
 * 树冠色阶（0 深 → 1 浅）：密林用深的那 4 档、疏林浅一档。
 * 渲染层有 5 档色阶，tone 决定从哪一档开始往上取 4 层。
 */
export const TONE: Readonly<Record<TreeCover, 0 | 1>> = { dense: 0, sparse: 1 }
/** 树干弯曲幅度的一半：[-0.05, 0.05] 一样的弧度 */
export const BEND = 0.05

/**
 * 树冠风摆：区间对齐 little-hometown（幅度 0.025~0.06、频率 1.56~2.44 rad/s、
 * 相位随机），再整体放大 30% —— 摆得更大一档，也快一档。
 */
export const SWAY_AMP = 0.025 * 1.3
export const SWAY_AMP_SPREAD = 0.035 * 1.3
export const SWAY_RATE = 1.56 * 1.3
export const SWAY_RATE_SPREAD = 0.88 * 1.3

/** 「哪几格长树」的盐值：改它等于换一片林子，不影响地形 */
export const TREE_SALT = 0x27d4eb2f
/** 「树摆在哪」的盐值：和上一条分开，Cover 与摆位各走各的流 */
export const TREE_PLACE_SALT = 0x1b873593
/**
 * 风摆参数单独一条随机流：加 / 改风摆不会动既有的树位，
 * 两版截图还能一格一格对上（否则新的 rng 调用会把后面所有树重排）。
 */
export const SWAY_SALT = 0x5eed1234
/**
 * 幼松占比（另一种剪影：三层、瘦高）。同样单开一条随机流 ——
 * 加树种不会挪动已有的树位，两版截图还能一格一格对上。
 */
export const VARIANT_SALT = 0x9e3779b1
/** 每棵树的木头量盐值：按 seed 与格子 / 序号定值，不进摆位的随机流 */
export const WOOD_SALT = 0x51a7c3d2
export const YOUNG_SHARE = 0.35
/** 补种的随机流：按格子单独开一条，跟开局那批树互不干扰 */
export const PLANTING_SALT = 0x6d2b79f5
/** 补种长成密 / 疏林的掷骰盐：和摆位分开，换档不会挪树 */
export const PLANTING_COVER_SALT = 0x3c6ef372
/** 幼林整体缩放：素材页预览与游戏里的补种共用 */
export const YOUNG_TREE_SCALE = 0.45

/** 一棵树：世界坐标 + 表现参数 */
export interface TreePlacement extends TileCoord {
  readonly cover: TreeCover
  readonly x: number
  readonly z: number
  readonly scale: number
  readonly yaw: number
  /** 树冠色阶：0 密林（深）→ 1 疏林（浅） */
  readonly tone: 0 | 1
  /** 剪影：0 老松（四层、底盘宽）→ 1 幼松（三层、瘦高） */
  readonly variant: 0 | 1
  readonly bendX: number
  readonly bendZ: number
  /** 摆动相位：每棵树错开，整片林子不会同步摇 */
  readonly swayPhase: number
  /** 摆动幅度（世界单位，未乘缩放） */
  readonly swayAmp: number
  /** 摆动角频率（rad/s） */
  readonly swayRate: number
  /** 这棵树的木头量（`WOOD_PER_TREE` 闭区间） */
  readonly wood: number
  /** 幼林标：种下未长成的小树（缩小版、木头 0），不参与盖雪 */
  readonly young?: boolean
}

/** 一棵树的木头量：只看 seed 与格子 / 序号，[下限, 上限] 闭区间 */
function woodOf(seed: number, tile: TileCoord, index: number): number {
  const [min, max] = WOOD_PER_TREE
  return min + Math.floor(hashUnit(mixSeed(seed, tile.col, tile.row, index), WOOD_SALT) * (max - min + 1))
}

/**
 * 在一种地形的格子集合里长出连片的树。
 *
 * 目标格数 = `round(格子数 × chance)`；从随机一格起头，之后以 `GROW_CHANCE`
 * 的概率从「已选中格的邻居」里接着长（后进先出，会顺着一个方向连成串），
 * 否则另起一片。起头只挑「有空着的同地形邻居」的格子：孤立单格永远不长树。
 */
function growClusters(
  tiles: readonly TileCoord[],
  chance: number,
  rng: () => number,
): Set<string> {
  const eligible = new Set(tiles.map(tileKey))
  const picked = new Set<string>()
  const frontier: TileCoord[] = []
  const target = Math.round(tiles.length * chance)

  if (target === 0) return picked

  const hasFreeNeighbor = (tile: TileCoord): boolean =>
    neighbors(tile.col, tile.row).some((neighbor) => {
      const key = tileKey(neighbor)
      return eligible.has(key) && !picked.has(key)
    })

  /** 选中一格，把它空着的同地形邻居放进待长队列 */
  const pick = (tile: TileCoord): void => {
    const key = tileKey(tile)
    if (picked.has(key)) return
    picked.add(key)
    for (const neighbor of neighbors(tile.col, tile.row)) {
      const neighborKey = tileKey(neighbor)
      if (eligible.has(neighborKey) && !picked.has(neighborKey)) frontier.push(neighbor)
    }
  }

  while (picked.size < target) {
    const remaining = target - picked.size
    // 只剩一格时只从边上补，绝不开新片（否则新片的第二棵就超了，会剩一棵孤树）
    if (frontier.length > 0 && (remaining === 1 || rng() < GROW_CHANCE)) {
      pick(frontier.pop()!)
      continue
    }
    if (remaining < 2) break

    const seeds = tiles.filter((tile) => !picked.has(tileKey(tile)) && hasFreeNeighbor(tile))
    if (seeds.length === 0) {
      // 没有能开新片的地方了：把边界上剩的补完就收工
      if (frontier.length === 0) break
      pick(frontier.pop()!)
      continue
    }
    // 起头格挑完立刻配一棵邻居：这一片后面就算没再长，也不是孤树
    const seed = seeds[Math.floor(rng() * seeds.length)]!
    const partners = neighbors(seed.col, seed.row).filter((neighbor) => {
      const key = tileKey(neighbor)
      return eligible.has(key) && !picked.has(key)
    })
    pick(seed)
    pick(partners[Math.floor(rng() * partners.length)]!)
  }

  return picked
}

/**
 * 每格长不长树、是密林还是疏林。
 *
 * 森林逐格独立判定（90% 密林 / 10% 疏林）：森林整片都有树，
 * 中间夹一格疏林正好是「林间小空档」，不会是孤树。
 */
function pickCovers(terrain: TerrainMap, rng: () => number): Map<string, TreeCover> {
  const covers = new Map<string, TreeCover>()
  const grass: TileCoord[] = []
  const meadow: TileCoord[] = []

  for (const tile of terrain.tiles) {
    if (tile.terrain === 'forest') {
      covers.set(tileKey(tile), rng() < FOREST_SPARSE ? 'sparse' : 'dense')
    } else if (tile.terrain === 'grass') {
      grass.push(tile)
    } else if (tile.terrain === 'meadow') {
      meadow.push(tile)
    }
  }

  for (const key of growClusters(grass, COVER_CHANCE.grass, rng)) covers.set(key, 'sparse')
  for (const key of growClusters(meadow, COVER_CHANCE.meadow, rng)) covers.set(key, 'sparse')
  return covers
}

/**
 * 每格的树木覆盖（密林 / 疏林 / 不长）—— **地面元素的数据源**。
 *
 * 格子数据层拿它填 `TileInfo.element`，渲染层拿它摆树：一处生成、两处读，
 * 面板上的「Dense forest」和地上那几棵树永远对得上。
 */
export function buildCovers(terrain: TerrainMap, seed: number): Map<string, TreeCover> {
  return pickCovers(terrain, mulberry32(mixSeed(seed, TREE_SALT)))
}

/**
 * 按地形给每格定覆盖，再在选中的格子里摆 2~5 棵树。
 *
 * `covers` 默认自己算一份；调用方已经算过（格子数据层）就直接传进来，别算两遍。
 * 位置、缩放、朝向、弯曲吃 `TREE_PLACE_SALT` 这条流，所以同一 seed 完全可复现。
 */
export function buildTrees(
  terrain: TerrainMap,
  seed: number,
  covers: ReadonlyMap<string, TreeCover> = buildCovers(terrain, seed),
): TreePlacement[] {
  const rng = mulberry32(mixSeed(seed, TREE_PLACE_SALT))
  const swayRng = mulberry32(mixSeed(seed, SWAY_SALT))
  const variantRng = mulberry32(mixSeed(seed, VARIANT_SALT))
  const placements: TreePlacement[] = []

  for (const tile of terrain.tiles) {
    const cover = covers.get(tileKey(tile))
    if (cover === undefined) continue
    placements.push(...placeTreesOnTile(tile, cover, seed, rng, swayRng, variantRng))
  }

  return placements
}

/** 在一格里摆 `TREES_PER_TILE[cover]` 棵树；三条随机流由调用方给，调用顺序固定 */
function placeTreesOnTile(
  tile: TileCoord,
  cover: TreeCover,
  seed: number,
  rng: () => number,
  swayRng: () => number,
  variantRng: () => number,
): TreePlacement[] {
  const [countMin, countMax] = TREES_PER_TILE[cover]
  const count = countMin + Math.floor(rng() * (countMax - countMin + 1))
  const center = tileCenter(tile.col, tile.row)
  const placements: TreePlacement[] = []

  const placed: { x: number; z: number }[] = []
  for (let index = 0; index < count; index++) {
    /** 一个候选位：角度任意、半径按 sqrt 铺开（圆面上均匀，不都挤在格心），并量出离已有树的最近距离 */
    const candidate = (): { x: number; z: number; gap: number } => {
      const angle = rng() * Math.PI * 2
      const distance = Math.sqrt(rng()) * TREE_SPREAD
      const x = center.x + Math.cos(angle) * distance
      const z = center.z + Math.sin(angle) * distance
      let gap = Infinity
      for (const other of placed) gap = Math.min(gap, Math.hypot(other.x - x, other.z - z))
      return { x, z, gap }
    }
    let spot = candidate()
    for (let attempt = 1; attempt < PLACE_TRIES && spot.gap < MIN_GAP; attempt++) {
      const next = candidate()
      if (next.gap > spot.gap) spot = next
    }
    placed.push(spot)
    placements.push({
      col: tile.col,
      row: tile.row,
      cover,
      x: spot.x,
      z: spot.z,
      scale: SCALE_MIN + rng() * SCALE_SPREAD,
      yaw: rng() * Math.PI * 2,
      tone: TONE[cover],
      variant: variantRng() < YOUNG_SHARE ? 1 : 0,
      bendX: (rng() - 0.5) * 2 * BEND,
      bendZ: (rng() - 0.5) * 2 * BEND,
      swayPhase: swayRng() * Math.PI * 2,
      swayAmp: SWAY_AMP + swayRng() * SWAY_AMP_SPREAD,
      swayRate: SWAY_RATE + swayRng() * SWAY_RATE_SPREAD,
      wood: woodOf(seed, tile, index),
    })
  }

  return placements
}

/** 补种这一格长成什么覆盖：forest 按 FOREST_SPARSE 分密 / 疏，草地 / 草甸只长疏林 */
export function plantingCoverOf(
  coord: TileCoord,
  terrain: Terrain,
  seed: number,
): TreeCover | undefined {
  if (terrain === 'forest') {
    const roll = hashUnit(mixSeed(seed, coord.col, coord.row, PLANTING_SALT), PLANTING_COVER_SALT)
    return roll < FOREST_SPARSE ? 'sparse' : 'dense'
  }
  if (terrain === 'grass' || terrain === 'meadow') return 'sparse'
  return undefined
}

/** 补种的一格树：走这一格自己的随机流，同一格永远同一片，跟开局那批树互不干扰 */
export function plantedTreesAt(
  coord: TileCoord,
  cover: TreeCover,
  seed: number,
): readonly TreePlacement[] {
  const cellSeed = mixSeed(seed, coord.col, coord.row, PLANTING_SALT)
  return placeTreesOnTile(
    coord,
    cover,
    seed,
    mulberry32(cellSeed),
    mulberry32(mixSeed(cellSeed, SWAY_SALT)),
    mulberry32(mixSeed(cellSeed, VARIANT_SALT)),
  )
}
