package world

// 镜像 TS test/world/expansion.test.ts（v0.4.8）：买地生效面、扣费、
// 主岛不变 / 矿点只在新块、锁着的地不进玩法与画面、新土地建造、驿站重挑、存读档。

import (
	"slices"
	"testing"

	sim "tiny-town-go/internal/sim"
)

const expansionSeed = 3

func expansionCoinWorld(coin float64) *GameWorld {
	stock := sim.ResourceStock{Coin: coin}
	return CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: uint32Ptr(expansionSeed), Resources: &stock})
}

func expansionCellsOfKeys(keys *sim.CellSet) []sim.TileCoord {
	out := make([]sim.TileCoord, 0)
	for _, key := range keys.Keys() {
		out = append(out, sim.DecodeLocalKey(sim.GlobalFrame, key))
	}
	return out
}

func expansionSnapshot(view *WorldView, cells []sim.TileCoord) map[string]string {
	out := map[string]string{}
	for _, cell := range cells {
		tile, _ := view.Tiles.Get(cell)
		value := string(tile.Terrain) + ":"
		if tile.Element != "" {
			value += string(tile.Element)
		}
		out[sim.TileKey(cell)] = value
	}
	return out
}

func expansionSameCells(before, after map[string]string) bool {
	for key, value := range before {
		if after[key] != value {
			return false
		}
	}
	return true
}

func TestExpansionUnlockFrame(t *testing.T) {
	world := expansionCoinWorld(400)
	geometry := sim.ParcelGeometryOf(expansionSeed, sim.ExpansionCW)
	second := expansionCellsOfKeys(sim.UnlockCells(geometry, 1))
	view := world.View()
	walkableBefore := 0
	for _, cell := range second {
		tile, _ := view.Tiles.Get(cell)
		if sim.IsWalkable(tile) {
			walkableBefore++
		}
	}
	if walkableBefore != 0 {
		t.Fatalf("买前第二块可走格 = %d", walkableBefore)
	}
	world.Input.BuyTech = sp("land1")
	world.Tick()
	after := world.View()
	if !slices.Equal(after.Parcels, []int{0, 1}) {
		t.Fatalf("parcels = %v", after.Parcels)
	}
	corridor := expansionCellsOfKeys(sim.PatchCorridor(geometry, []int{0, 1}))
	corridorFlat := true
	var oldEnd, freshEnd *sim.TileCoord
	for _, cell := range corridor {
		tile, _ := after.Tiles.Get(cell)
		if !sim.IsWalkable(tile) {
			corridorFlat = false
		}
		for _, near := range sim.Neighbors(cell.Col, cell.Row) {
			nearTile, _ := after.Tiles.Get(near)
			if !sim.IsWalkable(nearTile) {
				continue
			}
			if near.Col < 32 && oldEnd == nil {
				c := near
				oldEnd = &c
			}
			if near.Col >= 32 && freshEnd == nil {
				c := near
				freshEnd = &c
			}
		}
	}
	linked := oldEnd != nil && freshEnd != nil && len(sim.ShortestWalk(*oldEnd, []sim.TileCoord{*freshEnd}, after.Tiles)) > 0
	if !corridorFlat || !linked {
		t.Fatalf("corridorFlat=%v linked=%v", corridorFlat, linked)
	}
	if after.Expansion != sim.ExpansionCW || after.Parcels[0] != 0 || after.Parcels[1] != 1 {
		t.Fatalf("expansion/parcels = %s / %v", after.Expansion, after.Parcels)
	}
}

func TestExpansionChargeAndReject(t *testing.T) {
	poor := expansionCoinWorld(399)
	poor.Input.BuyTech = sp("land1")
	poor.Tick()
	if poor.Save().Storage.Camp.Coin != 399 || !slices.Equal(poor.View().Parcels, []int{0}) {
		t.Fatalf("rejected coin=%v parcels=%v", poor.Save().Storage.Camp.Coin, poor.View().Parcels)
	}
	rich := expansionCoinWorld(400)
	rich.Input.BuyTech = sp("land1")
	rich.Tick()
	if rich.Save().Storage.Camp.Coin != 0 || !slices.Equal(rich.View().Parcels, []int{0, 1}) {
		t.Fatalf("paid coin=%v parcels=%v", rich.Save().Storage.Camp.Coin, rich.View().Parcels)
	}
	rich.Input.BuyTech = sp("land1")
	rich.Tick()
	if rich.Save().Storage.Camp.Coin != 0 {
		t.Fatalf("rebuy coin=%v", rich.Save().Storage.Camp.Coin)
	}
}

