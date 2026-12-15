package world

// w4_system_test.go（TS test/world/festival.test.ts + petition.test.ts + omen.test.ts
// 的系统行为翻译；omen 的四个效果例是 ⑩ 开关批、旧档例归 ⑩）。
// 节庆/请愿系统暂不进调度——迷你运行时直跑，同 W3 范式。

import (
	"testing"

	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// w4Harness 节庆/请愿一套资源（时间/城镇/仓储/经验/镇志/节庆/请愿）。
type w4Harness struct {
	rt         *ecs.Runtime
	time       *sim.WorldTime
	villagers  *[]sim.Villager
	sites      *[]sim.BuildSite
	storage    *sim.StoreState
	experience *sim.ExperienceRuntime
	chronicle  *ChronicleState
	festival   *FestivalState
	petitions  *PetitionState
	input      *HostInputState
}

func newW4Harness(t *testing.T, now float64, people int, age int, store sim.ResourceStock) *w4Harness {
	t.Helper()
	built := now - 100000
	sites := []sim.BuildSite{
		{Building: "base-camp", Coord: sim.TileCoord{Col: 8, Row: 8}, StartedAt: &built},
	}
	villagers := []sim.Villager{}
	for i := 0; i < people; i++ {
		villagers = append(villagers, sim.Villager{
			ID: i + 1, Name: "V", Home: sim.TileCoord{Col: 8, Row: 8}, Mood: 60,
		})
	}
	h := &w4Harness{
		time:       &sim.WorldTime{Seconds: now, LastAt: now},
		villagers:  &villagers,
		sites:      &sites,
		storage:    &sim.StoreState{Camp: store},
		experience: &sim.ExperienceRuntime{State: sim.ExperienceState{Age: age}},
		chronicle:  &ChronicleState{Milestones: []MilestoneEntry{}, Events: []ChronicleEvent{}},
		festival:   &FestivalState{},
		petitions:  &PetitionState{},
		input:      &HostInputState{},
	}
	mealPlan := &sim.MealPlanState{Choices: []string{"food", "fish"}}
	plantations := &[]sim.PlantationFarm{}
	tech := (*sim.TechState)(nil)
	shape := sim.ShapeMap(sim.TileFrame{Cols: 8, Rows: 8}, 7)
	h.rt = mustRuntime(t, []ecs.Entry{
		ecs.EntryOf(Time, h.time),
		ecs.EntryOf(Grid, &shape),
		ecs.EntryOf(Sites, h.sites),
		ecs.EntryOf(Villagers, h.villagers),
		ecs.EntryOf(Storage, h.storage),
		ecs.EntryOf(MealPlan, mealPlan),
		ecs.EntryOf(Plantations, plantations),
		ecs.EntryOf(Tech, tech),
		ecs.EntryOf(Experience, h.experience),
		ecs.EntryOf(Chronicle, h.chronicle),
		ecs.EntryOf(Festival, h.festival),
		ecs.EntryOf(Petitions, h.petitions),
	}, []ecs.Entry{ecs.EntryOf(HostInput, h.input)})
	return h
}

func (h *w4Harness) setAt(now float64) {
	h.time.LastAt = h.time.Seconds
	h.time.Seconds = now
}

func (h *w4Harness) villagersNow() []sim.Villager {
	value, _ := ecs.ResValue[*[]sim.Villager](h.rt, Villagers)
	return *value
}

func (h *w4Harness) storageNow() sim.StoreState {
	value, _ := ecs.ResValue[*sim.StoreState](h.rt, Storage)
	return *value
}

func (h *w4Harness) festivalNow() *FestivalState {
	value, _ := ecs.ResValue[*FestivalState](h.rt, Festival)
	return value
}

func (h *w4Harness) petitionsNow() *PetitionState {
	value, _ := ecs.ResValue[*PetitionState](h.rt, Petitions)
	return value
}

func (h *w4Harness) chronicleNow() *ChronicleState {
	value, _ := ecs.ResValue[*ChronicleState](h.rt, Chronicle)
	return value
}

func (h *w4Harness) experienceNow() sim.ExperienceRuntime {
	value, _ := ecs.ResValue[*sim.ExperienceRuntime](h.rt, Experience)
	return *value
}

// TestActiveOmenOf 年景只在自己那一季生效。
func TestActiveOmenOf(t *testing.T) {
	// 找一个 winter 年景的种子年，严冬那季生效、别季不生效
	found := false
	for seed := uint32(1); seed <= 50 && !found; seed++ {
		for year := 1; year <= 10; year++ {
			omen := sim.OmenOf(seed, year)
			if sim.OmenSeasonOf(omen) != "winter" {
				continue
			}
			winter := sim.GameSecondsOf(year, "winter", 2, 0)
			spring := sim.GameSecondsOf(year, "spring", 2, 0)
			if got, ok := sim.ActiveOmenOf(seed, winter); !ok || got != omen {
				t.Fatalf("冬天该生效：%v %v %v", got, ok, omen)
			}
			if _, ok := sim.ActiveOmenOf(seed, spring); ok {
				t.Fatalf("别季不该生效：seed=%d year=%d", seed, year)
			}
			found = true
			break
		}
	}
	if !found {
		t.Fatal("50 个种子没摇到冬天年景")
	}
}

// TestFestivalConfirm 确认即扣：口粮与柴先营地后仓库、金币只出营地、人头按确认那刻。
func TestFestivalConfirm(t *testing.T) {
	store := sim.ResourceStock{Food: 100, Wood: 100, Coin: 50}
	h := newW4Harness(t, sim.GameSecondsOf(1, "spring", 3, 12), 3, 2, store)
	yes := true
	h.input.ConfirmFestival = &yes
	h.rt.Tick(ecs.NewSchedule(ConfirmFestival))

	want := sim.NextFestivalAt(sim.GameSecondsOf(1, "spring", 3, 12), 7)
	cost := sim.FestivalCostOf(3, 7, sim.CalendarAt(want).Year)
	// 3 人：口粮 / 柴按人头、金币按种子 + 年份摇（只出营地）
	got := h.storageNow().Camp
	if got.Food != 100-cost.Food || got.Wood != 100-cost.Wood || got.Coin != 50-cost.Coins {
		t.Errorf("扣账不对：%+v cost=%+v", got, cost)
	}
	festival := h.festivalNow()
	if festival.ConfirmedFor == nil {
		t.Fatal("该记下确认的那场")
	}
	if *festival.ConfirmedFor != want {
		t.Errorf("确认的场 %v ≠ %v", *festival.ConfirmedFor, want)
	}

	// 重复确认不重复扣
	h.input.ConfirmFestival = &yes
	h.rt.Tick(ecs.NewSchedule(ConfirmFestival))
	if got := h.storageNow().Camp; got.Food != 100-cost.Food {
		t.Errorf("重复确认不该重复扣：%+v", got)
	}

	// 不够确认不了
	poor := newW4Harness(t, sim.GameSecondsOf(1, "spring", 3, 12), 3, 2,
		sim.ResourceStock{Food: 100, Wood: 100, Coin: cost.Coins - 1}) // 差 1 个金币
	poor.input.ConfirmFestival = &yes
	poor.rt.Tick(ecs.NewSchedule(ConfirmFestival))
	if poor.festivalNow().ConfirmedFor != nil {
		t.Error("金币不够不该确认")
	}
}

// TestFestivalMissedAndHeld 截止没确认 = 不办：AGE II 罚心情记 missed；开席：心情+40、经验+4、镇志一场。
func TestFestivalMissedAndHeld(t *testing.T) {
	// AGE II、截止后、开席前：该办没办 → 全镇 −10
	at := sim.FestivalAt(1, 7)
	h := newW4Harness(t, at-3600, 2, 2, sim.ResourceStock{})
	h.rt.Tick(ecs.NewSchedule(HoldFestival))
	for _, villager := range h.villagersNow() {
		if villager.Mood != 60+sim.FestivalMoodMissed {
			t.Errorf("该办没办心情 %v ≠ %v", villager.Mood, 60+sim.FestivalMoodMissed)
		}
	}
	if f := h.festivalNow(); f.LastResult == nil || *f.LastResult != "missed" || f.LastFestivalAt == nil || *f.LastFestivalAt != at {
		t.Errorf("没办该记 missed：%+v", f)
	}

	// 确认了的开席：心情 +40（封顶 100）、经验 +4、镇志 +1
	h2 := newW4Harness(t, at+60, 2, 2, sim.ResourceStock{})
	confirmed := at
	h2.festival.ConfirmedFor = &confirmed
	h2.rt.Tick(ecs.NewSchedule(HoldFestival))
	for _, villager := range h2.villagersNow() {
		if villager.Mood != 100 { // 60+40 封顶 100
			t.Errorf("开席心情 %v ≠ 100", villager.Mood)
		}
	}
	if f := h2.festivalNow(); f.LastResult == nil || *f.LastResult != "grand" {
		t.Errorf("开席该记 grand：%+v", f)
	}
	if c := h2.chronicleNow(); c.Festivals != 1 {
		t.Errorf("镇志 %d 场 ≠ 1", c.Festivals)
	}
	if exp := h2.experienceNow(); exp.State.Value < sim.FestivalXP {
		t.Errorf("经验没加：%+v", exp.State)
	}

	// 已确认的截止那刻不罚
	h3 := newW4Harness(t, at-3600, 2, 2, sim.ResourceStock{}) // at = D4 18:00，截止 = D3 24:00
	confirmed3 := at
	h3.festival.ConfirmedFor = &confirmed3
	h3.rt.Tick(ecs.NewSchedule(HoldFestival))
	for _, villager := range h3.villagersNow() {
		if villager.Mood != 60 {
			t.Errorf("确认了不该罚：%v", villager.Mood)
		}
	}
}

// TestPetitionRaiseAndSettle 首条在营地建成次日 09:00 提出；拖满 3 天落空罚提的人；实现奖全镇。
func TestPetitionRaiseAndSettle(t *testing.T) {
	// 营地 0 时刻建完：首条 = D2 09:00
	h := newW4Harness(t, sim.GameSecondsOf(1, "spring", 2, 9), 3, 2, sim.ResourceStock{Food: 10})
	h.rt.Tick(ecs.NewSchedule(SettlePetitions))
	state := h.petitionsNow()
	if state.Current == nil {
		t.Fatal("到点该提一条")
	}
	want := sim.GameSecondsOf(1, "spring", 2, 9)
	if *state.NextAt != want {
		t.Errorf("节点 %v ≠ %v", *state.NextAt, want)
	}
	raised := *state.Current

	// 拖满 3 天（dueAt）：落空，提的人 −10，下一节点 = 了结 +6 天后的钟点
	h.setAt(raised.DueAt + 60)
	h.rt.Tick(ecs.NewSchedule(SettlePetitions))
	state = h.petitionsNow()
	if state.Current != nil || state.Last == nil || state.Last.Result != "fall" {
		t.Fatalf("该落空：%+v", state)
	}
	for _, villager := range h.villagersNow() {
		if villager.ID == raised.VillagerID && villager.Mood != 60+sim.PetitionFailMood {
			t.Errorf("提的人心情 %v ≠ %v", villager.Mood, 60+sim.PetitionFailMood)
		}
	}
	settledAt := raised.DueAt
	wantNext := sim.PetitionNodeAfter(settledAt + sim.PetitionGapGameSeconds)
	if *state.NextAt != wantNext {
		t.Errorf("下一条节点 %v ≠ %v", *state.NextAt, wantNext)
	}

	// 实现奖：全镇 +5、经验 +6、镇志 +1（空池也行——直接把 current 塞一条已实现的）
	h2 := newW4Harness(t, sim.GameSecondsOf(1, "spring", 2, 9), 3, 2, sim.ResourceStock{Food: 10})
	h2.rt.Tick(ecs.NewSchedule(SettlePetitions))
	current := *h2.petitionsNow().Current
	// 换成 building 愿望且已经建成（camp 就是 building 之一）
	current = sim.Petition{
		PetitionWish: sim.PetitionWish{Kind: sim.PetitionBuilding, Building: "base-camp"},
		VillagerID:   current.VillagerID,
		RaisedAt:     current.RaisedAt,
		DueAt:        current.DueAt,
	}
	h2.setAt(current.RaisedAt + 60)
	h2.petitionsNow().Current = &current // 直改槽里那份（写资源换新指针，拷贝改不算数）
	h2.rt.Tick(ecs.NewSchedule(SettlePetitions))
	state = h2.petitionsNow()
	if state.Last == nil || state.Last.Result != "done" {
		t.Fatalf("该实现：%+v", state)
	}
	for _, villager := range h2.villagersNow() {
		if villager.Mood != 60+sim.PetitionMood {
			t.Errorf("全镇心情 %v ≠ %v", villager.Mood, 60+sim.PetitionMood)
		}
	}
	if c := h2.chronicleNow(); c.Petitions != 1 {
		t.Errorf("镇志 %d 条 ≠ 1", c.Petitions)
	}
	if exp := h2.experienceNow(); exp.State.Value < sim.PetitionXP {
		t.Errorf("经验没加：%+v", exp.State)
	}
}

// TestPetitionFestivalFall festival 愿望当场落空：没确认的截止一过就落空，不等 3 天到期。
// 愿望贴着节庆提（进池条件保证的窗口）：截止先于 3 天到期——同 TS 用例的时序。
func TestPetitionFestivalFall(t *testing.T) {
	deadline := sim.FestivalDeadlineAt(1, 7)
	raised := deadline - 86400
	h := newW4Harness(t, raised, 3, 2, sim.ResourceStock{Food: 10})
	festivalWish := sim.Petition{
		PetitionWish: sim.PetitionWish{Kind: sim.PetitionFestival},
		VillagerID:   1,
		RaisedAt:     raised,
		DueAt:        raised + 3*86400,
	}
	h.petitionsNow().Current = &festivalWish // 直改槽里那份（跳过池子条件）
	h.setAt(deadline + 60)
	h.rt.Tick(ecs.NewSchedule(SettlePetitions))
	state := h.petitionsNow()
	if state.Last == nil || state.Last.Result != "fall" {
		t.Fatalf("没确认的节一过截止该当场落空：%+v", state)
	}
	if festivalWish.DueAt <= deadline+60 {
		t.Fatal("用例前提：3 天到期该远晚于截止（否则测不出当场落空）")
	}
}
