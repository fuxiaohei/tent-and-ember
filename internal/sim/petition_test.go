package sim

// petition_test.go（TS test/core/petition.test.ts 1:1 翻译）：
// 进池筛 / 摇号确定性 / 实现判定 / 落空时机 / 提出节点。

import "testing"

var petitionBasePool = PetitionPoolState{
	Age:         2,
	Techs:       nil,
	Present:     nil,
	MealChoices: []MealKind{"food", "fish"},
	SmokedFish:  0,
	Festival:    PetitionFestivalSlot{Until: 3 * float64(DayGameSeconds), Confirmed: false, Open: true},
	CornOwned:   false,
	BerryFarms:  0,
}

// petitionKinds 池子里的愿望种类；building 的带上座名。
func petitionKinds(pool []PetitionWish) []string {
	kinds := make([]string, 0, len(pool))
	for _, wish := range pool {
		if wish.Building == "" {
			kinds = append(kinds, wish.Kind)
		} else {
			kinds = append(kinds, wish.Kind+":"+wish.Building)
		}
	}
	return kinds
}

func petitionHas(pool []PetitionWish, kind string) bool {
	for _, one := range petitionKinds(pool) {
		if one == kind {
			return true
		}
	}
	return false
}

func equalStrings(a, b []string) bool {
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

// TestPetitionPoolOf 四类愿望的进池条件各一对：够格进、不够格不进。
func TestPetitionPoolOf(t *testing.T) {
	with := func(mutate func(*PetitionPoolState)) PetitionPoolState {
		state := petitionBasePool
		state.Present = append([]PlaceableBuilding(nil), petitionBasePool.Present...)
		state.MealChoices = append([]MealKind(nil), petitionBasePool.MealChoices...)
		mutate(&state)
		return state
	}
	// building：当前纪元可建、镇上还没有（含在建）的各一条
	age2 := petitionKinds(PetitionPoolOf(petitionBasePool))
	age1 := petitionKinds(PetitionPoolOf(with(func(s *PetitionPoolState) { s.Age = 1 })))
	present := petitionKinds(PetitionPoolOf(with(func(s *PetitionPoolState) {
		s.Present = []PlaceableBuilding{"lumber-camp", "smokehouse"}
	})))
	wantAge2 := []string{
		"building:lumber-camp", "building:quarry", "building:fishery", "building:plantation",
		"building:sawmill", "building:smokehouse",
		"building:warehouse", "building:residence", "building:market",
	}
	wantAge1 := []string{
		"building:lumber-camp", "building:quarry", "building:fishery", "building:plantation",
		"building:warehouse", "building:residence",
	}
	wantPresent := []string{
		"building:quarry", "building:fishery", "building:plantation",
		"building:sawmill", "building:warehouse", "building:residence", "building:market",
	}
	if !equalStrings(age2, wantAge2) {
		t.Errorf("age2 池 %v ≠ %v", age2, wantAge2)
	}
	if !equalStrings(age1, wantAge1) {
		t.Errorf("age1 池 %v ≠ %v", age1, wantAge1)
	}
	if !equalStrings(present, wantPresent) {
		t.Errorf("present 池 %v ≠ %v", present, wantPresent)
	}
	// smoked-fish：没勾进口粮 + 有存货才进
	if !petitionHas(PetitionPoolOf(with(func(s *PetitionPoolState) { s.SmokedFish = 3 })), "smoked-fish") {
		t.Error("有存货该进池")
	}
	if petitionHas(PetitionPoolOf(with(func(s *PetitionPoolState) {
		s.SmokedFish = 3
		s.MealChoices = []MealKind{"food", "fish", "smoked-fish"}
	})), "smoked-fish") {
		t.Error("已勾选不该进池")
	}
	if petitionHas(PetitionPoolOf(petitionBasePool), "smoked-fish") {
		t.Error("没存货不该进池")
	}
	// festival：AGE II 起、2 天内有节、没确认、还在截止前进
	festivalSlot := func(until float64, confirmed, open bool) PetitionFestivalSlot {
		return PetitionFestivalSlot{Until: until, Confirmed: confirmed, Open: open}
	}
	day := float64(DayGameSeconds)
	if !petitionHas(PetitionPoolOf(with(func(s *PetitionPoolState) {
		s.Festival = festivalSlot(day, false, true)
	})), "festival") {
		t.Error("2 天内有节该进池")
	}
	for name, slot := range map[string]PetitionFestivalSlot{
		"已确认":   festivalSlot(day, true, true),
		"太远":    festivalSlot(3*day, false, true),
		"窗口关":   festivalSlot(day, false, false),
		"AGE I": festivalSlot(day, false, true),
	} {
		state := with(func(s *PetitionPoolState) { s.Festival = slot })
		if name == "AGE I" {
			state.Age = 1
		}
		if petitionHas(PetitionPoolOf(state), "festival") {
			t.Errorf("%s 不该进池", name)
		}
	}
	// corn：买了 Corn + 还有种莓果的园才进
	if !petitionHas(PetitionPoolOf(with(func(s *PetitionPoolState) {
		s.CornOwned, s.BerryFarms = true, 1
	})), "corn") {
		t.Error("买了科技有莓园该进池")
	}
	if petitionHas(PetitionPoolOf(with(func(s *PetitionPoolState) { s.CornOwned = true })), "corn") {
		t.Error("没莓园不该进池")
	}
	if petitionHas(PetitionPoolOf(with(func(s *PetitionPoolState) { s.BerryFarms = 1 })), "corn") {
		t.Error("没买科技不该进池")
	}
}

// TestPetitionOf 同种子同结果：愿望与人都由「地图种子 + 提出时刻」定，空池 / 没人交 nil。
func TestPetitionOf(t *testing.T) {
	at := GameSecondsOf(1, "spring", 2, 9)
	pool := PetitionPoolOf(petitionBasePool)
	ids := []int{3, 7, 11}
	first := PetitionOf(77, at, pool, ids)
	second := PetitionOf(77, at, pool, ids)
	if first == nil || second == nil {
		t.Fatal("池与人都在，不该交 nil")
	}
	if *first != *second {
		t.Error("同种子同时刻该同结果")
	}
	found := false
	for _, id := range ids {
		if id == first.VillagerID {
			found = true
		}
	}
	if !found {
		t.Errorf("提的人 %d 不在名单里", first.VillagerID)
	}
	if life := first.DueAt - first.RaisedAt; life != float64(PetitionLifeGameSeconds) {
		t.Errorf("有效期 %v ≠ %v", life, PetitionLifeGameSeconds)
	}
	if PetitionOf(77, at, nil, ids) != nil {
		t.Error("空池该交 nil")
	}
	if PetitionOf(77, at, pool, nil) != nil {
		t.Error("没人该交 nil")
	}
}

// TestPetitionFulfilled 实现判定四条各一正一反。
func TestPetitionFulfilled(t *testing.T) {
	at := GameSecondsOf(1, "spring", 2, 9)
	wish := func(kind PetitionKind, building PlaceableBuilding) Petition {
		return Petition{
			PetitionWish: PetitionWish{Kind: kind, Building: building},
			VillagerID:   0, RaisedAt: at, DueAt: at + float64(PetitionLifeGameSeconds),
		}
	}
	target := FestivalAt(1, 77)
	world := PetitionWorld{
		Built:       []PlaceableBuilding{"lumber-camp"},
		MealChoices: []MealKind{"food", "fish"},
		Crops:       []CropId{"berry"},
		Festival:    PetitionFestivalRecord{},
		Seed:        77,
	}
	if !PetitionFulfilled(wish(PetitionBuilding, "lumber-camp"), world) {
		t.Error("建成的该实现")
	}
	if PetitionFulfilled(wish(PetitionBuilding, "quarry"), world) {
		t.Error("没建的不该实现")
	}
	pickedWorld := world
	pickedWorld.MealChoices = []MealKind{"food", "smoked-fish"}
	if !PetitionFulfilled(wish(PetitionSmokedFish, ""), pickedWorld) {
		t.Error("勾进熏鱼该实现")
	}
	if PetitionFulfilled(wish(PetitionSmokedFish, ""), world) {
		t.Error("没勾不该实现")
	}
	heldWorld := world
	grand := "grand"
	heldWorld.Festival = PetitionFestivalRecord{LastFestivalAt: &target, LastResult: &grand}
	if !PetitionFulfilled(wish(PetitionFestival, ""), heldWorld) {
		t.Error("办成盛办该实现")
	}
	missedWorld := world
	missed := "missed"
	missedWorld.Festival = PetitionFestivalRecord{LastFestivalAt: &target, LastResult: &missed}
	if PetitionFulfilled(wish(PetitionFestival, ""), missedWorld) {
		t.Error("没办成不该实现")
	}
	cornWorld := world
	cornWorld.Crops = []CropId{"berry", "corn"}
	if !PetitionFulfilled(wish(PetitionCorn, ""), cornWorld) {
		t.Error("改种玉米该实现")
	}
	if PetitionFulfilled(wish(PetitionCorn, ""), world) {
		t.Error("都种莓果不该实现")
	}
}

// TestPetitionFallAt 落空时机：普通愿望到 DueAt；festival 愿望那场没确认就当场落空。
func TestPetitionFallAt(t *testing.T) {
	// 愿望在节前两天提出（进池条件保证的窗口）：截止先于 3 天到期
	raised := GameSecondsOf(1, FestivalSeasonOfYear(1, 77), 2, 9)
	plain := Petition{
		PetitionWish: PetitionWish{Kind: PetitionCorn},
		VillagerID:   0, RaisedAt: raised, DueAt: raised + float64(PetitionLifeGameSeconds),
	}
	festival := plain
	festival.Kind = PetitionFestival
	target := FestivalAt(1, 77)

	// 指向的确实是提出后的第一场
	if PetitionFestivalAt(festival, 77) != target {
		t.Error("指向的该是提出后的第一场")
	}
	if got := PetitionFallAt(plain, 77, nil); got != plain.DueAt {
		t.Errorf("普通愿望落空 %v ≠ DueAt %v", got, plain.DueAt)
	}
	if got := PetitionFallAt(festival, 77, nil); got != FestivalDeadlineAt(1, 77) {
		t.Errorf("没确认该当场落空 %v ≠ 截止 %v", got, FestivalDeadlineAt(1, 77))
	}
	if got := PetitionFallAt(festival, 77, &target); got != festival.DueAt {
		t.Errorf("确认了该到 DueAt %v ≠ %v", got, festival.DueAt)
	}
	if !(FestivalDeadlineAt(1, 77) < festival.DueAt) {
		t.Error("当场落空的时刻该早于 3 天到期")
	}
}

// TestPetitionNodeAfter 提出节点卡在 09:00：没过就今天、过了（含正好卡点）就明天。
func TestPetitionNodeAfter(t *testing.T) {
	day := GameSecondsOf(1, "spring", 3, 0)
	if got, want := PetitionNodeAfter(day+8*3600), day+PetitionHour*3600; got != want {
		t.Errorf("早上 %v ≠ %v", got, want)
	}
	if got, want := PetitionNodeAfter(day+PetitionHour*3600), day+PetitionHour*3600; got != want {
		t.Errorf("卡点 %v ≠ %v", got, want)
	}
	if got, want := PetitionNodeAfter(day+10*3600), day+float64(DayGameSeconds)+PetitionHour*3600; got != want {
		t.Errorf("过点 %v ≠ %v", got, want)
	}
}

func TestPetitionV048TechAndUpgradeFamily(t *testing.T) {
	base := petitionBasePool
	// 砖窑愿望看科技
	if petitionHas(PetitionPoolOf(base), "building:brick-kiln") {
		t.Fatal("没科技不该求砖窑")
	}
	withTech := base
	withTech.Techs = []string{"bricks"}
	if !petitionHas(PetitionPoolOf(withTech), "building:brick-kiln") {
		t.Fatal("买了 bricks 该求砖窑")
	}
	// 升级系归一：石造居所不再求居所、石料场不再求采石场、timber-camp 不再求 lumber-camp
	stoneHome := base
	stoneHome.Present = []PlaceableBuilding{"stone-residence"}
	if petitionHas(PetitionPoolOf(stoneHome), "building:residence") {
		t.Fatal("石造住宅不该再求住宅")
	}
	stoneYard := base
	stoneYard.Present = []PlaceableBuilding{"stone-yard"}
	if petitionHas(PetitionPoolOf(stoneYard), "building:quarry") {
		t.Fatal("石料场不该再求采石场")
	}
	timber := base
	timber.Present = []PlaceableBuilding{"timber-camp"}
	if petitionHas(PetitionPoolOf(timber), "building:lumber-camp") {
		t.Fatal("timber camp 不该再求伐木场")
	}
	// 实现判定同样按升级系归一
	wish := Petition{PetitionWish: PetitionWish{Kind: PetitionBuilding, Building: "residence"}}
	if !PetitionFulfilled(wish, PetitionWorld{Built: []PlaceableBuilding{"stone-residence"}}) {
		t.Fatal("石造住宅应满足住宅愿望")
	}
}
