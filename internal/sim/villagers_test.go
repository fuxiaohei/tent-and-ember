package sim

import (
	"math"
	"slices"
	"testing"
)

// 镜像 TS test/core/villagers.test.ts（rev 5b450ca）。
//
// TS 测试用 mock TileMap（坐标域 |col|,|row| ≤ 20，含负坐标）；Go TileMap 的帧内判定
// 要求 col/row ≥ 0，故全部测试坐标经 mockCoord20 平移 +20 进 41×41 帧（行偏移为偶数，
// 邻接与奇偶关系不变），断言值仍照抄 TS 字面量再套 mockCoord20。

// mockCoord20 把 TS 测试坐标平移 +20 进帧。
func mockCoord20(col, row int) TileCoord { return TileCoord{Col: col + 20, Row: row + 20} }

// mockTilesAt 镜像 TS 测试的 tilesBlockedAt：blocked 换成 tile，其余 all；帧外当作不存在。
func mockTilesAt(blocked []TileCoord, tile, all TileInfo) *TileMap {
	frame := TileFrame{Cols: 41, Rows: 41}
	cells := make([]TileInfo, 41*41)
	for i := range cells {
		cells[i] = all
	}
	for _, coord := range blocked {
		cells[LocalKey(frame, coord.Col, coord.Row)] = tile
	}
	return &TileMap{frame: frame, cells: cells}
}

// mockSiteAt 镜像 TS 测试的 siteAt。
func mockSiteAt(coord TileCoord) BuildSite {
	return BuildSite{Building: "warehouse", Coord: coord, StartedAt: fp(0), Workers: []BuildWorker{}, Paused: false}
}

var (
	villagersFlat   = TileInfo{Inside: true, Terrain: TerrainFlat}
	villagersForest = TileInfo{Inside: true, Terrain: TerrainForest, Element: GroundDenseForest}
	villagersLake   = TileInfo{Inside: true, Terrain: TerrainLake}
)

func TestVillagersAtSameRoster(t *testing.T) {
	// 同一张图同一座住址永远长出同一批人；第二座接在后面 id 顺延、名字与营地那批不重
	camp := mockCoord20(0, 0)
	// TS 缺省 startId=0、count=VILLAGERS_PER_HOME
	first := VillagersAt(camp, 4242, 0, VillagersPerHome)
	again := VillagersAt(camp, 4242, 0, VillagersPerHome)

	if !slices.Equal(first, again) {
		t.Fatalf("同种子两批人不一致:\n%+v\n%+v", first, again)
	}
	if len(first) != VillagersPerHome {
		t.Fatalf("人数 %d，期望 %d", len(first), VillagersPerHome)
	}
	names := map[string]bool{}
	seeds := map[uint32]bool{}
	for _, villager := range first {
		names[villager.Name] = true
		seeds[villager.Seed] = true
	}
	if len(names) != VillagersPerHome {
		t.Fatalf("名字有重复: %v", names)
	}
	if len(seeds) != VillagersPerHome {
		t.Fatalf("外貌种子有重复: %v", seeds)
	}
	for _, villager := range first {
		if !slices.Contains(VillagerNames[:], villager.Name) {
			t.Fatalf("名字 %q 不在名字表", villager.Name)
		}
		if villager.Home != camp {
			t.Fatalf("住址 = %+v，期望 %+v", villager.Home, camp)
		}
		if villager.Workplace != nil {
			t.Fatalf("开局应无工作地: %+v", villager.Workplace)
		}
	}
	// 不一样的种子 / 住址会长出不一样的一批
	if VillagersAt(camp, 4243, 0, VillagersPerHome)[0].Seed == first[0].Seed {
		t.Fatal("换地图种子应换一批人")
	}
	if VillagersAt(mockCoord20(1, 0), 4242, 0, VillagersPerHome)[0].Seed == first[0].Seed {
		t.Fatal("换住址应换一批人")
	}

	// 第二座住址接在后面：id 顺延、名字全局不重、住址各自一格
	home := mockCoord20(4, -2)
	homeCrew := VillagersAt(home, 4242, len(first), VillagersPerHome)
	ids := make([]int, 0, len(homeCrew))
	for _, villager := range homeCrew {
		ids = append(ids, villager.ID)
		if villager.Home != home {
			t.Fatalf("第二座住址 = %+v，期望 %+v", villager.Home, home)
		}
	}
	if !slices.Equal(ids, []int{4, 5, 6, 7}) {
		t.Fatalf("第二座 id = %v", ids)
	}
	allNames := map[string]bool{}
	allSeeds := map[uint32]bool{}
	for _, villager := range append(append([]Villager{}, first...), homeCrew...) {
		allNames[villager.Name] = true
		allSeeds[villager.Seed] = true
	}
	if len(allNames) != 8 {
		t.Fatalf("两座住址名字应全局不重，得到 %d 个", len(allNames))
	}
	if len(allSeeds) != 8 {
		t.Fatalf("两座住址种子应互不相同，得到 %d 个", len(allSeeds))
	}
}

