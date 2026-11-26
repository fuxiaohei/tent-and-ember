/**
 * 点击地块后的选中状态：点同一格收起，点别的格换过去。
 *
 * 点空白（`clicked === null`）保持原样 —— 面板不会因为点背景消失。
 * 状态归驱动层，场景与 UI 都只消费结果。
 */
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'

export function nextSelectedTile(
  current: TileCoord | null,
  clicked: TileCoord | null,
): TileCoord | null {
  if (clicked === null) return current
  return sameCoord(current, clicked) ? null : clicked
}
