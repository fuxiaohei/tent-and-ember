package sim

import "testing"

// 镜像 TS test/core/hex/roads.test.ts（rev acb1c08）。
// 坐标平移约定见 reach_test.go 的 mockShift（TS mock 以原点为中心，含负坐标）。

var (
	roadsFlat = TileInfo{Inside: true, Terrain: TerrainFlat}
	roadsLake = TileInfo{Inside: true, Terrain: TerrainLake}
)

// roadsLakeMap 是一张以原点为中心的空地小图：blocked 里的格换成水面，图外当作不存在。
// size 是 TS 以原点计的半边长（|col|,|row| < size 才在图里）。
func roadsLakeMap(blocked []TileCoord, size int) *TileMap {
	keys := map[string]struct{}{}
	for _, cell := range blocked {
		keys[TileKey(cell)] = struct{}{}
	}
	cells := make([]TileInfo, mockFrame.Cols*mockFrame.Rows)
	for row := 0; row < mockFrame.Rows; row++ {
		for col := 0; col < mockFrame.Cols; col++ {
			at := TileCoord{Col: col, Row: row}
			ts := TileCoord{Col: col - mockShiftCells, Row: row - mockShiftCells}
			info := TileInfo{Inside: false, Terrain: TerrainFlat}
			if absInt(ts.Col) < size && absInt(ts.Row) < size {
				info = roadsFlat
				if _, ok := keys[TileKey(at)]; ok {
					info = roadsLake
				}
			}
			cells[LocalKey(mockFrame, col, row)] = info
		}
	}
	return &TileMap{frame: mockFrame, cells: cells}
}

// roadsWall 是一道竖着的水墙：gapRows（TS 原行号）里的行留口子。
func roadsWall(gapRows []int, col int) []TileCoord {
	var cells []TileCoord
	// 一直铺到小图的边上，只在留口的行断开
	for row := -24; row <= 24; row++ {
		skip := false
		for _, gap := range gapRows {
			if gap == row {
				skip = true
				break
			}
		}
		if skip {
			continue
		}
		cells = append(cells, mockShift(TileCoord{Col: col, Row: row}))
	}
	return cells
}

// roadsChain 是一串相邻的格子 → 一串路段。
func roadsChain(cells []TileCoord) []RoadLink {
	var links []RoadLink
	for index := 1; index < len(cells); index++ {
		links = append(links, RoadLink{From: cells[index-1], To: cells[index]})
	}
	return links
}

// roadsExpectTrail 是 TS expectTrail：路线两两相邻、每一格都是空地。
func roadsExpectTrail(t *testing.T, path []TileCoord, tiles *TileMap) {
	t.Helper()
	for index := 1; index < len(path); index++ {
		if !mockAdjacent(path[index-1], path[index]) {
			t.Fatal("路线应两两相邻")
		}
	}
	for _, cell := range path {
		info, _ := tiles.Get(cell)
		if info.Terrain != TerrainFlat {
			t.Fatalf("%+v 应是空地", cell)
		}
	}
}

// TS it：第一座建筑没得铺；之后接最近的一格路或建筑
func TestRoadsToFirstAndNearest(t *testing.T) {
	tiles := roadsLakeMap(nil, 24)

	// 附近没有路也没有建筑：第一座建筑交回空
	if got := RoadTo(mockShift(TileCoord{0, 0}), RoadNetwork{}, tiles); len(got) != 0 {
		t.Fatal("第一座建筑应交回空")
	}

	// 一格路都没有时接最近的建筑；最近的一格就是邻居时只连这两格
	origin := mockShift(TileCoord{Col: 0, Row: 0})
	camp := mockShift(TileCoord{Col: 1, Row: 0})
	toCamp := RoadTo(origin, RoadNetwork{Sites: []TileCoord{camp}}, tiles)
	if len(toCamp) != 2 || toCamp[0] != origin || toCamp[1] != camp {
		t.Fatalf("应只连这两格，实得 %v", toCamp)
	}
	if got := RoadTo(origin, RoadNetwork{Sites: []TileCoord{origin}}, tiles); len(got) != 0 {
		t.Fatal("起点就在目标里应交回空")
	}

	// 更近的建筑就直接连过去，不绕着它走
	hub := mockShift(TileCoord{Col: 0, Row: 0})
	hubRoads := roadsChain(mockShiftAll([]TileCoord{{Col: 0, Row: 0}, {Col: -1, Row: 0}}))
	wantHub := []TileCoord{{Col: 2, Row: 0}, {Col: 1, Row: 0}, {Col: 0, Row: 0}}
	got := RoadTo(mockShift(TileCoord{Col: 2, Row: 0}), RoadNetwork{Roads: hubRoads, Sites: []TileCoord{hub}}, tiles)
	if len(got) != 3 {
		t.Fatalf("应 3 格，实得 %v", got)
	}
	for i, want := range wantHub {
		if got[i] != mockShift(want) {
			t.Fatalf("第 %d 格应是 %+v，实得 %+v", i, mockShift(want), got[i])
		}
	}
}

