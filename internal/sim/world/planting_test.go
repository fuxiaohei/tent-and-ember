// 镜像 TS test/world/planting.test.ts（rev acb1c08）。
package world

import (
	"reflect"
	"slices"
	"testing"

	sim "tiny-town-go/internal/sim"
)

// plantDay 是 TS 测试里的 DAY = DAY_GAME_SECONDS。
const plantDay = sim.DayGameSeconds

// plantGrowth 是 TS driver.selectionOf(view, coord)?.growth 的等价读值
// （driver.ts:328 的 growth = { progress: planting.progress }）。
// world 包不能反向依赖 driver，降级为直接读 PlantingView.progress（有意偏差，见交付报告）。
type plantGrowth struct {
	Progress float64
}

// plantGrowthOf 取一格幼林的成长读值；没幼林交回 nil（TS 没这一项）。
func plantGrowthOf(view *WorldView, coord sim.TileCoord) *plantGrowth {
	for _, planting := range view.Plantings {
		if sim.SameCoord(&planting.Coord, &coord) {
			return &plantGrowth{Progress: planting.Progress}
		}
	}
	return nil
}

// plantProgressOf 是 TS view.plantings.find(...)?.progress；找不到交回 false（TS undefined）。
func plantProgressOf(view *WorldView, coord sim.TileCoord) (float64, bool) {
	for _, planting := range view.Plantings {
		if sim.SameCoord(&planting.Coord, &coord) {
			return planting.Progress, true
		}
	}
	return 0, false
}

// plantTreesAt 是 TS view.props.trees.filter((tree) => sameCoord(tree, coord))。
func plantTreesAt(view *WorldView, coord sim.TileCoord) []sim.TreePlacement {
	trees := []sim.TreePlacement{}
	for _, tree := range view.Props.Trees {
		if sim.SameCoord(&tree.TileCoord, &coord) {
			trees = append(trees, tree)
		}
	}
	return trees
}

// plantElementAt 是 TS view.tiles.get(coord)?.element；没有元素 / 没这一格都是空串（TS undefined）。
func plantElementAt(view *WorldView, coord sim.TileCoord) sim.GroundElement {
	tile, _ := view.Tiles.Get(coord)
	return tile.Element
}

// plantSiteAt 是 TS sites.find((site) => sameCoord(site.coord, coord)) + 非空断言。
func plantSiteAt(t *testing.T, view *WorldView, coord sim.TileCoord) SiteView {
	t.Helper()
	for _, site := range view.Sites {
		if sim.SameCoord(&site.Coord, &coord) {
			return site
		}
	}
	t.Fatalf("快照里没有 %v 上的建筑", coord)
	return SiteView{}
}

// plantFindBuilding 是 TS sites.find((entry) => entry.building === building) + 非空断言。
func plantFindBuilding(t *testing.T, view *WorldView, building string) SiteView {
	t.Helper()
	for _, site := range view.Sites {
		if site.Building == building {
			return site
		}
	}
	t.Fatalf("快照里没有 %s", building)
	return SiteView{}
}

// plantTimberTown 开一局：营地 + 伐木场，买下 Tree planting 再升成建成的 timber camp（TS timberTown）。
// 交回的 camp 是那一格伐木场（TS 同样叫 camp）。
func plantTimberTown(t *testing.T) (*GameWorld, sim.TileCoord) {
	t.Helper()
	world := CreateGameWorld(GameWorldOptions{
		Frame:     sim.GridFrame,
		Resources: &sim.ResourceStock{Wood: 3000, Stone: 1000, Food: 1000, Fish: 1000, Coin: 100},
	})
	PlaceCamp(world, nil)
	lumber, ok := FreeSpot(world.View(), "lumber-camp")
	if !ok {
		t.Fatal("timberTown：没有能落伐木场的空地")
	}
	world.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: lumber}
	world.Tick()
	site := plantFindBuilding(t, world.View(), "lumber-camp")
	AdvanceTo(world, *site.StartedAt+sim.TotalGameSecondsOf("lumber-camp"))
	world.Input.BuyTech = sp("tree-planting")
	world.Tick()
	world.Input.UpgradeLumberCamp = cp(lumber)
	world.Tick()
	upgraded := plantSiteAt(t, world.View(), lumber)
	AdvanceTo(world, *upgraded.StartedAt+sim.TotalGameSecondsOf("timber-camp"))
	return world, lumber
}

