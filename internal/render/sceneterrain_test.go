package render

// sceneterrain_test.go（P9.3 ⑦）：地形素材层状态机对拍（TS sceneTerrain 的 LOD/换季/阻挡语义）。

import (
	"math"
	"testing"

	"tiny-town-go/internal/sim"
)

// TestTerrainLOD：缩放淡入区间与缓动（TS lodTargetOf/advance）。
func TestTerrainLOD(t *testing.T) {
	// 区间端点
	if got := lodTargetOf(TerrainLODFadeStart); math.Abs(got) > 1e-12 {
		t.Errorf("START 处 = %v 想 0", got)
	}
	if got := lodTargetOf(TerrainLODFadeEnd); math.Abs(got-1) > 1e-12 {
		t.Errorf("END 处 = %v 想 1", got)
	}
	if got := lodTargetOf(0.5); got != 0 {
		t.Errorf("区间下 = %v 想 0", got)
	}
	// 中点 smoothstep
	mid := lodTargetOf((TerrainLODFadeStart + TerrainLODFadeEnd) / 2)
	if math.Abs(mid-0.5) > 1e-12 {
		t.Errorf("中点 = %v 想 0.5", mid)
	}
	// Advance 缓动：目标 1、τ=0.12 的指数逼近
	layer := &TerrainLayer{Enabled: true, fadeReady: true}
	layer.zoom = 2
	layer.targetFade = 1
	layer.Fade = 0
	moved := layer.Advance(0.12)
	if !moved {
		t.Error("缓动中应返回 true")
	}
	want := 1 - math.Exp(-1) // 1−e^(−0.12/0.12)
	if math.Abs(layer.Fade-want) > 1e-12 {
		t.Errorf("Fade = %v 想 %v", layer.Fade, want)
	}
	// 收敛到 <0.002 落定
	for i := 0; i < 20; i++ {
		layer.Advance(0.12)
	}
	if layer.Fade != 1 {
		t.Errorf("应收敛落定 1，得 %v", layer.Fade)
	}
}

// TestTerrainBloom：花季显形比例（花排实例末尾只改 count）。
func TestTerrainBloom(t *testing.T) {
	layer := &TerrainLayer{}
	layer.Mounts = []TerrainBandMount{{BladeBase: 100, FlowerCount: 20}}
	layer.applyBloom("spring")
	if layer.Mounts[0].BladeCount != 110 || layer.Mounts[0].HeadCount != 10 {
		t.Errorf("spring = %d/%d 想 110/10", layer.Mounts[0].BladeCount, layer.Mounts[0].HeadCount)
	}
	layer.applyBloom("autumn")
	if layer.Mounts[0].BladeCount != 100 || layer.Mounts[0].HeadCount != 0 {
		t.Errorf("autumn = %d/%d 想 100/0", layer.Mounts[0].BladeCount, layer.Mounts[0].HeadCount)
	}
}

// TestTerrainSettle：换季淡变的落定（now 向 next 插值、t=1 收季）。
func TestTerrainSettle(t *testing.T) {
	layer := &TerrainLayer{Season: "spring", NextSeason: "summer"}
	layer.Field = &TerrainField{Bands: []TerrainFieldBand{{
		Colors:     []float32{0, 0, 0},
		ColorsNext: []float32{1, 1, 1},
		Blades:     TerrainInstances{ColorsNow: []float32{0}, ColorsNext: []float32{1}},
		Heads:      TerrainInstances{ColorsNow: []float32{0}, ColorsNext: []float32{1}},
	}}}
	layer.Settle(0.5)
	if layer.Field.Bands[0].Colors[0] != 0.5 {
		t.Errorf("settle 0.5 = %v 想 0.5", layer.Field.Bands[0].Colors[0])
	}
	if layer.Season != "spring" {
		t.Errorf("t<1 不应收季：%s", layer.Season)
	}
	layer.Settle(1)
	if layer.Season != "summer" {
		t.Errorf("t=1 应收季到 next：%s", layer.Season)
	}
}

// TestTerrainBlockedKeys：阻挡键集（建筑 / 田地）。
func TestTerrainBlockedKeys(t *testing.T) {
	keys := BlockedKeysOf(
		[]sim.TileCoord{{Col: 3, Row: 4}},
		[]sim.TileCoord{{Col: 5, Row: 6}},
	)
	if !keys["3,4"] || !keys["5,6"] || len(keys) != 2 {
		t.Errorf("keys = %v", keys)
	}
}
