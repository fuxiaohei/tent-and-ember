package world

import (
	"math"
	"testing"

	sim "tiny-town-go/internal/sim"
)

func v048LiveNeighbor(t *testing.T, view *WorldView, coord sim.TileCoord) sim.TileCoord {
	t.Helper()
	for _, next := range sim.Neighbors(coord.Col, coord.Row) {
		if tile, ok := view.Tiles.Get(next); ok && sim.IsWalkable(tile) {
			return next
		}
	}
	t.Fatal("没有可走邻格")
	return sim.TileCoord{}
}

func TestV048StoneRoadsPurchaseAndView(t *testing.T) {
	richStock := sim.ResourceStock{Stone: 300, Brick: 80, Coin: 300}
	rich := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Resources: &richStock})
	rich.Input.BuyTech = sp("stone-roads")
	rich.Tick()
	after := rich.View()
	loaded := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: func() *sim.GameSave { s := rich.Save(); return &s }()})
	if !slicesContains(after.Trade.Tech.Owned, "stone-roads") ||
		after.Storage.Stone != 0 || after.Storage.Brick != 0 || after.Storage.Coin != 0 ||
		!loaded.View().StoneRoads {
		t.Fatalf("同余 after=%+v loaded=%v", after.Storage, loaded.View().StoneRoads)
	}
	poorStock := sim.ResourceStock{Stone: 300, Brick: 79, Coin: 300}
	poor := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Resources: &poorStock})
	poor.Input.BuyTech = sp("stone-roads")
	poor.Tick()
	if slicesContains(poor.View().Trade.Tech.Owned, "stone-roads") ||
		poor.View().Storage.Stone != 300 || poor.View().Storage.Brick != 79 || poor.View().Storage.Coin != 300 {
		t.Fatalf("poor should reject: %+v %+v", poor.View().Trade.Tech.Owned, poor.View().Storage)
	}
	oldSave, _ := wtCampSave(t, 3000)
	old := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &oldSave})
	if old.View().StoneRoads {
		t.Fatal("旧档不该有石板路")
	}
}

func TestV048StoneRoadsWorkerArrival(t *testing.T) {
	stock := sim.ResourceStock{Wood: 500, Stone: 100, Food: 500, Fish: 200}
	world := CreateGameWorld(GameWorldOptions{
		Seed: uint32Ptr(11), StartSeconds: sim.StartGameSeconds, Resources: &stock,
	})
	PlaceCamp(world, nil)
	work := wtFree(t, world.View(), "warehouse")
	world.Input.Place = &sim.PlaceRequest{Building: "warehouse", Coord: work}
	world.Tick()
	base := world.Save()
	saved := base
	sites := append([]sim.BuildSite(nil), base.Sites...)
	for i := range sites {
		if sites[i].Building == "warehouse" {
			sites[i].StartedAt = fp(0)
			sites[i].Workers = []sim.BuildWorker{}
		}
	}
	saved.Sites = sites
	villagers := append([]sim.Villager(nil), base.Villagers...)
	for i := range villagers {
		villagers[i].Workplace = nil
	}
	saved.Villagers = villagers
	saved.Consumption.LastMealAt = base.Seconds
	stoneSaved := saved
	owned := []string{"stone-roads"}
	stoneSaved.Tech = &sim.TechState{Owned: owned}
	dirt := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &saved})
	stone := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &stoneSaved})
	target := saved.Seconds + 60
	AdvanceTo(dirt, target)
	AdvanceTo(stone, target)
	dirtView := dirt.View()
	stoneView := stone.View()
	home := stoneView.Villagers[0].Home
	route := sim.RouteBetween(home, work, stoneView.Roads, stoneView.Tiles, false)
	workEdge := float64(sim.VillagerTileGameSeconds) / float64(sim.VillagerWorkWalkMultiplier)
	expectedDirt := target + sim.RouteTravelSeconds(route, home, work, dirtView.Roads, workEdge, false) + workEdge
	expectedStone := target + sim.RouteTravelSeconds(route, home, work, stoneView.Roads, workEdge, true) + workEdge
	dirtSite := wtFindSite(t, dirtView, "warehouse")
	stoneSite := wtFindSite(t, stoneView, "warehouse")
	if len(dirtSite.Workers) != 1 || len(stoneSite.Workers) != 1 || len(route) <= 1 {
		t.Fatalf("route=%v dirtWorkers=%v stoneWorkers=%v", route, dirtSite.Workers, stoneSite.Workers)
	}
	if dirtSite.Workers[0].ArriveAt != expectedDirt || stoneSite.Workers[0].ArriveAt != expectedStone ||
		!(stoneSite.Workers[0].ArriveAt < dirtSite.Workers[0].ArriveAt) {
		t.Fatalf("arrive dirt=%v want %v stone=%v want %v", dirtSite.Workers[0].ArriveAt, expectedDirt, stoneSite.Workers[0].ArriveAt, expectedStone)
	}
}

