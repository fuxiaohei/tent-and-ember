// 镜像 TS test/world/timber.test.ts（rev acb1c08）。
package world

import (
	"math"
	"reflect"
	"testing"

	sim "tiny-town-go/internal/sim"
)

// prodCloseTo 模拟 TS toBeCloseTo(b, digits)：误差 < 0.5×10^-digits。
func prodCloseTo(a, b float64, digits int) bool {
	return math.Abs(a-b) < 0.5*math.Pow(10, -float64(digits))
}

// prodSiteAt 是 TS sites.find((site) => sameCoord(site.coord, coord)) + 非空断言。
func prodSiteAt(t *testing.T, view *WorldView, coord sim.TileCoord) SiteView {
	t.Helper()
	for _, site := range view.Sites {
		if sim.SameCoord(&site.Coord, &coord) {
			return site
		}
	}
	t.Fatalf("快照里没有 %v 上的建筑", coord)
	return SiteView{}
}

// prodFindBuilding 是 TS sites.find((entry) => entry.building === building) + 非空断言。
func prodFindBuilding(t *testing.T, view *WorldView, building string) SiteView {
	t.Helper()
	for _, site := range view.Sites {
		if site.Building == building {
			return site
		}
	}
	t.Fatalf("快照里没有 %s", building)
	return SiteView{}
}

// prodSawmillSpot 是伐木场边上第一个能落锯木场的邻格
// （TS lumberTown 里 neighbors(...).find((coord) => buildBlock(...) === null)）。
func prodSawmillSpot(t *testing.T, world *GameWorld, lumber sim.TileCoord) sim.TileCoord {
	t.Helper()
	view := world.View()
	sites := buildSitesOf(view)
	for _, coord := range sim.Neighbors(lumber.Col, lumber.Row) {
		if sim.BuildBlock("sawmill", coord, view.Tiles, sites) == "" {
			return coord
		}
	}
	t.Fatal("伐木场边上没有能落锯木场的格子")
	return sim.TileCoord{}
}

// prodLumberTown 开一局：营地 + 一座建成的伐木场，可选在伐木场边上落一座锯木场（TS lumberTown）。
func prodLumberTown(t *testing.T, sawmill bool, wood float64) (*GameWorld, sim.TileCoord) {
	t.Helper()
	world := CreateGameWorld(GameWorldOptions{
		Frame:     sim.GridFrame,
		Resources: &sim.ResourceStock{Wood: wood, Stone: 1000, Food: 1000, Fish: 1000, Coin: 100},
	})
	PlaceCamp(world, nil)
	lumber, ok := FreeSpot(world.View(), "lumber-camp")
	if !ok {
		t.Fatal("lumberTown：没有能落伐木场的空地")
	}
	world.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: lumber}
	world.Tick()
	site := prodFindBuilding(t, world.View(), "lumber-camp")
	AdvanceTo(world, *site.StartedAt+sim.TotalGameSecondsOf("lumber-camp"))
	if sawmill {
		spot := prodSawmillSpot(t, world, lumber)
		world.Input.Place = &sim.PlaceRequest{Building: "sawmill", Coord: spot}
		world.Tick()
	}
	return world, lumber
}

// TestTimberBuyTreePlanting 镜像「买 Tree planting：扣 100 木头 + 30 金币，买过再提交不二次扣款」。
func TestTimberBuyTreePlanting(t *testing.T) {
	world, _ := prodLumberTown(t, false, 2000)
	before := world.View().Storage
	world.Input.BuyTech = sp("tree-planting")
	world.Tick()
	bought := world.View()
	world.Input.BuyTech = sp("tree-planting")
	world.Tick()
	got := struct {
		Wood  float64
		Coin  float64
		Owned []string
		Again float64
	}{
		Wood:  before.Wood - bought.Storage.Wood,
		Coin:  before.Coin - bought.Storage.Coin,
		Owned: bought.Trade.Tech.Owned,
		Again: world.View().Storage.Wood,
	}
	want := struct {
		Wood  float64
		Coin  float64
		Owned []string
		Again float64
	}{
		Wood:  100,
		Coin:  30,
		Owned: []string{"tree-planting"},
		Again: bought.Storage.Wood,
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("买 Tree planting = %+v，期望 %+v", got, want)
	}
}