// TS it：接点时选步数少的一格；一样近时优先建筑
func TestRoadsPickFewerEdgesAndSiteTie(t *testing.T) {
	tiles := roadsLakeMap(nil, 24)

	// 路格之间选步数少的那个
	roads := append(
		roadsChain(mockShiftAll([]TileCoord{{Col: 5, Row: 0}, {Col: 6, Row: 0}})),
		roadsChain(mockShiftAll([]TileCoord{{Col: 0, Row: 4}, {Col: 0, Row: 5}}))...,
	)
	path := RoadTo(mockShift(TileCoord{Col: 0, Row: 0}), RoadNetwork{Roads: roads}, tiles)

	if path[0] != mockShift(TileCoord{Col: 0, Row: 0}) {
		t.Fatal("起点不对")
	}
	if path[len(path)-1] != mockShift(TileCoord{Col: 0, Row: 4}) {
		t.Fatal("应接到 (0,4) 这一格路")
	}
	if len(path) != 5 {
		t.Fatalf("应 5 格，实得 %d", len(path))
	}

	// 最近的建筑和最近的一格路一样近时，优先接建筑
	tieCamp := mockShift(TileCoord{Col: 2, Row: 0})
	// 营地与路格离原点都是两步
	tieRoads := roadsChain(mockShiftAll([]TileCoord{{Col: 0, Row: 2}, {Col: 0, Row: 3}}))
	tied := RoadTo(mockShift(TileCoord{Col: 0, Row: 0}), RoadNetwork{Roads: tieRoads, Sites: []TileCoord{tieCamp}}, tiles)
	if tied[len(tied)-1] != tieCamp {
		t.Fatal("一样近应先接建筑")
	}

	// 建筑更远时接路
	far := mockShift(TileCoord{Col: 5, Row: 0})
	other := RoadTo(mockShift(TileCoord{Col: 0, Row: 0}), RoadNetwork{Roads: tieRoads, Sites: []TileCoord{far}}, tiles)
	if other[len(other)-1] != mockShift(TileCoord{Col: 0, Row: 2}) {
		t.Fatal("建筑更远应接路")
	}
}

// TS it：水面挡路就绕开；水上的建筑从岸上接路
func TestRoadsDetourWaterAndFromWater(t *testing.T) {
	tiles := roadsLakeMap(roadsWall([]int{2}, 2), 24)
	origin := mockShift(TileCoord{Col: 0, Row: 0})
	target := mockShift(TileCoord{Col: 4, Row: 0})
	path := RoadTo(origin, RoadNetwork{Roads: roadsChain(mockShiftAll([]TileCoord{{Col: 4, Row: 0}, {Col: 5, Row: 0}}))}, tiles)

	if path[0] != origin {
		t.Fatal("起点不对")
	}
	if path[len(path)-1] != target {
		t.Fatal("终点不对")
	}
	if len(path) <= HexDistance(origin, target)+1 {
		t.Fatalf("应绕开水面（长于 %d 格），实得 %d", HexDistance(origin, target)+1, len(path))
	}
	roadsExpectTrail(t, path, tiles)

	// 起点是水格，第一段跨上岸
	lakeSpot := mockShift(TileCoord{Col: 0, Row: 0})
	shore := roadsLakeMap([]TileCoord{lakeSpot}, 24)
	fromWater := RoadTo(lakeSpot, RoadNetwork{Sites: mockShiftAll([]TileCoord{{Col: 3, Row: 0}})}, shore)
	if fromWater[0] != lakeSpot {
		t.Fatal("起点应是水格")
	}
	first, _ := shore.Get(fromWater[1])
	if first.Terrain != TerrainFlat {
		t.Fatal("第一段应跨上岸（平地）")
	}
	roadsExpectTrail(t, fromWater[1:], shore)
}

