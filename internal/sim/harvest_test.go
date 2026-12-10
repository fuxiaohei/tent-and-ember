package sim

import (
	"testing"
)

// 镜像 TS test/core/hex/harvest.test.ts（rev acb1c08）。
// 坐标平移约定见 reach_test.go 的 mockShift（TS mock 以原点为中心，含 {col:-1,row:0}）。

var (
	harvestForest     = TileInfo{Inside: true, Terrain: TerrainForest, Element: GroundDenseForest}
	harvestStony      = TileInfo{Inside: true, Terrain: TerrainRocky, Element: GroundManyStones}
	harvestLake       = TileInfo{Inside: true, Terrain: TerrainLake}
	harvestFlat       = TileInfo{Inside: true, Terrain: TerrainFlat}
	harvestEmptyProps = &MapProps{Trees: []TreePlacement{}, Rocks: []RockPlacement{}}

	harvestAT   = mockShift(TileCoord{Col: 1, Row: 0}) // TS const AT
	harvestNext = mockShift(TileCoord{Col: 2, Row: 0}) // TS const NEXT

	harvestWood  = GatherSpecs["lumber-camp"] // TS const WOOD
	harvestStone = GatherSpecs["quarry"]      // TS const STONE
	harvestFish  = GatherSpecs["fishery"]     // TS const FISH
)

// harvestCellMap 是一张小图：cells 里的格是 mark，其余平地；图外（|col|,|row| > 20）当作不存在。
// TS mock 靠 withoutElement 把 mark 换成 clearedMark；真 TileMap.WithoutElement 天然「清元素」，
// 与 TS 的 (mark, clearedMark) 对（FOREST→FOREST_CLEARED、STONY→STONY_CLEARED、LAKE→LAKE）一致。
func harvestCellMap(cells []TileCoord, mark TileInfo) *TileMap {
	marked := map[string]struct{}{}
	for _, cell := range cells {
		marked[TileKey(cell)] = struct{}{}
	}
	out := make([]TileInfo, mockFrame.Cols*mockFrame.Rows)
	for row := 0; row < mockFrame.Rows; row++ {
		for col := 0; col < mockFrame.Cols; col++ {
			at := TileCoord{Col: col, Row: row}
			ts := TileCoord{Col: col - mockShiftCells, Row: row - mockShiftCells}
			info := TileInfo{Inside: false, Terrain: TerrainFlat}
			if absInt(ts.Col) <= 20 && absInt(ts.Row) <= 20 {
				info = harvestFlat
				if _, ok := marked[TileKey(at)]; ok {
					info = mark
				}
			}
			out[LocalKey(mockFrame, col, row)] = info
		}
	}
	return &TileMap{frame: mockFrame, cells: out}
}

func harvestForestMap(cells []TileCoord) *TileMap { return harvestCellMap(cells, harvestForest) }
func harvestStoneMap(cells []TileCoord) *TileMap  { return harvestCellMap(cells, harvestStony) }
func harvestLakeMap(cells []TileCoord) *TileMap   { return harvestCellMap(cells, harvestLake) }

// harvestTreeCell 是 TS propsOf 的入参：位置与木头量。
type harvestTreeCell struct {
	coord TileCoord
	wood  int
}

// harvestPropsOf 只造采集用得到的字段：位置与木头量（TS propsOf）。
func harvestPropsOf(entries []harvestTreeCell) *MapProps {
	trees := make([]TreePlacement, 0, len(entries))
	for _, entry := range entries {
		trees = append(trees, TreePlacement{TileCoord: entry.coord, Wood: entry.wood})
	}
	return &MapProps{Trees: trees, Rocks: []RockPlacement{}}
}

// harvestStoneCell 是 TS stonesOf 的入参：位置与石头量。
type harvestStoneCell struct {
	coord TileCoord
	stone int
}

// harvestStonesOf 是 TS stonesOf：只造石头的位置与石头量。
func harvestStonesOf(entries []harvestStoneCell) *MapProps {
	rocks := make([]RockPlacement, 0, len(entries))
	for _, entry := range entries {
		rocks = append(rocks, RockPlacement{TileCoord: entry.coord, Stone: entry.stone})
	}
	return &MapProps{Trees: []TreePlacement{}, Rocks: rocks}
}

// harvestFishCell 是 TS fishOf 的入参：位置与这一格现在有多少鱼。
type harvestFishCell struct {
	coord   TileCoord
	current int
}

