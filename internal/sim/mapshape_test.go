package sim

import (
	"testing"
)

// 镜像 TS test/core/hex/mapShape.test.ts（rev 5b450ca）。

func TestMapShapeDeterminismAndArea(t *testing.T) {
	first := ShapeMap(GridFrame, DefaultMapSeed)
	second := ShapeMap(GridFrame, DefaultMapSeed)

	if first.Inside.len() != second.Inside.len() {
		t.Fatal("同 seed 两次生成应全等")
	}
	if len(first.Cells) != len(second.Cells) {
		t.Fatal("cells 应全等")
	}
	for i := range first.Cells {
		if first.Cells[i] != second.Cells[i] {
			t.Fatalf("cells[%d] 不同", i)
		}
	}

	area := GridFrame.Cols * GridFrame.Rows
	minCount := int(jsRound(float64(area) * 0.6))
	maxCount := int(jsRound(float64(area) * 0.7))

	for _, seed := range []uint32{DefaultMapSeed, 1, 42, 2026} {
		shape := ShapeMap(GridFrame, seed)
		if shape.Inside.len() < minCount || shape.Inside.len() > maxCount {
			t.Errorf("seed=%d 面积 %d 超出 [%d,%d]", seed, shape.Inside.len(), minCount, maxCount)
		}
		if LargestComponent(shape.Inside, GridFrame).len() != shape.Inside.len() {
			t.Errorf("seed=%d 地块应连成一片", seed)
		}
		// cells 与 inside 描述同一批格子
		if len(shape.Cells) != shape.Inside.len() {
			t.Errorf("seed=%d cells 与 inside 不一致", seed)
		}
		for _, cell := range shape.Cells {
			if !shape.Inside.has2(LocalKey(GridFrame, cell.Col, cell.Row)) {
				t.Errorf("seed=%d cells 里有 inside 没有的格", seed)
			}
		}
	}

	// 目标格数落在区间里，且不同 seed 不总是同一个数
	counts := map[int]bool{}
	for seed := 0; seed < 50; seed++ {
		count := TileCountForSeed(uint32(seed), GridFrame)
		if count < minCount || count > maxCount {
			t.Errorf("seed=%d 目标格数 %d 超出区间", seed, count)
		}
		counts[count] = true
	}
	if len(counts) <= 1 {
		t.Fatal("不同 seed 的目标格数应有变化")
	}

	// 取景包围盒包住所有格子中心
	bounds := first.ShapeBounds()
	for _, cell := range first.Cells {
		center := TileCenter(cell.Col, cell.Row)
		if abs(center.X-bounds.Center.X) > bounds.Width/2 || abs(center.Z-bounds.Center.Z) > bounds.Depth/2 {
			t.Fatalf("包围盒没包住 (%d,%d)", cell.Col, cell.Row)
		}
	}
}

func abs(v float64) float64 {
	if v < 0 {
		return -v
	}
	return v
}
