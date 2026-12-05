package sim

import (
	"math"
	"testing"
)

// 镜像 TS test/core/caravan.test.ts（rev 5b450ca）。
// 坐标平移助手 dtc / duc 见 construction_test.go（真 *TileMap 帧内坐标非负，
// TS 测试以 0 为中心开窗，整体 +8 平移）；行程本身不查地图，坐标照 TS 原样。

// dtMapEntry 是稀疏地图的一格登记。
type dtMapEntry struct {
	Coord TileCoord
	Info  TileInfo
}

// dtSparseMap 镜像 TS caravan 测试的 mapOf：只登记的格子在地块内，别的都算图外
// （零值 TileInfo 的 Inside=false ⇔ TS undefined）。
func dtSparseMap(entries []dtMapEntry) *TileMap {
	frame := TileFrame{Cols: 16, Rows: 16}
	tiles := make([]TileInfo, frame.Cols*frame.Rows)
	for _, entry := range entries {
		shifted := dtc(entry.Coord.Col, entry.Coord.Row)
		tiles[LocalKey(frame, shifted.Col, shifted.Row)] = entry.Info
	}
	return &TileMap{frame: frame, cells: tiles}
}

// carMarketMap 镜像 TS marketMap：市场在 (0,0)，周围一圈平地。
func carMarketMap() *TileMap {
	entries := []dtMapEntry{{Coord: TileCoord{Col: 0, Row: 0}, Info: dtFlat}}
	for row := -2; row <= 2; row++ {
		for col := -2; col <= 2; col++ {
			if col == 0 && row == 0 {
				continue
			}
			entries = append(entries, dtMapEntry{Coord: TileCoord{Col: col, Row: row}, Info: dtFlat})
		}
	}
	return dtSparseMap(entries)
}

// carTripOf 镜像 TS tripOf：一趟行程，路线 3 格（走 2 格 = 2 × 1350 游戏秒）。
// 坐标照 TS 原样（行程只涉及时序与格心插值，不查地图）。
func carTripOf() CaravanTrip {
	return CaravanTrip{
		Year:    1,
		StartAt: GameSecondsOf(1, "spring", 2, 10),
		Target:  TileCoord{Col: 2, Row: 0},
		Route:   []TileCoord{{Col: 0, Row: 0}, {Col: 1, Row: 0}, {Col: 2, Row: 0}},
	}
}

// TestCaravanYearlySchedule 镜像「出场 → 走去程 → 歇脚 → 扎营 → 收摊回程 → 消失，
// 次年同一时刻再来」。
func TestCaravanYearlySchedule(t *testing.T) {
	trip := carTripOf()
	startAt := trip.StartAt
	walk := 2 * CaravanTileGameSeconds
	campAt := GameSecondsOf(1, "spring", 2, 18)
	departAt := GameSecondsOf(1, "autumn", 4, 16)

	// TS 以 toEqual({before, onRoad, …}) 结构比较 → 逐个三元组比较
	if _, _, ok := CaravanVisitAt(startAt-1, trip); ok {
		t.Errorf("before start should be null")
	}
	if stage, progress, ok := CaravanVisitAt(startAt+walk/2, trip); stage != "walking" || progress != 0.5 || !ok {
		t.Errorf("onRoad = %q/%v/%v, want walking/0.5/true", stage, progress, ok)
	}
	if stage, progress, ok := CaravanVisitAt(startAt+walk, trip); stage != "resting" || progress != 1 || !ok {
		t.Errorf("arrived = %q/%v/%v, want resting/1/true", stage, progress, ok)
	}
	if stage, progress, ok := CaravanVisitAt(campAt-1, trip); stage != "resting" || progress != 1 || !ok {
		t.Errorf("rested = %q/%v/%v, want resting/1/true", stage, progress, ok)
	}
	if stage, progress, ok := CaravanVisitAt(campAt, trip); stage != "camped" || progress != 1 || !ok {
		t.Errorf("camped = %q/%v/%v, want camped/1/true", stage, progress, ok)
	}
	if stage, progress, ok := CaravanVisitAt(departAt, trip); stage != "returning" || progress != 1 || !ok {
		t.Errorf("packing = %q/%v/%v, want returning/1/true", stage, progress, ok)
	}
	if stage, progress, ok := CaravanVisitAt(departAt+walk/2, trip); stage != "returning" || progress != 0.5 || !ok {
		t.Errorf("goingBack = %q/%v/%v, want returning/0.5/true", stage, progress, ok)
	}
	if _, _, ok := CaravanVisitAt(CaravanEndAt(trip), trip); ok {
		t.Errorf("gone should be null")
	}
	// 次年还是春 D2 10:00 出场
	got, ok := CaravanStartAt(2, GameSecondsOf(1, "spring", 1, 8))
	if !ok || got != GameSecondsOf(2, "spring", 2, 10) {
		t.Errorf("year 2 start = %v/%v, want %v/true", got, ok, GameSecondsOf(2, "spring", 2, 10))
	}
}