// harvestFishOf 是 TS fishOf：cap 缺省给 200；键是帧内局部键（本包约定，TS 用 tileKey 字符串）。
func harvestFishOf(entries []harvestFishCell) *ordMap[FishStock] {
	stocks := newOrdMap[FishStock]()
	for _, entry := range entries {
		stocks.set(LocalKey(mockFrame, entry.coord.Col, entry.coord.Row), FishStock{Cap: 200, Current: entry.current, Since: 0})
	}
	return stocks
}

// harvestWorldOf 是 TS worldOf（props / fish / frozen 有缺省）。
func harvestWorldOf(tiles *TileMap, props *MapProps, fish *ordMap[FishStock], frozen bool) GatherWorld {
	if props == nil {
		props = harvestEmptyProps
	}
	if fish == nil {
		fish = newOrdMap[FishStock]()
	}
	return GatherWorld{Tiles: tiles, Props: props, Fish: fish, Frame: mockFrame, Frozen: frozen}
}

// harvestStateOf 是 TS harvestOf(over: Partial<SiteHarvest>)：零值打底，camp 缺省 {0,0}。
func harvestStateOf(over SiteHarvest) SiteHarvest {
	if over.Camp == (TileCoord{}) {
		over.Camp = mockShift(TileCoord{Col: 0, Row: 0})
	}
	return over
}

// harvestTreeAt 是 TS props.trees.some((tree) => sameCoord(tree, coord))。
func harvestTreeAt(props *MapProps, coord TileCoord) bool {
	for _, tree := range props.Trees {
		if SameCoord(&tree.TileCoord, &coord) {
			return true
		}
	}
	return false
}

// harvestRockAt 是 TS props.rocks.some((rock) => sameCoord(rock, coord))。
func harvestRockAt(props *MapProps, coord TileCoord) bool {
	for _, rock := range props.Rocks {
		if SameCoord(&rock.TileCoord, &coord) {
			return true
		}
	}
	return false
}

// TS it：速率按工作时段分档：默认白天 1/h、其余 1/2h；换成夜班 20~04 就反过来
func TestHarvestRateAndPointsByWorkHours(t *testing.T) {
	wood := gatherTimingOf(harvestWood)
	// TS 传 7.9 / 17.9 探小数边界；Go 合同签名 hours int（§2 时钟小时），镜像取 7 / 17，期望值不变
	if !closeTo(GatherRateAt(wood, 7), 1.0/7200, 2) {
		t.Fatal("7 点应按空闲速度 1/7200")
	}
	if !closeTo(GatherRateAt(wood, 8), 1.0/3600, 2) {
		t.Fatal("8 点应按工作速度 1/3600")
	}
	if !closeTo(GatherRateAt(wood, 17), 1.0/3600, 2) {
		t.Fatal("17 点应按工作速度 1/3600")
	}
	if !closeTo(GatherRateAt(wood, 18), 1.0/7200, 2) {
		t.Fatal("18 点应按空闲速度 1/7200")
	}
	if !closeTo(GatherRateAt(wood, 0), 1.0/7200, 2) {
		t.Fatal("0 点应按空闲速度 1/7200")
	}
	// 一整天：白天 10×1 + 夜里 14×0.5 = 17 点
	if !closeTo(GatherPointsBetween(wood, 0, 24*3600, 1), 17, 2) {
		t.Fatal("一天应 17 点")
	}
	// 跨 18:00：17:00 → 19:00 是 1 点 + 0.5 点
	if !closeTo(GatherPointsBetween(wood, 17*3600, 19*3600, 1), 1.5, 2) {
		t.Fatal("跨 18:00 应 1.5 点")
	}
	if got := GatherPointsBetween(wood, 100, 100, 1); got != 0 {
		t.Fatal("同一时刻应 0 点")
	}
	if got := GatherPointsBetween(wood, 200, 100, 1); got != 0 {
		t.Fatal("倒序应 0 点")
	}

	night := harvestWood
	night.WorkHours = WorkHours{Start: 20, End: 4}
	nightTiming := gatherTimingOf(night)
	if !closeTo(GatherRateAt(nightTiming, 22), 1.0/3600, 2) {
		t.Fatal("夜班 22 点应按工作速度")
	}
	if !closeTo(GatherRateAt(nightTiming, 3), 1.0/3600, 2) {
		t.Fatal("夜班 3 点应按工作速度")
	}
	if !closeTo(GatherRateAt(nightTiming, 12), 1.0/7200, 2) {
		t.Fatal("夜班 12 点应按空闲速度")
	}
	// 一天 8 小时工作 + 16 小时空闲 = 8 + 8 点
	if !closeTo(GatherPointsBetween(nightTiming, 0, 24*3600, 1), 16, 2) {
		t.Fatal("夜班一天应 16 点")
	}
	// 19:00 → 次日 05:00：工作 20~24 + 0~4 共 8 点，前后各 1 小时空闲共 1 点
	if !closeTo(GatherPointsBetween(nightTiming, 19*3600, 29*3600, 1), 9, 2) {
		t.Fatal("19:00 → 次日 05:00 应 9 点")
	}
}

