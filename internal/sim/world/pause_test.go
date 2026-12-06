// 镜像 TS test/world/pause.test.ts（rev acb1c08）。
package world

import (
	"encoding/json"
	"math"
	"testing"

	sim "tiny-town-go/internal/sim"
)

// btTown 是暂停测试的一局（TS makeTown 返回的 { world, view, jumpTo, camp }）；
// jumpTo / view 直接用 harness 的 AdvanceTo 与 world.View()。
type btTown struct {
	world *GameWorld
	camp  sim.TileCoord
}

// btDefaultResources 是 TS balance.DEFAULT_RESOURCES。
func btDefaultResources() sim.ResourceStock {
	return sim.ResourceStock{Wood: 50, Food: 100}
}

// btMakeTown（TS makeTown 1:1）：开一局 + 落营地。
// 营地挑周围空地最多的一格：后面种田的六邻才排得开。
func btMakeTown(seed uint32, resources sim.ResourceStock) *btTown {
	world := CreateGameWorld(GameWorldOptions{
		Frame:        sim.GridFrame,
		Seed:         &seed,
		StartSeconds: sim.StartGameSeconds,
		Resources:    &resources,
	})
	camp := PlaceCamp(world, cp(OpenCamp(world.View())))
	return &btTown{world: world, camp: camp}
}

// btPlaceAndFinish（TS placeAndFinish 1:1）：落一座建筑并推到建成。
func btPlaceAndFinish(t *testing.T, town *btTown, building string, spot sim.TileCoord) {
	t.Helper()
	town.world.Input.Place = &sim.PlaceRequest{Building: building, Coord: spot}
	town.world.Tick()
	var startedAt float64
	found := false
	for _, site := range town.world.View().Sites {
		if site.Building != building {
			continue
		}
		if site.StartedAt == nil {
			t.Fatalf("%s 的 startedAt 是 nil", building)
		}
		startedAt = *site.StartedAt
		found = true
		break
	}
	if !found {
		t.Fatalf("没有 %s", building)
	}
	AdvanceTo(town.world, startedAt+sim.TotalGameSecondsOf(building))
}

// btLumber 是视图里的伐木场（TS 测试的 lumber() 闭包）。
func btLumber(t *testing.T, view *WorldView) SiteView {
	t.Helper()
	for _, site := range view.Sites {
		if site.Building == "lumber-camp" {
			return site
		}
	}
	t.Fatal("没有伐木场")
	return SiteView{}
}

// btFarm 是视图里的种植园（TS 测试的 farm() 闭包）。
func btFarm(t *testing.T, view *WorldView) SiteView {
	t.Helper()
	for _, site := range view.Sites {
		if site.Building == "plantation" {
			return site
		}
	}
	t.Fatal("没有种植园")
	return SiteView{}
}

// btHarvestStored 是伐木场场内存量（TS lumber().harvest!.stored）。
func btHarvestStored(t *testing.T, view *WorldView) float64 {
	t.Helper()
	site := btLumber(t, view)
	if site.Harvest == nil {
		t.Fatal("伐木场没有 harvest 读值")
	}
	return site.Harvest.Stored
}

// btFarmStored 是种植园场内存量（TS farm().farm!.stored）。
func btFarmStored(t *testing.T, view *WorldView) float64 {
	t.Helper()
	site := btFarm(t, view)
	if site.Farm == nil {
		t.Fatal("种植园没有 farm 读值")
	}
	return site.Farm.Stored
}

// btCloseTo 是 vitest toBeCloseTo 的判据：|got-want| < 10^(-digits)/2（默认 digits=2）。
func btCloseTo(got, want float64, digits int) bool {
	return math.Abs(got-want) < math.Pow(10, float64(-digits))/2
}

// btSitesOf 把视图建筑读成 core 判定用的工地列表（TS SiteView extends BuildSite 直接代入）。
func btSitesOf(view *WorldView) []sim.BuildSite {
	sites := make([]sim.BuildSite, len(view.Sites))
	for i, site := range view.Sites {
		sites[i] = site.BuildSite
	}
	return sites
}

