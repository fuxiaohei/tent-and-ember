package world

import (
	"testing"

	sim "tiny-town-go/internal/sim"
)

type supWarehouseSpec struct {
	coord *sim.TileCoord
	stock map[string]float64
}

type supTownInput struct {
	startSeconds float64
	homes        int
	homeCoords   []sim.TileCoord
	warehouses   []supWarehouseSpec
	homeRack     *sim.HomeSupply
	supplies     func(*sim.SupplyState)
	villagerHome *sim.TileCoord
	age          int
}

type supTown struct {
	world           *GameWorld
	homeCoords      []sim.TileCoord
	warehouseCoords []sim.TileCoord
	extraVillager   *int
}

func v048MakeTown(t *testing.T, input supTownInput) *supTown {
	t.Helper()
	base, campCoord := wtCampSave(t, 3000)
	probe := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &base})
	view := probe.View()
	free := []sim.TileCoord{}
	for _, cell := range view.Grid.Cells {
		if sim.BuildBlock("residence", cell, view.Tiles, wtSiteList(view)) == "" {
			free = append(free, cell)
		}
	}
	picked := map[string]bool{sim.TileKey(campCoord): true}
	takeCell := func() sim.TileCoord {
		for _, cell := range free {
			if !picked[sim.TileKey(cell)] {
				picked[sim.TileKey(cell)] = true
				return cell
			}
		}
		t.Fatal("没有空格")
		return sim.TileCoord{}
	}
	warehouseCoords := make([]sim.TileCoord, 0, len(input.warehouses))
	for _, spec := range input.warehouses {
		if spec.coord != nil {
			warehouseCoords = append(warehouseCoords, *spec.coord)
		} else {
			warehouseCoords = append(warehouseCoords, takeCell())
		}
	}
	homeCoords := input.homeCoords
	if homeCoords == nil {
		homeCoords = make([]sim.TileCoord, 0, input.homes)
		for i := 0; i < input.homes; i++ {
			homeCoords = append(homeCoords, takeCell())
		}
	}
	sites := append([]sim.BuildSite{}, base.Sites...)
	for _, coord := range warehouseCoords {
		sites = append(sites, sim.BuildSite{Building: "warehouse", Coord: coord, StartedAt: fp(0), Workers: []sim.BuildWorker{}})
	}
	for _, coord := range homeCoords {
		sites = append(sites, sim.BuildSite{Building: "residence", Coord: coord, StartedAt: fp(0), Workers: []sim.BuildWorker{}})
	}
	homeSupplies := []sim.HomeSupply{{Coord: campCoord, Plank: 1, Brick: 1, Tools: 1}}
	for _, coord := range homeCoords {
		homeSupplies = append(homeSupplies, sim.HomeSupply{
			Coord: coord,
			Plank: func() int {
				if input.homeRack != nil {
					return input.homeRack.Plank
				}
				return 0
			}(),
			Brick: func() int {
				if input.homeRack != nil {
					return input.homeRack.Brick
				}
				return 0
			}(),
			Tools: func() int {
				if input.homeRack != nil {
					return input.homeRack.Tools
				}
				return 0
			}(),
		})
	}
	supplies := sim.SupplyState{
		Homes: homeSupplies, Carts: []sim.HomeCartTrip{},
		LastDecayDay:  int(input.startSeconds) / sim.DayGameSeconds,
		LastCheckHour: int(input.startSeconds) / 3600,
	}
	if input.supplies != nil {
		input.supplies(&supplies)
	}
	villagers := append([]sim.Villager{}, base.Villagers...)
	var extraID *int
	if input.villagerHome != nil {
		template := base.Villagers[0]
		id := 0
		for _, v := range villagers {
			if v.ID > id {
				id = v.ID
			}
		}
		id++
		extraID = &id
		template.ID = id
		template.Home = *input.villagerHome
		template.Workplace = nil
		villagers = append(villagers, template)
	}
	stock := sim.ResourceStock{}
	stock = stock.With("wood", 5000).With("stone", 5000).With("food", 5000).With("fish", 5000).With("coin", 500)
	warehouses := make([]sim.WarehouseStore, len(warehouseCoords))
	for i, coord := range warehouseCoords {
		whStock := sim.ResourceStock{}
		for k, v := range input.warehouses[i].stock {
			whStock = whStock.With(k, v)
		}
		warehouses[i] = sim.WarehouseStore{Coord: coord, Building: "warehouse", Stock: whStock}
	}
	age := input.age
	if age == 0 {
		age = 3
	}
	exp := sim.InitialExperience(input.startSeconds)
	exp.Age = age
	save := base
	save.Seconds = input.startSeconds
	save.Sites = sites
	save.Villagers = villagers
	save.Experience = &exp
	store := save.Storage
	store.Camp = stock
	store.Warehouses = warehouses
	save.Storage = store
	save.Consumption.LastMealAt = input.startSeconds
	save.Supplies = &supplies
	// 关闭自动发车对手动仓库库存的干扰：仓库刚建好、没工人，不会发生产车
	world := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	return &supTown{world: world, homeCoords: homeCoords, warehouseCoords: warehouseCoords, extraVillager: extraID}
}