func TestV048StoneRoadsProductionCartTravel(t *testing.T) {
	stock := sim.ResourceStock{Wood: 200, Stone: 50, Food: 100, Fish: 0}
	world := CreateGameWorld(GameWorldOptions{Seed: uint32Ptr(77), StartSeconds: sim.StartGameSeconds, Resources: &stock})
	PlaceCamp(world, nil)
	spot := wtFree(t, world.View(), "lumber-camp")
	world.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: spot}
	world.Tick()
	site := wtFindSite(t, world.View(), "lumber-camp")
	AdvanceTo(world, *site.StartedAt+sim.TotalGameSecondsOf("lumber-camp"))
	base := world.Save()
	dayStart := math.Floor(base.Seconds/float64(sim.DayGameSeconds)) * float64(sim.DayGameSeconds)
	at := dayStart + 10*3600 + 1800
	if at <= base.Seconds {
		at += sim.DayGameSeconds
	}
	saved := base
	saved.Seconds = at
	harvests := append([]sim.SiteHarvest(nil), base.Harvests...)
	for i := range harvests {
		harvests[i].Stored = 15
		sendAt := 12.0
		harvests[i].SendAt = &sendAt
	}
	saved.Harvests = harvests
	saved.Consumption.LastMealAt = at - math.Mod(at, 3600)
	stoneSaved := saved
	stoneSaved.Tech = &sim.TechState{Owned: []string{"stone-roads"}}
	dirt := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &saved})
	stone := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &stoneSaved})
	travel := func(w *GameWorld) float64 {
		w.Input.RealSeconds = 60.0 / (sim.GameSecondsPerRealSecond * sim.DefaultSpeed)
		w.Tick()
		trips := w.Save().Carts
		if len(trips) == 0 {
			t.Fatalf("no cart: %+v", w.Save().Harvests)
		}
		return trips[0].ArriveAt - trips[0].DepartAt
	}
	dirtTravel := travel(dirt)
	stoneTravel := travel(stone)
	if !(stoneTravel < dirtTravel) || !closeToTest(stoneTravel, dirtTravel/sim.STONE_ROAD_SPEED, 6) {
		t.Fatalf("cart travel dirt=%v stone=%v", dirtTravel, stoneTravel)
	}
}

func closeToTest(got, want float64, digits int) bool {
	_ = digits
	return math.Abs(got-want) <= 1e-6*math.Max(1, math.Abs(want))
}

func slicesContains(items []string, target string) bool {
	for _, item := range items {
		if item == target {
			return true
		}
	}
	return false
}

func TestV048StoneRoadsSupplyCartTravel(t *testing.T) {
	base, camp := wtCampSave(t, 8*3600+3000)
	makeSave := func(stone bool) sim.GameSave {
		probe := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &base})
		coord := v048LiveNeighbor(t, probe.View(), camp)
		save := base
		exp := sim.InitialExperience(base.Seconds)
		exp.Age = 3
		save.Experience = &exp
		sites := append([]sim.BuildSite(nil), base.Sites...)
		sites = append(sites, sim.BuildSite{Building: "warehouse", Coord: coord, StartedAt: fp(0), Workers: []sim.BuildWorker{}})
		save.Sites = sites
		save.Roads = []sim.RoadLink{{From: camp, To: coord}}
		villagers := append([]sim.Villager(nil), base.Villagers...)
		for i := range villagers {
			villagers[i].Workplace = nil
		}
		save.Villagers = villagers
		stock := sim.ResourceStock{Food: 500, Wood: 500}
		whStock := sim.ResourceStock{Brick: 10}
		save.Storage = sim.StoreState{
			Camp: stock,
			Warehouses: []sim.WarehouseStore{{
				Coord: coord, Building: "warehouse", Stock: whStock,
			}},
		}
		if stone {
			save.Tech = &sim.TechState{Owned: []string{"stone-roads"}}
		} else {
			save.Tech = nil
		}
		save.Seconds = 8*3600 + 3000
		save.Consumption.LastMealAt = save.Seconds
		save.Supplies = nil
		return save
	}
	at := float64(10*3600 + 30*60)
	withTime := func(stone bool) sim.GameSave {
		s := makeSave(stone)
		w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &s})
		out := w.Save()
		out.Seconds = at
		out.Consumption.LastMealAt = at - math.Mod(at, 3600)
		return out
	}
	dispatch := func(stone bool) *sim.HomeCartTrip {
		s := withTime(stone)
		w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &s})
		AdvanceTo(w, at+30*60)
		saved := w.Save()
		if saved.Supplies == nil || len(saved.Supplies.Carts) == 0 {
			t.Fatalf("no supply cart stone=%v supplies=%+v", stone, saved.Supplies)
		}
		return &saved.Supplies.Carts[0]
	}
	dirtTrip := dispatch(false)
	stoneTrip := dispatch(true)
	if len(dirtTrip.Stops) == 0 || len(stoneTrip.Stops) == 0 {
		t.Fatal("no stops")
	}
	dirtLeg := dirtTrip.Stops[0].ArriveAt - dirtTrip.DepartAt
	stoneLeg := stoneTrip.Stops[0].ArriveAt - stoneTrip.DepartAt
	dirtBack := dirtTrip.BackAt - dirtTrip.Stops[0].LeaveAt
	stoneBack := stoneTrip.BackAt - stoneTrip.Stops[0].LeaveAt
	if dirtLeg != sim.CART_EDGE_GAME_SECONDS || dirtBack != sim.CART_EDGE_GAME_SECONDS ||
		!closeToTest(stoneLeg, sim.CART_EDGE_GAME_SECONDS/sim.STONE_ROAD_SPEED, 6) ||
		!closeToTest(stoneBack, sim.CART_EDGE_GAME_SECONDS/sim.STONE_ROAD_SPEED, 6) {
		t.Fatalf("dirt leg/back=%v/%v stone=%v/%v", dirtLeg, dirtBack, stoneLeg, stoneBack)
	}
}