func TestExpansionMainUnchangedDepositsOnlyNewLand(t *testing.T) {
	world := expansionCoinWorld(400)
	before := expansionSnapshot(world.View(), world.View().Grid.Cells)
	world.Input.BuyTech = sp("land1")
	world.Tick()
	view := world.View()
	afterMain := expansionSnapshot(view, expansionCellsOfKeys(sim.ParcelCells(sim.ParcelGeometryOf(expansionSeed, sim.ExpansionCW), []int{0})))
	if !expansionSameCells(before, afterMain) {
		t.Fatal("主岛逐格变了")
	}
	clayMain, ironMain := false, false
	for _, cell := range expansionCellsOfKeys(sim.ParcelCells(sim.ParcelGeometryOf(expansionSeed, sim.ExpansionCW), []int{0})) {
		tile, _ := view.Tiles.Get(cell)
		if tile.Element == sim.GroundClay {
			clayMain = true
		}
		if tile.Element == sim.GroundIronOre {
			ironMain = true
		}
	}
	if clayMain || ironMain {
		t.Fatal("主岛不该有矿点元素")
	}
	if len(view.Props.Deposits) == 0 {
		t.Fatal("新地应有矿点")
	}
	hasClay, hasIron, allFresh := false, false, true
	for _, deposit := range view.Props.Deposits {
		if deposit.Kind == sim.DepositClay {
			hasClay = true
		}
		if deposit.Kind == sim.DepositIronOre {
			hasIron = true
		}
		if deposit.Col < 32 && deposit.Row < 40 {
			// cw 第二块 origin (32,0)，但补丁可伸进主岛矩形；矿点不应落在补丁里；
			// TS 断言 allFresh = deposit.col >= 32（seed 3 的矿点都在 x≥32）。
			allFresh = false
		}
		if deposit.Col < 32 {
			allFresh = false
		}
	}
	if !hasClay || !hasIron || !allFresh {
		t.Fatalf("deposits clay=%v iron=%v fresh=%v count=%d", hasClay, hasIron, allFresh, len(view.Props.Deposits))
	}
}

func TestExpansionLockedNotPlayableOrVisible(t *testing.T) {
	world := expansionCoinWorld(400)
	view := world.View()
	geometry := sim.ParcelGeometryOf(expansionSeed, sim.ExpansionCW)
	second := expansionCellsOfKeys(sim.UnlockCells(geometry, 1))
	walkable, buildable := 0, 0
	for _, cell := range second {
		tile, _ := view.Tiles.Get(cell)
		if sim.IsWalkable(tile) {
			walkable++
		}
		if sim.BuildBlock("residence", cell, view.Tiles, nil) == "" {
			buildable++
		}
	}
	propsShown := false
	for _, tree := range view.Props.Trees {
		if tree.Col >= 32 {
			propsShown = true
		}
	}
	for _, deposit := range view.Props.Deposits {
		if deposit.Col >= 32 {
			propsShown = true
		}
	}
	if walkable != 0 || buildable != 0 || propsShown {
		t.Fatalf("locked walkable=%d buildable=%d propsShown=%v", walkable, buildable, propsShown)
	}
	world.Input.BuyTech = sp("land1")
	world.Tick()
	after := world.View()
	walkableAfter := false
	for _, cell := range second {
		tile, _ := after.Tiles.Get(cell)
		if sim.IsWalkable(tile) {
			walkableAfter = true
			break
		}
	}
	treeAfter := false
	for _, tree := range after.Props.Trees {
		if tree.Col >= 32 {
			treeAfter = true
			break
		}
	}
	depositAfter := false
	for _, deposit := range after.Props.Deposits {
		if deposit.Col >= 32 {
			depositAfter = true
			break
		}
	}
	if !walkableAfter || !treeAfter || !depositAfter {
		t.Fatalf("after walkable=%v tree=%v deposit=%v", walkableAfter, treeAfter, depositAfter)
	}
}