// TestTimberBuyTreePlantingWithoutWood 镜像「木头不够时买不下 Tree planting」。
func TestTimberBuyTreePlantingWithoutWood(t *testing.T) {
	world, _ := prodLumberTown(t, false, 50)
	AdvanceTo(world, world.View().Seconds+60)
	coin := world.View().Storage.Coin
	world.Input.BuyTech = sp("tree-planting")
	world.Tick()
	owned := world.View().Trade.Tech.Owned
	// TS toEqual({ owned: [], coin })：空数组；Go 断言 len == 0（nil / 空切片同义）
	if len(owned) != 0 || world.View().Storage.Coin != coin {
		t.Fatalf("木头不够时买不下：owned = %v，coin = %v，期望 owned = []、coin = %v",
			owned, world.View().Storage.Coin, coin)
	}
}

// TestTimberUpgradeLockedWithoutTech 镜像「科技没买时没有升级按钮，提交升级也不动」。
func TestTimberUpgradeLockedWithoutTech(t *testing.T) {
	world, lumber := prodLumberTown(t, false, 2000)
	// TS lumberUpgrade 不带这一项（undefined）→ Go nil
	if got := prodSiteAt(t, world.View(), lumber).LumberUpgrade; got != nil {
		t.Fatalf("科技没买时 lumberUpgrade 应为 undefined（Go nil），得到 %q", *got)
	}
	world.Input.UpgradeLumberCamp = cp(lumber)
	world.Tick()
	if got := prodSiteAt(t, world.View(), lumber).Building; got != "lumber-camp" {
		t.Fatalf("提交升级也不动：building = %q，期望 lumber-camp", got)
	}
}

// TestTimberUpgradeAnnexAvoidsSawmill 镜像
// 「贴着锯木场的伐木场能升级：附属格避开锯木场那格，建成后照旧砍树」。
func TestTimberUpgradeAnnexAvoidsSawmill(t *testing.T) {
	world, lumber := prodLumberTown(t, true, 2000)
	sawmill := prodFindBuilding(t, world.View(), "sawmill")
	world.Input.BuyTech = sp("tree-planting")
	world.Tick()
	before := prodSiteAt(t, world.View(), lumber)
	// TS toBeNull()：升级钮出来了、可以升（UpgradeBlock 空串 ⇔ TS null）
	if before.LumberUpgrade == nil || *before.LumberUpgrade != "" {
		t.Fatalf("买下科技后 lumberUpgrade 应为 null（Go 空串），得到 %v", before.LumberUpgrade)
	}
	if len(before.Workers) != 2 {
		t.Fatalf("workers 数 = %d，期望 2", len(before.Workers))
	}

	world.Input.UpgradeLumberCamp = cp(lumber)
	world.Tick()
	upgraded := prodSiteAt(t, world.View(), lumber)
	if upgraded.FirstAnnex() == nil {
		t.Fatal("升级后应带附属格")
	}
	annex := *upgraded.FirstAnnex()
	annexTile, _ := world.View().Tiles.Get(annex)
	got := struct {
		Building  string
		Stage     sim.SiteStage
		Next      int
		OnSawmill bool
		Element   sim.GroundElement
		Workers   int
	}{
		Building:  upgraded.Building,
		Stage:     upgraded.Stage,
		Next:      sim.HexDistance(annex, lumber),
		OnSawmill: sim.SameCoord(&annex, &sawmill.Coord),
		// TS tiles.get(annex)?.element 期望 undefined（没地面元素）；Go GroundElement 空串同义
		Element: annexTile.Element,
		Workers: len(upgraded.Workers),
	}
	want := struct {
		Building  string
		Stage     sim.SiteStage
		Next      int
		OnSawmill bool
		Element   sim.GroundElement
		Workers   int
	}{
		Building:  "timber-camp",
		Stage:     "foundation",
		Next:      1,
		OnSawmill: false,
		Element:   "",
		Workers:   2,
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("升级 = %+v，期望 %+v", got, want)
	}

	// 再点一次不会换附属格
	world.Input.UpgradeLumberCamp = cp(lumber)
	world.Tick()
	again := prodSiteAt(t, world.View(), lumber)
	// TS expect(...annex).toEqual(annex) 深比较坐标；Go 坐标值相等
	if again.FirstAnnex() == nil || !sim.SameCoord(again.FirstAnnex(), &annex) {
		t.Fatalf("再点一次换了附属格：%v，期望 %v", again.FirstAnnex(), annex)
	}

	AdvanceTo(world, *upgraded.StartedAt+sim.TotalGameSecondsOf("timber-camp"))
	done := prodSiteAt(t, world.View(), lumber)
	harvest := ""
	if done.Harvest != nil {
		harvest = done.Harvest.Resource
	}
	gotDone := struct {
		Building string
		Stage    sim.SiteStage
		Harvest  string
		Workers  int
	}{
		Building: done.Building,
		Stage:    done.Stage,
		Harvest:  harvest,
		Workers:  len(done.Workers),
	}
	wantDone := struct {
		Building string
		Stage    sim.SiteStage
		Harvest  string
		Workers  int
	}{
		Building: "timber-camp",
		Stage:    "finished",
		Harvest:  "wood",
		Workers:  2,
	}
	if !reflect.DeepEqual(gotDone, wantDone) {
		t.Fatalf("建成后 = %+v，期望 %+v", gotDone, wantDone)
	}
}

