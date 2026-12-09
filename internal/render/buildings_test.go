package render

import (
	"testing"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
)

func TestShakeStreamDebug(t *testing.T) {
	buildings := loadBuildingsTest(t)

	sites := []game.SiteOnIsland{
		{Coord: sim.TileCoord{Col: 14, Row: 14}, Building: "quarry", Stage: "foundation"},
		{Coord: sim.TileCoord{Col: 16, Row: 14}, Building: "sawmill", Stage: "foundation"},
		{Coord: sim.TileCoord{Col: 14, Row: 16}, Building: "warehouse", Stage: "construction"},
		{Coord: sim.TileCoord{Col: 16, Row: 16}, Building: "plantation", Stage: "construction"},
	}
	batch, _, _, err := buildings.buildSiteBatch(sites)
	if err != nil {
		t.Fatal(err)
	}
	verts := len(batch.shakePos) / 3
	t.Logf("shake verts=%d flex=%d yaw=%d center=%d phase=%d colors=%d",
		verts, len(batch.shakeFlex), len(batch.shakeYaw), len(batch.shakeCenter)/3, len(batch.shakePhase), len(batch.shakeColors)/3)
	if len(batch.shakeFlex) != verts || len(batch.shakeYaw) != verts ||
		len(batch.shakeCenter)/3 != verts || len(batch.shakePhase) != verts || len(batch.shakeColors)/3 != verts {
		t.Error("流长度不齐！")
	}
	bad := 0
	for i := 0; i < verts; i++ {
		dx := float64(batch.shakePos[i*3]) - float64(batch.shakeCenter[i*3])
		dz := float64(batch.shakePos[i*3+2]) - float64(batch.shakeCenter[i*3+2])
		if dx*dx+dz*dz > 4 {
			bad++
		}
	}
	t.Logf("离原点 >2 单位的顶点: %d / %d", bad, verts)
}