func supWarehouseStockOf(world *GameWorld, index int) sim.ResourceStock {
	coords := []sim.TileCoord{}
	for _, store := range world.View().Stores {
		if store.Building == "warehouse" {
			coords = append(coords, store.Coord)
		}
	}
	coord := coords[index]
	for _, store := range world.View().Stores {
		if sim.SameCoord(&store.Coord, &coord) {
			return store.Stock
		}
	}
	return sim.ResourceStock{}
}

func supWarehouseView(world *GameWorld, index int) *SiteView {
	coords := []sim.TileCoord{}
	for _, store := range world.View().Stores {
		if store.Building == "warehouse" {
			coords = append(coords, store.Coord)
		}
	}
	coord := coords[index]
	for i := range world.View().Sites {
		if sim.SameCoord(&world.View().Sites[i].Coord, &coord) {
			return &world.View().Sites[i]
		}
	}
	return nil
}

func TestV048SuppliesHourlyDispatchAndIncidents(t *testing.T) {
	town := v048MakeTown(t, supTownInput{
		startSeconds: 8 * 3600,
		homes:        4,
		warehouses:   []supWarehouseSpec{{stock: map[string]float64{"plank": 10, "brick": 5, "tools": 5}}},
	})
	world := town.world
	AdvanceTo(world, 9*3600)
	view := world.View()
	for _, coord := range town.homeCoords {
		supply := sim.HomeSupplyAt(view.Supplies, coord)
		if supply == nil || *supply != (sim.HomeSupply{Coord: coord, Plank: 1, Brick: 1, Tools: 1}) {
			t.Fatalf("home supply = %+v", supply)
		}
		if sim.SupplyBonusOf(supply) != 1.15 {
			t.Fatalf("bonus = %v", sim.SupplyBonusOf(supply))
		}
	}
	stock := supWarehouseStockOf(world, 0)
	if stock.Plank != 6 || stock.Brick != 1 || stock.Tools != 1 {
		t.Fatalf("warehouse stock = %+v", stock)
	}
	cart := supWarehouseView(world, 0).SupplyCart
	if cart == nil || cart.Waiting || cart.Phase != 0 {
		t.Fatalf("cart = %+v", cart)
	}
	AdvanceTo(world, 10*3600)
	stock = supWarehouseStockOf(world, 0)
	if stock.Plank != 6 || stock.Brick != 1 || stock.Tools != 1 || supWarehouseView(world, 0).SupplyCart == nil {
		t.Fatalf("10h stock=%+v cart=%+v", stock, supWarehouseView(world, 0).SupplyCart)
	}
	evening := v048MakeTown(t, supTownInput{
		startSeconds: 18 * 3600,
		homes:        1,
		warehouses:   []supWarehouseSpec{{stock: map[string]float64{"plank": 3}}},
		supplies:     func(s *sim.SupplyState) { s.LastCheckHour = 17 },
	})
	evening.world.Tick()
	if got := sim.HomeSupplyAt(evening.world.View().Supplies, evening.homeCoords[0]); got == nil || *got != (sim.HomeSupply{Coord: evening.homeCoords[0], Plank: 3}) {
		t.Fatalf("18h home = %+v", got)
	}
	rest := v048MakeTown(t, supTownInput{
		startSeconds: 19 * 3600,
		homes:        1,
		warehouses:   []supWarehouseSpec{{stock: map[string]float64{"plank": 3}}},
		supplies:     func(s *sim.SupplyState) { s.LastCheckHour = 18 },
	})
	rest.world.Tick()
	if sim.HomeSupplyTotal(*sim.HomeSupplyAt(rest.world.View().Supplies, rest.homeCoords[0])) != 0 ||
		supWarehouseStockOf(rest.world, 0).Plank != 3 ||
		supWarehouseView(rest.world, 0).SupplyCart != nil {
		t.Fatalf("19h should rest: home=%+v stock=%+v cart=%+v",
			sim.HomeSupplyAt(rest.world.View().Supplies, rest.homeCoords[0]),
			supWarehouseStockOf(rest.world, 0), supWarehouseView(rest.world, 0).SupplyCart)
	}
	AdvanceTo(rest.world, float64(sim.DayGameSeconds)+9*3600)
	if sim.HomeSupplyTotal(*sim.HomeSupplyAt(rest.world.View().Supplies, rest.homeCoords[0])) != 3 ||
		supWarehouseStockOf(rest.world, 0).Plank != 0 {
		t.Fatalf("next day 9h home=%+v stock=%+v", sim.HomeSupplyAt(rest.world.View().Supplies, rest.homeCoords[0]), supWarehouseStockOf(rest.world, 0))
	}
}