// TS it：挑最近的一格并按游戏小时累加：同距离按 row、再按 col，没变化就交回原来的世界
func TestHarvestNearestTileAndHourAccumulation(t *testing.T) {
	tiles := harvestForestMap(mockShiftAll([]TileCoord{
		{Col: 1, Row: 0},
		{Col: -1, Row: 0},
		{Col: 0, Row: 1},
		{Col: 5, Row: 0},
	}))
	// 三格都是距离 1：row 先，再 col
	got, ok := NextGatherTile(mockShift(TileCoord{Col: 0, Row: 0}), harvestWood, harvestWorldOf(tiles, nil, nil, false), 4, NoClaims)
	if !ok || got != mockShift(TileCoord{Col: -1, Row: 0}) {
		t.Fatalf("应挑 (-1,0)，实得 %+v", got)
	}

	cleared := tiles.WithoutElement(mockShift(TileCoord{Col: -1, Row: 0}))
	got, ok = NextGatherTile(mockShift(TileCoord{Col: 0, Row: 0}), harvestWood, harvestWorldOf(cleared, nil, nil, false), 4, NoClaims)
	if !ok || got != harvestAT {
		t.Fatalf("清掉 (-1,0) 后应挑 (1,0)，实得 %+v", got)
	}
	if _, ok := NextGatherTile(mockShift(TileCoord{Col: 0, Row: 0}), harvestWood, harvestWorldOf(harvestForestMap(nil), nil, nil, false), 4, NoClaims); ok {
		t.Fatal("没有目标应挑不到")
	}
	// 半径 0 只看自己那一格，自己是平地
	if _, ok := NextGatherTile(mockShift(TileCoord{Col: 0, Row: 0}), harvestWood, harvestWorldOf(tiles, nil, nil, false), 0, NoClaims); ok {
		t.Fatal("半径 0 自己是平地应挑不到")
	}

	// 按游戏小时累加，余数留到下一轮
	oneTile := harvestForestMap([]TileCoord{harvestAT})
	world := harvestWorldOf(oneTile, harvestPropsOf([]harvestTreeCell{{coord: harvestAT, wood: 10}}), nil, false)
	first := GatherResource(harvestStateOf(SiteHarvest{LastAt: 8 * 3600}), harvestWood, world, 8*3600+900, 4, NoClaims, 1)
	if first.Harvest.Target == nil || *first.Harvest.Target != harvestAT {
		t.Fatalf("目标应是 AT，实得 %+v", first.Harvest.Target)
	}
	if first.Harvest.TargetAmount != 10 {
		t.Fatalf("总量应 10，实得 %v", first.Harvest.TargetAmount)
	}
	if !closeTo(first.Harvest.Stored, 0.25, 2) {
		t.Fatalf("15 分钟应存 0.25，实得 %v", first.Harvest.Stored)
	}
	// 世界没变：交回同一份。TS 以引用恒等断言「没写回」；Go 值语义降级为值相等
	if first.World != world {
		t.Fatal("世界没变应原样交回")
	}

	second := GatherResource(first.Harvest, harvestWood, first.World, 9*3600, 4, NoClaims, 1)
	if !closeTo(second.Harvest.Stored, 1, 2) {
		t.Fatalf("累加到 9 点应存 1，实得 %v", second.Harvest.Stored)
	}
	if !closeTo(second.Harvest.Taken, 1, 2) {
		t.Fatalf("应采 1，实得 %v", second.Harvest.Taken)
	}
	// 夜里两小时 = 1 点
	night := GatherResource(harvestStateOf(SiteHarvest{LastAt: 18 * 3600}), harvestWood, world, 20*3600, 4, NoClaims, 1)
	if !closeTo(night.Harvest.Stored, 1, 2) {
		t.Fatalf("夜里两小时应 1 点，实得 %v", night.Harvest.Stored)
	}
}

