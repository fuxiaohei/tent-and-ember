package render

// reveal_test.go：v0.4.8 逐格显形 / 整图换层 / 定格白天的数据面单测。

import (
	"math"
	"testing"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
)

func TestRevealOrderHelpers(t *testing.T) {
	shape := sim.ShapeMap(sim.GridFrame, 3)
	orders := fillRevealOrders(shape.Cells, nil)
	if len(orders) != len(shape.Cells)*sim.HexFillVertices {
		t.Fatalf("显形序长度 = %d，期望 %d", len(orders), len(shape.Cells)*sim.HexFillVertices)
	}
	for i, order := range orders {
		if order != -1 {
			t.Fatalf("常显组第 %d 个序 = %v，期望 -1", i, order)
		}
	}
	// 新格序：0 常显、1 半透明、2 全显；按格心查
	cells := []sim.TileCoord{{Col: 0, Row: 0}, {Col: 1, Row: 0}}
	revealOf := func(x, z float64) float64 {
		if math.Abs(x-sim.TileCenter(1, 0).X) < 0.4 && math.Abs(z-sim.TileCenter(1, 0).Z) < 0.4 {
			return 0.25
		}
		return -1
	}
	got := fillRevealOrders(cells, revealOf)
	if got[0] != -1 || got[sim.HexFillVertices] != 0.25 {
		t.Fatalf("显形序按格心映射不符：首格 %v 第二格 %v", got[0], got[sim.HexFillVertices])
	}
	lineOrders := lineRevealOrders([]float64{0, 0, 1, 0}, revealOf)
	if len(lineOrders) != 6 {
		t.Fatalf("线段显形序长度 = %d，期望 6", len(lineOrders))
	}
}

func TestSetMapAndRevealAndDayNight(t *testing.T) {
	mainLand := sim.BuildParcelLand(sim.ParcelLandOptions{
		Seed: 3, Direction: sim.ExpansionCW, Owned: []int{0}, Terrain: sim.DefaultTerrain,
	})
	expanded := sim.BuildParcelLand(sim.ParcelLandOptions{
		Seed: 3, Direction: sim.ExpansionCW, Owned: []int{0, 1}, Terrain: sim.DefaultTerrain,
	})
	scene, err := newScene(game.SceneOptions{
		Grid: &mainLand.Grid, Tiles: mainLand.Tiles, Props: &mainLand.Props,
	})
	if err != nil {
		t.Fatalf("newScene：%v", err)
	}
	if scene.reveal != revealFull || scene.dayNight != true {
		t.Fatalf("默认 reveal=%v dayNight=%v，期望全显/开", scene.reveal, scene.dayNight)
	}
	before := 0
	for _, order := range scene.geo.groundReveal {
		if order == -1 {
			before++
		}
	}
	if before != len(scene.geo.groundReveal) || len(scene.geo.lineInnerReveal) == 0 ||
		len(scene.geo.groundReveal) != len(scene.geo.groundPos)/3 {
		t.Fatalf("初始几何显形序不齐：ground=%d/%d line=%d", before, len(scene.geo.groundReveal), len(scene.geo.lineInnerReveal))
	}

	geometry := sim.ParcelGeometryOf(3, sim.ExpansionCW)
	reveal := sim.UnlockRevealOf(geometry, 1)
	scene.SetRevealOf(reveal.RevealOf)
	scene.SetMap(&expanded.Grid, expanded.Tiles)
	if scene.opts.Grid != &expanded.Grid {
		t.Fatal("SetMap 没换地图")
	}
	if len(scene.landCells)+len(scene.waterCells) != len(expanded.Grid.Cells) {
		t.Fatalf("换图后格子数 = %d，期望 %d", len(scene.landCells)+len(scene.waterCells), len(expanded.Grid.Cells))
	}
	sawFade := false
	for _, order := range scene.geo.groundReveal {
		if order >= 0 && order <= 1 {
			sawFade = true
			break
		}
	}
	if !sawFade {
		t.Fatal("换图后地面显形序没有 0..1 的新格")
	}
	// 旧图格仍是 -1 常显
	if scene.geo.groundReveal[0] > 1 {
		t.Fatalf("旧格显形序 = %v，期望常显", scene.geo.groundReveal[0])
	}
	scene.SetReveal(0)
	if !scene.natureDirty || !scene.roadsDirty {
		t.Fatal("显形进度推进应触发树石/路重建")
	}
	scene.SetDayNight(false)
	if scene.dayNight {
		t.Fatal("SetDayNight(false) 没关")
	}
	scene.SetTime(22 * 3600)
	scene.applyTime()
	if scene.nightness != 0 {
		t.Fatalf("定格白天夜色 = %v，期望 0", scene.nightness)
	}
	scene.SetDayNight(true)
	scene.shownTime = math.NaN()
	scene.applyTime()
	if scene.nightness <= 0 {
		t.Fatalf("恢复日夜后 22:00 夜色 = %v，期望 >0", scene.nightness)
	}
}