func TestExpansionBuildOnNewLandAndDepositBlocked(t *testing.T) {
	stock := sim.ResourceStock{Coin: 400, Wood: 2000, Stone: 500, Food: 1000}
	world := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: uint32Ptr(expansionSeed), Resources: &stock})
	PlaceCamp(world, nil)
	market, ok := FreeSpot(world.View(), "market")
	if !ok {
		t.Fatal("找不到市场落点")
	}
	world.Input.Place = &sim.PlaceRequest{Building: "market", Coord: market}
	world.Tick()
	world.Input.BuyTech = sp("land1")
	world.Tick()
	view := world.View()
	// 矿点上不能盖
	deposit := view.Props.Deposits[0]
	if got := sim.BuildBlock("residence", deposit.TileCoord, view.Tiles, wtSiteList(view)); got != "deposits" {
		t.Fatalf("deposit block = %q", got)
	}
	var spot sim.TileCoord
	found := false
	for _, cell := range view.Grid.Cells {
		tile, _ := view.Tiles.Get(cell)
		if tile.Parcel != 2 {
			continue
		}
		if sim.BuildBlock("residence", cell, view.Tiles, wtSiteList(view)) == "" {
			spot = cell
			found = true
			break
		}
	}
	if !found {
		t.Fatal("新地找不到住宅落点")
	}
	world.Input.Place = &sim.PlaceRequest{Building: "residence", Coord: spot}
	world.Tick()
	after := world.View()
	tile, _ := after.Tiles.Get(spot)
	built := false
	for _, site := range after.Sites {
		if site.Building == "residence" && sim.SameCoord(&site.Coord, &spot) {
			built = true
		}
	}
	if tile.Parcel != 2 || !built {
		t.Fatalf("parcel=%d built=%v", tile.Parcel, built)
	}
	// 跨地块寻路：主岛营地 ↔ 新地住宅走得到，路线跨两块地
	route := sim.RouteBetween(after.Sites[0].Coord, spot, after.Roads, after.Tiles, false)
	if len(route) == 0 {
		t.Fatal("跨地块走不到")
	}
	parcelsSeen := map[int]bool{}
	for _, cell := range route {
		t, _ := after.Tiles.Get(cell)
		parcelsSeen[t.Parcel] = true
	}
	if !parcelsSeen[1] || !parcelsSeen[2] {
		t.Fatalf("route parcels = %v", parcelsSeen)
	}
}

func TestExpansionCaravanPostMoves(t *testing.T) {
	stock := sim.ResourceStock{Wood: 600, Stone: 600, Food: 600, Coin: 400}
	world := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: uint32Ptr(expansionSeed), Resources: &stock})
	PlaceCamp(world, nil)
	market, ok := FreeSpot(world.View(), "market")
	if !ok {
		t.Fatal("找不到市场落点")
	}
	world.Input.Place = &sim.PlaceRequest{Building: "market", Coord: market}
	world.Tick()
	saved := world.Save()
	if saved.CaravanPost == nil || saved.CaravanPost.Spot == nil {
		t.Fatal("市场落下应有商队出现点")
	}
	placedAt := saved.CaravanPost.Spot.PlacedAt
	// 造一个旗在内陆的档：拓土后它就不再是边缘，必须重挑
	view := world.View()
	var inner sim.TileCoord
	foundInner := false
	for _, cell := range view.Grid.Cells {
		allInside := true
		for _, near := range sim.Neighbors(cell.Col, cell.Row) {
			tile, ok := view.Tiles.Get(near)
			if !ok || !tile.Inside {
				allInside = false
				break
			}
		}
		if allInside {
			inner = cell
			foundInner = true
			break
		}
	}
	if !foundInner {
		t.Fatal("找不到内陆格")
	}
	innerCopy := inner
	loadedSave := saved
	loadedSave.CaravanPost = &sim.CaravanPostValue{Spot: &sim.CaravanPostSpot{Coord: innerCopy, PlacedAt: placedAt}}
	loaded := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &loadedSave})
	loaded.Input.BuyTech = sp("land1")
	loaded.Tick()
	after := loaded.View()
	if after.CaravanPost == nil {
		t.Fatal("拓土后商队出现点丢了")
	}
	post := *after.CaravanPost
	if sim.SameCoord(&post, &inner) {
		t.Fatal("旗还在内陆，应该挪")
	}
	onEdge := false
	for _, near := range sim.Neighbors(post.Col, post.Row) {
		tile, ok := after.Tiles.Get(near)
		if !ok || !tile.Inside {
			onEdge = true
			break
		}
	}
	road := sim.RoadPath(post, market, after.Roads)
	afterSave := loaded.Save()
	placed := -1.0
	if afterSave.CaravanPost != nil && afterSave.CaravanPost.Spot != nil {
		placed = afterSave.CaravanPost.Spot.PlacedAt
	}
	if !onEdge || len(road) == 0 || placed != placedAt {
		t.Fatalf("onEdge=%v road=%d placedAt=%v want=%v", onEdge, len(road), placed, placedAt)
	}
}