// TestCaravanCampsWhenStillWalking 镜像「18:00 还在路上就走到再扎营：路上仍是
// walking，到了直接 camped」。
func TestCaravanCampsWhenStillWalking(t *testing.T) {
	// 30 格的路要走 11 个多小时，18:00 肯定还在路上
	long := make([]TileCoord, 31)
	for index := range long {
		long[index] = TileCoord{Col: index, Row: 0}
	}
	trip := carTripOf()
	trip.Route = long
	trip.Target = long[30]
	campAt := GameSecondsOf(1, "spring", 2, 18)

	stage, progress, ok := CaravanVisitAt(campAt+1, trip)
	if stage != "walking" || !ok {
		t.Errorf("atDusk = %q/%v, want walking/true", stage, ok)
	}
	// TS expect.closeTo((8 * 3600 + 1) / (30 * 1350), 5)
	if !closeTo(progress, float64(8*3600+1)/(30*1350), 5) {
		t.Errorf("atDusk progress = %v, want ~%v", progress, float64(8*3600+1)/(30*1350))
	}

	stage, progress, ok = CaravanVisitAt(trip.StartAt+30*CaravanTileGameSeconds+1, trip)
	if stage != "camped" || progress != 1 || !ok {
		t.Errorf("arrivedAtNight = %q/%v/%v, want camped/1/true", stage, progress, ok)
	}
}

// TestCaravanMakeupRules 镜像「补场：春 / 夏落成的市场次日 10:00 来一场，次日入秋
// 不补，秋 / 冬落成今年不来」。
func TestCaravanMakeupRules(t *testing.T) {
	regular := GameSecondsOf(1, "spring", 2, 10)
	// TS 以 toEqual({beforeAnchor, …}) 结构比较 → 逐项比较
	beforeAnchor, ok := CaravanStartAt(1, GameSecondsOf(1, "spring", 1, 8))
	// 春 / 夏落成但晚于出场：落成次日 10:00（春天最后一天落成的，次日入夏照补）
	springLate, okLate := CaravanStartAt(1, GameSecondsOf(1, "spring", 2, 11))
	springLastDay, okLastDay := CaravanStartAt(1, GameSecondsOf(1, "spring", 5, 8))
	summer, okSummer := CaravanStartAt(1, GameSecondsOf(1, "summer", 3, 15))
	// 夏天最后一天落成的，次日 10:00 已入秋：商队不秋天进场，今年不补
	_, okSummerLast := CaravanStartAt(1, GameSecondsOf(1, "summer", 5, 15))
	// 秋 / 冬落成：今年没有场
	_, okAutumn := CaravanStartAt(1, GameSecondsOf(1, "autumn", 2, 9))
	_, okWinter := CaravanStartAt(1, GameSecondsOf(1, "winter", 4, 20))
	// 市场还没建的年份
	_, okBeforeMarket := CaravanStartAt(1, GameSecondsOf(2, "summer", 1, 8))

	if !ok || beforeAnchor != regular {
		t.Errorf("beforeAnchor = %v/%v, want %v/true", beforeAnchor, ok, regular)
	}
	if !okLate || springLate != GameSecondsOf(1, "spring", 3, 10) {
		t.Errorf("springLate = %v/%v, want %v/true", springLate, okLate, GameSecondsOf(1, "spring", 3, 10))
	}
	if !okLastDay || springLastDay != GameSecondsOf(1, "summer", 1, 10) {
		t.Errorf("springLastDay = %v/%v, want %v/true", springLastDay, okLastDay, GameSecondsOf(1, "summer", 1, 10))
	}
	if !okSummer || summer != GameSecondsOf(1, "summer", 4, 10) {
		t.Errorf("summer = %v/%v, want %v/true", summer, okSummer, GameSecondsOf(1, "summer", 4, 10))
	}
	if okSummerLast || okAutumn || okWinter || okBeforeMarket {
		t.Errorf("summerLastDay/autumn/winter/beforeMarket = %v/%v/%v/%v, want all false",
			okSummerLast, okAutumn, okWinter, okBeforeMarket)
	}

	// 今年不补的只是今年不来，下一年照常
	autumnNext, _ := CaravanStartAt(2, GameSecondsOf(1, "autumn", 2, 9))
	summerLastNext, _ := CaravanStartAt(2, GameSecondsOf(1, "summer", 5, 15))
	if autumnNext != GameSecondsOf(2, "spring", 2, 10) {
		t.Errorf("autumnNext = %v, want %v", autumnNext, GameSecondsOf(2, "spring", 2, 10))
	}
	if summerLastNext != GameSecondsOf(2, "spring", 2, 10) {
		t.Errorf("summerLastNext = %v, want %v", summerLastNext, GameSecondsOf(2, "spring", 2, 10))
	}
}

