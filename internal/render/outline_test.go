package render

// 覆盖轮廓基准（P4.7）：对位移植 TS test/render/coverageOutline.test.ts。

import (
	"testing"

	"tiny-town-go/internal/sim"
)

// it«单格六条边、相邻两格合成一圈；虚线贴地»
func TestCoverageOutlineShape(t *testing.T) {
	const dashFloats = 18 // 每段虚线两个三角形，共 18 个数
	band, dash, gap := 0.1, 0.2, 0.05
	dashesPerEdge := 4 // 一条边长 1，每段 0.25 → 每条边 4 段

	one := buildCoverageOutline([]sim.TileCoord{{Col: 2, Row: 2}}, band, dash, gap, 0.02)
	if len(one) != 6*dashesPerEdge*dashFloats {
		t.Fatalf("单格 %d 个数，期望 %d", len(one), 6*dashesPerEdge*dashFloats)
	}
	two := buildCoverageOutline([]sim.TileCoord{{Col: 2, Row: 2}, {Col: 3, Row: 2}}, band, dash, gap, 0.02)
	if len(two) != 10*dashesPerEdge*dashFloats {
		t.Fatalf("相邻两格 %d 个数，期望 %d", len(two), 10*dashesPerEdge*dashFloats)
	}
	// 虚线贴地，高度按传入的层高铺
	seen := map[float32]bool{}
	for i := 1; i < len(one); i += 3 {
		seen[one[i]] = true
	}
	if len(seen) != 1 || !seen[0.02] {
		t.Fatalf("y 值应全是 0.02：%v", seen)
	}
}

// it«选中环带 6 边 × 2 三角，外内圈共 36 顶点»
func TestHexRingShape(t *testing.T) {
	positions := hexRingPositions(0.05, 0.022)
	if len(positions) != 36*3 {
		t.Fatalf("环带 %d 个数，期望 %d", len(positions), 36*3)
	}
	for i := 1; i < len(positions); i += 3 {
		if positions[i] != 0.022 {
			t.Fatalf("环带 y 应全是 0.022：%v", positions[i])
		}
	}
}