func TestVillagersHomeSpotsAndWalkTargets(t *testing.T) {
	// 每座住址只收自己周围走得过、没盖东西的邻格；闲逛只去相邻空位
	camp := mockCoord20(0, 0)
	tiles := mockTilesAt([]TileCoord{mockCoord20(1, 0), mockCoord20(0, 1)}, villagersForest, villagersFlat)
	spots := HomeSpots(camp, tiles, []BuildSite{mockSiteAt(mockCoord20(0, -1))})
	want := []TileCoord{mockCoord20(-1, 1), mockCoord20(-1, 0), mockCoord20(-1, -1)}
	if !slices.Equal(spots, want) {
		t.Fatalf("homeSpots = %+v，期望 %+v", spots, want)
	}
	if slices.Contains(spots, camp) {
		t.Fatal("住址自己不该进站位")
	}

	// 四周全是水：一个空位也没有，场景不挂人
	shoreline := HomeSpots(camp, mockTilesAt(nil, villagersLake, villagersLake), nil)
	if len(shoreline) != 0 {
		t.Fatalf("全水应无站位，得到 %+v", shoreline)
	}

	// 闲逛只去相邻的空位：隔着一格的两个空位不从中间直穿
	// 营地东西两格彼此不相邻（中间隔着营地），南北两格才是相邻的
	opposite := []TileCoord{mockCoord20(1, 0), mockCoord20(-1, 0)}
	if got := WalkTargets(opposite, mockCoord20(1, 0)); len(got) != 0 {
		t.Fatalf("对面两格不该互达，得到 %+v", got)
	}

	near := []TileCoord{mockCoord20(1, 0), mockCoord20(-1, 0), mockCoord20(0, 1)}
	if got := WalkTargets(near, mockCoord20(1, 0)); !slices.Equal(got, []TileCoord{mockCoord20(0, 1)}) {
		t.Fatalf("walkTargets = %+v，期望 邻格 (0,1)", got)
	}
	if got := WalkTargets(nil, mockCoord20(0, 0)); len(got) != 0 {
		t.Fatalf("空站位应交回空，得到 %+v", got)
	}
}

func TestVillagersSlotOffsetSpread(t *testing.T) {
	// 一格里的四个站位两两分开：同一格挤四个人也不会踩到一起
	seen := map[string]bool{}
	for slot := 0; slot < VillagerSpotSlots; slot++ {
		point, _ := SlotOffset(slot, 8128)
		seen[jsFixed(point.X, 3)+","+jsFixed(point.Z, 3)] = true
		radius := math.Hypot(point.X, point.Z)
		// 站在格子里、又不缩到格心：格半径是 1
		if !(radius > 0.3) {
			t.Fatalf("slot %d 离格心 %v 太近", slot, radius)
		}
		if !(radius < 0.5) {
			t.Fatalf("slot %d 离格心 %v 太远", slot, radius)
		}
	}
	if len(seen) != VillagerSpotSlots {
		t.Fatalf("站位应两两分开，得到 %d 个不同点", len(seen))
	}
}

