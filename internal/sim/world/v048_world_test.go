package world

import (
	"math"
	"slices"
	"testing"

	sim "tiny-town-go/internal/sim"
)

func v048Stock(kv map[string]float64) *sim.ResourceStock {
	stock := sim.ResourceStock{}
	for k, v := range kv {
		stock = stock.With(k, v)
	}
	return &stock
}

func TestV048BrickKilnUnlockPlace(t *testing.T) {
	world := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: uint32Ptr(3), Resources: v048Stock(map[string]float64{
		"wood": 500, "stone": 500, "clay": 500, "food": 1000, "fish": 1000, "coin": 200,
	})})
	PlaceCamp(world, nil)
	spot, ok := FreeSpot(world.View(), "brick-kiln")
	if !ok {
		t.Fatal("找不到砖窑落点")
	}
	world.Input.Place = &sim.PlaceRequest{Building: "brick-kiln", Coord: spot}
	world.Tick()
	if wtHasBuilding(world.View(), "brick-kiln") {
		t.Fatal("没买 Bricks 不该落砖窑")
	}
	world.Input.BuyTech = sp("bricks")
	world.Tick()
	stock := world.View().Storage
	world.Input.Place = &sim.PlaceRequest{Building: "brick-kiln", Coord: spot}
	world.Tick()
	site := wtFindSite(t, world.View(), "brick-kiln")
	if stock.Wood-world.View().Storage.Wood != 100 || stock.Clay-world.View().Storage.Clay != 50 ||
		stock.Stone-world.View().Storage.Stone != 50 || len(site.Workers) != 3 {
		t.Fatalf("cost wood=%v clay=%v stone=%v workers=%d",
			stock.Wood-world.View().Storage.Wood, stock.Clay-world.View().Storage.Clay,
			stock.Stone-world.View().Storage.Stone, len(site.Workers))
	}
}

func wtHasBuilding(view *WorldView, building string) bool {
	for _, site := range view.Sites {
		if site.Building == building {
			return true
		}
	}
	return false
}

func v048ProcessSave(t *testing.T, building string, rawWood, second float64, campStock map[string]float64, startSeconds float64) (sim.GameSave, sim.TileCoord) {
	t.Helper()
	save, _ := wtCampSave(t, startSeconds)
	probe := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	view := probe.View()
	coord := sim.TileCoord{}
	found := false
	for _, cell := range view.Grid.Cells {
		if sim.BuildBlock("residence", cell, view.Tiles, wtSiteList(view)) == "" {
			coord = cell
			found = true
			break
		}
	}
	if !found {
		t.Fatal("找不到空地")
	}
	workers := []sim.BuildWorker{}
	for _, villager := range save.Villagers {
		if len(workers) >= 3 {
			break
		}
		workers = append(workers, sim.BuildWorker{ID: villager.ID, ArriveAt: 0})
	}
	save.Sites = append(save.Sites, sim.BuildSite{
		Building: building, Coord: coord, StartedAt: fp(0), Workers: workers, Paused: false,
	})
	stock := save.Storage.Camp
	for k, v := range campStock {
		stock = stock.With(k, v)
	}
	save.Storage.Camp = stock
	if building == "brick-kiln" {
		works := []sim.BrickKilnWork{{Coord: coord, RawWood: rawWood, RawClay: second, Stored: 0, Progress: 0, LastAt: save.Seconds}}
		save.BrickKilns = &works
	} else {
		works := []sim.WorkshopWork{{Coord: coord, RawWood: rawWood, RawMetal: second, Stored: 0, Progress: 0, LastAt: save.Seconds}}
		save.Workshops = &works
	}
	return save, coord
}

