package sim

// 点击地块后的选中状态（TS core/hex/tileSelection 1:1）：点同一格收起，点别的格换过去。
//
// 点空白（clicked == nil）保持原样 —— 面板不会因为点背景消失。
// 状态归驱动层，场景与 UI 都只消费结果。

// NextSelectedTile 是点击选中逻辑：点同一格收起，点别的格换过去，点空白保持。
func NextSelectedTile(current *TileCoord, clicked *TileCoord) *TileCoord {
	if clicked == nil {
		return current
	}
	if SameCoord(current, clicked) {
		return nil
	}
	return clicked
}
