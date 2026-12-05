package sim

import "testing"

// 镜像 TS test/core/hex/tiles.test.ts + tileSelection.test.ts（rev 5b450ca）。

func tilesMapOf(seed uint32) (MapShape, *TerrainMap, *ordMap[TreeCover], *TileMap) {
	shape := ShapeMap(GridFrame, seed)
	terrain := BuildTerrain(GridFrame, shape.Inside, seed)
	covers := BuildCovers(terrain, seed)
	return shape, terrain, covers, BuildTileMap(GridFrame, terrain, covers)
}

func TestTilesTable(t *testing.T) {
	shape, terrain, covers, tiles := tilesMapOf(7)

	for _, cell := range shape.Cells {
		info, ok := tiles.Get(cell)
		if !ok || !info.Inside {
			t.Fatalf("(%d,%d) 应在块内", cell.Col, cell.Row)
		}
		want, _ := terrain.TerrainAt(cell.Col, cell.Row)
		if info.Terrain != want {
			t.Fatalf("(%d,%d) 地形 %s ≠ %s", cell.Col, cell.Row, info.Terrain, want)
		}
		cover, _ := covers.get(LocalKey(GridFrame, cell.Col, cell.Row))
		var wantElement GroundElement
		switch {
		case info.Terrain == TerrainRocky:
			wantElement = GroundManyStones
		case info.Terrain == TerrainGravel:
			wantElement = GroundFewStones
		case cover == TreeDense:
			wantElement = GroundDenseForest
		case cover == TreeSparse:
			wantElement = GroundSparseForest
		}
		if info.Element != wantElement {
			t.Fatalf("(%d,%d) 元素 %q ≠ %q", cell.Col, cell.Row, info.Element, wantElement)
		}
	}

	// 地块外是 inside=false 的空地
	found := false
	for row := 0; row < GridFrame.Rows && !found; row++ {
		for col := 0; col < GridFrame.Cols; col++ {
			if !shape.Inside.has2(LocalKey(GridFrame, col, row)) {
				info, _ := tiles.Get(TileCoord{col, row})
				if info.Inside || info.Terrain != TerrainFlat || info.Element != "" {
					t.Fatalf("块外格应为 {inside:false, terrain:flat}: %+v", info)
				}
				found = true
				break
			}
		}
	}
	if !found {
		t.Fatal("应存在块外格")
	}

	// 帧外查不到
	for _, c := range []TileCoord{{-1, 0}, {0, -1}, {GridFrame.Cols, 0}, {0, GridFrame.Rows}} {
		if _, ok := tiles.Get(c); ok {
			t.Fatalf("帧外 %+v 不该查到", c)
		}
	}
}

func TestTilesWithoutElement(t *testing.T) {
	shape, _, _, tiles := tilesMapOf(7)
	var forest *TileCoord
	for i, cell := range shape.Cells {
		if info, _ := tiles.Get(cell); info.Element == GroundDenseForest {
			forest = &shape.Cells[i]
			break
		}
	}
	if forest == nil {
		t.Fatal("应有密林格")
	}
	before, _ := tiles.Get(*forest)

	cleared := tiles.WithoutElement(*forest)
	if cleared == tiles {
		t.Fatal("去掉元素应换一张新表")
	}
	after, _ := cleared.Get(*forest)
	if after.Element != "" || after.Inside != before.Inside || after.Terrain != before.Terrain {
		t.Fatalf("清除后 = %+v", after)
	}
	// 本来就没元素的格不用换表
	var empty TileCoord
	for _, cell := range shape.Cells {
		if info, _ := tiles.Get(cell); info.Element == "" {
			empty = cell
			break
		}
	}
	if cleared.WithoutElement(empty) != cleared {
		t.Fatal("无元素格清除应交回同一张表")
	}
	// 原表不动
	if original, _ := tiles.Get(*forest); original.Element != GroundDenseForest {
		t.Fatal("原表不应被改")
	}

	// 帧内每个坐标都能查到一格，块内数量与形状一致
	shape2, _, _, tiles2 := tilesMapOf(11)
	inside := 0
	for row := 0; row < GridFrame.Rows; row++ {
		for col := 0; col < GridFrame.Cols; col++ {
			info, ok := tiles2.Get(TileCoord{col, row})
			if !ok {
				t.Fatalf("(%d,%d) 查不到", col, row)
			}
			if info.Inside {
				inside++
			}
		}
	}
	if inside != shape2.Inside.len() {
		t.Fatalf("块内格数 %d ≠ %d", inside, shape2.Inside.len())
	}
}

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