func TestV048BrickKilnAndWorkshopProcessing(t *testing.T) {
	for _, building := range []string{"brick-kiln", "workshop"} {
		t.Run(building, func(t *testing.T) {
			secondKind := "clay"
			if building == "workshop" {
				secondKind = "metal"
			}
			save, _ := v048ProcessSave(t, building, 5, 5, map[string]float64{"wood": 50, secondKind: 50}, 3000)
			world := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
			world.Input.RealSeconds = 1
			world.Tick()
			site := wtFindSite(t, world.View(), building)
			if site.Process == nil || site.Process.Raws[0].Stored != 15 || site.Process.Raws[1].Stored != 5 ||
				world.View().Storage.Wood != 40 || world.View().Storage.At(secondKind) != 50 {
				t.Fatalf("first fetch: process=%+v wood=%v %s=%v", site.Process, world.View().Storage.Wood, secondKind, world.View().Storage.At(secondKind))
			}
			world.Input.RealSeconds = 1
			world.Tick()
			site = wtFindSite(t, world.View(), building)
			if site.Process.Raws[0].Stored != 15 || site.Process.Raws[1].Stored != 15 || world.View().Storage.At(secondKind) != 40 {
				t.Fatalf("second fetch: process=%+v %s=%v", site.Process, secondKind, world.View().Storage.At(secondKind))
			}
			// 4.5h 白天产出一件
			save2, _ := v048ProcessSave(t, building, 10, 10, map[string]float64{"wood": 50, secondKind: 50}, sim.StartGameSeconds)
			world2 := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save2})
			world2.Input.RealSeconds = 27
			world2.Tick()
			site2 := wtFindSite(t, world2.View(), building)
			if site2.Process.Raws[0].Stored != 8 || site2.Process.Raws[1].Stored != 8 || site2.Process.Stored != 1 {
				t.Fatalf("produce: %+v", site2.Process)
			}
			// 送车与到货
			save3, coord3 := v048ProcessSave(t, building, 0, 0, map[string]float64{"wood": 0, secondKind: 0}, sim.StartGameSeconds)
			if building == "brick-kiln" {
				works := []sim.BrickKilnWork{{Coord: coord3, RawWood: 0, RawClay: 0, Stored: 15, Progress: 0, LastAt: save3.Seconds}}
				save3.BrickKilns = &works
			} else {
				works := []sim.WorkshopWork{{Coord: coord3, RawWood: 0, RawMetal: 0, Stored: 15, Progress: 0, LastAt: save3.Seconds}}
				save3.Workshops = &works
			}
			world3 := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save3})
			site3 := func() *SiteView {
				for i := range world3.View().Sites {
					if world3.View().Sites[i].Building == building {
						return &world3.View().Sites[i]
					}
				}
				return nil
			}
			dispatched := false
			for step := 0; step < 24*6 && !dispatched; step++ {
				AdvanceTo(world3, world3.View().Seconds+600)
				s := site3()
				dispatched = s != nil && s.Cart != nil && !s.Cart.Returning
			}
			if !dispatched {
				t.Fatal("没发车")
			}
			product := "brick"
			if building == "workshop" {
				product = "tools"
			}
			if wtFindSite(t, world3.View(), building).Process.Stored != 5 {
				t.Fatalf("发车后场存 = %v", wtFindSite(t, world3.View(), building).Process.Stored)
			}
			arrived := false
			for step := 0; step < 120 && !arrived; step++ {
				AdvanceTo(world3, world3.View().Seconds+60)
				arrived = world3.View().Storage.At(product) > 0
			}
			if !arrived || world3.View().Storage.At(product) != 10 {
				t.Fatalf("到货 %s = %v", product, world3.View().Storage.At(product))
			}
			// 存档往返
			resaved := world3.Save()
			loaded := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &resaved})
			if building == "brick-kiln" && (loaded.Save().BrickKilns == nil || len(*loaded.Save().BrickKilns) == 0) {
				t.Fatal("砖窑状态没入档")
			}
			if building == "workshop" && (loaded.Save().Workshops == nil || len(*loaded.Save().Workshops) == 0) {
				t.Fatal("工坊状态没入档")
			}
		})
	}
}

