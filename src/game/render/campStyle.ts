/**
 * 基础营地的布局：帐篷多大、围栏多宽、火堆与旗杆在哪。
 *
 * 帐篷在左后、火堆在右前、旗杆在左前，围栏圈半径 0.72，四个方位角看过去都分得开。
 *
 * 数值只写一份；共用构件的画法（围石圈、旗杆底座、营地阴影）在 `campModel.ts` 里，
 * 共用的工艺在 `buildingStyle.ts`。
 */
import type { FenceShape } from '@src/game/render/buildingStyle'
import type { TentShape } from '@src/game/render/tentModel'

/** 帐篷：左后，门朝 +z；十二面锥，细节都花在它身上（画法见 `tentModel.ts`） */
export const TENT: TentShape = {
  x: -0.2,
  z: -0.18,
  radius: 0.34,
  height: 0.82,
  sides: 12,
  poles: 6,
}
/** 木栏：一圈 14 根带帽的矮桩 + 两道横杆；`gate` 是留门的那一段（不拉横杆） */
export const FENCE = { radius: 0.72, posts: 14, height: 0.19, gate: 4 } satisfies FenceShape
/** 火堆：右前 */
export const FIRE = { x: 0.36, z: 0.3, baseY: 0.06 } as const
/** 旗杆：左前，旗面向 +x 伸出，整体绕杆转一点，别正对着格子边 */
export const FLAGPOLE = { x: -0.47, z: 0.38, height: 1.26, length: 0.58, yaw: 0.78 } as const
