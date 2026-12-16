/**
 * 商队出现点的布局：一根高旗杆立在格心挑着琥珀黄旗，杆脚压石，
 * 旁边一只小石堆、地上三块标石松散摆开 —— 圈出「商队从这儿出现」的一块标记地。
 *
 * 尺寸按一格地（`HEX_SIZE = 1`）量；没有帐篷、没有栏，不做院子。
 */
import type { FlagpoleShape } from '@src/game/models/parts/flagModel'

/** 旗杆：立在格心，旗面绕杆转开，不正对格边 */
export const POLE: FlagpoleShape = { x: 0.04, z: -0.04, height: 0.95, length: 0.44, yaw: -0.24 }

/** 旗面下方的双面货车木牌 */
export const SIGN = { yaw: -0.18, armY: 0.56, center: 0.21, width: 0.29, height: 0.17 } as const

/** 小石堆：三块石头摞在旗杆侧前 */
export const CAIRN = { x: -0.36, z: 0.3 } as const

/** 地上的标石：三块扁石绕格心摆开，一块比一块小 */
export const MARKERS: readonly {
  readonly x: number
  readonly z: number
  readonly size: number
}[] = [
  { x: 0.52, z: 0.34, size: 0.1 },
  { x: -0.5, z: -0.36, size: 0.085 },
  { x: 0.16, z: -0.64, size: 0.072 },
]
