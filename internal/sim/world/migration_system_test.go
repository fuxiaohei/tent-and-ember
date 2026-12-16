package world

// migration_system_test.go（TS test/world/migration.test.ts 的系统行为 1:1 翻译，
// save 打补丁的机械换成迷你运行时直喂资源——语义照抄、读档类两例归 ⑩）。
//
// 迷你运行时：只挂被测系统的调度，资源手配（生产调度已进 GameSchedule，本文件隔离测试），
// 这里就是它们的行为护栏。

import (
	"testing"

	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// migHarness 手配一套离乡/迁入资源：测试直接改各指针指向的状态再跑系统。
type migHarness struct {
	rt        *ecs.Runtime
	villagers *[]sim.Villager
	sites     *[]sim.BuildSite
	chronicle *ChronicleState
	time      *sim.WorldTime
	arrivals  **ArrivalsState // 资源槽是指针值，读写都走它
	input     *HostInputState
	tiles     *sim.TileMap
}

func newMigHarness(t *testing.T, villagers []sim.Villager, sites []sim.BuildSite, now float64, withPost bool) *migHarness {
	t.Helper()
	return newMigHarnessWithResources(t, villagers, sites, now, withPost, nil, nil)
}

func newMigHarnessWithResources(t *testing.T, villagers []sim.Villager, sites []sim.BuildSite, now float64, withPost bool, roadsIn []sim.RoadLink, tech *sim.TechState) *migHarness {
	t.Helper()
	frame := sim.TileFrame{Cols: 16, Rows: 16}
	tiles := &sim.TileMap{}
	// 16×16 全平地小图（迁入要走路线）
	shape := sim.ShapeMap(frame, 7)
	terrain := sim.BuildTerrain(frame, shape.Inside, 7, sim.TerrainProfiles[sim.DefaultTerrain])
	covers := sim.BuildCovers(terrain, 7)
	tiles = sim.BuildTileMap(frame, terrain, covers)

	h := &migHarness{
		villagers: &villagers,
		sites:     &sites,
		chronicle: &ChronicleState{Milestones: []MilestoneEntry{}, Events: []ChronicleEvent{}},
		time:      &sim.WorldTime{Seconds: now, LastAt: now},
		input:     &HostInputState{},
		tiles:     tiles,
	}
	post := (*sim.CaravanPostSpot)(nil)
	if withPost {
		post = &sim.CaravanPostSpot{Coord: sim.TileCoord{Col: 1, Row: 1}}
	}
	roads := []sim.RoadLink{}
	if roadsIn != nil {
		roads = append(roads, roadsIn...)
	}
	h.rt = mustRuntime(t, []ecs.Entry{
		ecs.EntryOf(Villagers, h.villagers),
		ecs.EntryOf(Sites, h.sites),
		ecs.EntryOf(Chronicle, h.chronicle),
		ecs.EntryOf(Time, h.time),
		ecs.EntryOf(Arrivals, (*ArrivalsState)(nil)),
		ecs.EntryOf(Grid, &shape),
		ecs.EntryOf(Tiles, tiles),
		ecs.EntryOf(Roads, &roads),
		ecs.EntryOf(CaravanPost, post),
		ecs.EntryOf(Tech, tech),
	}, []ecs.Entry{ecs.EntryOf(HostInput, h.input)})
	return h
}

func mustRuntime(t *testing.T, resources, services []ecs.Entry) *ecs.Runtime {
	t.Helper()
	rt, err := ecs.NewRuntime(ecs.RuntimeOptions{Resources: resources, Services: services})
	if err != nil {
		t.Fatalf("NewRuntime：%v", err)
	}
	return rt
}

// setAt 推到某个游戏时刻（直接改秒数：被测系统只读它）。
func (h *migHarness) setPost(coord sim.TileCoord) {
	cell, ok := ecs.ResValue[*sim.CaravanPostSpot](h.rt, CaravanPost)
	if !ok || cell == nil {
		panic("post missing")
	}
	*cell = sim.CaravanPostSpot{Coord: coord}
}

func (h *migHarness) setAt(now float64) {
	h.time.LastAt = h.time.Seconds
	h.time.Seconds = now
}

// villagersNow / sitesNow / chronicleNow 读槽里现值（写资源换新指针，旧句柄会读到旧快照）。
func (h *migHarness) villagersNow() []sim.Villager {
	value, _ := ecs.ResValue[*[]sim.Villager](h.rt, Villagers)
	return *value
}

func (h *migHarness) sitesNow() []sim.BuildSite {
	value, _ := ecs.ResValue[*[]sim.BuildSite](h.rt, Sites)
	return *value
}

func (h *migHarness) chronicleNow() *ChronicleState {
	value, _ := ecs.ResValue[*ChronicleState](h.rt, Chronicle)
	return value
}

// arrivalsNow 读门外客人资源。
func (h *migHarness) arrivalsNow() *ArrivalsState {
	value, ok := ecs.ResValue[*ArrivalsState](h.rt, Arrivals)
	if !ok {
		t := true
		_ = t
		return nil
	}
	return value
}

// migResidenceSites 营地 + 居住营地两座建完（离乡/迁入测试的地基）。
func migResidenceSites(residence sim.TileCoord) []sim.BuildSite {
	at := float64(1)
	return []sim.BuildSite{
		{Building: "base-camp", Coord: sim.TileCoord{Col: 8, Row: 8}, StartedAt: &at},
		{Building: "residence", Coord: residence, StartedAt: &at},
	}
}

// migFullCamp 营地住满 4 人：空位只看住处（base-camp 也是住处，容量 4）。
func migFullCamp() []sim.Villager {
	at := float64(1)
	_ = at
	people := []sim.Villager{}
	for i := 0; i < 4; i++ {
		people = append(people, sim.Villager{ID: 100 + i, Name: "C", Home: sim.TileCoord{Col: 8, Row: 8}, Mood: 60})
	}
	return people
}

func hasID(villagers []sim.Villager, id int) bool {
	for _, v := range villagers {
		if v.ID == id {
			return true
		}
	}
	return false
}

// TestDepartGate 挂满 48 游戏小时的人在之后第一个 08:00 走；差一小时顺延到明天。
func TestDepartGate(t *testing.T) {
	residence := sim.TileCoord{Col: 3, Row: 3}
	since := sim.GameSecondsOf(1, "spring", 1, 8)
	leaver := sim.Villager{ID: 1, Name: "Lea", Home: residence, Mood: 0, LeavingSince: &since}
	other := sim.Villager{ID: 2, Name: "Oth", Home: residence, Mood: 0}
	later := sim.GameSecondsOf(1, "spring", 5, 9)
	other.LeavingSince = &later

	h := newMigHarness(t, []sim.Villager{leaver, other}, migResidenceSites(residence),
		sim.GameSecondsOf(1, "spring", 3, 8)-60, false)
	h.rt.Tick(ecs.NewSchedule(DepartVillagers))
	if !hasID(h.villagersNow(), 1) {
		t.Fatal("拍点前不该走")
	}
	h.setAt(sim.GameSecondsOf(1, "spring", 3, 8))
	h.rt.Tick(ecs.NewSchedule(DepartVillagers))
	if hasID(h.villagersNow(), 1) {
		t.Error("拍点该走人")
	}
	if h.chronicleNow().Departures != 1 || len(h.chronicleNow().Events) != 1 ||
		h.chronicleNow().Events[0].Name != "Lea" || h.chronicleNow().Events[0].At != sim.GameSecondsOf(1, "spring", 3, 8) {
		t.Errorf("镇志没记对：%+v", h.chronicleNow())
	}

	// 差一小时：拍点顺延到明天
	since2 := sim.GameSecondsOf(1, "spring", 1, 9)
	leaver2 := sim.Villager{ID: 1, Name: "Lea", Home: residence, Mood: 0, LeavingSince: &since2}
	h2 := newMigHarness(t, []sim.Villager{leaver2}, migResidenceSites(residence),
		sim.GameSecondsOf(1, "spring", 3, 8), false)
	h2.rt.Tick(ecs.NewSchedule(DepartVillagers))
	if !hasID(h2.villagersNow(), 1) {
		t.Error("差一小时不该当天走")
	}
	h2.setAt(sim.GameSecondsOf(1, "spring", 4, 8))
	h2.rt.Tick(ecs.NewSchedule(DepartVillagers))
	if hasID(h2.villagersNow(), 1) {
		t.Error("明天该走")
	}
}

// TestDepartOnePerDay 一天只走一个且营地人豁免：挂最久的先走，其余顺延，营地人不挡队列。
func TestDepartOnePerDay(t *testing.T) {
	residence := sim.TileCoord{Col: 3, Row: 3}
	first := sim.GameSecondsOf(1, "spring", 1, 7)
	second := sim.GameSecondsOf(1, "spring", 1, 8)
	a := sim.Villager{ID: 1, Name: "A", Home: residence, Mood: 0, LeavingSince: &first}
	b := sim.Villager{ID: 2, Name: "B", Home: residence, Mood: 0, LeavingSince: &second}

	h := newMigHarness(t, []sim.Villager{a, b}, migResidenceSites(residence),
		sim.GameSecondsOf(1, "spring", 3, 8), false)
	h.rt.Tick(ecs.NewSchedule(DepartVillagers))
	if hasID(h.villagersNow(), 1) || !hasID(h.villagersNow(), 2) {
		t.Fatalf("该只走挂最久的 A：%+v", h.villagersNow())
	}
	h.setAt(sim.GameSecondsOf(1, "spring", 3, 8) + 600)
	h.rt.Tick(ecs.NewSchedule(DepartVillagers))
	if !hasID(h.villagersNow(), 2) {
		t.Fatal("一天只走一个")
	}
	// 被顺延的人计时起点 +1 天
	if (h.villagersNow())[0].LeavingSince == nil || *(h.villagersNow())[0].LeavingSince != second+float64(sim.DayGameSeconds) {
		t.Errorf("顺延该 +1 天：%v", *(h.villagersNow())[0].LeavingSince)
	}
	h.setAt(sim.GameSecondsOf(1, "spring", 4, 8))
	h.rt.Tick(ecs.NewSchedule(DepartVillagers))
	if hasID(h.villagersNow(), 2) {
		t.Error("明天该轮到 B")
	}
	if names := []string{h.chronicleNow().Events[0].Name, h.chronicleNow().Events[1].Name}; names[0] != "A" || names[1] != "B" {
		t.Errorf("大事记顺序 %v ≠ [A B]", names)
	}

	// 营地人豁免：不走也不挡队列，计时不动
	camp := sim.TileCoord{Col: 8, Row: 8}
	campSince := sim.GameSecondsOf(1, "spring", 1, 6)
	homebody := sim.Villager{ID: 3, Name: "H", Home: camp, Mood: 0, LeavingSince: &campSince}
	resSince := sim.GameSecondsOf(1, "spring", 1, 7)
	leaver := sim.Villager{ID: 4, Name: "L", Home: residence, Mood: 0, LeavingSince: &resSince}
	h3 := newMigHarness(t, []sim.Villager{homebody, leaver}, migResidenceSites(residence),
		sim.GameSecondsOf(1, "spring", 3, 8), false)
	h3.rt.Tick(ecs.NewSchedule(DepartVillagers))
	if !hasID(h3.villagersNow(), 3) || hasID(h3.villagersNow(), 4) {
		t.Fatalf("营地人该豁免、住营地的该走：%+v", h3.villagersNow())
	}
	for _, v := range *h3.villagers {
		if v.ID == 3 && *v.LeavingSince != campSince {
			t.Error("营地人计时不该被动")
		}
	}
}

// TestDepartSiteCrew 走的人从岗位名单上摘掉（补岗归 Game/AssignJobs 下拍）。
func TestDepartSiteCrew(t *testing.T) {
	residence := sim.TileCoord{Col: 3, Row: 3}
	since := sim.GameSecondsOf(1, "spring", 1, 8)
	leaver := sim.Villager{ID: 1, Name: "L", Home: residence, Mood: 0, LeavingSince: &since}
	crew := sim.Villager{ID: 2, Name: "C", Home: residence, Mood: 60}
	at := float64(1)
	sites := append(migResidenceSites(residence), sim.BuildSite{
		Building: "lumber-camp", Coord: sim.TileCoord{Col: 6, Row: 6}, StartedAt: &at,
		Workers: []sim.BuildWorker{{ID: 1, ArriveAt: 0}, {ID: 2, ArriveAt: 0}},
	})
	h := newMigHarness(t, []sim.Villager{leaver, crew}, sites,
		sim.GameSecondsOf(1, "spring", 3, 8), false)
	h.rt.Tick(ecs.NewSchedule(DepartVillagers))
	site := h.sitesNow()[2]
	if len(site.Workers) != 1 || site.Workers[0].ID != 2 {
		t.Errorf("空岗该摘掉：%+v", site.Workers)
	}
}

// TestArriveWave 春 D2 08:00 从入口点出发、到场等人答复；没旗标这波不来。
func TestArriveWave(t *testing.T) {
	residence := sim.TileCoord{Col: 3, Row: 3}
	h := newMigHarness(t, nil, migResidenceSites(residence),
		sim.GameSecondsOf(1, "spring", 2, 8)-60, true)
	h.setAt(sim.GameSecondsOf(1, "spring", 2, 8) - 60)
	h.rt.Tick(ecs.NewSchedule(ArriveVillagers))
	if h.arrivalsNow() != nil {
		t.Fatal("波次前不该出人")
	}
	h.setAt(sim.GameSecondsOf(1, "spring", 2, 8) + 60)
	h.rt.Tick(ecs.NewSchedule(ArriveVillagers))
	arrivals := h.arrivalsNow()
	if arrivals == nil {
		t.Fatal("波次该出人")
	}
	if arrivals.DepartAt != sim.GameSecondsOf(1, "spring", 2, 8) {
		t.Errorf("出发时刻 %v ≠ 春 D2 08:00", arrivals.DepartAt)
	}
	if arrivals.ArriveAt <= arrivals.DepartAt {
		t.Error("到场该晚于出发")
	}
	// 没立市场 = 没入口点：同一时刻不出人
	noPost := newMigHarness(t, nil, migResidenceSites(residence),
		sim.GameSecondsOf(1, "spring", 2, 8)+60, false)
	noPost.rt.Tick(ecs.NewSchedule(ArriveVillagers))
	if noPost.arrivalsNow() != nil {
		t.Error("没旗标不该来人")
	}
}

// TestArriveCount 人数按缺人摇、恒不超空位：空 1 位来 1 个、空 2 位来 1~2 个、没空位不来。
func TestArriveCount(t *testing.T) {
	residence := sim.TileCoord{Col: 3, Row: 3}
	at := float64(1)
	sites := migResidenceSites(residence)
	sites[1].StartedAt = &at
	// 容量 4：塞 3 个 = 空 1；塞 2 个 = 空 2；塞满 = 空 0
	waveCount := func(residents int) int {
		villagers := migFullCamp() // 营地住满：空位只看住处
		for i := 0; i < residents; i++ {
			villagers = append(villagers, sim.Villager{ID: i + 1, Home: residence, Mood: 60})
		}
		h := newMigHarness(t, villagers, sites, sim.GameSecondsOf(1, "spring", 2, 8)-60, true)
		h.setAt(sim.GameSecondsOf(1, "spring", 2, 8) + 60) // 跨过波次才出人
		h.rt.Tick(ecs.NewSchedule(ArriveVillagers))
		if arrivals := h.arrivalsNow(); arrivals != nil {
			return len(arrivals.People)
		}
		return 0
	}
	if one := waveCount(3); one != 1 {
		t.Errorf("空 1 位来 %d ≠ 1", one)
	}
	if two := waveCount(2); two < 1 || two > 2 {
		t.Errorf("空 2 位来 %d ∉ [1,2]", two)
	}
	if none := waveCount(4); none != 0 {
		t.Errorf("没空位来 %d ≠ 0", none)
	}
}

// TestSettleGuestsAccept 门下客人：收下填入住处并记 arrival，id 从现存最大 +1 起。
func TestSettleGuestsAccept(t *testing.T) {
	residence := sim.TileCoord{Col: 3, Row: 3}
	villagers := append(migFullCamp(), sim.Villager{ID: 5, Name: "Old", Home: residence, Mood: 60})
	h := newMigHarness(t, villagers, migResidenceSites(residence),
		sim.GameSecondsOf(1, "spring", 2, 8)-60, true)
	h.setAt(sim.GameSecondsOf(1, "spring", 2, 8) + 60) // 跨过波次
	h.rt.Tick(ecs.NewSchedule(ArriveVillagers))
	arrivals := h.arrivalsNow()
	if arrivals == nil {
		t.Fatal("先来一波人")
	}
	// 到场 + 答复
	h.setAt(arrivals.ArriveAt + 60)
	accept := "accept"
	h.input.Guests = &accept
	h.rt.Tick(ecs.NewSchedule(SettleGuests))
	if h.arrivalsNow() != nil {
		t.Error("答复后门口该清")
	}
	if len(h.villagersNow()) != 5+len(arrivals.People) {
		t.Errorf("人数 %d ≠ %d", len(h.villagersNow()), 5+len(arrivals.People))
	}
	maxOld := 103 // 营民 100~103，新人从 max+1=104 起
	for _, v := range h.villagersNow()[5:] {
		if v.ID <= maxOld {
			t.Errorf("新人 id %d 该大于 %d", v.ID, maxOld)
		}
		if v.Home != residence {
			t.Errorf("新人该住进空位：%+v", v.Home)
		}
		if v.Mood != sim.MoodBase {
			t.Errorf("新人心情 %v ≠ %v", v.Mood, sim.MoodBase)
		}
	}
	if len(h.chronicleNow().Events) != len(arrivals.People) {
		t.Errorf("镇志 %d 条 ≠ %d", len(h.chronicleNow().Events), len(arrivals.People))
	}
	for _, event := range h.chronicleNow().Events {
		if event.Type != "arrival" {
			t.Errorf("大事记类型 %s ≠ arrival", event.Type)
		}
	}
}

// TestSettleGuestsRejectAndTimeout 请回 / 超时都不记镇志、不进人。
func TestSettleGuestsRejectAndTimeout(t *testing.T) {
	residence := sim.TileCoord{Col: 3, Row: 3}
	h := newMigHarness(t, append(migFullCamp(), sim.Villager{ID: 5, Home: residence, Mood: 60}),
		migResidenceSites(residence), sim.GameSecondsOf(1, "spring", 2, 8)-60, true)
	h.setAt(sim.GameSecondsOf(1, "spring", 2, 8) + 60) // 跨过波次
	h.rt.Tick(ecs.NewSchedule(ArriveVillagers))
	arrivals := h.arrivalsNow()
	h.setAt(arrivals.ArriveAt + 60)
	reject := "reject"
	h.input.Guests = &reject
	h.rt.Tick(ecs.NewSchedule(SettleGuests))
	if h.arrivalsNow() != nil || len(h.villagersNow()) != 5 || len(h.chronicleNow().Events) != 0 {
		t.Errorf("请回该干干净净：arrivals=%v 人数=%d 镇志=%d",
			h.arrivalsNow() != nil, len(h.villagersNow()), len(h.chronicleNow().Events))
	}

	// 超时自动请回
	h2 := newMigHarness(t, append(migFullCamp(), sim.Villager{ID: 5, Home: residence, Mood: 60}),
		migResidenceSites(residence), sim.GameSecondsOf(1, "spring", 2, 8)-60, true)
	h2.setAt(sim.GameSecondsOf(1, "spring", 2, 8) + 60) // 跨过波次
	h2.rt.Tick(ecs.NewSchedule(ArriveVillagers))
	arrivals2 := h2.arrivalsNow()
	h2.setAt(arrivals2.ArriveAt + float64(sim.GuestWaitGameSeconds) - 60)
	h2.rt.Tick(ecs.NewSchedule(SettleGuests))
	if h2.arrivalsNow() == nil {
		t.Fatal("没到超时不该散")
	}
	h2.setAt(arrivals2.ArriveAt + float64(sim.GuestWaitGameSeconds) + 60)
	h2.rt.Tick(ecs.NewSchedule(SettleGuests))
	if h2.arrivalsNow() != nil {
		t.Error("超时该自动请回")
	}
}

// TestGuestDecisionTiming 路上点的答复当没点；压着截止那拍点的答复算数（不被超时吞）。
func TestGuestDecisionTiming(t *testing.T) {
	residence := sim.TileCoord{Col: 3, Row: 3}
	h := newMigHarness(t, append(migFullCamp(), sim.Villager{ID: 5, Home: residence, Mood: 60}),
		migResidenceSites(residence), sim.GameSecondsOf(1, "spring", 2, 8)-60, true)
	h.setAt(sim.GameSecondsOf(1, "spring", 2, 8) + 60) // 跨过波次
	h.rt.Tick(ecs.NewSchedule(ArriveVillagers))
	// 走到一半点收下：当没点
	mid := "accept"
	h.input.Guests = &mid
	h.rt.Tick(ecs.NewSchedule(SettleGuests))
	if h.arrivalsNow() == nil {
		t.Error("路上的答复不该生效")
	}
	// 压着截止那一拍点：答复算数（先于超时判定）
	h2 := newMigHarness(t, append(migFullCamp(), sim.Villager{ID: 5, Home: residence, Mood: 60}),
		migResidenceSites(residence), sim.GameSecondsOf(1, "spring", 2, 8)-60, true)
	h2.setAt(sim.GameSecondsOf(1, "spring", 2, 8) + 60) // 跨过波次
	h2.rt.Tick(ecs.NewSchedule(ArriveVillagers))
	arrivals2 := h2.arrivalsNow()
	h2.setAt(arrivals2.ArriveAt + float64(sim.GuestWaitGameSeconds) + 30)
	accept := "accept"
	h2.input.Guests = &accept
	h2.rt.Tick(ecs.NewSchedule(SettleGuests))
	if h2.arrivalsNow() != nil {
		t.Error("截止拍的答复该算数")
	}
	if len(h2.villagersNow()) != 5+len(arrivals2.People) {
		t.Error("截止拍收下的人该进镇")
	}
}

// TestV048MigrationStoneRoad 迁入路线按石板路提速：路面逐边缩耗，末尾一格保持原速。
func TestV048MigrationStoneRoad(t *testing.T) {
	residence := sim.TileCoord{Col: 3, Row: 3}
	probe := newMigHarness(t, nil, migResidenceSites(residence),
		sim.GameSecondsOf(1, "spring", 2, 8)-60, true)
	var camp, post sim.TileCoord
	found := false
	for row := 0; row < 16 && !found; row++ {
		for col := 0; col < 16 && !found; col++ {
			cell := sim.TileCoord{Col: col, Row: row}
			tile, ok := probe.tiles.Get(cell)
			if !ok || !sim.IsWalkable(tile) {
				continue
			}
			for _, next := range sim.Neighbors(cell.Col, cell.Row) {
				nextTile, ok := probe.tiles.Get(next)
				if ok && sim.IsWalkable(nextTile) {
					camp, post, found = cell, next, true
					break
				}
			}
		}
	}
	if !found {
		t.Fatal("图上没有相邻可走格")
	}
	at := float64(1)
	sites := []sim.BuildSite{
		{Building: "base-camp", Coord: camp, StartedAt: &at, Workers: []sim.BuildWorker{}},
		{Building: "residence", Coord: residence, StartedAt: &at, Workers: []sim.BuildWorker{}},
	}
	roads := []sim.RoadLink{{From: post, To: camp}}
	route := sim.RouteBetween(post, camp, roads, probe.tiles, false)
	if len(route) != 2 {
		t.Fatalf("route = %v", route)
	}
	makeAt := func(stone bool) float64 {
		var tech *sim.TechState
		if stone {
			tech = &sim.TechState{Owned: []string{"stone-roads"}}
		}
		h := newMigHarnessWithResources(t, nil, sites,
			sim.GameSecondsOf(1, "spring", 2, 8)-60, true, roads, tech)
		h.setPost(post)
		h.setAt(sim.GameSecondsOf(1, "spring", 2, 8) + 60)
		h.rt.Tick(ecs.NewSchedule(ArriveVillagers))
		arrivals := h.arrivalsNow()
		if arrivals == nil {
			t.Fatal("应出人")
		}
		return arrivals.ArriveAt - arrivals.DepartAt
	}
	dirt := makeAt(false)
	stone := makeAt(true)
	perEdge := float64(sim.VillagerTileGameSeconds) / float64(sim.VillagerWorkWalkMultiplier)
	wantDirt := sim.RouteTravelSeconds(route, post, camp, roads, perEdge, false) + perEdge
	wantStone := sim.RouteTravelSeconds(route, post, camp, roads, perEdge, true) + perEdge
	if dirt != wantDirt || stone != wantStone || !(stone < dirt) {
		t.Fatalf("migration walk dirt=%v want %v stone=%v want %v", dirt, wantDirt, stone, wantStone)
	}
}