// TestTimberUpgradeNoGatheringDuringConstruction 镜像
// 「升级施工期间不采木头：建完那一拍不把工期补成产量」。
func TestTimberUpgradeNoGatheringDuringConstruction(t *testing.T) {
	world, lumber := prodLumberTown(t, false, 2000)
	harvestStored := func() float64 {
		site := prodSiteAt(t, world.View(), lumber)
		if site.Harvest == nil {
			t.Fatal("伐木场应带采集读值")
		}
		return site.Harvest.Stored
	}
	world.Input.BuyTech = sp("tree-planting")
	world.Tick()
	// 先采一个游戏小时（1 木 / 小时），场里攒下一点木头
	AdvanceTo(world, world.View().Seconds+3600)
	before := harvestStored()
	world.Input.UpgradeLumberCamp = cp(lumber)
	world.Tick()
	upgraded := prodSiteAt(t, world.View(), lumber)
	AdvanceTo(world, *upgraded.StartedAt+sim.TotalGameSecondsOf("timber-camp"))
	if got := harvestStored(); !prodCloseTo(got, before, 2) {
		t.Fatalf("建完那一拍 stored = %v，期望 ≈ %v（不把工期补成产量）", got, before)
	}
}

// TestTimberUpgradeSaveRoundTrip 镜像「存档往返：timber camp、附属格与施工进度都读得回来」。
func TestTimberUpgradeSaveRoundTrip(t *testing.T) {
	world, lumber := prodLumberTown(t, false, 2000)
	world.Input.BuyTech = sp("tree-planting")
	world.Tick()
	world.Input.UpgradeLumberCamp = cp(lumber)
	world.Tick()
	upgraded := prodSiteAt(t, world.View(), lumber)
	AdvanceTo(world, *upgraded.StartedAt+sim.TotalGameSecondsOf("timber-camp")/2)
	saved := world.Save()
	loaded := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &saved}).View()
	restored := prodSiteAt(t, loaded, lumber)
	owned := loaded.Trade.Tech.Owned
	got := struct {
		Building     string
		AnnexMatches bool
		Stage        sim.SiteStage
		Owned        []string
	}{
		Building: restored.Building,
		// TS annex: restored.annex 深比较 upgraded.annex；Go 坐标值相等
		AnnexMatches: restored.FirstAnnex() != nil && upgraded.FirstAnnex() != nil && sim.SameCoord(restored.FirstAnnex(), upgraded.FirstAnnex()),
		Stage:        restored.Stage,
		Owned:        owned,
	}
	want := struct {
		Building     string
		AnnexMatches bool
		Stage        sim.SiteStage
		Owned        []string
	}{
		Building:     "timber-camp",
		AnnexMatches: true,
		Stage:        "construction",
		Owned:        []string{"tree-planting"},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("存档往返 = %+v，期望 %+v", got, want)
	}
}
