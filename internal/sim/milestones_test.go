package sim

// milestones_test.go（TS test/core/milestones.test.ts 1:1 翻译）：
// 建筑/数量判定、进度、winter-stock/winter-clean 日历窗口、选条。

import "testing"

var (
	msDay        = float64(DayGameSeconds)
	msStart      = 8 * 3600.0 // 开局是春 D1 08:00
	msWinter1    = 3 * float64(DaysPerSeason) * msDay
	msWinter2    = msWinter1 + msDay
	msNextSpring = 4 * float64(DaysPerSeason) * msDay
)

var msAllMeals = []MealKind{"food", "fish", "smoked-fish"}

func msSpecOf(t *testing.T, id MilestoneID) MilestoneRef {
	t.Helper()
	for _, spec := range MilestoneSpecs {
		if spec.ID == id {
			return spec
		}
	}
	t.Fatalf("没有里程碑 %s", id)
	return MilestoneRef{}
}

// msSiteOf 一座建筑：startedAt 是动工时刻，读数那一刻按建造时长判建成 / 在建。
func msSiteOf(building PlaceableBuilding, startedAt float64) BuildSite {
	return BuildSite{
		Building: building, Coord: TileCoord{},
		StartedAt: &startedAt, Workers: nil, Paused: false,
	}
}

// msFacts 收一份判定读数：没给的按空世界。
func msFacts(seconds float64, sites []BuildSite, storage ResourceStock, people int,
	choices []MealKind, deliveries, trades, festivals int, incidentAt *float64) MilestoneFacts {
	return MilestoneFactsOf(MilestoneFactsInput{
		Seconds: seconds, Sites: sites, Storage: storage, People: people,
		MealChoices: choices, Deliveries: deliveries, Trades: trades,
		Festivals: festivals, IncidentAt: incidentAt,
	})
}

func msFactsDefault() MilestoneFacts {
	return msFacts(msStart, nil, EmptyResources, 0, msAllMeals, 0, 0, 0, nil)
}

func TestMilestoneMetBuildAndCount(t *testing.T) {
	at := msStart + TotalGameSecondsOf("lumber-camp")
	wood := func(amount float64) ResourceStock {
		return ResourceStock{Wood: amount}
	}
	got := map[string]bool{
		"built": MilestoneMet(msSpecOf(t, "lumber-camp"),
			msFacts(at, []BuildSite{msSiteOf("lumber-camp", msStart)}, EmptyResources, 0, msAllMeals, 0, 0, 0, nil)),
		"upgraded": MilestoneMet(msSpecOf(t, "lumber-camp"),
			msFacts(at, []BuildSite{msSiteOf("timber-camp", msStart)}, EmptyResources, 0, msAllMeals, 0, 0, 0, nil)),
		"underway": MilestoneMet(msSpecOf(t, "lumber-camp"),
			msFacts(at-1, []BuildSite{msSiteOf("lumber-camp", msStart)}, EmptyResources, 0, msAllMeals, 0, 0, 0, nil)),
		"delivered0": MilestoneMet(msSpecOf(t, "first-delivery"), msFacts(at, nil, EmptyResources, 0, msAllMeals, 0, 0, 0, nil)),
		"delivered1": MilestoneMet(msSpecOf(t, "first-delivery"), msFacts(at, nil, EmptyResources, 0, msAllMeals, 1, 0, 0, nil)),
		"traded1":    MilestoneMet(msSpecOf(t, "first-trade"), msFacts(at, nil, EmptyResources, 0, msAllMeals, 0, 1, 0, nil)),
		"wood149":    MilestoneMet(msSpecOf(t, "wood-stock"), msFacts(at, nil, wood(149), 0, msAllMeals, 0, 0, 0, nil)),
		"wood150":    MilestoneMet(msSpecOf(t, "wood-stock"), msFacts(at, nil, wood(150), 0, msAllMeals, 0, 0, 0, nil)),
	}
	want := map[string]bool{
		"built": true, "upgraded": true, "underway": false,
		"delivered0": false, "delivered1": true, "traded1": true,
		"wood149": false, "wood150": true,
	}
	for key, w := range want {
		if got[key] != w {
			t.Errorf("%s = %v ≠ %v", key, got[key], w)
		}
	}
}