// TestPlantingFirstGroveImmediately 镜像
// 「建成的 timber camp 马上种第一格：树是缩小版、木头 0、没有 forest 元素」。
func TestPlantingFirstGroveImmediately(t *testing.T) {
	world, camp := plantTimberTown(t)
	view := world.View()
	if len(view.Plantings) == 0 {
		t.Fatal("建成的 timber camp 应马上种第一格")
	}
	planting := view.Plantings[0]
	trees := plantTreesAt(view, planting.Coord)
	onRoad := false
	for _, coord := range sim.RoadTilesOf(view.Roads) {
		if sim.TileKey(coord) == sim.TileKey(planting.Coord) {
			onRoad = true
			break
		}
	}
	onBuilding := false
	for _, site := range view.Sites {
		if sim.SameCoord(&site.Coord, &planting.Coord) {
			onBuilding = true
			break
		}
	}
	woodless := true
	for _, tree := range trees {
		if tree.Wood != 0 {
			woodless = false
			break
		}
	}
	young := true
	for _, tree := range trees {
		if !(tree.Scale < sim.TreeScaleMax*sim.YoungTreeScale+1e-6) {
			young = false
			break
		}
	}
	got := struct {
		Groves     int
		OnRoad     bool
		Near       bool
		OnBuilding bool
		Element    sim.GroundElement
		Trees      bool
		Woodless   bool
		Young      bool
		Growth     *plantGrowth
	}{
		Groves:     len(view.Plantings),
		OnRoad:     onRoad,
		Near:       sim.HexDistance(camp, planting.Coord) <= 4,
		OnBuilding: onBuilding,
		// TS tiles.get(...)?.element 期望 undefined；Go GroundElement 空串同义
		Element:  plantElementAt(view, planting.Coord),
		Trees:    len(trees) >= 2,
		Woodless: woodless,
		Young:    young,
		// TS selectionOf(view, planting.coord)?.growth —— 见 plantGrowthOf 注释
		Growth: plantGrowthOf(view, planting.Coord),
	}
	want := struct {
		Groves     int
		OnRoad     bool
		Near       bool
		OnBuilding bool
		Element    sim.GroundElement
		Trees      bool
		Woodless   bool
		Young      bool
		Growth     *plantGrowth
	}{
		Groves:     1,
		OnRoad:     false,
		Near:       true,
		OnBuilding: false,
		Element:    "",
		Trees:      true,
		Woodless:   true,
		Young:      true,
		Growth:     &plantGrowth{Progress: 0},
	}
	if !plantDeepEqual(got, want) {
		t.Fatalf("第一格幼林 = %+v，期望 %+v", got, want)
	}
}

// TestPlantingSecondGroveAfterFiveDays 镜像
// 「5 个生长期日后开第二格：第一格还不到 8 天，仍在长」。
func TestPlantingSecondGroveAfterFiveDays(t *testing.T) {
	world, _ := plantTimberTown(t)
	if len(world.View().Plantings) == 0 {
		t.Fatal("应有第一格幼林")
	}
	first := world.View().Plantings[0].Coord
	AdvanceTo(world, world.View().Seconds+5*plantDay)
	view := world.View()
	progress, found := plantProgressOf(view, first)
	got := struct {
		Groves       int
		StillGrowing bool
		Between      bool
	}{
		Groves:       len(view.Plantings),
		StillGrowing: found,
		Between:      found && progress > 0 && progress < 1,
	}
	want := struct {
		Groves       int
		StillGrowing bool
		Between      bool
	}{
		Groves:       2,
		StillGrowing: true,
		Between:      true,
	}
	if !plantDeepEqual(got, want) {
		t.Fatalf("5 天后 = %+v，期望 %+v", got, want)
	}
}

// TestPlantingMaturesBetweenSevenAndTwelveDays 镜像
// 「8 天生长期前不熟，再等 4 天半一定熟：元素变 forest、木头回到真实值」。
func TestPlantingMaturesBetweenSevenAndTwelveDays(t *testing.T) {
	world, _ := plantTimberTown(t)
	if len(world.View().Plantings) == 0 {
		t.Fatal("应有第一格幼林")
	}
	first := world.View().Plantings[0].Coord
	AdvanceTo(world, world.View().Seconds+7.5*plantDay)
	early := plantElementAt(world.View(), first)
	AdvanceTo(world, world.View().Seconds+5*plantDay)
	done := world.View()
	trees := plantTreesAt(done, first)
	element := plantElementAt(done, first)
	adult := len(trees) >= 2
	for _, tree := range trees {
		if !(tree.Scale >= sim.TreeScaleMin-1e-6) {
			adult = false
			break
		}
	}
	wood := true
	for _, tree := range trees {
		if !(tree.Wood > 0) {
			wood = false
			break
		}
	}
	got := struct {
		Early  sim.GroundElement
		Forest bool
		Adult  bool
		Wood   bool
	}{
		Early:  early,
		Forest: element == sim.GroundDenseForest || element == sim.GroundSparseForest,
		Adult:  adult,
		Wood:   wood,
	}
	want := struct {
		Early  sim.GroundElement
		Forest bool
		Adult  bool
		Wood   bool
	}{
		Early:  "",
		Forest: true,
		Adult:  true,
		Wood:   true,
	}
	if !plantDeepEqual(got, want) {
		t.Fatalf("成熟 = %+v，期望 %+v", got, want)
	}
}