// TS it：采满一格：格子掉元素、树消失，立刻挑下一格并从 0 开始
func TestHarvestExhaustTileSwitchesTarget(t *testing.T) {
	tiles := harvestForestMap([]TileCoord{harvestAT, harvestNext})
	props := harvestPropsOf([]harvestTreeCell{
		{coord: harvestAT, wood: 1},
		{coord: harvestNext, wood: 8},
	})
	step := GatherResource(harvestStateOf(SiteHarvest{LastAt: 8 * 3600}), harvestWood, harvestWorldOf(tiles, props, nil, false), 9*3600, 4, NoClaims, 1)
	if !closeTo(step.Harvest.Stored, 1, 2) {
		t.Fatalf("一小时应存 1，实得 %v", step.Harvest.Stored)
	}
	if step.Harvest.Target == nil || *step.Harvest.Target != harvestNext {
		t.Fatalf("采完应换下一格，实得 %+v", step.Harvest.Target)
	}
	if step.Harvest.TargetAmount != 8 {
		t.Fatalf("下一格总量应 8，实得 %v", step.Harvest.TargetAmount)
	}
	if step.Harvest.Taken != 0 {
		t.Fatalf("换格应从 0 开始，实得 %v", step.Harvest.Taken)
	}
	// TS toEqual({inside: true, terrain: 'forest'})：元素清空后的那一格
	if got, _ := step.World.Tiles.Get(harvestAT); got != (TileInfo{Inside: true, Terrain: TerrainForest}) {
		t.Fatalf("采满的格应掉元素，实得 %+v", got)
	}
	if harvestTreeAt(step.World.Props, harvestAT) {
		t.Fatal("采满的格树应消失")
	}
	if !harvestTreeAt(step.World.Props, harvestNext) {
		t.Fatal("下一格的树应还在")
	}
}

// TS it：满仓、被别处采掉、被别座占住：目标与进度怎么续
func TestHarvestFullStolenAndClaimed(t *testing.T) {
	tiles := harvestForestMap([]TileCoord{harvestAT})
	world := harvestWorldOf(tiles, harvestPropsOf([]harvestTreeCell{{coord: harvestAT, wood: 10}}), nil, false)

	// 满仓：停采，目标与进度留着，lastAt 照常往前推
	full := harvestStateOf(SiteHarvest{Target: cp(harvestAT), TargetAmount: 10, Taken: 1, Stored: GatherCapacity})
	cappedStep := GatherResource(full, harvestWood, world, 50*3600, 4, NoClaims, 1)
	if cappedStep.Harvest.Stored != GatherCapacity {
		t.Fatalf("满仓应停在 %v，实得 %v", GatherCapacity, cappedStep.Harvest.Stored)
	}
	if cappedStep.Harvest.Taken != 1 {
		t.Fatal("进度应留着")
	}
	if cappedStep.Harvest.Target == nil || *cappedStep.Harvest.Target != harvestAT {
		t.Fatal("目标应留着")
	}
	if cappedStep.Harvest.LastAt != 50*3600 {
		t.Fatal("lastAt 应照常往前推")
	}
	if !IsHarvestFull(cappedStep.Harvest) {
		t.Fatal("应报满仓")
	}

	// 离满仓只差 0.5 点：这一轮只加到 400，多的不补
	near := harvestStateOf(SiteHarvest{Target: cp(harvestAT), TargetAmount: 10, Stored: GatherCapacity - 0.5})
	capped := GatherResource(near, harvestWood, world, 9*3600, 4, NoClaims, 1)
	if capped.Harvest.Stored != GatherCapacity {
		t.Fatalf("应加到满仓，实得 %v", capped.Harvest.Stored)
	}
	if !closeTo(capped.Harvest.Taken, 0.5, 2) {
		t.Fatalf("只该采 0.5，实得 %v", capped.Harvest.Taken)
	}

	// 目标被别处先采掉：丢掉旧进度，重挑最近的一格
	moved := harvestWorldOf(harvestForestMap([]TileCoord{harvestNext}), harvestPropsOf([]harvestTreeCell{{coord: harvestNext, wood: 8}}), nil, false)
	stale := GatherResource(harvestStateOf(SiteHarvest{Target: cp(harvestAT), TargetAmount: 10, Taken: 5}), harvestWood, moved, 0, 4, NoClaims, 1)
	if stale.Harvest.Target == nil || *stale.Harvest.Target != harvestNext {
		t.Fatal("目标没了应重挑")
	}
	if stale.Harvest.TargetAmount != 8 {
		t.Fatal("应按新格记总量")
	}
	if stale.Harvest.Taken != 0 {
		t.Fatal("重挑应丢掉旧进度")
	}

	// 一格只归一座场子：别座占着的格子不进候选，换格也不会采两遍
	shared := harvestWorldOf(
		harvestForestMap([]TileCoord{harvestAT, harvestNext}),
		harvestPropsOf([]harvestTreeCell{{coord: harvestAT, wood: 10}, {coord: harvestNext, wood: 8}}),
		nil, false,
	)
	got, ok := NextGatherTile(mockShift(TileCoord{Col: 0, Row: 0}), harvestWood, shared, 4, map[string]struct{}{TileKey(harvestAT): {}})
	if !ok || got != harvestNext {
		t.Fatalf("被占的格应跳过，实得 %+v", got)
	}

	claimed := map[string]struct{}{}
	first := GatherResource(harvestStateOf(SiteHarvest{LastAt: 8 * 3600}), harvestWood, shared, 9*3600, 4, claimed, 1)
	if first.Harvest.Target == nil || *first.Harvest.Target != harvestAT {
		t.Fatal("第一座应挑 AT")
	}
	claimed[TileKey(harvestAT)] = struct{}{}
	// 第二座场子在这一帧挑不到 AT，去下一格
	second := GatherResource(harvestStateOf(SiteHarvest{LastAt: 8 * 3600}), harvestWood, first.World, 9*3600, 4, claimed, 1)
	if second.Harvest.Target == nil || *second.Harvest.Target != harvestNext {
		t.Fatal("第二座应去下一格")
	}
	// 目标被别座占住：当它没了，丢掉进度重挑
	stolen := GatherResource(
		harvestStateOf(SiteHarvest{Target: cp(harvestAT), TargetAmount: 1, Taken: 0.5, LastAt: 9 * 3600}),
		harvestWood, second.World, 10*3600, 4, claimed, 1,
	)
	if stolen.Harvest.Target == nil || *stolen.Harvest.Target != harvestNext {
		t.Fatal("被占应丢掉进度重挑")
	}
	if !closeTo(stolen.Harvest.Taken, 1, 2) {
		t.Fatalf("新格一小时应采 1，实得 %v", stolen.Harvest.Taken)
	}
	if got, _ := stolen.World.Tiles.Get(harvestAT); got.Element != GroundDenseForest {
		t.Fatal("被占的格不该被这一座采掉")
	}
}