func TestV048TechOffers(t *testing.T) {
	world := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: uint32Ptr(3), Resources: v048Stock(map[string]float64{
		"wood": 600, "stone": 600, "food": 600, "coin": 600,
	})})
	spot := OpenCamp(world.View())
	PlaceCamp(world, &spot)
	market, ok := FreeSpot(world.View(), "market")
	if !ok {
		t.Fatal("找不到市场")
	}
	world.Input.Place = &sim.PlaceRequest{Building: "market", Coord: market}
	world.Tick()
	AdvanceTo(world, sim.GameSecondsOf(1, "spring", 1, 12))
	before := world.Save()
	if world.View().Caravan != nil {
		t.Fatal("进场前一天不该有商队")
	}
	if before.Tech != nil && before.Tech.Offer != nil && len(before.Tech.Offer.IDs) != 0 {
		t.Fatal("空窗不该摆卡")
	}
	AdvanceTo(world, sim.GameSecondsOf(1, "spring", 2, 12))
	first := world.Save()
	if first.Tech == nil || first.Tech.Offer == nil || len(first.Tech.Offer.IDs) != 3 || first.Tech.Offer.At != sim.GameSecondsOf(1, "spring", 2, 10) {
		t.Fatalf("first offer = %+v", first.Tech)
	}
	world.Input.BuyTech = sp("tree-planting")
	world.Tick()
	after := world.Save()
	if !slices.Equal(after.Tech.Offer.IDs, first.Tech.Offer.IDs) {
		t.Fatal("买走空位不补")
	}
	shown := []string{}
	for _, card := range world.View().Trade.Tech.Offers {
		shown = append(shown, card.ID)
	}
	slices.Sort(shown)
	if !slices.Equal(shown, []string{"corn", "tax"}) {
		t.Fatalf("shown = %v", shown)
	}
	AdvanceTo(world, sim.GameSecondsOf(2, "spring", 2, 12))
	second := world.Save()
	if second.Tech.Offer.At != sim.GameSecondsOf(2, "spring", 2, 10) {
		t.Fatalf("reRolledAt = %v", second.Tech.Offer.At)
	}
	ids := append([]string(nil), second.Tech.Offer.IDs...)
	slices.Sort(ids)
	if !slices.Equal(ids, []string{"corn", "tax"}) {
		t.Fatalf("second ids = %v", ids)
	}
}

