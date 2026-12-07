/**
 * 节庆中心的布局：一圈灯杆扯着灯串，围着中间的礼物塔；塔边一架烟花、三只散落的礼盒。
 * 只放位置、尺寸与配色，几何都在 `festivalCenterModel`。
 */
import { PALETTE } from '@src/game/models/kit/palette'
import type { FlagpoleShape } from '@src/game/models/parts/flagModel'

const C = PALETTE

/** 配色表：包纸 / 缎带 / 灯身 / 灯盖按名字取 */
export const FESTIVE = {
  fruit: C.fruit,
  canvas: C.canvas,
  cornCob: C.cornCob,
  sprout: C.sprout,
  pennant: C.pennant,
  flag: C.flag,
  lanternLight: C.pennantLight,
  pole: C.wood,
  cap: C.band,
  stick: C.woodDark,
  tip: C.stoneDark,
  rope: C.rope,
} as const

export type FestiveColor = keyof typeof FESTIVE

/** 红毯：礼物塔脚下的一块圆毯，金边收一圈，里圈再一道米色纹 */
export const RUG = { x: 0.02, z: 0.02, radius: 0.56, rim: 0.46, inner: 0.36 }

/** 礼物塔：三层盒，从大到小码在毯心偏右 */
export const TOWER = { x: 0.12, z: 0.02 }
export const GIFT_BOXES: readonly {
  readonly y: number
  readonly size: readonly [number, number, number]
  readonly yaw: number
  readonly wrap: FestiveColor
  readonly ribbon: FestiveColor
}[] = [
  { y: 0.004, size: [0.36, 0.3, 0.32], yaw: 0.22, wrap: 'fruit', ribbon: 'pennant' },
  { y: 0.304, size: [0.27, 0.22, 0.24], yaw: -0.34, wrap: 'canvas', ribbon: 'flag' },
  { y: 0.524, size: [0.19, 0.17, 0.18], yaw: 0.52, wrap: 'cornCob', ribbon: 'sprout' },
]

/** 高灯杆：旗与三股灯串都挂在它上面，立在礼物塔左后 */
export const MAYPOLE: FlagpoleShape = { x: -0.26, z: -0.28, height: 1.62, length: 0.4, yaw: -0.9 }

/** 矮灯杆：半径 0.62 的三根，方位 30° / 150° / 270° */
export const LANTERN_POLES: readonly FlagpoleShape[] = [
  { x: 0.537, z: 0.31, height: 1.02, length: 0, yaw: 0 },
  { x: -0.537, z: 0.31, height: 1.02, length: 0, yaw: 0 },
  { x: 0, z: -0.62, height: 1.02, length: 0, yaw: 0 },
]

/** 灯串挂在矮杆上的高度：两两扯一条垂线 */
export const STRING_END = 0.98

/** 彩旗与彩带的配色轮 */
export const PARTY: readonly FestiveColor[] = ['fruit', 'cornCob', 'sprout', 'pennant', 'canvas']

/** 高灯杆顶上飘的三条彩带：各自朝向与长度 */
export const STREAMERS: readonly { readonly yaw: number; readonly length: number }[] = [
  { yaw: -0.35, length: 0.85 },
  { yaw: 1.6, length: 0.7 },
  { yaw: 3.4, length: 0.78 },
]

/** 烟花架：一只木箱支着三支火箭 */
export const ROCKET_RACK = { x: 0.46, z: -0.42, yaw: -0.5 }
export const ROCKETS: readonly {
  readonly dx: number
  readonly dz: number
  readonly lean: readonly [number, number]
  readonly color: FestiveColor
}[] = [
  { dx: -0.07, dz: 0.03, lean: [-0.06, 0.02], color: 'fruit' },
  { dx: 0.02, dz: -0.02, lean: [0.03, -0.05], color: 'cornCob' },
  { dx: 0.09, dz: 0.05, lean: [0.09, 0.06], color: 'sprout' },
]

/** 散落的礼盒：毯子外三只小盒，包法各不同 */
export const SCATTERED: readonly {
  readonly x: number
  readonly z: number
  readonly size: readonly [number, number, number]
  readonly yaw: number
  readonly wrap: FestiveColor
  readonly ribbon: FestiveColor
}[] = [
  { x: 0.55, z: -0.12, size: [0.17, 0.15, 0.16], yaw: -0.4, wrap: 'canvas', ribbon: 'flag' },
  { x: -0.24, z: 0.56, size: [0.16, 0.13, 0.15], yaw: 0.7, wrap: 'sprout', ribbon: 'cornCob' },
  { x: -0.62, z: -0.02, size: [0.15, 0.17, 0.14], yaw: 0.15, wrap: 'flag', ribbon: 'pennant' },
]