func TestV048SuppliesMultiWarehouseAndDecay(t *testing.T) {
	town := v048MakeTown(t, supTownInput{
		startSeconds: 8 * 3600,
		homes:        1,
		warehouses: []supWarehouseSpec{
			{stock: map[string]float64{"plank": 1}},
			{stock: map[string]float64{"brick": 1, "tools": 1}},
			{},
		},
	})
	AdvanceTo(town.world, 9*3600)
	view := town.world.View()
	if got := sim.HomeSupplyAt(view.Supplies, town.homeCoords[0]); got == nil || *got != (sim.HomeSupply{Coord: town.homeCoords[0], Plank: 1, Brick: 1, Tools: 1}) {
		t.Fatalf("multi warehouse home = %+v", got)
	}
	for i := 0; i < 3; i++ {
		stock := supWarehouseStockOf(town.world, i)
		if stock.Plank != 0 || stock.Brick != 0 || stock.Tools != 0 {
			t.Fatalf("warehouse %d stock = %+v", i, stock)
		}
	}
	if supWarehouseView(town.world, 0).SupplyCart == nil || supWarehouseView(town.world, 1).SupplyCart == nil || supWarehouseView(town.world, 2).SupplyCart != nil {
		t.Fatal("cart busy flags mismatch")
	}

	decayTown := v048MakeTown(t, supTownInput{
		startSeconds: sim.DayGameSeconds,
		homes:        1,
		warehouses:   []supWarehouseSpec{{}},
		homeRack:     &sim.HomeSupply{Plank: 1, Brick: 1, Tools: 1},
		supplies: func(s *sim.SupplyState) {
			s.LastDecayDay = 0
			s.LastCheckHour = 23
		},
	})
	decayTown.world.Tick()
	home := decayTown.homeCoords[0]
	if got := sim.HomeSupplyAt(decayTown.world.View().Supplies, home); got == nil || *got != (sim.HomeSupply{Coord: home, Plank: 1, Brick: 1, Tools: 1}) {
		t.Fatalf("before decay = %+v", got)
	}
	AdvanceTo(decayTown.world, float64(sim.DayGameSeconds)+3*3600)
	expected := sim.DecayHomeSupply(sim.HomeSupply{Coord: home, Plank: 1, Brick: 1, Tools: 1}, 11, 1)
	if got := sim.HomeSupplyAt(decayTown.world.View().Supplies, home); got == nil || *got != expected || sim.HomeSupplyTotal(expected) != 1 {
		t.Fatalf("decay = %+v want %+v", got, expected)
	}
	AdvanceTo(decayTown.world, float64(sim.DayGameSeconds)+3*3600+3600)
	if got := sim.HomeSupplyAt(decayTown.world.View().Supplies, home); got == nil || *got != expected {
		t.Fatalf("second hour changed decay: %+v", got)
	}
}