// TS it：围死就走不过去：交回空，不当成直线硬连
func TestRoadsBlockedReturnsEmpty(t *testing.T) {
	roads := roadsChain(mockShiftAll([]TileCoord{{Col: 4, Row: 0}, {Col: 5, Row: 0}}))
	if got := RoadTo(mockShift(TileCoord{Col: 0, Row: 0}), RoadNetwork{Roads: roads}, roadsLakeMap(roadsWall(nil, 2), 24)); len(got) != 0 {
		t.Fatal("围死应交回空")
	}
}

// TS it：沿路网走不抄近道；同格交回一格，不连通或不认识就交回空
func TestRoadsPathFollowsLinks(t *testing.T) {
	// 路绕了个弯：从 (0,0) 到 (2,1) 直着走只要两格，但路是 (0,0)-(1,0)-(2,0)-(2,1)
	roads := roadsChain(mockShiftAll([]TileCoord{
		{Col: 0, Row: 0},
		{Col: 1, Row: 0},
		{Col: 2, Row: 0},
		{Col: 2, Row: 1},
	}))
	want := []TileCoord{{Col: 0, Row: 0}, {Col: 1, Row: 0}, {Col: 2, Row: 0}, {Col: 2, Row: 1}}
	got := RoadPath(mockShift(TileCoord{Col: 0, Row: 0}), mockShift(TileCoord{Col: 2, Row: 1}), roads)
	if len(got) != len(want) {
		t.Fatalf("沿路应 4 格，实得 %v", got)
	}
	for i := range want {
		if got[i] != mockShift(want[i]) {
			t.Fatalf("第 %d 格应是 %+v，实得 %+v", i, mockShift(want[i]), got[i])
		}
	}
	reverse := RoadPath(mockShift(TileCoord{Col: 2, Row: 1}), mockShift(TileCoord{Col: 0, Row: 0}), roads)
	if reverse[0] != mockShift(TileCoord{Col: 2, Row: 1}) {
		t.Fatal("反向应从 (2,1) 出发")
	}

	// 同格交回一格；不连通 / 不认识这两格交回空
	splitRoads := roadsChain(mockShiftAll([]TileCoord{{Col: 0, Row: 0}, {Col: 1, Row: 0}}))
	far := roadsChain(mockShiftAll([]TileCoord{{Col: 6, Row: 6}, {Col: 7, Row: 6}}))
	same := RoadPath(mockShift(TileCoord{Col: 0, Row: 0}), mockShift(TileCoord{Col: 0, Row: 0}), splitRoads)
	if len(same) != 1 || same[0] != mockShift(TileCoord{Col: 0, Row: 0}) {
		t.Fatal("同格应交回一格")
	}
	if got := RoadPath(mockShift(TileCoord{Col: 0, Row: 0}), mockShift(TileCoord{Col: 7, Row: 6}), append(append([]RoadLink(nil), splitRoads...), far...)); len(got) != 0 {
		t.Fatal("不连通应交回空")
	}
	if got := RoadPath(mockShift(TileCoord{Col: 0, Row: 0}), mockShift(TileCoord{Col: 1, Row: 1}), splitRoads); len(got) != 0 {
		t.Fatal("不认识的格应交回空")
	}
	if got := RoadPath(mockShift(TileCoord{Col: 0, Row: 0}), mockShift(TileCoord{Col: 1, Row: 0}), nil); len(got) != 0 {
		t.Fatal("没有路段应交回空")
	}
}

