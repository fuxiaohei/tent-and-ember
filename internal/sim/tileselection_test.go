package sim

import "testing"

// 镜像 TS test/core/hex/tileSelection.test.ts（rev 5b450ca）。

func TestTileSelection(t *testing.T) {
	tile := TileCoord{3, 4}
	other := TileCoord{5, 8}

	if got := NextSelectedTile(nil, &tile); got == nil || *got != tile {
		t.Fatal("点空白应选中")
	}
	if got := NextSelectedTile(&tile, &other); got == nil || *got != other {
		t.Fatal("点别的格应换过去")
	}
	// 同坐标不同对象也算同一格
	same := TileCoord{3, 4}
	if got := NextSelectedTile(&tile, &same); got != nil {
		t.Fatal("点同一格应收起")
	}
	// 空白不改变当前选中
	if got := NextSelectedTile(&tile, nil); got != &tile {
		t.Fatal("点空白应保持原样")
	}
	if got := NextSelectedTile(nil, nil); got != nil {
		t.Fatal("空对空应为空")
	}
}