func TestVillagersOutAtHours(t *testing.T) {
	// 作息窗口：08:00 出来，17:50 还在外面，18:00 整进屋
	// TS 传 7.9 / 17.9（小时小数）；Go 合同签名 hours int，按 7 / 17 走
	if VillagersOutAt(7) {
		t.Fatal("07:00 应在屋里")
	}
	if !VillagersOutAt(8) {
		t.Fatal("08:00 应在外面")
	}
	if !VillagersOutAt(17) {
		t.Fatal("17:50 应在外面")
	}
	if VillagersOutAt(18) {
		t.Fatal("18:00 整应进屋")
	}
	if VillagersOutAt(0) {
		t.Fatal("00:00 应在屋里")
	}
	if VillagersOutAt(23) {
		t.Fatal("23:00 应在屋里")
	}
}

func TestVillagersIdleOrder(t *testing.T) {
	// 闲人按 id 升序补岗：已有工作地的不进候选，缺口小于人数时只取前几个
	camp := mockCoord20(0, 0)
	crew := VillagersAt(camp, 4242, 0, VillagersPerHome)
	busy := append([]Villager{}, crew...)
	workplace := mockCoord20(2, 2)
	busy[0].Workplace = &workplace

	idleIDs := func(count int) []int {
		ids := make([]int, 0, count)
		for _, villager := range IdleVillagers(busy, count, nil) {
			ids = append(ids, villager.ID)
		}
		return ids
	}
	if !slices.Equal(idleIDs(2), []int{1, 2}) {
		t.Fatalf("idleVillagers(busy, 2) = %v", idleIDs(2))
	}
	if !slices.Equal(idleIDs(1), []int{1}) {
		t.Fatalf("idleVillagers(busy, 1) = %v", idleIDs(1))
	}
	if got := IdleVillagers(busy, 99, nil); len(got) != 3 {
		t.Fatalf("闲人应 3 个，得到 %d", len(got))
	}
	if got := IdleVillagers(nil, 2, nil); len(got) != 0 {
		t.Fatalf("空名单应交回空，得到 %+v", got)
	}
	// 按分数升序取前几个（同分按 id）；分数低者先上
	scoreIDs := func(count int) []int {
		ids := make([]int, 0, count)
		for _, villager := range IdleVillagers(busy, count, func(v Villager) float64 {
			return float64(3 - v.ID)
		}) {
			ids = append(ids, villager.ID)
		}
		return ids
	}
	if !slices.Equal(scoreIDs(2), []int{3, 2}) {
		t.Fatalf("idleVillagers 按分数 = %v", scoreIDs(2))
	}
	if got := IdleVillagers(busy, 4, func(Villager) float64 { return 0 }); !slices.Equal([]int{got[0].ID, got[1].ID, got[2].ID}, []int{1, 2, 3}) {
		t.Fatalf("同分按 id = %+v", got)
	}
}

func TestJobPickScore(t *testing.T) {
	score := func(distance, maxDistance float64, matched bool) float64 {
		return math.Round(JobPickScore(distance, maxDistance, matched)*1e6) / 1e6
	}
	cases := []struct {
		distance, max float64
		matched       bool
		want          float64
	}{
		{1, 10, false, 0.46},
		{10, 10, true, 0.6},
		{5, 5, true, 0.6},
		{5, 5, false, 1},
		{0, 0, true, 0},
	}
	for _, c := range cases {
		if got := score(c.distance, c.max, c.matched); got != c.want {
			t.Errorf("jobPickScore(%v,%v,%v) = %v want %v", c.distance, c.max, c.matched, got, c.want)
		}
	}
	if !(JobPickScore(9, 10, false) > JobPickScore(10, 10, true)) {
		t.Error("九成远的不对口该输给对口的")
	}
}

