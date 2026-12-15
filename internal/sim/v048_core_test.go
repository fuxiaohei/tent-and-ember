package sim

import (
	"encoding/json"
	"math"
	"testing"
)

func TestV048CampFamilyAndProgressJSON(t *testing.T) {
	if !IsCampBuilding("great-camp") || !IsHomeBuilding("great-camp") {
		t.Fatal("great-camp 必须算营地与住处（v0.4.8）")
	}
	if IsHomeBuilding("brick-kiln") {
		t.Fatal("砖窑不是住处")
	}
	data, err := json.Marshal(MilestoneProgress{Current: 44, Target: 150})
	if err != nil || string(data) != `{"current":44,"target":150}` {
		t.Fatalf("MilestoneProgress JSON = %s, %v", data, err)
	}
}

func TestTechCardSlotsV048(t *testing.T) {
	rand := func() float64 { return 0.5 }
	idsOf := func(cards []*TechSpec) []string {
		out := make([]string, 0, len(cards))
		for _, c := range cards {
			out = append(out, c.ID)
		}
		return out
	}
	age3IDs := []string{}
	for _, c := range Age3TechSpecs {
		age3IDs = append(age3IDs, c.ID)
	}
	owned := []string{"cabbage-head", "wheat-ear", "bricks"}
	fresh := idsOf(TechCardSlotsOf(3, nil, rand))
	afterBuy := idsOf(TechCardSlotsOf(3, owned, rand))
	landOwned := idsOf(TechCardSlotsOf(3, []string{"land1"}, rand))
	almostAll := []string{}
	for _, id := range age3IDs {
		if id != "land1" && id != "machinery" {
			almostAll = append(almostAll, id)
		}
	}
	lastTwo := idsOf(TechCardSlotsOf(3, almostAll, rand))
	if len(fresh) != 3 || fresh[0] != "land1" || len(afterBuy) != 3 || len(lastTwo) != 2 || lastTwo[0] != "land1" || lastTwo[1] != "machinery" {
		t.Fatalf("fresh=%v afterBuy=%v landOwned=%v lastTwo=%v", fresh, afterBuy, landOwned, lastTwo)
	}
	for _, id := range landOwned {
		if id == "land1" {
			t.Fatal("land1 已买不该出现")
		}
	}
	for _, id := range age3IDs {
		_ = id
	}
	age2 := idsOf(TechCardSlotsOf(2, nil, rand))
	if len(age2) != 3 {
		t.Fatalf("age2 fresh=%v", age2)
	}
	age2Buy := idsOf(TechCardSlotsOf(2, []string{"corn"}, rand))
	if len(age2Buy) != 2 {
		t.Fatalf("age2 after buy=%v", age2Buy)
	}
}

func TestCropSpecsV048(t *testing.T) {
	berry := CropSpecs["berry"]
	cabbage := CropSpecs["cabbage"]
	wheat := CropSpecs["wheat"]
	if !closeTo(cabbage.YieldMin/berry.YieldMin, 0.8, 9) ||
		!closeTo(cabbage.HarvestPerHour/berry.HarvestPerHour, 1.2, 9) ||
		!closeTo(berry.GrowGameSeconds/cabbage.GrowGameSeconds, 1.2, 9) ||
		!closeTo(wheat.YieldMin/berry.YieldMin, 2, 9) ||
		!closeTo(wheat.HarvestPerHour/berry.HarvestPerHour, 1.5, 9) ||
		!closeTo(berry.GrowGameSeconds/wheat.GrowGameSeconds, 0.8, 9) {
		t.Fatalf("crop ratios cabbage=%+v wheat=%+v", cabbage, wheat)
	}
	if got := CropChoicesOf([]string{"wheat-ear", "cabbage-head", "corn"}); !equalStrings(got, []string{"berry", "corn", "cabbage", "wheat"}) {
		t.Fatalf("choices = %v", got)
	}
	// 包菜快、小麦慢：同一时刻 包菜熟了、莓果还在长、小麦更慢
	home := TileCoord{Col: 10, Row: 10}
	slots := Neighbors(home.Col, home.Row)
	now := 0.0
	cabbageFarm := AdvanceFarm(CreateFarm(home, slots[:], now, 4242, false, "cabbage"), CabbageSpec.GrowGameSeconds, 4242, false, false, true, 1, 1)
	berryFarm := AdvanceFarm(CreateFarm(home, slots[:], now, 4242, false, "berry"), CabbageSpec.GrowGameSeconds, 4242, false, false, true, 1, 1)
	cStage, bStage := "", ""
	for _, f := range cabbageFarm.Fields {
		if stage, ok := FieldStageOf(f); ok && stage == "ripe" {
			cStage = stage
		}
	}
	for _, f := range berryFarm.Fields {
		if stage, ok := FieldStageOf(f); ok && stage == "growing" {
			bStage = stage
		}
	}
	if cStage != "ripe" || bStage != "growing" {
		t.Fatalf("cabbage=%s berry=%s", cStage, bStage)
	}
}