func TestV048StoneYard(t *testing.T) {
	world := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: uint32Ptr(3), Resources: v048Stock(map[string]float64{
		"wood": 550, "stone": 250, "food": 1000, "coin": 150,
	})})
	spot := OpenCamp(world.View())
	PlaceCamp(world, &spot)
	wh, ok := FreeSpot(world.View(), "warehouse")
	if !ok {
		t.Fatal("找不到仓库")
	}
	world.Input.Place = &sim.PlaceRequest{Building: "warehouse", Coord: wh}
	world.Tick()
	quarry, ok := FreeSpot(world.View(), "quarry")
	if !ok {
		t.Fatal("找不到采石场")
	}
	world.Input.Place = &sim.PlaceRequest{Building: "quarry", Coord: quarry}
	world.Tick()
	siteAt := func() *SiteView {
		for i := range world.View().Sites {
			if sim.SameCoord(&world.View().Sites[i].Coord, &quarry) {
				return &world.View().Sites[i]
			}
		}
		return nil
	}
	for hour := 0; hour < 24 && siteAt().Stage != "finished"; hour++ {
		AdvanceTo(world, world.View().Seconds+3600)
	}
	if siteAt().QuarryUpgrade != nil {
		t.Fatal("没买科技不该带 quarryUpgrade")
	}
	world.Input.UpgradeQuarry = &quarry
	world.Tick()
	if siteAt().Building != "quarry" {
		t.Fatal("没科技不该升级")
	}
	world.Input.BuyTech = sp("dig-stone")
	world.Tick()
	if siteAt().QuarryUpgrade == nil || *siteAt().QuarryUpgrade != "no-annex" {
		t.Fatalf("quarryUpgrade = %v", siteAt().QuarryUpgrade)
	}
	for step := 0; step < 1200 && siteAt().QuarryUpgrade != nil && *siteAt().QuarryUpgrade != ""; step++ {
		AdvanceTo(world, world.View().Seconds+3*3600)
	}
	if siteAt().QuarryUpgrade == nil || *siteAt().QuarryUpgrade != "" {
		view := world.View()
		site := siteAt()
		t.Fatalf("等采完第一格: %v stage=%s workers=%d harvest=%+v secs=%v", *siteAt().QuarryUpgrade, site.Stage, len(site.Workers), site.Harvest, view.Seconds)
	}
	before := siteAt().Harvest.Stored
	world.Input.UpgradeQuarry = &quarry
	world.Tick()
	upgraded := siteAt()
	if upgraded.Building != "stone-yard" || upgraded.Stage != "foundation" || len(upgraded.Annexes) != 1 {
		t.Fatalf("upgraded = %+v", upgraded)
	}
	annex := upgraded.Annexes[0]
	annexTile, _ := world.View().Tiles.Get(annex)
	if sim.HexDistance(annex, quarry) != 1 || !sim.IsStoneTerrain(annexTile.Terrain) || annexTile.Element != "" || len(upgraded.Workers) != 2 {
		t.Fatalf("annex=%+v tile=%+v workers=%d", annex, annexTile, len(upgraded.Workers))
	}
	// 再点一次不换附格
	world.Input.UpgradeQuarry = &quarry
	world.Tick()
	if siteAt().Annexes[0] != annex {
		t.Fatal("重复升级换了附属格")
	}
	AdvanceTo(world, *upgraded.StartedAt+sim.TotalGameSecondsOf("stone-yard"))
	done := siteAt()
	if done.Building != "stone-yard" || done.Stage != "finished" || done.Harvest == nil || done.Harvest.Resource != "stone" || len(done.Workers) != 2 {
		t.Fatalf("done = %+v harvest=%+v", done, done.Harvest)
	}
	if math.Abs(done.Harvest.Stored-before) > 1e-9 {
		t.Fatalf("施工期间不该挖石: before=%v after=%v", before, done.Harvest.Stored)
	}
}