func TestVillagersWorkerSpots(t *testing.T) {
	// 两个工位按工地朝向转、都在本格内且不重叠
	coord := mockCoord20(4, 3)
	center := TileCenter(coord.Col, coord.Row)
	first, firstYaw := WorkerSpot(0, coord, "lumber-camp")
	second, secondYaw := WorkerSpot(1, coord, "lumber-camp")
	if !(math.Hypot(first.X-second.X, first.Z-second.Z) > 0.4) {
		t.Fatal("两个工位应分开")
	}
	for i, spot := range []HexPoint{first, second} {
		yaw := firstYaw
		if i == 1 {
			yaw = secondYaw
		}
		// 站在格子里（格半径 1），但不在格心
		distance := math.Hypot(spot.X-center.X, spot.Z-center.Z)
		if !(distance < 1) {
			t.Fatalf("工位 %d 出格: %v", i, distance)
		}
		if !(distance > 0.3) {
			t.Fatalf("工位 %d 贴格心: %v", i, distance)
		}
		// 朝向格心：朝前的方向是 (sin yaw, cos yaw)
		facing := math.Sin(yaw)*(center.X-spot.X) + math.Cos(yaw)*(center.Z-spot.Z)
		if !closeTo(facing, distance, 2) {
			t.Fatalf("工位 %d 朝向 = %v，离格心 %v", i, facing, distance)
		}
	}
}

func TestVillagersHomeRingWalk(t *testing.T) {
	// 绕住址外圈走：只走住址邻格，几步都相邻，不经过住址那一格
	camp := mockCoord20(0, 0)
	from := mockCoord20(-1, 0)
	to := mockCoord20(1, 0)
	flat := mockTilesAt(nil, villagersForest, villagersFlat)
	path := HomeRingWalk(camp, from, to, flat)
	if len(path) == 0 {
		t.Fatal("应走出一条环路")
	}
	if path[0] != from {
		t.Fatalf("起点 = %+v", path[0])
	}
	if path[len(path)-1] != to {
		t.Fatalf("终点 = %+v", path[len(path)-1])
	}
	if slices.Contains(path, camp) {
		t.Fatal("不该经过住址那一格")
	}
	for index := 1; index < len(path); index++ {
		around := Neighbors(path[index-1].Col, path[index-1].Row)
		if !slices.Contains(around[:], path[index]) {
			t.Fatalf("第 %d 步不相邻: %+v → %+v", index, path[index-1], path[index])
		}
	}

	// 同格交回一格；两端有一个不在营地邻位上就交回空
	if got := HomeRingWalk(camp, from, from, flat); !slices.Equal(got, []TileCoord{from}) {
		t.Fatalf("同格应交回一格，得到 %+v", got)
	}
	if got := HomeRingWalk(camp, mockCoord20(3, 3), to, flat); len(got) != 0 {
		t.Fatalf("不在邻位应交回空，得到 %+v", got)
	}

	// 近的那一边被水挡住就绕远的一边；两边都挡住才交回空
	next := path[1]
	oneSide := HomeRingWalk(camp, from, to, mockTilesAt([]TileCoord{next}, villagersLake, villagersFlat))
	if oneSide[len(oneSide)-1] != to {
		t.Fatalf("绕远应到终点，得到 %+v", oneSide)
	}
	if slices.Contains(oneSide, next) {
		t.Fatalf("绕远不该走被挡的格，得到 %+v", oneSide)
	}
	ringBlocked := []TileCoord{}
	for _, coord := range Neighbors(camp.Col, camp.Row) {
		if coord != from && coord != to {
			ringBlocked = append(ringBlocked, coord)
		}
	}
	if got := HomeRingWalk(camp, from, to, mockTilesAt(ringBlocked, villagersLake, villagersFlat)); len(got) != 0 {
		t.Fatalf("两边都挡应交回空，得到 %+v", got)
	}
}