// TS it：采空判定：木 / 石挑不到目标算采空，鱼会回补不算
func TestHarvestExhaustedJudgement(t *testing.T) {
	if !IsHarvestExhausted(harvestWood, harvestStateOf(SiteHarvest{})) {
		t.Fatal("木挑不到目标应算采空")
	}
	if !IsHarvestExhausted(harvestStone, harvestStateOf(SiteHarvest{})) {
		t.Fatal("石挑不到目标应算采空")
	}
	if IsHarvestExhausted(harvestWood, harvestStateOf(SiteHarvest{Target: cp(harvestAT), TargetAmount: 10})) {
		t.Fatal("有目标不算采空")
	}
	// 冬天湖面冻住时渔场也没有目标，但只是停捞，不算采空
	if IsHarvestExhausted(harvestFish, harvestStateOf(SiteHarvest{})) {
		t.Fatal("鱼会回补，不算采空")
	}
}

// TS it：同一时刻重复结算：状态与世界原样交回同一份，暂停时不刷快照
func TestHarvestSameInstantUnchanged(t *testing.T) {
	world := harvestWorldOf(harvestForestMap([]TileCoord{harvestAT}), harvestPropsOf([]harvestTreeCell{{coord: harvestAT, wood: 10}}), nil, false)
	first := GatherResource(harvestStateOf(SiteHarvest{LastAt: 8 * 3600}), harvestWood, world, 9*3600, 4, NoClaims, 1)
	again := GatherResource(first.Harvest, harvestWood, first.World, 9*3600, 4, NoClaims, 1)
	// TS 以引用恒等断言「没写回」；Go 值语义降级为值相等
	if again.Harvest != first.Harvest {
		t.Fatal("同一时刻状态应原样交回")
	}
	if again.World != first.World {
		t.Fatal("同一时刻世界应原样交回")
	}
}