// TestCaravanRestTilePinnedPerYear 镜像「落脚格：市场六邻里挑走得过、没被占的；
// 同一年定死，年年可以不同」。
func TestCaravanRestTilePinnedPerYear(t *testing.T) {
	tiles := carMarketMap()
	market := dtc(0, 0)
	seen := map[TileCoord]bool{}
	for year := 1; year <= 8; year++ {
		spot, ok := CaravanRestTileOf(market, tiles, 4242, year, nil, nil)
		if !ok {
			t.Fatalf("year %d: rest tile missing", year)
		}
		key := duc(spot)
		seen[key] = true
		// 挑出来的一定是市场六邻
		// TS expect(Math.max(Math.abs(spot.col), Math.abs(spot.row))).toBe(1)
		if math.Max(math.Abs(float64(key.Col)), math.Abs(float64(key.Row))) != 1 {
			t.Errorf("year %d: rest tile %v not a market neighbor", year, key)
		}
		// 同一年再问一遍同一格（TS toEqual 值比较）
		again, ok := CaravanRestTileOf(market, tiles, 4242, year, nil, nil)
		if !ok || again != spot {
			t.Errorf("year %d: rest tile not pinned: %v vs %v", year, duc(again), key)
		}
	}
	// TS expect({firstYearPinned: first, distinct: seen.size > 1}) 里 first 与自身比较（恒真），
	// 只断言 distinct
	if len(seen) <= 1 {
		t.Errorf("rest tile should differ across years, got %v", seen)
	}
}

// TestCaravanRestTileSkipsFieldsAndFallsToRing2 镜像「落脚格：田格不落、六邻全淹
// 退二环」。
func TestCaravanRestTileSkipsFieldsAndFallsToRing2(t *testing.T) {
	tiles := carMarketMap()
	market := dtc(0, 0)
	// (1,0) 是田：永远挑不到它
	for year := 1; year <= 8; year++ {
		spot, ok := CaravanRestTileOf(market, tiles, 4242, year, []TileCoord{dtc(1, 0)}, nil)
		if !ok {
			t.Fatalf("year %d: rest tile missing", year)
		}
		// TS expect(spot).not.toEqual({col: 1, row: 0})
		if spot == dtc(1, 0) {
			t.Errorf("year %d: rest tile landed on the field", year)
		}
	}

	// 六邻全淹：退二环
	flooded := dtSparseMap([]dtMapEntry{
		{Coord: TileCoord{Col: 0, Row: 0}, Info: dtFlat},
		{Coord: TileCoord{Col: 1, Row: 0}, Info: dtLake},
		{Coord: TileCoord{Col: -1, Row: 0}, Info: dtLake},
		{Coord: TileCoord{Col: 0, Row: 1}, Info: dtLake},
		{Coord: TileCoord{Col: 0, Row: -1}, Info: dtLake},
		{Coord: TileCoord{Col: 1, Row: -1}, Info: dtLake},
		{Coord: TileCoord{Col: -1, Row: 1}, Info: dtLake},
		{Coord: TileCoord{Col: 2, Row: 0}, Info: dtFlat},
		{Coord: TileCoord{Col: -2, Row: 0}, Info: dtFlat},
		{Coord: TileCoord{Col: 0, Row: 2}, Info: dtFlat},
		{Coord: TileCoord{Col: 0, Row: -2}, Info: dtFlat},
	})
	spot, ok := CaravanRestTileOf(market, flooded, 4242, 1, nil, nil)
	if !ok {
		t.Fatal("flooded map: rest tile missing")
	}
	key := duc(spot)
	// TS expect(Math.max(Math.abs(spot.col), Math.abs(spot.row))).toBe(2)
	if math.Max(math.Abs(float64(key.Col)), math.Abs(float64(key.Row))) != 2 {
		t.Errorf("flooded map: rest tile %v should be on ring 2", key)
	}
}