func TestMilestoneProgressOf(t *testing.T) {
	type prog struct {
		current, target float64
		ok              bool
	}
	check := func(spec MilestoneRef, facts MilestoneFacts, want prog) {
		got, ok := MilestoneProgressOf(spec, facts)
		if ok != want.ok || got.Current != want.current || got.Target != want.target {
			t.Errorf("%s 进度 %+v/%v ≠ %+v", spec.ID, got, ok, want)
		}
	}
	check(msSpecOf(t, "wood-stock"),
		msFacts(msStart, nil, ResourceStock{Wood: 40}, 0, msAllMeals, 0, 0, 0, nil),
		prog{40, 150, true})
	check(msSpecOf(t, "wood-stock"),
		msFacts(msStart, nil, ResourceStock{Wood: 200}, 0, msAllMeals, 0, 0, 0, nil),
		prog{150, 150, true})
	check(msSpecOf(t, "people-grown"),
		msFacts(msStart, nil, EmptyResources, 5, msAllMeals, 0, 0, 0, nil),
		prog{5, 16, true})
	check(msSpecOf(t, "lumber-camp"), msFactsDefault(), prog{0, 0, false})
	check(msSpecOf(t, "first-delivery"),
		msFacts(msStart, nil, EmptyResources, 0, msAllMeals, 0, 0, 0, nil),
		prog{0, 0, false})
}

func TestMilestoneWinterStock(t *testing.T) {
	stock := func(food, fish, smoked float64) ResourceStock {
		return ResourceStock{Food: food, Fish: fish, SmokedFish: smoked}
	}
	at := msWinter1 + msStart
	met := func(f MilestoneFacts) bool { return MilestoneMet(msSpecOf(t, "winter-stock"), f) }
	// 4 人整冬要 60 份
	if !met(msFacts(at, nil, stock(60, 0, 0), 4, msAllMeals, 0, 0, 0, nil)) {
		t.Error("份数够整冬该算")
	}
	if met(msFacts(at, nil, stock(59, 0, 0), 4, msAllMeals, 0, 0, 0, nil)) {
		t.Error("差 1 不该算")
	}
	if met(msFacts(msWinter2+msStart, nil, stock(60, 0, 0), 4, msAllMeals, 0, 0, 0, nil)) {
		t.Error("冬 D2 不该算")
	}
	// 没人要喂（整冬的量是 0）不算备齐
	if met(msFacts(at, nil, stock(60, 0, 0), 0, msAllMeals, 0, 0, 0, nil)) {
		t.Error("没人要喂不该算")
	}
	// 鱼不勾就不算；熏鱼 1 条折 3 份
	if met(msFacts(at, nil, stock(0, 100, 0), 4, []MealKind{"food"}, 0, 0, 0, nil)) {
		t.Error("没勾的鱼不该算")
	}
	if !met(msFacts(at, nil, stock(0, 0, 20), 4, []MealKind{"smoked-fish"}, 0, 0, 0, nil)) {
		t.Error("熏鱼 20 条 = 60 份该算")
	}
	got, ok := MilestoneProgressOf(msSpecOf(t, "winter-stock"),
		msFacts(at, nil, stock(59, 0, 0), 4, msAllMeals, 0, 0, 0, nil))
	if !ok || got.Current != 59 || got.Target != 60 {
		t.Errorf("进度 %+v/%v ≠ {59 60}/true", got, ok)
	}
	if parts := MealStockOf(stock(1, 2, 2), msAllMeals); parts != 1+2+2*float64(SmokedFishMealValue) {
		t.Errorf("口粮折算 %v ≠ %v", parts, 1+2+2*SmokedFishMealValue)
	}
}

func TestMilestoneWinterClean(t *testing.T) {
	met := func(incidentAt *float64, seconds float64) bool {
		return MilestoneMet(msSpecOf(t, "winter-clean"),
			msFacts(seconds, nil, EmptyResources, 0, msAllMeals, 0, 0, 0, incidentAt))
	}
	w1p := msWinter1 + 3600
	w1m := msWinter1 - 3600
	np := msNextSpring + 3600
	if met(nil, msStart) {
		t.Error("开局第一天前面没有冬天，不算过")
	}
	if !met(nil, msNextSpring+msStart) {
		t.Error("干净冬天该算")
	}
	if met(&w1p, msNextSpring+msStart) {
		t.Error("冬天断过粮不算过")
	}
	if !met(&w1m, msNextSpring+msStart) {
		t.Error("出事在入冬前不算事")
	}
	if !met(&np, msNextSpring+msStart) {
		t.Error("出事在开春后不算事")
	}
	if met(nil, msNextSpring+msDay+msStart) {
		t.Error("只在春 D1 判")
	}
	// 判定函数单独看：出事落在刚过去的那个冬天（含入冬那一刻）里就不算
	if WinterCleanOf(&msWinter1, msNextSpring) {
		t.Error("入冬那一刻出事不算平安")
	}
	if !WinterCleanOf(&msNextSpring, msNextSpring) {
		t.Error("开春那一刻出事算平安")
	}
}

