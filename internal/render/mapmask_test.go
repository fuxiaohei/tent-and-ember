package render

// mapmask_test.go：地块遮罩（镜像 TS test/render/mapMask.test.ts 的不变量；
// TS 的 3×3 单格夹具在 Go 侧构造不了（sim.TileMap 无导出构造），用真实生成图验证同一组断言）。

import (
	"testing"

	"tiny-town-go/internal/sim"
)

func TestMapMaskFeathered(t *testing.T) {
	frame := sim.TileFrame{Cols: 16, Rows: 20}
	shape := sim.ShapeMap(frame, 7)
	terrain := sim.BuildTerrain(frame, shape.Inside, 7, sim.TerrainProfiles[sim.DefaultTerrain])
	covers := sim.BuildCovers(terrain, 7)
	tiles := sim.BuildTileMap(frame, terrain, covers)

	mask := buildMapMask(frame, tiles)
	rect := sim.FrameRectOf(frame)

	indexAt := func(x, z float64) int {
		col := int(((x - rect.MinX) / (rect.MaxX - rect.MinX)) * float64(mask.width))
		row := int(((z - rect.MinZ) / (rect.MaxZ - rect.MinZ)) * float64(mask.height))
		if col < 0 {
			col = 0
		}
		if col >= mask.width {
			col = mask.width - 1
		}
		if row < 0 {
			row = 0
		}
		if row >= mask.height {
			row = mask.height - 1
		}
		return row*mask.width + col
	}

	// 岛内格心是 255，帧角在岛外是 0
	center := sim.TileCenter(shape.Cells[len(shape.Cells)/2].Col, shape.Cells[len(shape.Cells)/2].Row)
	if mask.data[indexAt(center.X, center.Z)] != 255 {
		t.Errorf("格心遮罩 %d ≠ 255", mask.data[indexAt(center.X, center.Z)])
	}
	if mask.data[indexAt(rect.MinX+0.5, rect.MinZ+0.5)] != 0 {
		t.Errorf("岛外遮罩 %d ≠ 0", mask.data[indexAt(rect.MinX+0.5, rect.MinZ+0.5)])
	}

	// 穿过羽化后的地块边界：应出现中间值（不是硬 0/255 台阶）。
	// 扫描线从格心向岛外横扫（沿 ±x 多条 z 线），只要碰上边界就有中间值。
	fractional := 0
	mid := false
	for _, dz := range []float64{0, 0.4, -0.4, 1.2, -1.2} {
		scanZ := center.Z + dz
		for x := center.X - 10; x <= center.X+10; x += 1.0 / 32 {
			value := mask.data[indexAt(x, scanZ)]
			if value > 0 && value < 255 {
				fractional++
			}
			if value > 32 && value < 223 {
				mid = true
			}
		}
	}
	if fractional < 2 || !mid {
		t.Errorf("边界羽化缺失：中间值 %d 个，有中段值 %v", fractional, mid)
	}

	// 分辨率：每世界单位 ≥ 8 像素（羽化后看不出台阶）
	if mask.width < int((rect.MaxX-rect.MinX)*8) {
		t.Errorf("遮罩宽度 %d 太粗", mask.width)
	}
	t.Logf("遮罩 %dx%d，边界羽化中间值 %d 个", mask.width, mask.height, fractional)
}
