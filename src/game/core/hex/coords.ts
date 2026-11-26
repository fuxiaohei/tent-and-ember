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

/**
 * 六边形的 6 个角（30° + 60°i）；角 4 朝 -z，所以尖朝上。
 */
export const HEX_CORNERS: readonly HexPoint[] = Array.from({ length: 6 }, (_, i) => {
  const angle = Math.PI / 6 + (Math.PI / 3) * i
  return { x: Math.cos(angle) * HEX_SIZE, z: Math.sin(angle) * HEX_SIZE }
})

/** 偶数行的邻居偏移：0=E, 1=SE, 2=SW, 3=W, 4=NW, 5=NE */
const NEIGHBOR_EVEN: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
]

/** 奇数行的邻居偏移（奇数行整体右移半格，所以往右下 / 左下各错一格） */
const NEIGHBOR_ODD: ReadonlyArray<readonly [number, number]> = [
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

/** 帧内判定 */
export function inFrame(frame: TileFrame, col: number, row: number): boolean {
  return col >= 0 && col < frame.cols && row >= 0 && row < frame.rows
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