// TestCaravanRestTileRing2BlocksSitesAndFlags 镜像「落脚格：二环的工地 / 附属格与
// 旗标也不落」。
func TestCaravanRestTileRing2BlocksSitesAndFlags(t *testing.T) {
	market := dtc(0, 0)
	flooded := dtSparseMap([]dtMapEntry{
		{Coord: TileCoord{Col: 0, Row: 0}, Info: dtFlat},
		{Coord: TileCoord{Col: 1, Row: 0}, Info: dtLake},
		{Coord: TileCoord{Col: -1, Row: 0}, Info: dtLake},
		{Coord: TileCoord{Col: 0, Row: 1}, Info: dtLake},
		{Coord: TileCoord{Col: 0, Row: -1}, Info: dtLake},
		{Coord: TileCoord{Col: 1, Row: -1}, Info: dtLake},
		{Coord: TileCoord{Col: -1, Row: 1}, Info: dtLake},
		{Coord: TileCoord{Col: 2, Row: 0}, Info: dtFlat},
		{Coord: TileCoord{Col: -2, Row: 0}, Info: dtFlat},
	})
	// 二环两个候选是同座工地的两格：都跳过
	site := consSiteAnnex(consSite("warehouse", fp(0), dtc(2, 0)), dtc(-2, 0))
	if _, ok := CaravanRestTileOf(market, flooded, 4242, 1, nil, []BuildSite{site}); ok {
		t.Errorf("rest tile should be null when ring 2 is one site")
	}
	// 二环只有两格，都被旗标 / 田占着：没有落脚格
	taken := []TileCoord{dtc(2, 0), dtc(-2, 0)}
	if _, ok := CaravanRestTileOf(market, flooded, 4242, 1, taken, nil); ok {
		t.Errorf("rest tile should be null when ring 2 is taken")
	}
}

// TestCaravanSpotInterpolation 镜像「位置插值：沿格心连线走，回程反着走」。
func TestCaravanSpotInterpolation(t *testing.T) {
	route := []TileCoord{{Col: 0, Row: 0}, {Col: 1, Row: 0}, {Col: 2, Row: 0}}
	head, _ := CaravanSpotOf(route, 0, false)
	mid, midYaw := CaravanSpotOf(route, 0.5, false)
	tail, _ := CaravanSpotOf(route, 1, false)
	_, backYaw := CaravanSpotOf(route, 1, true)

	// TS 用 expect.objectContaining 局部比较 → 逐字段比较
	// 三格一条直线（row 0）：中点落在 (1,0) 的格心，去程朝 +x、回程朝 -x
	if head.X != 0 || head.Z != 0 {
		t.Errorf("head = %+v, want {x: 0, z: 0}", head)
	}
	if !closeTo(mid.X, math.Sqrt(3), 5) {
		t.Errorf("mid.x = %v, want ~sqrt(3)", mid.X)
	}
	if mid.Z != 0 {
		t.Errorf("mid.z = %v, want 0", mid.Z)
	}
	if !closeTo(midYaw, math.Pi/2, 5) {
		t.Errorf("mid.yaw = %v, want ~pi/2", midYaw)
	}
	if tail.Z != 0 {
		t.Errorf("tail.z = %v, want 0", tail.Z)
	}
	if !closeTo(backYaw, -math.Pi/2, 5) {
		t.Errorf("back.yaw = %v, want ~-pi/2", backYaw)
	}
}