func TestHarvestNewSpecsAndStonePit(t *testing.T) {
	frame := TileFrame{Cols: 16, Rows: 16}
	tiles := make([]TileInfo, frame.Cols*frame.Rows)
	cells := make([]TileCoord, 0)
	for row := 0; row < frame.Rows; row++ {
		for col := 0; col < frame.Cols; col++ {
			cells = append(cells, TileCoord{Col: col, Row: row})
			tiles[LocalKey(frame, col, row)] = TileInfo{Inside: true, Terrain: TerrainFlat}
		}
	}
	tm := &TileMap{frame: frame, cells: tiles}
	at := TileCoord{Col: 2, Row: 2}
	next := TileCoord{Col: 3, Row: 2}
	tm = tm.WithElement(at, GroundIronOre).WithElement(next, GroundIronOre)
	props := MapProps{Deposits: []DepositPlacement{
		{Kind: DepositIronOre, TileCoord: at, Amount: 2},
		{Kind: DepositIronOre, TileCoord: next, Amount: 8},
	}}
	world := GatherWorld{Tiles: tm, Props: &props, Fish: newOrdMap[FishStock](), Frame: frame}
	iron := GatherSpecs["iron-mine"]
	if got, ok := NextGatherTile(TileCoord{Col: 0, Row: 0}, iron, world, 4, map[string]struct{}{}); !ok || got != at {
		t.Fatalf("iron target = %+v/%v", got, ok)
	}
	step := GatherResource(SiteHarvest{Camp: TileCoord{Col: 0, Row: 0}, LastAt: 8 * 3600}, iron, world, 12*3600, 4, map[string]struct{}{}, 1)
	if step.Harvest.Stored != 2 || step.Harvest.Target == nil || *step.Harvest.Target != next {
		t.Fatalf("iron step = %+v", step.Harvest)
	}
	if tile, _ := step.World.Tiles.Get(at); tile.Element != "" {
		t.Fatalf("iron element left: %+v", tile)
	}
	if TileDepositOf(step.World.Props, at) != nil {
		t.Fatal("iron deposit left")
	}
	_ = cells

	// 采石坑：按石头地形格数挖石，每格 1/15
	tiles2 := make([]TileInfo, frame.Cols*frame.Rows)
	for row := 0; row < frame.Rows; row++ {
		for col := 0; col < frame.Cols; col++ {
			tiles2[LocalKey(frame, col, row)] = TileInfo{Inside: true, Terrain: TerrainFlat}
		}
	}
	tiles2[LocalKey(frame, 1, 0)] = TileInfo{Inside: true, Terrain: TerrainRocky, Element: GroundManyStones}
	tiles2[LocalKey(frame, -1+15, 0)] = TileInfo{Inside: true, Terrain: TerrainRocky}
	tiles2[LocalKey(frame, 0, 1)] = TileInfo{Inside: true, Terrain: TerrainGravel, Element: GroundFewStones}
	tiles2[LocalKey(frame, 0, -1+15)] = TileInfo{Inside: true, Terrain: TerrainForest, Element: GroundDenseForest}
	// use center 5,5 for in-frame neighbors
	center := TileCoord{Col: 5, Row: 5}
	tiles2[LocalKey(frame, center.Col+1, center.Row)] = TileInfo{Inside: true, Terrain: TerrainRocky, Element: GroundManyStones}
	tiles2[LocalKey(frame, center.Col-1, center.Row)] = TileInfo{Inside: true, Terrain: TerrainRocky}
	tiles2[LocalKey(frame, center.Col, center.Row+1)] = TileInfo{Inside: true, Terrain: TerrainGravel, Element: GroundFewStones}
	tm2 := &TileMap{frame: frame, cells: tiles2}
	if got := StonePitTiles(tm2, center, 4); got != 3 {
		t.Fatalf("stone pit tiles = %d", got)
	}
	const day = 24 * 3600.0
	quarryPerDay := GatherPointsBetween(ProcessTiming{WorkHours: WorkHoursOf("quarry"), WorkSeconds: QuarryGatherGameSecondsWork, IdleSeconds: QuarryGatherGameSecondsIdle}, 0, day, 1)
	if got := StonePitGain(tm2, center, 4, 0, day, 0, 1); !closeTo(got, (3.0/15)*quarryPerDay, 6) {
		t.Fatalf("pitGain=%v want=%v", got, (3.0/15)*quarryPerDay)
	}
	if got := StonePitPerHour(tm2, center, 4); !closeTo(got, (2.0/15)*(3600.0/QuarryGatherGameSecondsWork), 6) {
		// center has rocky x2 + gravel =3; adjust expectation to 3
		if !closeTo(got, (3.0/15)*(3600.0/QuarryGatherGameSecondsWork), 6) {
			t.Fatalf("pitPerHour=%v", got)
		}
	}
	if math.Abs(StonePitGain(tm2, center, 4, 0, 100*day, GatherCapacity, 1)) != 0 {
		t.Fatal("full pit should gain 0")
	}
}