// TS it：路段按路线顺序追加：不重复、不连旁支，端点去重
func TestRoadsWithLinksAndTiles(t *testing.T) {
	path := mockShiftAll([]TileCoord{{Col: 0, Row: 0}, {Col: 1, Row: 0}, {Col: 1, Row: 1}})
	grown := WithLinks(nil, path)
	if len(grown) != 2 {
		t.Fatalf("应 2 段，实得 %v", grown)
	}
	if grown[0] != (RoadLink{From: mockShift(TileCoord{Col: 0, Row: 0}), To: mockShift(TileCoord{Col: 1, Row: 0})}) ||
		grown[1] != (RoadLink{From: mockShift(TileCoord{Col: 1, Row: 0}), To: mockShift(TileCoord{Col: 1, Row: 1})}) {
		t.Fatalf("路段不对：%v", grown)
	}
	if got := WithLinks(nil, mockShiftAll([]TileCoord{{Col: 0, Row: 0}})); len(got) != 0 {
		t.Fatal("单格路线不该出路段")
	}

	// 只新增路线上的路段：旁边挨着的旧路不会多出一段
	existing := roadsChain(mockShiftAll([]TileCoord{{Col: 0, Row: 0}, {Col: 1, Row: 0}}))
	grown = WithLinks(existing, mockShiftAll([]TileCoord{{Col: 0, Row: 1}, {Col: 1, Row: 1}, {Col: 1, Row: 0}}))
	if len(grown) != 3 {
		t.Fatalf("应 3 段，实得 %v", grown)
	}
	chord := LinkKey(RoadLink{From: mockShift(TileCoord{Col: 0, Row: 1}), To: mockShift(TileCoord{Col: 0, Row: 0})})
	chordCount := 0
	for _, link := range grown {
		if LinkKey(link) == chord {
			chordCount++
		}
	}
	if chordCount != 0 {
		t.Fatal("不该多出旁支一段")
	}

	// 同一段不重复记：反着走也算同一段，没有新路段时交回同一份数组
	roads := roadsChain(mockShiftAll([]TileCoord{{Col: 0, Row: 0}, {Col: 1, Row: 0}}))
	// TS 以引用恒等断言「没写回」；Go 值语义降级为值相等
	if got := WithLinks(roads, mockShiftAll([]TileCoord{{Col: 1, Row: 0}, {Col: 0, Row: 0}})); !linksEqual(got, roads) {
		t.Fatal("反着走算同一段，应原样交回")
	}
	if got := WithLinks(roads, nil); !linksEqual(got, roads) {
		t.Fatal("空路线应原样交回")
	}

	// 路段两端的格子去重后交回
	linkRoads := roadsChain(mockShiftAll([]TileCoord{{Col: 0, Row: 0}, {Col: 1, Row: 0}, {Col: 1, Row: 1}}))
	wantTiles := []TileCoord{{Col: 0, Row: 0}, {Col: 1, Row: 0}, {Col: 1, Row: 1}}
	gotTiles := RoadTilesOf(linkRoads)
	if len(gotTiles) != len(wantTiles) {
		t.Fatalf("端点去重后应 3 格，实得 %v", gotTiles)
	}
	for i := range wantTiles {
		if gotTiles[i] != mockShift(wantTiles[i]) {
			t.Fatalf("第 %d 格应是 %+v，实得 %+v", i, mockShift(wantTiles[i]), gotTiles[i])
		}
	}
}

// linksEqual 是路段序列的值比较（TS toEqual）。
func linksEqual(a, b []RoadLink) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