// btLegacyNoPaused（TS JSON.parse(JSON.stringify(save)) 后逐条删掉 sites[].paused）：
// 旧档没有 paused 字段的形状。
func btLegacyNoPaused(t *testing.T, save sim.GameSave) sim.GameSave {
	t.Helper()
	raw, err := json.Marshal(save)
	if err != nil {
		t.Fatalf("marshal save: %v", err)
	}
	var doc map[string]any
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatalf("unmarshal save: %v", err)
	}
	entries, _ := doc["sites"].([]any)
	for _, entry := range entries {
		if site, ok := entry.(map[string]any); ok {
			delete(site, "paused")
		}
	}
	raw, err = json.Marshal(doc)
	if err != nil {
		t.Fatalf("marshal legacy: %v", err)
	}
	var legacy sim.GameSave
	if err := json.Unmarshal(raw, &legacy); err != nil {
		t.Fatalf("unmarshal legacy: %v", err)
	}
	return legacy
}

// TestPauseReleasesWorkersAndStopsGathering 镜像 it「暂停当场清空工人并停止采集；恢复从闲人补人，阶段与产量都不回补」。
func TestPauseReleasesWorkersAndStopsGathering(t *testing.T) {
	town := btMakeTown(77, btDefaultResources())
	world := town.world
	spot, ok := FreeSpot(world.View(), "lumber-camp")
	if !ok {
		t.Fatal("找不到能落伐木场的格子")
	}
	world.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: spot}
	world.Tick()
	startedAt := *btLumber(t, world.View()).StartedAt
	AdvanceTo(world, startedAt+sim.TotalGameSecondsOf("lumber-camp"))
	if stage := btLumber(t, world.View()).Stage; stage != "finished" {
		t.Errorf("stage = %q, want %q", stage, "finished")
	}
	workers := btLumber(t, world.View()).Workers
	if len(workers) != 2 {
		t.Errorf("workers = %d, want 2", len(workers))
	}
	workerIDs := make([]int, 0, len(workers))
	for _, worker := range workers {
		workerIDs = append(workerIDs, worker.ID)
	}

	// 攒一点场内存量（不到一车）
	AdvanceTo(world, world.View().Seconds+3600)
	stored := btHarvestStored(t, world.View())
	if !(stored > 0) {
		t.Errorf("stored = %v, want > 0", stored)
	}
	if !(stored < 10) {
		t.Errorf("stored = %v, want < 10", stored)
	}

	world.Input.SitePause = &SitePauseRequest{Coord: spot, Paused: true}
	world.Tick()
	paused := world.View()
	pausedSite := btLumber(t, paused)
	if !pausedSite.Paused {
		t.Error("paused = false, want true")
	}
	if pausedSite.StartedAt == nil || *pausedSite.StartedAt != startedAt {
		t.Errorf("startedAt = %v, want %v", pausedSite.StartedAt, startedAt)
	}
	if len(pausedSite.Workers) != 0 {
		t.Errorf("workers = %d, want 0", len(pausedSite.Workers))
	}
	for _, id := range workerIDs {
		found := false
		for _, villager := range paused.Villagers {
			if villager.ID != id {
				continue
			}
			found = true
			if villager.Workplace != nil {
				t.Errorf("villager %d workplace = %+v, want nil", id, *villager.Workplace)
			}
		}
		if !found {
			t.Errorf("villager %d 不存在", id)
		}
	}
	// 暂停期间：场里不再涨，也不发新车
	AdvanceTo(world, paused.Seconds+2*3600)
	idle := world.View()
	idleSite := btLumber(t, idle)
	if !idleSite.Paused || len(idleSite.Workers) != 0 {
		t.Errorf("idle = {paused:%v workers:%d}, want {paused:true workers:0}", idleSite.Paused, len(idleSite.Workers))
	}
	if stored2 := btHarvestStored(t, idle); !btCloseTo(stored2, stored, 2) {
		t.Errorf("stored = %v, want closeTo %v", stored2, stored)
	}
	if cart := btLumber(t, idle).Cart; cart != nil {
		t.Errorf("cart = %+v, want nil", cart)
	}

	// 恢复：补回闲人，建筑阶段不变，暂停那两小时没有补成一笔产量
	world.Input.SitePause = &SitePauseRequest{Coord: spot, Paused: false}
	world.Tick()
	resumed := world.View()
	resumedSite := btLumber(t, resumed)
	if resumedSite.Paused {
		t.Error("paused = true, want false")
	}
	if resumedSite.Stage != "finished" {
		t.Errorf("stage = %q, want %q", resumedSite.Stage, "finished")
	}
	if resumedSite.StartedAt == nil || *resumedSite.StartedAt != startedAt {
		t.Errorf("startedAt = %v, want %v", resumedSite.StartedAt, startedAt)
	}
	if len(resumedSite.Workers) != 2 {
		t.Errorf("workers = %d, want 2", len(resumedSite.Workers))
	}
	if stored3 := btHarvestStored(t, resumed); !btCloseTo(stored3, stored, 2) {
		t.Errorf("stored = %v, want closeTo %v", stored3, stored)
	}
}