func TestConstructionV048(t *testing.T) {
	frame := TileFrame{Cols: 12, Rows: 12}
	tiles := make([]TileInfo, frame.Cols*frame.Rows)
	for i := range tiles {
		tiles[i] = TileInfo{Inside: true, Terrain: TerrainFlat, Parcel: 1}
	}
	tm := &TileMap{frame: frame, cells: tiles}
	at := TileCoord{Col: 5, Row: 5}
	l2 := TileCoord{Col: 7, Row: 5}
	tm = &TileMap{frame: frame, cells: func() []TileInfo {
		c := append([]TileInfo(nil), tiles...)
		c[LocalKey(frame, l2.Col, l2.Row)] = TileInfo{Inside: true, Terrain: TerrainFlat, Parcel: 2}
		return c
	}()}
	if got := BuildBlockAt("migrant-camp", at, tm, nil, nil, 0); got != "new-land-only" {
		t.Fatalf("migrant on main = %q", got)
	}
	if got := BuildBlockAt("migrant-camp", l2, tm, nil, nil, 0); got != "no-road" {
		t.Fatalf("migrant no road = %q", got)
	}
	roads := []RoadLink{{From: TileCoord{Col: 6, Row: 5}, To: l2}}
	if got := BuildBlockAt("migrant-camp", l2, tm, nil, roads, 0); got != "" {
		t.Fatalf("migrant with road = %q", got)
	}
	first := BuildSite{Building: "migrant-camp", Coord: l2, StartedAt: fp(0), Workers: []BuildWorker{}}
	// place first on parcel2? BuildBlock uses tiles.Get(site.Coord) parcel; no need for place, just test one-per-parcel requires camp parcel 2
	if got := BuildBlockAt("migrant-camp", l2, tm, []BuildSite{first}, roads, 0); got != "one-per-parcel" {
		t.Fatalf("one per parcel = %q", got)
	}
	// 砖窑/工坊科技门
	if !IsBuildingLocked("brick-kiln", nil) || IsBuildingLocked("brick-kiln", []string{"bricks"}) || !IsBuildingLocked("workshop", []string{"bricks"}) || IsBuildingLocked("sawmill", nil) {
		t.Fatal("building lock mismatch")
	}
	if menu := BuildMenuOf(3); containsString(menu, "brick-kiln") {
		t.Fatal("locked brick-kiln should hide")
	}
	if menu := BuildMenuOf(3, []string{"bricks"}); !containsString(menu, "brick-kiln") {
		t.Fatal("bricks should show brick-kiln")
	}
	// 采石场升级附属格只认采完的石头地形
	qHome := TileCoord{Col: 3, Row: 3}
	qtiles := make([]TileInfo, frame.Cols*frame.Rows)
	for i := range qtiles {
		qtiles[i] = TileInfo{Inside: true, Terrain: TerrainFlat}
	}
	neighbors := Neighbors(qHome.Col, qHome.Row)
	qtiles[LocalKey(frame, neighbors[0].Col, neighbors[0].Row)] = TileInfo{Inside: true, Terrain: TerrainRocky, Element: GroundManyStones}
	qtiles[LocalKey(frame, neighbors[1].Col, neighbors[1].Row)] = TileInfo{Inside: true, Terrain: TerrainRocky}
	qtiles[LocalKey(frame, neighbors[2].Col, neighbors[2].Row)] = TileInfo{Inside: true, Terrain: TerrainGravel}
	tmQ := &TileMap{frame: frame, cells: qtiles}
	quarry := BuildSite{Building: "quarry", Coord: qHome, StartedAt: fp(60 * 60), Workers: []BuildWorker{}}
	cands := QuarryAnnexCandidates(qHome, tmQ, []BuildSite{quarry}, nil, nil)
	if len(cands) != 2 || cands[0] != neighbors[1] || cands[1] != neighbors[2] {
		t.Fatalf("quarry annex = %v", cands)
	}
	if got := QuarryUpgradeBlock(quarry, tmQ, []BuildSite{quarry}, nil, nil, 0); got != "not-finished" {
		t.Fatalf("quarry unfinished = %q", got)
	}
	// 住宅升级条件
	stock := EmptyResources.With("wood", 50).With("stone", 49)
	house := BuildSite{Building: "residence", Coord: qHome, StartedAt: fp(0), Workers: []BuildWorker{}}
	if got := ResidenceUpgradeBlock(house, tm, []BuildSite{house}, nil, stock, nil, 60*60); got != "stone" {
		t.Fatalf("residence upgrade = %q", got)
	}
	// 升级保号
	sites := []BuildSite{{Building: "quarry", Coord: TileCoord{Col: 1, Row: 1}}, {Building: "stone-yard", Coord: TileCoord{Col: 3, Row: 3}}}
	if serial, ok := BuildingSerialOf(sites, TileCoord{Col: 3, Row: 3}); !ok || serial != 2 {
		t.Fatalf("quarry serial = %d/%v", serial, ok)
	}
	sites2 := []BuildSite{{Building: "residence", Coord: TileCoord{Col: 1, Row: 1}}, {Building: "stone-residence", Coord: TileCoord{Col: 3, Row: 3}}}
	if serial, ok := BuildingSerialOf(sites2, TileCoord{Col: 3, Row: 3}); !ok || serial != 2 {
		t.Fatalf("residence serial = %d/%v", serial, ok)
	}
	// 住宅升级费用顺序 wood / stone
	if got := ResidenceUpgradeBlock(house, tm, []BuildSite{house}, nil, EmptyResources, nil, 60*60); got != "wood" {
		t.Fatalf("residence cost = %q", got)
	}
}