func TestV048LogisticsShortcutOnDelivery(t *testing.T) {
	world := CreateGameWorld(GameWorldOptions{Seed: uint32Ptr(77), StartSeconds: sim.StartGameSeconds})
	camp := PlaceCamp(world, nil)
	spot := wtFree(t, world.View(), "lumber-camp")
	world.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: spot}
	world.Tick()
	lumberOf := func() *SiteView { return wtFindSite(t, world.View(), "lumber-camp") }
	AdvanceTo(world, *lumberOf().StartedAt+sim.TotalGameSecondsOf("lumber-camp"))
	dayStart := math.Floor(world.View().Seconds/float64(sim.DayGameSeconds)) * float64(sim.DayGameSeconds)
	at := dayStart + 10*3600 + 1800
	if at <= world.View().Seconds {
		at += sim.DayGameSeconds
	}
	AdvanceTo(world, at)

	tiles := world.View().Tiles
	direct := sim.ShortestWalk(spot, []sim.TileCoord{camp}, tiles)
	bestScore := -1
	var waypoint sim.TileCoord
	found := false
	for _, cell := range world.View().Grid.Cells {
		info, _ := tiles.Get(cell)
		if !sim.IsWalkable(info) {
			continue
		}
		if len(sim.ShortestWalk(spot, []sim.TileCoord{cell}, tiles)) <= 1 {
			continue
		}
		score := sim.HexDistance(cell, spot) + sim.HexDistance(cell, camp)
		if score > bestScore {
			bestScore, waypoint, found = score, cell, true
		}
	}
	if !found {
		t.Fatal("找不到路点")
	}
	partA := sim.ShortestWalk(spot, []sim.TileCoord{waypoint}, tiles)
	partB := sim.ShortestWalk(waypoint, []sim.TileCoord{camp}, tiles)
	detour := append(append([]sim.TileCoord(nil), partA...), partB[1:]...)
	detourEdges := len(detour) - 1
	if float64(detourEdges) < float64(len(direct)-1)*sim.ROAD_SHORTCUT_RATIO ||
		detourEdges-(len(direct)-1) < sim.ROAD_SHORTCUT_MIN_SAVED {
		t.Fatalf("绕行前提不足: detour=%d direct=%d", detourEdges, len(direct)-1)
	}
	base := world.Save()
	saved := base
	roads := make([]sim.RoadLink, 0, detourEdges)
	for index := 1; index < len(detour); index++ {
		roads = append(roads, sim.RoadLink{From: detour[index-1], To: detour[index]})
	}
	saved.Roads = roads
	harvests := append([]sim.SiteHarvest(nil), base.Harvests...)
	for i := range harvests {
		harvests[i].Stored = 15
		sendAt := 12.0
		harvests[i].SendAt = &sendAt
	}
	saved.Harvests = harvests
	saved.Consumption.LastMealAt = at - math.Mod(at, 3600)
	next := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &saved})
	next.Input.RealSeconds = 60.0 / (sim.GameSecondsPerRealSecond * sim.DefaultSpeed)
	next.Tick()
	grownRoads := next.View().Roads
	shortcutKey := sim.LinkKey(sim.RoadLink{From: direct[0], To: direct[1]})
	hasShortcut := false
	for _, link := range grownRoads {
		if sim.LinkKey(link) == shortcutKey {
			hasShortcut = true
			break
		}
	}
	if !hasShortcut {
		t.Fatalf("应补上近道首段 %v", shortcutKey)
	}
	var trip *sim.CartTrip
	for i := range next.Save().Carts {
		if next.Save().Carts[i].Camp == spot {
			trip = &next.Save().Carts[i]
			break
		}
	}
	if trip == nil {
		t.Fatal("没发车")
	}
	edges := int(math.Round((trip.ArriveAt - trip.DepartAt) / sim.CartTravelSeconds(1)))
	if edges >= detourEdges || edges > len(direct)-1 {
		t.Fatalf("近道后耗时 %d 段，绕行 %d 直走 %d", edges, detourEdges, len(direct)-1)
	}
}