func TestMilestoneGrandFestival(t *testing.T) {
	spec := msSpecOf(t, "grand-festival")
	if MilestoneMet(spec, msFacts(msStart, nil, EmptyResources, 0, msAllMeals, 0, 0, 0, nil)) {
		t.Error("0 场不该算")
	}
	if !MilestoneMet(spec, msFacts(msStart, nil, EmptyResources, 0, msAllMeals, 0, 0, 1, nil)) {
		t.Error("1 场该算")
	}
	got, ok := MilestoneProgressOf(spec, msFacts(msStart, nil, EmptyResources, 0, msAllMeals, 0, 0, 1, nil))
	if !ok || got.Current != 1 || got.Target != 1 {
		t.Errorf("进度 %+v/%v ≠ {1 1}/true", got, ok)
	}
}

func TestNextMilestoneOf(t *testing.T) {
	age1 := map[MilestoneID]bool{}
	all := map[MilestoneID]bool{}
	for _, spec := range MilestoneSpecs {
		all[spec.ID] = true
		if spec.Age == 1 {
			age1[spec.ID] = true
		}
	}
	if ref, ok := NextMilestoneOf(map[MilestoneID]bool{}, 1); !ok || ref.ID != "lumber-camp" {
		t.Errorf("fresh = %s/%v ≠ lumber-camp/true", ref.ID, ok)
	}
	if ref, ok := NextMilestoneOf(map[MilestoneID]bool{"lumber-camp": true, "first-delivery": true}, 1); !ok || ref.ID != "quarry" {
		t.Errorf("skipped = %s/%v ≠ quarry/true", ref.ID, ok)
	}
	if _, ok := NextMilestoneOf(age1, 1); ok {
		t.Error("AGE I 全达成不该有（AGE II 的跳过）")
	}
	if ref, ok := NextMilestoneOf(age1, 2); !ok || ref.ID != "sawmill" {
		t.Errorf("ageTwo = %s/%v ≠ sawmill/true", ref.ID, ok)
	}
	if _, ok := NextMilestoneOf(all, 2); ok {
		t.Error("全达成该是无")
	}
	_ = msFactsDefault()
}

