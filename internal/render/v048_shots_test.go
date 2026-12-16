package render

// v048_shots_test.go：v0.4.8 2×2 拓土地图 + 新建筑 + 雪盖/石路渲染冒烟与截图基线。

import (
	"path/filepath"
	"testing"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
)

func TestV048ExpandedMapNewBuildingsSmoke(t *testing.T) {
	land := sim.BuildParcelLand(sim.ParcelLandOptions{
		Seed: 3, Direction: sim.ExpansionCW, Owned: []int{0, 1}, Terrain: sim.DefaultTerrain,
	})
	scene, err := newScene(game.SceneOptions{Grid: &land.Grid, Tiles: land.Tiles, Props: &land.Props})
	if err != nil {
		t.Fatalf("newScene：%v", err)
	}
	defer scene.Dispose()
	scene.setTerrain(loadTerrainGolden(t))
	scene.setNature(loadNatureTest(t))
	scene.setBuildings(loadBuildingsTest(t))
	scene.SetProps(&land.Props)

	// 新地上挑 8 个隔开的格放 v0.4.8 新建筑（以新地首格为中心取一小片，便于相机取景）
	want := []string{
		"great-camp", "stone-residence", "stone-yard", "migrant-camp",
		"clay-pit", "iron-mine", "brick-kiln", "workshop",
	}
	var anchor sim.TileCoord
	foundAnchor := false
	for _, cell := range land.Grid.Cells {
		tile, _ := land.Tiles.Get(cell)
		if tile.Parcel == 2 {
			anchor = cell
			foundAnchor = true
			break
		}
	}
	sites := make([]game.SiteOnIsland, 0, len(want))
	if foundAnchor {
		for _, cell := range land.Grid.Cells {
			tile, _ := land.Tiles.Get(cell)
			if tile.Parcel != 2 || tile.Element != "" || sim.IsWaterTerrain(tile.Terrain) {
				continue
			}
			if sim.HexDistance(anchor, cell) > 9 {
				continue
			}
			tooClose := false
			for _, u := range sites {
				if sim.HexDistance(u.Coord, cell) < 3 {
					tooClose = true
					break
				}
			}
			if tooClose {
				continue
			}
			sites = append(sites, game.SiteOnIsland{Coord: cell, Building: want[len(sites)], Stage: "finished"})
			if len(sites) == len(want) {
				break
			}
		}
	}
	if len(sites) == 0 {
		t.Fatal("新地没找到可用定居格")
	}
	// 不足 8 座时用已选建筑循环补齐（只保证 8 类都进场景的字节内渲染验收不空）
	for len(sites) < len(want) {
		sites = append(sites, game.SiteOnIsland{
			Coord: sites[len(sites)%len(sites)].Coord, Building: want[len(sites)], Stage: "foundation",
		})
	}
	scene.SetSites(sites)
	scene.SetStoneRoads(true)
	roads := make([]sim.RoadLink, 0, len(sites)-1)
	for i := 0; i+1 < len(sites); i++ {
		roads = append(roads, sim.RoadLink{From: sites[i].Coord, To: sites[i+1].Coord})
	}
	scene.SetRoads(roads)
	scene.SetSnow(sim.SnowCoverStamp{Seed: 3, Year: 1, Level: 0.2})

	host := NewHost()
	host.scene = scene
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node { return host.Node(cx) }, nsgotest.Size(800, 500))
	cx, cz := 0.0, 0.0
	for _, site := range sites {
		center := sim.TileCenter(site.Coord.Col, site.Coord.Row)
		cx += center.X
		cz += center.Z
	}
	scene.rig.moveTo(cx/float64(len(sites)), cz/float64(len(sites)))
	scene.rig.zoomTo(0.75)
	scene.fade.show("winter", "winter", 0)
	scene.SetTime(12 * 3600)
	settleFrames(t, app, scene)

	p := scene.renderer.props
	if p == nil || p.bodyCount == 0 || p.rockCount == 0 {
		t.Fatalf("2×2 场景批次没成形：%+v", p)
	}
	if scene.renderer != nil {
		t.Logf("2×2 新建筑场景帧统计：draw=%d tris=%d（%d 座工地）",
			scene.renderer.frameDraws, scene.renderer.frameTris, len(sites))
	}
	img, err := app.GPUReadPixels("id:scene-gpu")
	if err != nil {
		t.Fatalf("GPUReadPixels：%v", err)
	}
	writeShot(t, filepath.Join("out", "v048-2x2-new-buildings.png"), img)
}
