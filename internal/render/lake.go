package render

// lake.go：湖面的逐格随机参数（TS render/lakeShimmer.ts 1:1）。
//
// 1. **波光**：每个湖格有自己的相位与频率，shader 里 `sin(t × rate + phase)` 做脉冲，
//    大部分时间落在 0，只有波峰附近闪一下 —— 同一时刻只有一小片湖在闪。
// 2. **深浅翻色**：`lake` 的两种颜色先按格哈希铺好；这里再给每格一个很慢的脉冲，
//    波峰的一小段整格换到另一档，所以任一时刻只有一成左右的格子翻过去，不是整片一起变。
//
// 深水（`deeplake`）不参与翻色：频率设成 0，shader 里再用 `step` 把整格翻色关掉。
//
// 相位取样沿用 cozy-isles 的偏移（`col+1, row+1`）：换公式等于换掉所有湖面的相位。

import (
	"math"

	"tiny-town-go/internal/sim"
)

// lakePulse 是一格湖面的相位与频率。
type lakePulse struct {
	phase float64 // 相位，0 ~ 2π
	rate  float64 // 每秒相位增量
}

func lakeShimmerAt(col, row int, seed uint32) lakePulse {
	return lakePulse{
		phase: sim.Hash2(uint32(col+1), uint32(row+1), seed) * 2 * math.Pi,
		rate:  0.22 + sim.Hash2(uint32(col+31), uint32(row+17), seed^0x9e3779b9)*0.18,
	}
}

// buildPulseAttributes 是水格 → 逐顶点的相位 / 频率属性（每格一份参数）。
func buildPulseAttributes(cells []sim.TileCoord, pulseAt func(cell sim.TileCoord) lakePulse) (phase, rate []float64) {
	for _, cell := range cells {
		pulse := pulseAt(cell)
		for vertex := 0; vertex < sim.HexFillVertices; vertex++ {
			phase = append(phase, pulse.phase)
			rate = append(rate, pulse.rate)
		}
	}
	return phase, rate
}

func buildLakeShimmerAttributes(cells []sim.TileCoord, seed uint32) (phase, rate []float64) {
	return buildPulseAttributes(cells, func(cell sim.TileCoord) lakePulse {
		return lakeShimmerAt(cell.Col, cell.Row, seed)
	})
}

// 翻色的频率区间（rad/s）：0.03 ~ 0.08 —— 一个周期 80~210 秒。
const (
	lakeFlipRateMin    = 0.03
	lakeFlipRateSpread = 0.05
	// lakeFlipStart / lakeFlipEnd 是翻色的相位区间：高过它才换另一档，
	// 留下一小段波峰，同一时刻只有少数格子翻过去（shader 里 smoothstep 的两端）。
	lakeFlipStart = 0.93
	lakeFlipEnd   = 0.99
	// 翻色的盐值：和波光分开，改这里不会动到波光的相位。
	lakeFlipPhaseSalt = 0x85ebca6b
	lakeFlipRateSalt  = 0xc2b2ae35
)

func lakeFlipAt(col, row int, seed uint32) lakePulse {
	return lakePulse{
		phase: sim.Hash2(uint32(col+5), uint32(row+11), seed^lakeFlipPhaseSalt) * 2 * math.Pi,
		rate:  lakeFlipRateMin + sim.Hash2(uint32(col+23), uint32(row+29), seed^lakeFlipRateSalt)*lakeFlipRateSpread,
	}
}

// lakeFlipWaveAt 是某一刻的翻色波值 0~1；shader 里用同一个式子，测试靠它查相位铺得均不均。
func lakeFlipWaveAt(pulse lakePulse, seconds float64) float64 {
	return 0.5 + 0.5*math.Sin(seconds*pulse.rate+pulse.phase)
}

// buildLakeFlipAttributes 是水格 → 逐顶点的翻色相位 / 频率。
// flippable 为 false 的格子（深水）频率给 0：shader 里用 step 直接关掉翻色。
func buildLakeFlipAttributes(cells []sim.TileCoord, seed uint32, flippable func(cell sim.TileCoord) bool) (phase, rate []float64) {
	return buildPulseAttributes(cells, func(cell sim.TileCoord) lakePulse {
		flip := lakeFlipAt(cell.Col, cell.Row, seed)
		rate := 0.0
		if flippable(cell) {
			rate = flip.rate
		}
		return lakePulse{phase: flip.phase, rate: rate}
	})
}