// TestPlantingWinterFreezesAndResumes 镜像「冬天进度不动、不开新格；开春接着长」。
func TestPlantingWinterFreezesAndResumes(t *testing.T) {
	world, _ := plantTimberTown(t)
	// 按 5 天一格走，别让一次大跳把中间几格吞掉
	AdvanceTo(world, world.View().Seconds+5*plantDay)
	AdvanceTo(world, world.View().Seconds+5*plantDay)
	AdvanceTo(world, 15*plantDay)
	winter := world.View()
	if len(winter.Plantings) == 0 {
		t.Fatal("冬天应还有一格幼林")
	}
	grove := winter.Plantings[0]
	AdvanceTo(world, 17*plantDay)
	still := world.View()
	AdvanceTo(world, 21*plantDay)
	spring := world.View()
	after, afterFound := plantProgressOf(spring, grove.Coord)
	sameProgress, sameFound := plantProgressOf(still, grove.Coord)
	var samePtr *float64
	if sameFound {
		samePtr = &sameProgress
	}
	got := struct {
		WinterGroves int
		SameProgress *float64
		SameCount    int
		Resumed      bool
	}{
		WinterGroves: len(winter.Plantings),
		// TS sameProgress: still.plantings.find(...)?.progress —— 找不到是 undefined（Go nil）
		SameProgress: samePtr,
		SameCount:    len(still.Plantings),
		Resumed:      afterFound && after > grove.Progress,
	}
	wantProgress := grove.Progress
	want := struct {
		WinterGroves int
		SameProgress *float64
		SameCount    int
		Resumed      bool
	}{
		WinterGroves: 1,
		SameProgress: &wantProgress,
		SameCount:    1,
		Resumed:      true,
	}
	if !plantDeepEqual(got, want) {
		t.Fatalf("冬春 = %+v，期望 %+v", got, want)
	}
}

// TestPlantingPausedCampFreezes 镜像「暂停的 timber camp：进度停住，也不开新格」。
func TestPlantingPausedCampFreezes(t *testing.T) {
	world, camp := plantTimberTown(t)
	before := world.View()
	if len(before.Plantings) == 0 {
		t.Fatal("应有第一格幼林")
	}
	beforeFirst := before.Plantings[0]
	world.Input.SitePause = &SitePauseRequest{Coord: camp, Paused: true}
	world.Tick()
	AdvanceTo(world, world.View().Seconds+3*plantDay)
	paused := world.View()
	var progress *float64
	if len(paused.Plantings) > 0 {
		progress = &paused.Plantings[0].Progress
	}
	got := struct {
		Groves   int
		Progress *float64
	}{
		Groves:   len(paused.Plantings),
		Progress: progress,
	}
	wantProgress := beforeFirst.Progress
	want := struct {
		Groves   int
		Progress *float64
	}{
		Groves:   1,
		Progress: &wantProgress,
	}
	if !plantDeepEqual(got, want) {
		t.Fatalf("暂停后 = %+v，期望 %+v", got, want)
	}
}

// TestPlantingSaveRoundTrip 镜像「存档往返：幼林格与进度原样读回来」。
func TestPlantingSaveRoundTrip(t *testing.T) {
	world, _ := plantTimberTown(t)
	AdvanceTo(world, world.View().Seconds+3*plantDay)
	before := world.View()
	saved := world.Save()
	loaded := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &saved}).View()
	// TS expect(loaded.plantings).toEqual(before.plantings) 深比较；
	// PlantingView 全值类型，slices.Equal 等价
	if !slices.Equal(loaded.Plantings, before.Plantings) {
		t.Fatalf("存档往返 plantings = %v，期望 %v", loaded.Plantings, before.Plantings)
	}
}

// plantDeepEqual 是 TS toEqual 的深比较（reflect.DeepEqual 解引用 *plantGrowth / *float64）。
func plantDeepEqual(got, want any) bool {
	return reflect.DeepEqual(got, want)
}