// TS it：近道只在绕得足够远时补：绕一半以上交回直走线，并进路网后更短；够直或只省一两段不补
func TestRoadsShortcutThreshold(t *testing.T) {
	tiles := roadsLakeMap(nil, 24)
	walk := func(from, to TileCoord) []TileCoord {
		return ShortestWalk(from, []TileCoord{to}, tiles)
	}
	via := func(from, waypoint, to TileCoord) []TileCoord {
		first := walk(from, waypoint)
		second := walk(waypoint, to)
		return append(append([]TileCoord(nil), first...), second[1:]...)
	}
	straight := func(from, to TileCoord) []TileCoord {
		out := make([]TileCoord, 0, to.Col-from.Col+1)
		for col := from.Col; col <= to.Col; col++ {
			out = append(out, mockShift(TileCoord{Col: col, Row: from.Row}))
		}
		return out
	}
	from := mockShift(TileCoord{Col: 0, Row: 0})
	to := mockShift(TileCoord{Col: 8, Row: 0})
	detour := roadsChain(via(from, mockShift(TileCoord{Col: 4, Row: 8}), to))
	before := RoadPath(from, to, detour)
	direct := straight(TileCoord{Col: 0, Row: 0}, TileCoord{Col: 8, Row: 0})
	if len(before) <= len(direct) {
		t.Fatal("绕路应长于直走")
	}
	shortcut := ShortcutOf(from, to, detour, tiles, ROAD_SHORTCUT_MAX_LENGTH)
	if !coordsEqual(shortcut, direct) {
		t.Fatalf("应补直走线，实得 %v want %v", shortcut, direct)
	}
	merged := WithLinks(detour, shortcut)
	if got := RoadPath(from, to, merged); len(got) > len(direct) {
		t.Fatalf("并进路网应不更长: %v", len(got))
	}
	// 路网就是直走本身；只绕一格也不够门槛
	if got := ShortcutOf(from, to, roadsChain(straight(TileCoord{Col: 0, Row: 0}, TileCoord{Col: 8, Row: 0})), tiles, ROAD_SHORTCUT_MAX_LENGTH); len(got) != 0 {
		t.Fatal("直走不该补")
	}
	nearly := roadsChain(via(from, mockShift(TileCoord{Col: 0, Row: 1}), to))
	if got := ShortcutOf(from, to, nearly, tiles, ROAD_SHORTCUT_MAX_LENGTH); len(got) != 0 {
		t.Fatal("只绕一格不该补")
	}
	// 超过上限不补，放宽才补；直走不通、不连通、同格或相邻都交回空
	from2 := mockShift(TileCoord{Col: 0, Row: 0})
	to2 := mockShift(TileCoord{Col: 13, Row: 0})
	direct2 := straight(TileCoord{Col: 0, Row: 0}, TileCoord{Col: 13, Row: 0})
	detour2 := roadsChain(via(from2, mockShift(TileCoord{Col: 6, Row: 12}), to2))
	if len(direct2)-1 <= ROAD_SHORTCUT_MAX_LENGTH {
		t.Fatal("前提不成立")
	}
	if got := ShortcutOf(from2, to2, detour2, tiles, len(direct2)-1); !coordsEqual(got, direct2) {
		t.Fatalf("放宽上限应补，实得 %v", got)
	}
	if got := ShortcutOf(from2, to2, detour2, tiles, ROAD_SHORTCUT_MAX_LENGTH); len(got) != 0 {
		t.Fatal("超过上限不该补")
	}
	nearTo := mockShift(TileCoord{Col: 8, Row: 0})
	around := []TileCoord{}
	near := Neighbors(0, 0)
	for _, n := range mockShiftAll(near[:]) {
		around = append(around, n)
	}
	around = append(around, mockShift(TileCoord{Col: 0, Row: 1}), mockShift(TileCoord{Col: 0, Row: -1}))
	trapped := roadsLakeMap(around, 24)
	if got := ShortcutOf(from, nearTo, roadsChain(via(from, mockShift(TileCoord{Col: 4, Row: 8}), nearTo)), trapped, ROAD_SHORTCUT_MAX_LENGTH); len(got) != 0 {
		t.Fatal("直走不通应交回空")
	}
	broken := roadsLakeMap(nil, 24)
	if got := ShortcutOf(from, nearTo, roadsChain(mockShiftAll([]TileCoord{{Col: 20, Row: 20}, {Col: 21, Row: 20}})), broken, ROAD_SHORTCUT_MAX_LENGTH); len(got) != 0 {
		t.Fatal("路网不连通应交回空")
	}
	roads := roadsChain(via(from, mockShift(TileCoord{Col: 4, Row: 8}), nearTo))
	if got := ShortcutOf(from, from, roads, broken, ROAD_SHORTCUT_MAX_LENGTH); len(got) != 0 {
		t.Fatal("同格应交回空")
	}
	if got := ShortcutOf(from, mockShift(TileCoord{Col: 1, Row: 0}), roads, broken, ROAD_SHORTCUT_MAX_LENGTH); len(got) != 0 {
		t.Fatal("相邻应交回空")
	}
}

func coordsEqual(a, b []TileCoord) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func TestRoadsStoneTravelSeconds(t *testing.T) {
	from := mockShift(TileCoord{Col: 0, Row: 0})
	mid := mockShift(TileCoord{Col: 1, Row: 0})
	to := mockShift(TileCoord{Col: 2, Row: 0})
	route := []TileCoord{from, mid, to}
	roads := []RoadLink{{From: from, To: mid}}
	per := 600.0
	dirt := RouteTravelSeconds(route, from, to, roads, per, false)
	stone := RouteTravelSeconds(route, from, to, roads, per, true)
	fallback := RouteTravelSeconds(nil, from, mockShift(TileCoord{Col: 4, Row: 0}), roads, per, true)
	same := RouteTravelSeconds([]TileCoord{from}, from, from, roads, per, true)
	if !closeTo(dirt, per*2, 9) || !closeTo(stone, per/STONE_ROAD_SPEED+per, 9) ||
		!closeTo(fallback, per*4, 9) || same != 0 {
		t.Fatalf("travel dirt=%v stone=%v fallback=%v same=%v", dirt, stone, fallback, same)
	}
	if StoneRoadsOf(nil) || StoneRoadsOf([]string{"bricks"}) || !StoneRoadsOf([]string{"stone-roads"}) {
		t.Fatal("stoneRoadsOf 判定不对")
	}
	if !HasRoadLink(from, mid, roads) || !HasRoadLink(mid, from, roads) || HasRoadLink(mid, to, roads) {
		t.Fatal("hasRoadLink 判定不对")
	}
}