func TestVillagersHomeDoor(t *testing.T) {
	// 营地与居住营地的门口都离格心 0.7，在帐篷的反侧 —— 出门不会从帐篷里穿出来
	camp := mockCoord20(3, 2)
	center := TileCenter(camp.Col, camp.Row)
	door := HomeDoor(camp, "base-camp", nil)
	dx := door.X - center.X
	dz := door.Z - center.Z
	if !closeTo(math.Hypot(dx, dz), 0.7, 2) {
		t.Fatalf("营地门口距离 = %v", math.Hypot(dx, dz))
	}
	residence := HomeDoor(camp, "residence", nil)
	if !closeTo(math.Hypot(residence.X-center.X, residence.Z-center.Z), 0.7, 2) {
		t.Fatal("居住营地门口距离应 0.7")
	}

	// 帐篷在模型空间里偏后（-z）；门必须落在它的反侧
	yaw := FacingYaw(FacingAt(camp, "base-camp"))
	tent := HexPoint{X: -0.04, Z: -0.26}
	tentX := tent.X*math.Cos(yaw) + tent.Z*math.Sin(yaw)
	tentZ := -tent.X*math.Sin(yaw) + tent.Z*math.Cos(yaw)
	if !(dx*tentX+dz*tentZ < 0) {
		t.Fatal("门应在帐篷反侧")
	}

	// 大营是双格建筑：模型按主 → 附方位摆，门跟着转，永远在隔壁格的侧面
	annex := mockCoord20(4, 2)
	annexDoor := HomeDoor(camp, "grand-camp", cp(annex))
	annexCenter := TileCenter(annex.Col, annex.Row)
	dot := (annexDoor.X-center.X)*(annexCenter.X-center.X) + (annexDoor.Z-center.Z)*(annexCenter.Z-center.Z)
	if !closeTo(dot, 0, 2) {
		t.Fatalf("门口应落在隔壁格侧面，点积 = %v", dot)
	}
	if !closeTo(math.Hypot(annexDoor.X-center.X, annexDoor.Z-center.Z), 0.7, 2) {
		t.Fatal("大营门口距离应 0.7")
	}
}

