package render

// lake_test.go：湖面波光与翻色参数（镜像 TS test/render/lakeShimmer.test.ts）。

import (
	"testing"

	"tiny-town-go/internal/sim"
)

var lakeTestCells = []sim.TileCoord{
	{Col: 0, Row: 0},
	{Col: 3, Row: 2},
	{Col: 7, Row: 9},
}

// TestLakeShimmerAndFlipAttributes 镜像「波光每格铺满顶点且同 seed 稳定；深水不翻色」。
func TestLakeShimmerAndFlipAttributes(t *testing.T) {
	shimmerPhase, shimmerRate := buildLakeShimmerAttributes(lakeTestCells, 7)
	want := len(lakeTestCells) * sim.HexFillVertices
	if len(shimmerPhase) != want || len(shimmerRate) != want {
		t.Fatalf("顶点数不对：%d / %d ≠ %d", len(shimmerPhase), len(shimmerRate), want)
	}
	for cell := range lakeTestCells {
		start := cell * sim.HexFillVertices
		phases, rates := map[float64]bool{}, map[float64]bool{}
		for vertex := 0; vertex < sim.HexFillVertices; vertex++ {
			phases[shimmerPhase[start+vertex]] = true
			rates[shimmerRate[start+vertex]] = true
		}
		if len(phases) != 1 || len(rates) != 1 {
			t.Errorf("格 %d 的参数没铺满顶点：%v / %v", cell, phases, rates)
		}
		if shimmerRate[start] < 0.22 || shimmerRate[start] > 0.4 {
			t.Errorf("格 %d 的波光频率 %v 不在 [0.22, 0.4]", cell, shimmerRate[start])
		}
	}

	againPhase, againRate := buildLakeShimmerAttributes(lakeTestCells, 7)
	for index := range shimmerPhase {
		if againPhase[index] != shimmerPhase[index] || againRate[index] != shimmerRate[index] {
			t.Fatal("同 seed 两次不一致")
		}
	}
	otherPhase, _ := buildLakeShimmerAttributes(lakeTestCells, 8)
	same := true
	for index := range shimmerPhase {
		if otherPhase[index] != shimmerPhase[index] {
			same = false
			break
		}
	}
	if same {
		t.Error("换 seed 相位没变")
	}

	// 深水不翻色：频率写 0；浅水才有非零频率
	flipPhase, flipRate := buildLakeFlipAttributes(lakeTestCells, 7, func(cell sim.TileCoord) bool { return cell.Col != 3 })
	if flipRate[0] <= 0 {
		t.Error("浅水（格 0）应有非零翻色频率")
	}
	if flipRate[sim.HexFillVertices] != 0 {
		t.Errorf("深水（格 1）应不翻色：%v", flipRate[sim.HexFillVertices])
	}
	if flipRate[sim.HexFillVertices*2] <= 0 {
		t.Error("浅水（格 2）应有非零翻色频率")
	}
	_ = flipPhase
}

// TestLakeFlipDistribution 镜像「任一时刻只有少数浅水格翻到另一档」。
func TestLakeFlipDistribution(t *testing.T) {
	cells := make([]sim.TileCoord, 300)
	for index := range cells {
		cells[index] = sim.TileCoord{Col: index % 30, Row: index / 30}
	}
	_, flipRate := buildLakeFlipAttributes(cells, 7, func(sim.TileCoord) bool { return true })
	flipPhase, _ := buildLakeFlipAttributes(cells, 7, func(sim.TileCoord) bool { return true })

	highest := 0.0
	for second := 0.0; second < 600; second += 0.5 {
		flipped := 0
		for cell := range cells {
			start := cell * sim.HexFillVertices
			pulse := lakePulse{phase: flipPhase[start], rate: flipRate[start]}
			if lakeFlipWaveAt(pulse, second) > lakeFlipStart {
				flipped++
			}
		}
		if ratio := float64(flipped) / float64(len(cells)); ratio > highest {
			highest = ratio
		}
	}
	if highest <= 0.05 || highest >= 0.3 {
		t.Errorf("翻色占比最高 %.3f 不在 (0.05, 0.3)", highest)
	}
	t.Logf("任一时刻翻色格占比峰值 %.3f", highest)
}
