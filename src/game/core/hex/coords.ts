/**
 * 六边形坐标（尖朝上，odd-r 偏移）。
 * 只做纯数学，不依赖 three / DOM。
 */

/** 六边形外接圆半径（世界单位） */
export const HEX_SIZE = 1

export interface HexPoint {
  readonly x: number
  readonly z: number
}

export interface TileCoord {
  readonly col: number
  readonly row: number
}

/** 矩形网格的尺寸（局部坐标 0..cols-1 / 0..rows-1） */
export interface TileFrame {
  readonly cols: number
  readonly rows: number
}

/** 两个坐标是不是同一格（允许 null） */
export function sameCoord(a: TileCoord | null, b: TileCoord | null): boolean {
  return a === b || (a !== null && b !== null && a.col === b.col && a.row === b.row)
}

/** 坐标键：`${col},${row}`；覆盖表 / 放置表按它存 */
export function tileKey(coord: TileCoord): string {
  return `${coord.col},${coord.row}`
}

/**
 * 六边形的 6 个角（30° + 60°i）；角 4 朝 -z，所以尖朝上。
 */
export const HEX_CORNERS: readonly HexPoint[] = Array.from({ length: 6 }, (_, i) => {
  const angle = Math.PI / 6 + (Math.PI / 3) * i
  return { x: Math.cos(angle) * HEX_SIZE, z: Math.sin(angle) * HEX_SIZE }
})

/** 偶数行的邻居偏移：0=E, 1=SE, 2=SW, 3=W, 4=NW, 5=NE */
export const NEIGHBOR_EVEN: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
]

/** 奇数行的邻居偏移（奇数行整体右移半格，所以往右下 / 左下各错一格） */
export const NEIGHBOR_ODD: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
]

/**
 * 第 i 条边的两个端点（角 i-1 与角 i，对应 E / SE / SW / W / NW / NE）。
 * 顺序固定，拼网格线时不用关心方向。
 */
export function edgeEndpoints(edgeIndex: number): readonly [HexPoint, HexPoint] {
  return [HEX_CORNERS[(edgeIndex + 5) % 6]!, HEX_CORNERS[edgeIndex]!]
}

/**
 * 某条边另一侧的格子（可能越界）。
 * 本格第 i 条边就是邻居的第 i+3 条边。
 */
export function neighborCoord(col: number, row: number, edgeIndex: number): TileCoord {
  const [dc, dr] = (row % 2 === 0 ? NEIGHBOR_EVEN : NEIGHBOR_ODD)[edgeIndex]!
  return { col: col + dc, row: row + dr }
}

/** 世界坐标：奇数行右移半个格宽（不做居中，取景归相机） */
export function tileCenter(col: number, row: number): HexPoint {
  return {
    x: HEX_SIZE * Math.sqrt(3) * (col + 0.5 * (row & 1)),
    z: HEX_SIZE * 1.5 * row,
  }
}

/**
 * 世界坐标 → 格子坐标（`tileCenter` 的逆运算）。
 *
 * 先换成轴向坐标（q, r），再按 cube 取整：三条轴各自取整之后，
 * 把偏差最大的那一维用另外两维补回来，保证 q + y + r 仍然守恒。
 * 只按 z 取整行是不够的 —— 格心正上 / 正下的那块会判到相邻行。
 */
export function tileAt(x: number, z: number): TileCoord {
  const r = z / (1.5 * HEX_SIZE)
  const q = x / (Math.sqrt(3) * HEX_SIZE) - r / 2
  const y = -q - r
  let roundedQ = Math.round(q)
  let roundedY = Math.round(y)
  let roundedR = Math.round(r)
  const dq = Math.abs(roundedQ - q)
  const dy = Math.abs(roundedY - y)
  const dr = Math.abs(roundedR - r)
  if (dq > dy && dq > dr) roundedQ = -roundedY - roundedR
  else if (dy > dr) roundedY = -roundedQ - roundedR
  else roundedR = -roundedQ - roundedY
  // 轴向 → odd-r 偏移：奇数行整体右移半格；负零归成零，坐标比较不出现 -0
  const row = roundedR === 0 ? 0 : roundedR
  const col = roundedQ + (row - (row & 1)) / 2
  return { col: col === 0 ? 0 : col, row }
}