func TestV048StoneResidence(t *testing.T) {
	save, _ := wtCampSave(t, 3000)
	probe := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	view := probe.View()
	cells := []sim.TileCoord{}
	for _, cell := range view.Grid.Cells {
		if sim.BuildBlock("residence", cell, view.Tiles, wtSiteList(view)) == "" {
			cells = append(cells, cell)
		}
	}
	if len(cells) < 2 {
		t.Fatal("找不到两格住宅位")
	}
	home := cells[1]
	save.Sites = append(append([]sim.BuildSite(nil), save.Sites...),
		sim.BuildSite{Building: "residence", Coord: cells[0], StartedAt: fp(0), Workers: []sim.BuildWorker{}},
		sim.BuildSite{Building: "residence", Coord: home, StartedAt: fp(0), Workers: []sim.BuildWorker{}},
	)
	stock := save.Storage.Camp
	stock = stock.With("wood", 500).With("stone", 500).With("coin", 500)
	save.Storage.Camp = stock
	world := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	at := func() *SiteView {
		for i := range world.View().Sites {
			if sim.SameCoord(&world.View().Sites[i].Coord, &home) {
				return &world.View().Sites[i]
			}
		}
		return nil
	}
	if at().ResidenceUpgrade != nil {
		t.Fatal("没科技不该带 residenceUpgrade")
	}
	world.Input.UpgradeResidence = &home
	world.Tick()
	if at().Building != "residence" {
		t.Fatal("没科技不该升级")
	}
	world.Input.BuyTech = sp("stone-residence")
	world.Tick()
	if at().ResidenceUpgrade == nil || *at().ResidenceUpgrade != "" {
		t.Fatalf("residenceUpgrade = %v", at().ResidenceUpgrade)
	}
	serial, ok := sim.BuildingSerialOf(wtSiteList(world.View()), home)
	if !ok {
		t.Fatal("找不到编号")
	}
	stockBefore := world.View().Storage
	world.Input.UpgradeResidence = &home
	world.Tick()
	upgraded := at()
	if upgraded.Building != "stone-residence" || upgraded.Stage != "foundation" || len(upgraded.Annexes) != 1 {
		t.Fatalf("upgraded = %+v", upgraded)
	}
	annex := upgraded.Annexes[0]
	if sim.HexDistance(annex, home) != 1 {
		t.Fatal("附属格不相邻")
	}
	if stockBefore.Wood-world.View().Storage.Wood != 50 || stockBefore.Stone-world.View().Storage.Stone != 50 {
		t.Fatalf("扣费 wood=%v stone=%v", stockBefore.Wood-world.View().Storage.Wood, stockBefore.Stone-world.View().Storage.Stone)
	}
	serial2, _ := sim.BuildingSerialOf(wtSiteList(world.View()), home)
	if serial2 != serial {
		t.Fatalf("升级改了编号 %d -> %d", serial, serial2)
	}
	world.Input.UpgradeResidence = &home
	world.Tick()
	if at().Annexes[0] != annex {
		t.Fatal("重复升级换了附属格")
	}
	AdvanceTo(world, *upgraded.StartedAt+sim.TotalGameSecondsOf("stone-residence"))
	if at().Stage != "finished" || len(at().Annexes) != 1 || at().ResidenceUpgrade != nil {
		t.Fatalf("done = %+v", at())
	}
}