// TestPauseKeepsWorkersUntilCartReturns 镜像 it「暂停时有在途车：车照常送到仓储并返回，回来后工人才撤离」。
func TestPauseKeepsWorkersUntilCartReturns(t *testing.T) {
	town := btMakeTown(77, btDefaultResources())
	world := town.world
	spot, ok := FreeSpot(world.View(), "lumber-camp")
	if !ok {
		t.Fatal("找不到能落伐木场的格子")
	}
	world.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: spot}
	world.Tick()
	AdvanceTo(world, *btLumber(t, world.View()).StartedAt+sim.TotalGameSecondsOf("lumber-camp"))

	// 等第一车出发
	outbound := false
	for step := 0; step < 2*24*6 && !outbound; step++ {
		AdvanceTo(world, world.View().Seconds+600)
		trip := btLumber(t, world.View()).Cart
		outbound = trip != nil && !trip.Returning
	}
	if !outbound {
		t.Error("outbound = false, want true")
	}
	woodBefore := world.View().Storage.Wood

	world.Input.SitePause = &SitePauseRequest{Coord: spot, Paused: true}
	world.Tick()
	// 车还在路上：人先留着
	if site := btLumber(t, world.View()); !site.Paused {
		t.Error("paused = false, want true")
	}
	if n := len(btLumber(t, world.View()).Workers); n != 2 {
		t.Errorf("workers = %d, want 2", n)
	}

	// 车到达再回到场里：货进仓储，路上 6 小时的维护费往回扣一点
	AdvanceTo(world, world.View().Seconds+6*3600)
	if wood := world.View().Storage.Wood; !(wood >= woodBefore+10-1) {
		t.Errorf("wood = %v, want >= %v", wood, woodBefore+10-1)
	}
	// 下一 tick 才清人
	world.Tick()
	if site := btLumber(t, world.View()); !site.Paused || len(site.Workers) != 0 {
		t.Errorf("site = {paused:%v workers:%d}, want {paused:true workers:0}", site.Paused, len(site.Workers))
	}
	if cart := btLumber(t, world.View()).Cart; cart != nil {
		t.Errorf("cart = %+v, want nil", cart)
	}
}