// TS it：速率是伐木场的一半：白天每 2 小时 1 点，夜里每 4 小时 1 点
func TestHarvestStoneRate(t *testing.T) {
	stone := gatherTimingOf(harvestStone)
	// TS 传 7.9 / 17.9 探小数边界；Go 合同签名 hours int，镜像取 7 / 17，期望值不变
	if !closeTo(GatherRateAt(stone, 7), 1.0/14400, 2) {
		t.Fatal("7 点应 1/14400")
	}
	if !closeTo(GatherRateAt(stone, 8), 1.0/7200, 2) {
		t.Fatal("8 点应 1/7200")
	}
	if !closeTo(GatherRateAt(stone, 17), 1.0/7200, 2) {
		t.Fatal("17 点应 1/7200")
	}
	if !closeTo(GatherRateAt(stone, 18), 1.0/14400, 2) {
		t.Fatal("18 点应 1/14400")
	}
	if !closeTo(GatherPointsBetween(stone, 8*3600, 10*3600, 1), 1, 2) {
		t.Fatal("白天两小时应 1 点")
	}
	if !closeTo(GatherPointsBetween(stone, 18*3600, 22*3600, 1), 1, 2) {
		t.Fatal("夜里四小时应 1 点")
	}
}

// TS it：只挑石头格，一格石头量是这一格所有石头相加；采完石头与元素一起消失
func TestHarvestStoneTileAmounts(t *testing.T) {
	tiles := harvestStoneMap([]TileCoord{harvestAT, harvestNext})
	props := harvestStonesOf([]harvestStoneCell{
		{coord: harvestAT, stone: 1},
		{coord: harvestAT, stone: 2},
		{coord: harvestNext, stone: 8},
	})
	got, ok := NextGatherTile(mockShift(TileCoord{Col: 0, Row: 0}), harvestStone, harvestWorldOf(tiles, props, nil, false), 4, NoClaims)
	if !ok || got != harvestAT {
		t.Fatalf("应挑石头最多的近格 AT，实得 %+v", got)
	}
	// 林地不算采石场的料
	if _, ok := NextGatherTile(mockShift(TileCoord{Col: 0, Row: 0}), harvestStone, harvestWorldOf(harvestForestMap([]TileCoord{harvestAT}), nil, nil, false), 4, NoClaims); ok {
		t.Fatal("林地不该是采石场的料")
	}

	step := GatherResource(
		harvestStateOf(SiteHarvest{LastAt: 8 * 3600}),
		harvestStone,
		harvestWorldOf(tiles, props, nil, false),
		8*3600+6*3600,
		4, NoClaims, 1,
	)
	// 3 点正好采完：换下一格，这一格的元素与石头都没了
	if !closeTo(step.Harvest.Stored, 3, 2) {
		t.Fatalf("六小时应存 3，实得 %v", step.Harvest.Stored)
	}
	if step.Harvest.Target == nil || *step.Harvest.Target != harvestNext {
		t.Fatal("采完应换下一格")
	}
	if step.Harvest.TargetAmount != 8 {
		t.Fatal("下一格总量应 8")
	}
	// TS toBeUndefined（element 字段没了）；Go 零值 Element "" ⇔ 没有元素
	if got, _ := step.World.Tiles.Get(harvestAT); got.Element != "" {
		t.Fatal("采完的格元素应消失")
	}
	if harvestRockAt(step.World.Props, harvestAT) {
		t.Fatal("采完的格石头应消失")
	}
	if !harvestRockAt(step.World.Props, harvestNext) {
		t.Fatal("下一格的石头应还在")
	}
}

// TS it：速率与伐木场相同：白天每小时 1 点，夜里每 2 小时 1 点
func TestHarvestFishRate(t *testing.T) {
	fish := gatherTimingOf(harvestFish)
	// TS 传 7.9 / 17.9 探小数边界；Go 合同签名 hours int，镜像取 7 / 17，期望值不变
	if !closeTo(GatherRateAt(fish, 7), 1.0/7200, 2) {
		t.Fatal("7 点应 1/7200")
	}
	if !closeTo(GatherRateAt(fish, 8), 1.0/3600, 2) {
		t.Fatal("8 点应 1/3600")
	}
	if !closeTo(GatherRateAt(fish, 17), 1.0/3600, 2) {
		t.Fatal("17 点应 1/3600")
	}
	if !closeTo(GatherRateAt(fish, 18), 1.0/7200, 2) {
		t.Fatal("18 点应 1/7200")
	}
	if !closeTo(GatherPointsBetween(fish, 8*3600, 12*3600, 1), 4, 2) {
		t.Fatal("白天四小时应 4 点")
	}
	// 一整天：白天 10×1 + 夜里 14×0.5 = 17 点
	if !closeTo(GatherPointsBetween(fish, 0, 24*3600, 1), 17, 2) {
		t.Fatal("一天应 17 点")
	}
}