func TestMilestoneAge3(t *testing.T) {
	at := float64(40 * DayGameSeconds)
	stock := ResourceStock{Brick: 40, Tools: 30}
	started := float64(0)
	stoneSite := BuildSite{Building: "stone-residence", Coord: TileCoord{}, StartedAt: &started, Workers: []BuildWorker{}}
	factsFor := func(over func(*MilestoneFactsInput)) MilestoneFacts {
		input := MilestoneFactsInput{
			Seconds: at, Sites: []BuildSite{stoneSite}, Storage: stock, MealChoices: msAllMeals,
			Age: 3, TechOwned: []string{"land1", "bricks", "tool-forge", "machinery"},
			Parcels: []int{0, 1},
		}
		if over != nil {
			over(&input)
		}
		return MilestoneFactsOf(input)
	}
	landOnly := factsFor(func(f *MilestoneFactsInput) { f.TechOwned = []string{"land1"}; f.Parcels = []int{0} })
	parcelOnly := factsFor(func(f *MilestoneFactsInput) { f.TechOwned = []string{} })
	landOpen := factsFor(func(f *MilestoneFactsInput) { f.TechOwned = []string{"land1"} })
	brick39 := factsFor(func(f *MilestoneFactsInput) { f.Storage = ResourceStock{Brick: 39} })
	toolless := factsFor(func(f *MilestoneFactsInput) { f.Storage = ResourceStock{Tools: 29} })
	stoneUnderway := factsFor(func(f *MilestoneFactsInput) {
		f.Seconds = 0
		f.Sites = []BuildSite{{Building: "stone-residence", Coord: TileCoord{}, StartedAt: &started, Workers: []BuildWorker{}}}
	})
	if MilestoneMet(msSpecOf(t, "new-land"), landOnly) || MilestoneMet(msSpecOf(t, "new-land"), parcelOnly) ||
		!MilestoneMet(msSpecOf(t, "new-land"), landOpen) {
		t.Fatal("new-land 判定不对")
	}
	if MilestoneMet(msSpecOf(t, "brick-stock"), brick39) || !MilestoneMet(msSpecOf(t, "brick-stock"), factsFor(nil)) ||
		MilestoneMet(msSpecOf(t, "tool-stock"), toolless) || !MilestoneMet(msSpecOf(t, "stone-residence"), factsFor(nil)) {
		t.Fatal("AGE3 数量 / 建筑判定不对")
	}
	if MilestoneMet(msSpecOf(t, "stone-residence"), stoneUnderway) {
		t.Fatal("在建石院居所不该算")
	}
	if !MilestoneMet(msSpecOf(t, "machinery"), factsFor(nil)) {
		t.Fatal("AGE3 科技判定不对")
	}
	// 五条线路建筑（v0.4.16 十条 AGE III）：建成算、在建不算
	for _, building := range []string{"migrant-camp", "clay-pit", "iron-mine", "brick-kiln", "workshop"} {
		b := building
		built := factsFor(func(f *MilestoneFactsInput) {
			f.Sites = []BuildSite{stoneSite, msSiteOf(PlaceableBuilding(b), 0)}
		})
		under := factsFor(func(f *MilestoneFactsInput) {
			f.Seconds = 0
			f.Sites = []BuildSite{stoneSite, msSiteOf(PlaceableBuilding(b), 0)}
		})
		if !MilestoneMet(msSpecOf(t, MilestoneID(b)), built) || MilestoneMet(msSpecOf(t, MilestoneID(b)), under) {
			t.Fatalf("%s 建成/在建判定不对", b)
		}
	}
	if got, ok := MilestoneProgressOf(msSpecOf(t, "brick-stock"), factsFor(nil)); !ok || got.Current != 40 || got.Target != 40 {
		t.Fatalf("brick progress = %+v/%v", got, ok)
	}
	if got, ok := MilestoneProgressOf(msSpecOf(t, "tool-stock"), factsFor(func(f *MilestoneFactsInput) { f.Storage = ResourceStock{Tools: 12} })); !ok || got.Current != 12 || got.Target != 30 {
		t.Fatalf("tool progress = %+v/%v", got, ok)
	}
	if len(MilestoneSpecs) != 28 {
		t.Fatalf("milestone specs = %d want 28", len(MilestoneSpecs))
	}
}

// TestChroncleListOf 镜像 TS「chronicleListOf：当前 age 全列 + 上一 age 漏网排头，
// 达成的过去 age 归档不出、AGE III 不提前出」（v0.4.16）。
func TestChroncleListOf(t *testing.T) {
	type line struct {
		id  string
		age int
		at  *float64
	}
	at10, at20, at30 := 10.0, 20.0, 30.0
	doneLumber := line{"lumber-camp", 1, &at10}
	openWinter := line{"winter-clean", 1, nil}
	doneSawmill := line{"sawmill", 2, &at20}
	openCoin := line{"coin-purse", 2, nil}
	openMachine := line{"machinery", 3, nil}
	entries := []line{doneLumber, openWinter, doneSawmill, openCoin, openMachine}
	pick := func(list []line, age int) []line {
		return ChroncleListOf(list, age,
			func(l line) int { return l.age },
			func(l line) *float64 { return l.at })
	}
	ids := func(list []line) []string {
		out := []string{}
		for _, l := range list {
			out = append(out, l.id)
		}
		return out
	}
	if got := ids(pick(entries, 1)); !equalStrings(got, []string{"lumber-camp", "winter-clean"}) {
		t.Errorf("ageOne = %v", got)
	}
	if got := ids(pick(entries, 2)); !equalStrings(got, []string{"winter-clean", "sawmill", "coin-purse"}) {
		t.Errorf("ageTwoSpillover = %v", got)
	}
	if got := ids(pick(entries, 3)); !equalStrings(got, []string{"winter-clean", "coin-purse", "machinery"}) {
		t.Errorf("ageThree = %v", got)
	}
	allDone := pick([]line{doneSawmill, {"coin-purse", 2, &at30}}, 2)
	if len(allDone) != 2 || allDone[0].id != "sawmill" || allDone[1].at == nil || *allDone[1].at != 30 {
		t.Errorf("allDoneStays = %+v", allDone)
	}
	// 标题计数口径：清单里达成的个 / 清单条数，同源
	basis := []bool{}
	for _, l := range pick(entries, 2) {
		basis = append(basis, l.at != nil)
	}
	if len(basis) != 3 || basis[0] || !basis[1] || basis[2] {
		t.Errorf("countBasis = %v", basis)
	}
}
