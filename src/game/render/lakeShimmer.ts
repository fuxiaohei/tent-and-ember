/**
 * 湖面的逐格随机参数，两套：
 *
 * 1. **波光**：每个湖格有自己的相位与频率，shader 里 `sin(t × rate + phase)` 做脉冲，
 *    大部分时间落在 0，只有波峰附近闪一下 —— 同一时刻只有一小片湖在闪。
 * 2. **深浅翻色**：`lake` 的两种颜色先按格哈希铺好；这里再给每格一个很慢的脉冲，
 *    波峰的一小段整格换到另一档，所以任一时刻只有一成左右的格子翻过去，不是整片一起变。
 *
 * 深水（`deeplake`）不参与翻色：频率设成 0，shader 里再用 `step` 把整格翻色关掉。
 *
 * 相位取样沿用 cozy-isles 的偏移（`col+1, row+1`）：换公式等于换掉所有湖面的相位。
 */
import type { TileCoord } from '@src/game/core/hex/coords'
import { HEX_FILL_VERTICES } from '@src/game/core/hex/grid'
import { hash2 } from '@src/game/core/random'

/** 一格湖面的相位与频率 */
export interface LakePulse {
  /** 相位，0 ~ 2π */
  readonly phase: number
  /** 每秒相位增量 */
  readonly rate: number
}

export function lakeShimmerAt(col: number, row: number, seed: number): LakePulse {
  return {
    phase: hash2(col + 1, row + 1, seed) * Math.PI * 2,
    rate: 0.22 + hash2(col + 31, row + 17, seed ^ 0x9e3779b9) * 0.18,
  }
}

/** 水格 → 逐顶点的相位 / 频率属性（每格一份参数） */
function buildPulseAttributes(
  cells: readonly TileCoord[],
  pulseAt: (cell: TileCoord) => LakePulse,
): { readonly phase: number[]; readonly rate: number[] } {
  const phase: number[] = []
  const rate: number[] = []
  for (const cell of cells) {
    const pulse = pulseAt(cell)
    for (let vertex = 0; vertex < HEX_FILL_VERTICES; vertex++) {
      phase.push(pulse.phase)
      rate.push(pulse.rate)
    }
  }
  return { phase, rate }
}

export function buildLakeShimmerAttributes(
  cells: readonly TileCoord[],
  seed: number,
): { readonly phase: number[]; readonly rate: number[] } {
  return buildPulseAttributes(cells, (cell) => lakeShimmerAt(cell.col, cell.row, seed))
}

/** 翻色的频率区间（rad/s）：0.03 ~ 0.08 —— 一个周期 80~210 秒 */
const FLIP_RATE_MIN = 0.03
const FLIP_RATE_SPREAD = 0.05
/** 翻色相位高过这个区间才开始换另一档：留下一小段波峰，同一时刻只有少数格子翻过去 */
export const LAKE_FLIP_START = 0.93
export const LAKE_FLIP_END = 0.99
/** 翻色的相位盐值：和波光分开，改这里不会动到波光的相位 */
const FLIP_PHASE_SALT = 0x85ebca6b
const FLIP_RATE_SALT = 0xc2b2ae35

export function lakeFlipAt(col: number, row: number, seed: number): LakePulse {
  return {
    phase: hash2(col + 5, row + 11, seed ^ FLIP_PHASE_SALT) * Math.PI * 2,
    rate: FLIP_RATE_MIN + hash2(col + 23, row + 29, seed ^ FLIP_RATE_SALT) * FLIP_RATE_SPREAD,
  }
}

/** 某一刻的翻色波值 0~1；shader 里用同一个式子，测试靠它查相位铺得均不均 */
export function lakeFlipWaveAt(pulse: LakePulse, seconds: number): number {
  return 0.5 + 0.5 * Math.sin(seconds * pulse.rate + pulse.phase)
}

/**
 * 水格 → 逐顶点的翻色相位 / 频率。
 *
 * `flippable` 为 false 的格子（深水）频率给 0：shader 里用 `step` 直接关掉翻色。
 */
export function buildLakeFlipAttributes(
  cells: readonly TileCoord[],
  seed: number,
  flippable: (cell: TileCoord) => boolean,
): { readonly phase: number[]; readonly rate: number[] } {
  return buildPulseAttributes(cells, (cell) => {
    const flip = lakeFlipAt(cell.col, cell.row, seed)
    return { phase: flip.phase, rate: flippable(cell) ? flip.rate : 0 }
  })
}