// TS it：只挑水格、含渔场自己那一格；按鱼多到少挑，并列按距离
func TestHarvestFishTileOrder(t *testing.T) {
	tiles := harvestLakeMap(mockShiftAll([]TileCoord{
		{Col: 0, Row: 0},
		{Col: 1, Row: 0},
		{Col: 0, Row: 1},
	}))
	world := harvestWorldOf(tiles, nil, harvestFishOf([]harvestFishCell{
		{coord: mockShift(TileCoord{Col: 0, Row: 0}), current: 12},
		{coord: harvestAT, current: 80},
		{coord: mockShift(TileCoord{Col: 0, Row: 1}), current: 12},
	}), false)
	// 自己那一格也在候选里（不像木石那样只看周围）
	got, ok := NextGatherTile(mockShift(TileCoord{Col: 0, Row: 0}), harvestFish, world, 1, NoClaims)
	if !ok || got != harvestAT {
		t.Fatalf("应挑鱼最多的 (1,0)，实得 %+v", got)
	}

	// 鱼一样多时按距离、再按 row / col
	even := harvestWorldOf(tiles, nil, harvestFishOf([]harvestFishCell{
		{coord: mockShift(TileCoord{Col: 0, Row: 0}), current: 5},
		{coord: harvestAT, current: 5},
	}), false)
	got, ok = NextGatherTile(mockShift(TileCoord{Col: 0, Row: 0}), harvestFish, even, 1, NoClaims)
	if !ok || got != mockShift(TileCoord{Col: 0, Row: 0}) {
		t.Fatalf("并列应按距离取 (0,0)，实得 %+v", got)
	}
	// 陆地格不是渔场的料
	if _, ok := NextGatherTile(mockShift(TileCoord{Col: 0, Row: 0}), harvestFish, harvestWorldOf(harvestForestMap([]TileCoord{harvestAT}), nil, nil, false), 1, NoClaims); ok {
		t.Fatal("陆地格不该是渔场的料")
	}
}

// TS it：冬天冻住停捞：库存不涨、目标清空；跨冬不补产量；春天解冻重新挑鱼
func TestHarvestFishFrozenWinter(t *testing.T) {
	season := float64(DaysPerSeason * DayGameSeconds)
	winter := 3 * season
	spring := 4 * season
	tiles := harvestLakeMap(mockShiftAll([]TileCoord{
		{Col: 0, Row: 0},
		{Col: 1, Row: 0},
	}))
	fish := harvestFishOf([]harvestFishCell{
		{coord: mockShift(TileCoord{Col: 0, Row: 0}), current: 20},
		{coord: harvestAT, current: 10},
	})
	frozen := harvestWorldOf(tiles, nil, fish, true)
	winterStep := GatherResource(
		harvestStateOf(SiteHarvest{
			Target: cp(harvestAT), TargetAmount: 10, Taken: 2, Stored: 5, LastAt: winter,
		}),
		harvestFish, frozen, winter+8*3600, 1, NoClaims, 1,
	)
	if winterStep.Harvest.Stored != 5 {
		t.Fatalf("冻住库存不该涨，实得 %v", winterStep.Harvest.Stored)
	}
	if winterStep.Harvest.Target != nil {
		t.Fatal("冻住应清空目标")
	}
	if winterStep.Harvest.Taken != 0 {
		t.Fatal("冻住应清空进度")
	}
	// TS 以引用恒等断言「没写回」；Go 值语义降级为值相等
	if winterStep.World != frozen {
		t.Fatal("冻住世界应原样交回")
	}

	// 冬天整段过去不涨；春天一解冻就重新有目标，夜里两小时涨 1 点
	springWorld := harvestWorldOf(tiles, nil, fish, false)
	thawed := GatherResource(winterStep.Harvest, harvestFish, springWorld, spring, 1, NoClaims, 1)
	if thawed.Harvest.Target == nil {
		t.Fatal("解冻应重新有目标")
	}
	if thawed.Harvest.Stored != 5 {
		t.Fatal("跨冬不该补产量")
	}
	later := GatherResource(thawed.Harvest, harvestFish, springWorld, spring+2*3600, 1, NoClaims, 1)
	if !closeTo(later.Harvest.Stored, 6, 2) {
		t.Fatalf("夜里两小时应涨 1 点，实得 %v", later.Harvest.Stored)
	}

	// 冻住只停渔场：伐木场照常出木头
	woodWorld := harvestWorldOf(
		harvestForestMap([]TileCoord{harvestAT}),
		harvestPropsOf([]harvestTreeCell{{coord: harvestAT, wood: 10}}),
		nil, true,
	)
	woodStep := GatherResource(harvestStateOf(SiteHarvest{LastAt: winter + 8*3600}), harvestWood, woodWorld, winter+9*3600, 4, NoClaims, 1)
	if !closeTo(woodStep.Harvest.Stored, 1, 2) {
		t.Fatalf("伐木场不受冻结影响，实得 %v", woodStep.Harvest.Stored)
	}

	// 跨冬结算只算解冻后的时间：冬天那几段不补成产量
	if got := GatherPointsBetween(gatherTimingOf(harvestFish), winter+8*3600, winter+20*3600, 1); got != 0 {
		t.Fatalf("整段冬天应 0 点，实得 %v", got)
	}
	if !closeTo(GatherPointsBetween(gatherTimingOf(harvestFish), winter-3600, winter+3600, 1), 0.5, 2) {
		t.Fatal("入冬前一小时应 0.5 点")
	}
	if !closeTo(GatherPointsBetween(gatherTimingOf(harvestFish), spring-3600, spring+3600, 1), 0.5, 2) {
		t.Fatal("解冻后一小时应 0.5 点")
	}
	// 伐木场不受影响
	if !closeTo(GatherPointsBetween(gatherTimingOf(harvestWood), winter+8*3600, winter+9*3600, 1), 1, 2) {
		t.Fatal("伐木场冬天照常 1 点")
	}
}