func TestV048NewLandKilnAndWorkshop(t *testing.T) {
	baseWorld := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: uint32Ptr(3), StartSeconds: sim.StartGameSeconds, Resources: v048Stock(map[string]float64{
		"wood": 3000, "stone": 1500, "food": 3000, "fish": 1000, "coin": 1500,
	})})
	spot := OpenCamp(baseWorld.View())
	PlaceCamp(baseWorld, &spot)
	market, ok := FreeSpot(baseWorld.View(), "market")
	if !ok {
		t.Fatal("找不到市场")
	}
	baseWorld.Input.Place = &sim.PlaceRequest{Building: "market", Coord: market}
	baseWorld.Tick()
	baseWorld.Input.BuyTech = sp("land1")
	baseWorld.Tick()
	base := baseWorld.Save()
	probe := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &base})
	view := probe.View()
	// 找一个第二块地块的可落住宅格
	work := sim.TileCoord{}
	found := false
	for _, cell := range view.Grid.Cells {
		tile, _ := view.Tiles.Get(cell)
		if tile.Parcel == 2 && sim.BuildBlock("residence", cell, view.Tiles, wtSiteList(view)) == "" {
			work = cell
			found = true
			break
		}
	}
	if !found {
		t.Fatal("新地找不到工作格")
	}
	for _, building := range []string{"brick-kiln", "workshop"} {
		t.Run(building, func(t *testing.T) {
			stock := sim.MapProps{}
			_ = stock
			baseSave := base
			workers := []sim.BuildWorker{}
			for _, v := range baseSave.Villagers {
				if len(workers) >= 3 {
					break
				}
				workers = append(workers, sim.BuildWorker{ID: v.ID, ArriveAt: 0})
			}
			baseSave.Sites = append(append([]sim.BuildSite(nil), baseSave.Sites...), sim.BuildSite{
				Building: building, Coord: work, StartedAt: fp(0), Workers: workers, Paused: false,
			})
			campStock := sim.ResourceStock{}
			campStock = campStock.With("food", 5000).With("fish", 500)
			baseSave.Storage.Camp = campStock
			whCoord := sim.TileCoord{}
			foundWh := false
			for _, cell := range view.Grid.Cells {
				tile, _ := view.Tiles.Get(cell)
				if tile.Parcel == 1 && sim.BuildBlock("warehouse", cell, view.Tiles, append(wtSiteList(view), sim.BuildSite{Building: building, Coord: work, StartedAt: fp(0), Workers: []sim.BuildWorker{}})) == "" {
					whCoord = cell
					foundWh = true
					break
				}
			}
			if !foundWh {
				t.Fatal("找不到主岛仓库")
			}
			whStock := sim.ResourceStock{}
			if building == "brick-kiln" {
				whStock = whStock.With("wood", 100).With("clay", 100)
			} else {
				whStock = whStock.With("wood", 100).With("metal", 100)
			}
			baseSave.Sites = append(baseSave.Sites, sim.BuildSite{Building: "warehouse", Coord: whCoord, StartedAt: fp(0), Workers: []sim.BuildWorker{}})
			baseSave.Storage.Warehouses = []sim.WarehouseStore{{Coord: whCoord, Building: "warehouse", Stock: whStock}}
			if building == "brick-kiln" {
				works := []sim.BrickKilnWork{{Coord: work, RawWood: 0, RawClay: 0, Stored: 0, Progress: 0, LastAt: baseSave.Seconds}}
				baseSave.BrickKilns = &works
			} else {
				works := []sim.WorkshopWork{{Coord: work, RawWood: 0, RawMetal: 0, Stored: 0, Progress: 0, LastAt: baseSave.Seconds}}
				baseSave.Workshops = &works
			}
			world := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &baseSave})
			AdvanceTo(world, world.View().Seconds+1)
			AdvanceTo(world, world.View().Seconds+1)
			site := wtFindSite(t, world.View(), building)
			if site.Process.Raws[0].Stored != 10 || site.Process.Raws[1].Stored != 10 {
				t.Fatalf("raws = %+v", site.Process.Raws)
			}
			for _, store := range world.View().Stores {
				if sim.SameCoord(&store.Coord, &whCoord) {
					kind := "clay"
					if building == "workshop" {
						kind = "metal"
					}
					if store.Stock.Wood != 90 || store.Stock.At(kind) != 90 {
						t.Fatalf("store stock = %+v", store.Stock)
					}
				}
			}
		})
	}
}

func TestV048MigrantCampStoreNode(t *testing.T) {
	world := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: uint32Ptr(3), Resources: v048Stock(map[string]float64{
		"wood": 200, "stone": 20, "food": 600, "coin": 400,
	})})
	spot := OpenCamp(world.View())
	PlaceCamp(world, &spot)
	market, ok := FreeSpot(world.View(), "market")
	if !ok {
		t.Fatal("找不到市场")
	}
	world.Input.Place = &sim.PlaceRequest{Building: "market", Coord: market}
	world.Tick()
	world.Input.BuyTech = sp("land1")
	world.Tick()
	campSpot, ok := FreeSpot(world.View(), "migrant-camp")
	if !ok {
		t.Fatal("找不到迁移者营地落点")
	}
	world.Input.Place = &sim.PlaceRequest{Building: "migrant-camp", Coord: campSpot}
	world.Tick()
	foundSite := false
	for _, site := range world.View().Sites {
		if site.Building == "migrant-camp" && sim.SameCoord(&site.Coord, &campSpot) {
			foundSite = true
		}
	}
	if !foundSite {
		t.Fatal("迁移者营地没落下")
	}
	var node *StoreView
	for i := range world.View().Stores {
		if sim.SameCoord(&world.View().Stores[i].Coord, &campSpot) {
			node = &world.View().Stores[i]
		}
	}
	if node == nil || node.Building != "migrant-camp" || node.Capacity != 600 {
		t.Fatalf("store node = %+v", node)
	}
}