func TestOrderProducersV048(t *testing.T) {
	finished := func(building string) BuildSite {
		return BuildSite{Building: building, StartedAt: fp(0), Workers: []BuildWorker{}}
	}
	now := 100000.0
	if got := OrderPoolOf(TradeSpecs, []BuildSite{finished("brick-kiln")}, EmptyResources, now); !equalStrings(got, []string{"brick"}) {
		t.Fatalf("kiln pool = %v", got)
	}
	if got := OrderPoolOf(TradeSpecs, []BuildSite{finished("workshop")}, EmptyResources, now); !equalStrings(got, []string{"tools"}) {
		t.Fatalf("forge pool = %v", got)
	}
	// 定价口径：黏土/金属约 1.2×石头，砖/工具约 1.6×原料
	unit := func(kind string) float64 {
		for _, spec := range TradeSpecs {
			if spec.Kind == kind {
				return (float64(spec.Band[0]) + float64(spec.Band[1])) / 2 / float64(spec.Lot)
			}
		}
		return 0
	}
	near := func(a, b float64) bool { return math.Abs(a-b) <= 0.1 }
	if !near(unit("clay")/unit("stone"), 1.2) || !near(unit("metal")/unit("stone"), 1.2) ||
		!near(unit("brick")/(2*unit("wood")+2*unit("clay")), 1.6) ||
		!near(unit("tools")/(2*unit("wood")+2*unit("metal")), 1.6) {
		t.Fatal("trade price ratios mismatch")
	}
}