// TestPlantationPauseGrowsButDoesNotHarvest 镜像 it「种植园暂停：田继续长、不采不补种；恢复后补种并继续采」。
func TestPlantationPauseGrowsButDoesNotHarvest(t *testing.T) {
	// TS makeTown(77, { ...EMPTY_RESOURCES, wood: 200, stone: 40, food: 100 })
	town := btMakeTown(77, sim.ResourceStock{Wood: 200, Stone: 40, Food: 100})
	world := town.world
	view := world.View()
	// 挑一块周围有空地的格子，田格越多越能看出补种
	var spot sim.TileCoord
	found := false
	for _, cell := range view.Grid.Cells {
		if sim.PlaceBlock("plantation", cell, view.Tiles, btSitesOf(view), view.Storage, view.FieldSlots, nil) != "" {
			continue
		}
		free := 0
		for _, next := range sim.Neighbors(cell.Col, cell.Row) {
			tile, _ := view.Tiles.Get(next)
			if !sim.IsWalkable(tile) {
				continue
			}
			covered := false
			for _, site := range view.Sites {
				if site.Coord.Col == next.Col && site.Coord.Row == next.Row {
					covered = true
					break
				}
			}
			if !covered {
				free++
			}
		}
		if free >= 4 {
			spot, found = cell, true
			break
		}
	}
	if !found {
		t.Fatal("找不到能落种植园的格子")
	}
	btPlaceAndFinish(t, town, "plantation", spot)
	if stage := btFarm(t, world.View()).Stage; stage != "finished" {
		t.Errorf("stage = %q, want %q", stage, "finished")
	}
	if n := len(world.View().Fields); n != 1 {
		t.Errorf("fields = %d, want 1", n)
	}

	world.Input.SitePause = &SitePauseRequest{Coord: spot, Paused: true}
	world.Tick()
	if !btFarm(t, world.View()).Paused {
		t.Error("paused = false, want true")
	}
	pausedAt := world.View().Seconds

	// 18 小时：第一块熟、不补种；暂停期间不采
	AdvanceTo(world, pausedAt+18*3600)
	view = world.View()
	if len(view.Fields) == 0 {
		t.Fatal("fields 为空")
	}
	ripened := view.Fields[0]
	if ripened.Stage != "ripe" {
		t.Errorf("ripened.stage = %q, want %q", ripened.Stage, "ripe")
	}
	if ripened.Progress != 1 {
		t.Errorf("ripened.progress = %v, want 1", ripened.Progress)
	}
	if n := len(view.Fields); n != 1 {
		t.Errorf("fields = %d, want 1", n)
	}
	if stored := btFarmStored(t, view); stored != 0 {
		t.Errorf("stored = %v, want 0", stored)
	}

	// 白天再推两小时：成熟田还在，不采
	AdvanceTo(world, world.View().Seconds+2*3600)
	if stored := btFarmStored(t, world.View()); stored != 0 {
		t.Errorf("stored = %v, want 0", stored)
	}

	world.Input.SitePause = &SitePauseRequest{Coord: spot, Paused: false}
	world.Tick()
	// 恢复：把暂停期间攒下的 pendingPlant 补种一格
	if n := len(world.View().Fields); n != 2 {
		t.Errorf("fields = %d, want 2", n)
	}
	if btFarm(t, world.View()).Paused {
		t.Error("paused = true, want false")
	}
}

// TestPauseSurvivesSaveAndLegacyDefault 镜像 it「暂停状态存档保留；旧档没有 paused 字段按未暂停读」。
func TestPauseSurvivesSaveAndLegacyDefault(t *testing.T) {
	town := btMakeTown(77, btDefaultResources())
	world := town.world
	spot, ok := FreeSpot(world.View(), "lumber-camp")
	if !ok {
		t.Fatal("找不到能落伐木场的格子")
	}
	world.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: spot}
	world.Tick()
	startedAt := *btLumber(t, world.View()).StartedAt
	AdvanceTo(world, startedAt+sim.TotalGameSecondsOf("lumber-camp"))
	world.Input.SitePause = &SitePauseRequest{Coord: spot, Paused: true}
	world.Tick()

	save := world.Save()
	restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	if !btLumber(t, restored.View()).Paused {
		t.Error("restored paused = false, want true")
	}

	// 旧档：去掉新字段，按未暂停读
	legacy := btLegacyNoPaused(t, save)
	loaded := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &legacy})
	if btLumber(t, loaded.View()).Paused {
		t.Error("legacy paused = true, want false")
	}
}