func TestVillagersHarvestVillagerAndSpot(t *testing.T) {
	// 伐木工只留一个在岗；站位在来路一侧、面朝格心
	camp := mockCoord20(0, 0)
	crew := VillagersAt(camp, 4242, 0, VillagersPerHome)
	harvestCamp := mockCoord20(2, 1)
	other := mockCoord20(5, 5)
	assigned := append([]Villager{}, crew...)
	assigned[0].Workplace = &harvestCamp
	assigned[1].Workplace = &harvestCamp
	assigned[2].Workplace = &other

	if picked, ok := HarvestVillager(assigned, harvestCamp); !ok || picked.ID != 0 {
		t.Fatalf("派工 = %+v,%v，期望 id 0", picked, ok)
	}
	if picked, ok := HarvestVillager(assigned, other); !ok || picked.ID != 2 {
		t.Fatalf("派工 = %+v,%v，期望 id 2", picked, ok)
	}
	if _, ok := HarvestVillager(assigned, mockCoord20(9, 9)); ok {
		t.Fatal("没人在这座场应交回 null")
	}
	if _, ok := HarvestVillager(nil, harvestCamp); ok {
		t.Fatal("空名单应交回 null")
	}

	// 砍树站位在来路那一侧、离格心一臂、面朝格心
	coord := mockCoord20(3, 2)
	center := TileCenter(coord.Col, coord.Row)
	from := HexPoint{X: center.X + 0.9, Z: center.Z - 0.4}
	// TS 省略 trees / viewYaw（缺省 []、0）；Go 显式传 nil、0
	spot, spotYaw := HarvestSpot(coord, from, nil, 0)

	if !closeTo(math.Hypot(spot.X-center.X, spot.Z-center.Z), HarvestStandRadius, 2) {
		t.Fatalf("站位离格心 = %v", math.Hypot(spot.X-center.X, spot.Z-center.Z))
	}
	// 站在来路那一侧：与 from 相对格心的方向同向
	inward := (spot.X-center.X)*(from.X-center.X) + (spot.Z-center.Z)*(from.Z-center.Z)
	if !(inward > 0) {
		t.Fatal("站位应在来路一侧")
	}
	// 朝向格心：朝前的方向是 (sin yaw, cos yaw)
	facing := math.Sin(spotYaw)*(center.X-spot.X) + math.Cos(spotYaw)*(center.Z-spot.Z)
	if !closeTo(facing, HarvestStandRadius, 2) {
		t.Fatalf("朝向 = %v，期望 %v", facing, HarvestStandRadius)
	}

	// 正好站在格心（走位不会发生）：仍交出格内一点和确定朝向
	fallback, fallbackYaw := HarvestSpot(coord, center, nil, 0)
	if !closeTo(math.Hypot(fallback.X-center.X, fallback.Z-center.Z), HarvestStandRadius, 2) {
		t.Fatal("兜底站位应在格边")
	}
	if math.IsNaN(fallbackYaw) || math.IsInf(fallbackYaw, 0) {
		t.Fatalf("兜底朝向应有限: %v", fallbackYaw)
	}

	// 砍树的人对着树：站在树朝镜头那一侧、离树干一臂，朝向树干
	treeCoord := mockCoord20(3, 2)
	treeCenter := TileCenter(treeCoord.Col, treeCoord.Row)
	nearTree := TreeSpot{X: treeCenter.X + 0.42, Z: treeCenter.Z - 0.3}
	farTree := TreeSpot{X: treeCenter.X - 0.7, Z: treeCenter.Z + 0.2}
	fromFar := HexPoint{X: treeCenter.X + 6, Z: treeCenter.Z + 6}
	// 镜头在 (sin, cos) 方向：人站到树与镜头之间，树就不会挡住人
	viewYaw := math.Pi / 4
	treeSpot, treeYaw := HarvestSpot(treeCoord, fromFar, []TreeSpot{farTree, nearTree}, viewYaw)

	// 挑最靠镜头的那棵：站位就在它旁边一臂远
	treeGap := math.Hypot(treeSpot.X-nearTree.X, treeSpot.Z-nearTree.Z)
	if !closeTo(treeGap, HarvestStandGap, 2) {
		t.Fatalf("离树干 = %v，期望 %v", treeGap, HarvestStandGap)
	}
	// 站在树朝镜头那一侧（再偏一点，不正对镜头）
	camera := HexPoint{X: math.Sin(viewYaw), Z: math.Cos(viewYaw)}
	towardCamera := (treeSpot.X-nearTree.X)*camera.X + (treeSpot.Z-nearTree.Z)*camera.Z
	if !(towardCamera > HarvestStandGap*0.5) {
		t.Fatalf("towardCamera = %v，应偏镜头侧", towardCamera)
	}
	if !(towardCamera < HarvestStandGap) {
		t.Fatalf("towardCamera = %v，应不正对镜头", towardCamera)
	}
	// 朝向树干：朝前的方向是 (sin yaw, cos yaw)
	treeFacing := math.Sin(treeYaw)*(nearTree.X-treeSpot.X) + math.Cos(treeYaw)*(nearTree.Z-treeSpot.Z)
	if !closeTo(treeFacing, treeGap, 2) {
		t.Fatalf("朝向树干 = %v，期望 %v", treeFacing, treeGap)
	}
	// 树贴在格边时不追到隔壁格去：站位仍在格内
	rim := TreeSpot{X: treeCenter.X + 0.8, Z: treeCenter.Z}
	clamped, _ := HarvestSpot(treeCoord, fromFar, []TreeSpot{rim}, viewYaw)
	if !(math.Hypot(clamped.X-treeCenter.X, clamped.Z-treeCenter.Z) <= 0.72+1e-9) {
		t.Fatal("站位应收到格内")
	}
}