func TestExpansionSaveRoundTripLegacy(t *testing.T) {
	world := expansionCoinWorld(400)
	world.Input.BuyTech = sp("land1")
	world.Tick()
	saved := world.Save()
	if saved.Frame == nil || saved.Frame.Cols != 64 || saved.Expansion == nil || *saved.Expansion != sim.ExpansionCW || saved.Parcels == nil || !slices.Equal(*saved.Parcels, []int{0, 1}) {
		t.Fatalf("save fields frame=%v expansion=%v parcels=%v", saved.Frame, saved.Expansion, saved.Parcels)
	}
	restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &saved})
	view := restored.View()
	freshInside := false
	for _, cell := range view.Grid.Cells {
		if cell.Col >= 32 {
			tile, _ := view.Tiles.Get(cell)
			if tile.Inside {
				freshInside = true
				break
			}
		}
	}
	if !slices.Equal(view.Parcels, []int{0, 1}) || !freshInside {
		t.Fatalf("restored parcels=%v freshInside=%v", view.Parcels, freshInside)
	}

	// 旧档缺 frame/expansion/parcels 按单块读，主岛逐格不变
	single := expansionCoinWorld(400)
	base := single.Save()
	mainBefore := expansionSnapshot(single.View(), single.View().Grid.Cells)
	legacy := base
	legacy.Frame = nil
	legacy.Expansion = nil
	legacy.Parcels = nil
	legacyRestored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &legacy})
	legacyView := legacyRestored.View()
	onlyMain := true
	for _, cell := range legacyView.Grid.Cells {
		if cell.Col >= 32 || cell.Row >= 40 {
			onlyMain = false
			break
		}
	}
	mainAfter := expansionSnapshot(legacyView, expansionCellsOfKeys(sim.ParcelCells(sim.ParcelGeometryOf(expansionSeed, sim.ExpansionCW), []int{0})))
	if !slices.Equal(legacyView.Parcels, []int{0}) || !onlyMain || !expansionSameCells(mainBefore, mainAfter) || legacyView.Expansion != sim.ExpansionCW {
		t.Fatalf("legacy parcels=%v onlyMain=%v mainSame=%v expansion=%s",
			legacyView.Parcels, onlyMain, expansionSameCells(mainBefore, mainAfter), legacyView.Expansion)
	}
}