/** 世界坐标 → 帧内格子坐标；落在帧外返回 null */
export function tileAtFramePoint(frame: TileFrame, x: number, z: number): TileCoord | null {
  const coord = tileAt(x, z)
  return inFrame(frame, coord.col, coord.row) ? coord : null
}

/** 帧内判定 */
export function inFrame(frame: TileFrame, col: number, row: number): boolean {
  return col >= 0 && col < frame.cols && row >= 0 && row < frame.rows
}

/** 一格的六个邻居（可能越界） */
export function neighbors(col: number, row: number): readonly TileCoord[] {
  return Array.from({ length: 6 }, (_, edge) => neighborCoord(col, row, edge))
}

/**
 * 两格之间的六边形距离（odd-r 偏移 → 轴向坐标再算 cube 距离）。
 * 只做纯数学，不检查帧内外。
 */
export function hexDistance(a: TileCoord, b: TileCoord): number {
  const aq = a.col - (a.row - (a.row & 1)) / 2
  const bq = b.col - (b.row - (b.row & 1)) / 2
  const ar = a.row
  const br = b.row
  return (Math.abs(aq - bq) + Math.abs(ar - br) + Math.abs(aq + ar - bq - br)) / 2
}

/** 帧内局部键：`row * cols + col` */
export function localKey(frame: TileFrame, col: number, row: number): number {
  return row * frame.cols + col
}

export function decodeLocalKey(frame: TileFrame, key: number): TileCoord {
  return { col: key % frame.cols, row: Math.floor(key / frame.cols) }
}

/**
 * 只保留键集合里的最大六连通块。
 * 地图形状靠它保证是一整块，而不是碎渣。
 */
export function largestComponent(cells: ReadonlySet<number>, frame: TileFrame): Set<number> {
  const best = new Set<number>()
  const seen = new Set<number>()
  for (const start of cells) {
    if (seen.has(start)) continue
    const group = new Set<number>([start])
    const queue = [start]
    seen.add(start)
    while (queue.length > 0) {
      const key = queue.pop()!
      const { col, row } = decodeLocalKey(frame, key)
      for (const n of neighbors(col, row)) {
        // 越界邻居的局部键会折回帧内的另一行，必须先排除
        if (!inFrame(frame, n.col, n.row)) continue
        const nKey = localKey(frame, n.col, n.row)
        if (!cells.has(nKey) || seen.has(nKey)) continue
        seen.add(nKey)
        group.add(nKey)
        queue.push(nKey)
      }
    }
    if (group.size > best.size) {
      best.clear()
      for (const key of group) best.add(key)
    }
  }
  return best
}

/**
 * 帧的世界矩形：所有格子的六边形外形都落在这个范围里。
 * 遮罩纹理与云带按它对齐。
 */
export interface FrameRect {
  readonly minX: number
  readonly maxX: number
  readonly minZ: number
  readonly maxZ: number
}

export function frameRect(frame: TileFrame): FrameRect {
  const halfWidth = (HEX_SIZE * Math.sqrt(3)) / 2
  // 奇数行整体右移半格，最右一列只在有奇数行时才到得了
  const maxCenterX =
    Math.sqrt(3) * HEX_SIZE * (frame.cols - 1 + (frame.rows > 1 ? 0.5 : 0))
  return {
    minX: -halfWidth,
    maxX: maxCenterX + halfWidth,
    minZ: -HEX_SIZE,
    maxZ: 1.5 * HEX_SIZE * (frame.rows - 1) + HEX_SIZE,
  }
}

/** 网格整体的世界包围盒 */
export interface GridBounds {
  /** 网格中心（世界坐标） */
  readonly center: HexPoint
  /** 横向跨度（世界单位） */
  readonly width: number
  /** 纵向跨度（世界单位） */
  readonly depth: number
}

/**
 * 网格的世界包围盒。
 * odd-r 让左右边界呈楼梯状，整块比 cols 个格宽多出半格。
 */
export function gridBounds(cols: number, rows: number, hexSize: number = HEX_SIZE): GridBounds {
  return {
    center: {
      x: hexSize * Math.sqrt(3) * ((cols - 1) / 2 + 0.25),
      z: hexSize * 1.5 * ((rows - 1) / 2),
    },
    width: hexSize * Math.sqrt(3) * (cols + 0.5),
    depth: hexSize * 1.5 * (rows - 1) + 2 * hexSize,
  }
}