// TS it：捞空一格鱼写 0 并从这一刻起恢复；恢复满以后会被重新选中
func TestHarvestFishEmptiedAndRestock(t *testing.T) {
	tiles := harvestLakeMap(mockShiftAll([]TileCoord{
		{Col: 0, Row: 0},
		{Col: 1, Row: 0},
	}))
	// 先挑鱼最多的那一格（自己脚下 2 条），白天两小时绰绰有余
	fish := harvestFishOf([]harvestFishCell{
		{coord: mockShift(TileCoord{Col: 0, Row: 0}), current: 2},
		{coord: harvestAT, current: 1},
	})
	const now = 10 * 3600 // TS const now = 10 * 3600（无类型常量，进 float64 位）
	step := GatherResource(harvestStateOf(SiteHarvest{LastAt: 8 * 3600}), harvestFish, harvestWorldOf(tiles, nil, fish, false), now, 1, NoClaims, 1)
	if !closeTo(step.Harvest.Stored, 2, 2) {
		t.Fatalf("两小时白天应捞 2，实得 %v", step.Harvest.Stored)
	}
	// 换到还剩 1 条的那一格
	if step.Harvest.Target == nil || *step.Harvest.Target != harvestAT {
		t.Fatal("应换到 (1,0)")
	}
	if step.Harvest.TargetAmount != 1 {
		t.Fatal("下一格总量应 1")
	}
	// 捞空一格鱼写 0 并从这一刻起恢复
	origin := mockShift(TileCoord{Col: 0, Row: 0})
	if got, ok := step.World.Fish.get(LocalKey(mockFrame, origin.Col, origin.Row)); !ok || got != (FishStock{Cap: 200, Current: 0, Since: now}) {
		t.Fatalf("捞空应写 0 且记恢复起点，实得 %+v", got)
	}
	// 别的湖不动
	if got, _ := step.World.Fish.get(LocalKey(mockFrame, harvestAT.Col, harvestAT.Row)); got.Current != 1 {
		t.Fatal("别的湖不该动")
	}
	// 湖本身还在（地形不变）
	if got, _ := step.World.Tiles.Get(origin); got.Terrain != TerrainLake {
		t.Fatal("湖本身应还在")
	}

	// 恢复成最多以后，重新被选中
	restocked := mockShift(TileCoord{Col: 0, Row: 0})
	restockWorld := harvestWorldOf(
		harvestLakeMap([]TileCoord{restocked, harvestAT}),
		nil,
		harvestFishOf([]harvestFishCell{
			{coord: restocked, current: 30},
			{coord: harvestAT, current: 4},
		}),
		false,
	)
	got, ok := NextGatherTile(mockShift(TileCoord{Col: 0, Row: 0}), harvestFish, restockWorld, 1, NoClaims)
	if !ok || got != restocked {
		t.Fatalf("恢复满应重新被选中，实得 %+v", got)
	}
}