func TestExpansionSavePropsScopedAndLegacyCleared(t *testing.T) {
	stock := sim.ResourceStock{Coin: 400}
	world := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: uint32Ptr(expansionSeed), Resources: &stock})
	before := world.Save()
	if before.Frame == nil || before.Expansion == nil || before.Parcels == nil {
		t.Fatal("新档应写 frame/expansion/parcels")
	}
	for _, tree := range before.Props.Trees {
		if tree.Col >= 32 {
			t.Fatalf("未解锁的树进了存档: %+v", tree)
		}
	}
	if len(before.Props.Deposits) != 0 {
		t.Fatalf("未解锁的矿点进了存档: %d", len(before.Props.Deposits))
	}
	// 旧档 cleared 键按 32×40 解码：在 old frame 下取一棵主岛的树
	view := world.View()
	tree := view.Props.Trees[0]
	oldKey := sim.LocalKey(sim.GridFrame, tree.Col, tree.Row)
	legacy := before
	legacy.Frame = nil
	legacy.Expansion = nil
	legacy.Parcels = nil
	legacy.Cleared = []int32{oldKey}
	restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &legacy})
	tile, _ := restored.View().Tiles.Get(tree.TileCoord)
	if tile.Element != "" {
		t.Fatalf("旧档 cleared 未按 32×40 解码: %+v", tile)
	}
	if !slices.Contains(restored.Save().Cleared, sim.LocalKey(sim.GlobalFrame, tree.Col, tree.Row)) {
		t.Fatal("再存的 cleared 应按新帧 64×80 编码")
	}
	// 解锁后存档包含新地树 / 矿，且主岛之外只在新范围内
	world.Input.BuyTech = sp("land1")
	world.Tick()
	unlockedSave := world.Save()
	hasFreshTree := false
	for _, tree := range unlockedSave.Props.Trees {
		if tree.Col >= 32 {
			hasFreshTree = true
			break
		}
	}
	if !hasFreshTree || len(unlockedSave.Props.Deposits) == 0 {
		t.Fatalf("解锁后的树/矿缺失: tree=%v deposits=%d", hasFreshTree, len(unlockedSave.Props.Deposits))
	}
}

func TestExpansionNewLandLiving(t *testing.T) {
	stock := sim.ResourceStock{Wood: 3000, Stone: 1500, Food: 3000, Fish: 1000, Coin: 1500}
	world := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: uint32Ptr(expansionSeed), Resources: &stock})
	PlaceCamp(world, nil)
	market, ok := FreeSpot(world.View(), "market")
	if !ok {
		t.Fatal("找不到市场落点")
	}
	world.Input.Place = &sim.PlaceRequest{Building: "market", Coord: market}
	world.Tick()
	world.Input.BuyTech = sp("land1")
	world.Tick()
	findParcel2 := func(building string, extra []sim.BuildSite) sim.TileCoord {
		view := world.View()
		sites := append(wtSiteList(view), extra...)
		for _, cell := range view.Grid.Cells {
			tile, _ := view.Tiles.Get(cell)
			if tile.Parcel != 2 {
				continue
			}
			if sim.BuildBlock(building, cell, view.Tiles, sites) == "" {
				return cell
			}
		}
		t.Fatalf("新地找不到 %s 落点", building)
		return sim.TileCoord{}
	}
	residence := findParcel2("residence", nil)
	warehouse := findParcel2("warehouse", []sim.BuildSite{{
		Building: "residence", Coord: residence, StartedAt: fp(0), Workers: []sim.BuildWorker{},
	}})
	world.Input.Place = &sim.PlaceRequest{Building: "residence", Coord: residence}
	world.Tick()
	world.Input.Place = &sim.PlaceRequest{Building: "warehouse", Coord: warehouse}
	world.Tick()
	for step := 0; step < 240; step++ {
		view := world.View()
		done := true
		for _, coord := range []sim.TileCoord{residence, warehouse} {
			found := false
			for _, site := range view.Sites {
				if sim.SameCoord(&site.Coord, &coord) && site.Stage == "finished" {
					found = true
				}
			}
			if !found {
				done = false
			}
		}
		if done {
			break
		}
		AdvanceTo(world, view.Seconds+600)
	}
	view := world.View()
	resTile, _ := view.Tiles.Get(residence)
	whTile, _ := view.Tiles.Get(warehouse)
	resStage, whStage := "", ""
	residents := 0
	for _, site := range view.Sites {
		if sim.SameCoord(&site.Coord, &residence) {
			resStage = site.Stage
		}
		if sim.SameCoord(&site.Coord, &warehouse) {
			whStage = site.Stage
		}
	}
	for _, villager := range view.Villagers {
		if sim.SameCoord(&villager.Home, &residence) {
			residents++
		}
	}
	registered := false
	for _, store := range view.Stores {
		if sim.SameCoord(&store.Coord, &warehouse) {
			registered = true
		}
	}
	if resTile.Parcel != 2 || whTile.Parcel != 2 || resStage != "finished" || whStage != "finished" || residents == 0 || !registered {
		t.Fatalf("resParcel=%d whParcel=%d resStage=%s whStage=%s residents=%d registered=%v",
			resTile.Parcel, whTile.Parcel, resStage, whStage, residents, registered)
	}
}