func TestV048SuppliesLegacyAndSelectionViews(t *testing.T) {
	town := v048MakeTown(t, supTownInput{
		startSeconds: 8 * 3600,
		homes:        1,
		warehouses:   []supWarehouseSpec{{stock: map[string]float64{"plank": 3}}},
	})
	AdvanceTo(town.world, 9*3600)
	save := town.world.Save()
	home := town.homeCoords[0]
	if save.Supplies == nil || sim.HomeSupplyAt(save.Supplies.Homes, home) == nil || *sim.HomeSupplyAt(save.Supplies.Homes, home) != (sim.HomeSupply{Coord: home, Plank: 3}) {
		t.Fatalf("save supplies = %+v", save.Supplies)
	}
	reloaded := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	if got := sim.HomeSupplyAt(reloaded.View().Supplies, home); got == nil || *got != (sim.HomeSupply{Coord: home, Plank: 3}) {
		t.Fatalf("reloaded = %+v", got)
	}
	legacy := save
	legacy.Supplies = nil
	old := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &legacy})
	if len(old.View().Supplies) != 2 {
		t.Fatalf("legacy homes = %d want 2", len(old.View().Supplies))
	}
	for _, supply := range old.View().Supplies {
		if sim.HomeSupplyTotal(supply) != 0 {
			t.Fatalf("legacy home should be empty: %+v", supply)
		}
	}
	if old.Save().Supplies == nil || len(old.Save().Supplies.Homes) != 2 {
		t.Fatalf("legacy save supplies = %+v", old.Save().Supplies)
	}

	// AGE III 名片带工具架；AGE II 清空且不带
	for _, age := range []int{3, 2} {
		home := town.homeCoords[0]
		townAge := v048MakeTown(t, supTownInput{
			startSeconds: 8 * 3600,
			homes:        1,
			homeCoords:   []sim.TileCoord{home},
			warehouses:   []supWarehouseSpec{{stock: map[string]float64{"plank": 1, "brick": 1, "tools": 1}}},
			villagerHome: &home,
			age:          age,
		})
		AdvanceTo(townAge.world, 9*3600)
		townAge.world.Input.SelectVillager = townAge.extraVillager
		townAge.world.Tick()
		selected := townAge.world.View().SelectedVillager
		if selected == nil {
			t.Fatalf("age %d selected nil", age)
		}
		if age == 3 {
			if selected.Supply == nil || *selected.Supply != (sim.SupplySummary{Plank: 1, Brick: 1, Tools: 1, Bonus: 1.15}) {
				t.Fatalf("age3 supply = %+v", selected.Supply)
			}
		} else {
			if selected.Supply != nil {
				t.Fatalf("age2 selected supply = %+v", selected.Supply)
			}
			rack := sim.HomeSupplyAt(townAge.world.View().Supplies, home)
			if rack == nil || sim.HomeSupplyTotal(*rack) != 0 || sim.SupplyBonusOf(rack) != 1 {
				t.Fatalf("age2 rack = %+v", rack)
			}
		}
	}
}
