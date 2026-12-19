package world

import (
	"fmt"
	"math"
	"testing"

	sim "tiny-town-go/internal/sim"
)

func v048CalmSnowOf(t *testing.T, view *WorldView) (sim.WeatherSpell, sim.WeatherSpell) {
	t.Helper()
	seed := view.Grid.Seed
	for year := 1; year <= 6; year++ {
		winterStart := sim.GameSecondsOf(year, "winter", 1, 0)
		winterEnd := winterStart + float64(sim.DaysPerSeason)*sim.DayGameSeconds
		omen := sim.OmenOf(seed, year)
		for at := winterStart; at < winterEnd; at = sim.WeatherAt(seed, at, omen).End {
			snow := sim.WeatherAt(seed, at, omen)
			after := sim.WeatherAt(seed, snow.End, omen)
			if snow.Weather == "snow" && after.Weather != "snow" {
				return snow, after
			}
		}
	}
	t.Fatal("这个种子连找六年都没有雪后放晴的冬天")
	return sim.WeatherSpell{}, sim.WeatherSpell{}
}

func TestV048SnowCoverWorld(t *testing.T) {
	save, _ := wtCampSave(t, sim.StartGameSeconds)
	world := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	if initial := world.View().Snow.Level; initial != 0 {
		t.Fatalf("initial snow = %v", initial)
	}
	snow, after := v048CalmSnowOf(t, world.View())
	AdvanceTo(world, snow.Start+2*3600)
	covered := world.View().Snow.Level
	if !(covered > 0 && covered <= 0.2) {
		t.Fatalf("accumulated snow = %v", covered)
	}
	revived := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: func() *sim.GameSave { s := world.Save(); return &s }()})
	if revived.View().Snow.Level != covered {
		t.Fatalf("revived snow = %v want %v", revived.View().Snow.Level, covered)
	}
	AdvanceTo(world, after.Start+8*3600)
	if melted := world.View().Snow.Level; melted != 0 {
		t.Fatalf("melted snow = %v", melted)
	}

	pinWorld := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	pinWorld.Input.WeatherPin = sp("snow")
	pinWorld.Tick()
	pinned := pinWorld.View().Snow.Level
	pinWorld.Input.WeatherPin = sp("sunny")
	pinWorld.Tick()
	cleared := pinWorld.View().Snow.Level
	pinWorld.Input.WeatherPin = nil
	pinWorld.Tick()
	if pinned != 0.2 || cleared != 0 || pinWorld.View().Snow.Level != 0 {
		t.Fatalf("pin snow=%v clear=%v auto=%v", pinned, cleared, pinWorld.View().Snow.Level)
	}
}

func v048Age3Base(t *testing.T, value float64) sim.GameSave {
	t.Helper()
	save, _ := wtCampSave(t, 3000)
	exp := sim.ExperienceState{Value: value, Age: 3, SettledAt: save.Seconds}
	save.Experience = &exp
	save.Tech = nil
	save.Storage.Camp = sim.ResourceStock{
		Wood: 10000, Stone: 10000, Food: 10000, Fish: 10000,
		Plank: 10000, SmokedFish: 10000, Coin: 10000,
		Clay: 10000, Brick: 10000, Metal: 10000, Tools: 10000,
	}
	save.Consumption.LastMealAt = save.Seconds
	// 基础夹具已达成全部里程碑（AGE3 经验 / 建城测试不混入里程碑奖励）
	save.Chronicle = &sim.ChronicleState{Milestones: v048AllMilestones(), Events: []sim.ChronicleEvent{}}
	return save
}

func TestV048Age3ExperienceCapWorld(t *testing.T) {
	world := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: func() *sim.GameSave { s := v048Age3Base(t, 0); return &s }()})
	regular := []string{"cabbage-head", "wheat-ear", "stone-residence", "bricks", "dig-stone", "tool-forge", "machinery", "stone-roads"}
	view := world.View()
	if view.Experience.Age != 3 || view.Experience.Cap != 20 || view.Experience.Value != 0 {
		t.Fatalf("initial age3 exp = %+v", view.Experience)
	}
	for index, id := range regular {
		world.Input.BuyTech = sp(id)
		world.Tick()
		view = world.View()
		if view.Experience.Value != float64((index+1)*sim.ExperienceUnlockGain) ||
			view.Experience.Cap != sim.ExperienceAgeStartMax+float64((index+1)*sim.ExperienceAge3UnlockCap) {
			t.Fatalf("after %s exp = %+v", id, view.Experience)
		}
	}
	if view.Experience.Cap != sim.ExperienceMax {
		t.Fatalf("cap full = %v", view.Experience.Cap)
	}
	world.Input.BuyTech = sp("land1")
	world.Tick()
	view = world.View()
	if view.Experience.Value != 9*sim.ExperienceUnlockGain || view.Experience.Cap != sim.ExperienceMax {
		t.Fatalf("land1 exp = %+v", view.Experience)
	}

	// 小时封顶：old value 18 / cap 20；跨两天仍 20；买 bricks 后 cap 30、value 30
	hourly := v048Age3Base(t, 18)
	world2 := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &hourly})
	nextFour := (math.Floor(world2.View().Seconds/float64(sim.DayGameSeconds))+1)*float64(sim.DayGameSeconds) + 4*3600
	AdvanceTo(world2, nextFour+2*3600)
	if exp := world2.View().Experience; exp.Value != 20 || exp.Cap != 20 {
		t.Fatalf("hourly cap1 = %+v", exp)
	}
	AdvanceTo(world2, nextFour+float64(sim.DayGameSeconds)+2*3600)
	if exp := world2.View().Experience; exp.Value != 20 || exp.Cap != 20 {
		t.Fatalf("hourly cap2 = %+v", exp)
	}
	world2.Input.BuyTech = sp("bricks")
	world2.Tick()
	if exp := world2.View().Experience; exp.Value != 30 || exp.Cap != 30 {
		t.Fatalf("after bricks = %+v", exp)
	}

	// 旧 AGE III 存档超上限夹紧
	base := v048Age3Base(t, 100)
	noTech := base
	noTech.Tech = nil
	wNo := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &noTech})
	withBricks := base
	withBricks.Tech = &sim.TechState{Owned: []string{"bricks", "land1"}}
	wWith := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &withBricks})
	if v := wNo.View().Experience; v.Value != 20 || v.Cap != 20 {
		t.Fatalf("noTech view = %+v", v)
	}
	if savedVal := wNo.Save().Experience.Value; savedVal != 20 {
		t.Fatalf("noTech saved = %v", savedVal)
	}
	if v := wWith.View().Experience; v.Value != 30 || v.Cap != 30 {
		t.Fatalf("withBricks view = %+v", v)
	}
	if savedVal := wWith.Save().Experience.Value; savedVal != 30 {
		t.Fatalf("withBricks saved = %v", savedVal)
	}
}

func v048AllMilestones() []sim.MilestoneEntry {
	out := make([]sim.MilestoneEntry, 0, len(sim.MilestoneSpecs))
	for _, spec := range sim.MilestoneSpecs {
		out = append(out, sim.MilestoneEntry{ID: spec.ID, At: 1})
	}
	return out
}

func TestV048Age3MilestonesWorld(t *testing.T) {
	base := v048Age3Base(t, 0)
	camp := base.Sites[0].Coord
	base.Tech = &sim.TechState{Owned: []string{"land1", "bricks", "tool-forge", "machinery"}}
	base.Parcels = &[]int{0, 1}
	// 五座线路建筑与石院居所都已建成（动工时刻远在过去）（TS v0.4.16 十条 AGE III）
	built := []string{"stone-residence", "migrant-camp", "clay-pit", "iron-mine", "brick-kiln", "workshop"}
	for i, building := range built {
		base.Sites = append(base.Sites, sim.BuildSite{
			Building: building, Coord: sim.Neighbors(camp.Col, camp.Row)[i], StartedAt: fp(0), Workers: []sim.BuildWorker{},
		})
	}
	stock := base.Storage.Camp
	stock.Brick = 40
	stock.Tools = 30
	base.Storage.Camp = stock
	prior := []sim.MilestoneEntry{}
	for _, spec := range sim.MilestoneSpecs {
		if spec.Age < 3 {
			prior = append(prior, sim.MilestoneEntry{ID: spec.ID, At: 1})
		}
	}
	base.Chronicle = &sim.ChronicleState{Milestones: prior, Events: []sim.ChronicleEvent{}}
	world := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &base})
	world.Tick()
	after := world.View()
	age3IDs := []string{}
	for _, spec := range sim.MilestoneSpecs {
		if spec.Age == 3 {
			age3IDs = append(age3IDs, spec.ID)
		}
	}
	seen := map[string]bool{}
	for _, entry := range world.Save().Chronicle.Milestones {
		seen[entry.ID] = true
	}
	for _, id := range age3IDs {
		if !seen[id] {
			t.Fatalf("age3 milestone %s not done: %+v", id, world.Save().Chronicle.Milestones)
		}
	}
	age3Xp := float64(4 + 3 + 3 + 3 + 4 + 4 + 4 + 4 + 4 + 6)
	if after.Experience.Value != age3Xp {
		t.Fatalf("age3 milestone xp = %v want %v", after.Experience.Value, age3Xp)
	}
	gotGoals := []string{}
	for _, notice := range after.Experience.Notices {
		if notice.Reason == "milestone" {
			gotGoals = append(gotGoals, notice.Goal)
		}
	}
	// 变动队列只留 8 条：十条一帧结算，留住的是表序尾八条（TS v0.4.16）
	wantGoals := age3IDs[len(age3IDs)-8:]
	if len(gotGoals) != len(wantGoals) {
		t.Fatalf("milestone notices = %v want %v", gotGoals, wantGoals)
	}
	for i := range wantGoals {
		if gotGoals[i] != wantGoals[i] {
			t.Fatalf("milestone notices = %v want %v", gotGoals, wantGoals)
		}
	}
	world.Tick()
	if got := world.View().Experience.Value; got != age3Xp {
		t.Fatalf("repeat tick xp = %v", got)
	}
}

func TestV048CityGoalWorld(t *testing.T) {
	ready := v048Age3Base(t, 100)
	camp := ready.Sites[0].Coord
	ready.Parcels = &[]int{0, 1}
	ready.Tech = &sim.TechState{Owned: []string{
		"cabbage-head", "wheat-ear", "stone-residence", "bricks", "dig-stone",
		"tool-forge", "machinery", "stone-roads", "land1",
	}}
	nb := sim.Neighbors(camp.Col, camp.Row)[0]
	ready.Sites = append(ready.Sites, sim.BuildSite{
		Building: "stone-residence", Coord: nb, StartedAt: fp(0), Workers: []sim.BuildWorker{},
	})
	ready.Villagers = sim.VillagersAt(camp, ready.Seed, 0, 30)
	if len(ready.Villagers) < 30 {
		ready.Villagers = append(ready.Villagers, sim.VillagersAt(camp, ready.Seed, len(ready.Villagers), 30-len(ready.Villagers))...)
	}
	foundedAt := ready.Seconds - 100
	ready.Chronicle = &sim.ChronicleState{
		Milestones: v048AllMilestones(),
		FoundedAt:  &foundedAt,
		Events:     []sim.ChronicleEvent{},
	}
	missingCases := map[string]func(*sim.GameSave){
		"value99": func(s *sim.GameSave) { s.Experience.Value = sim.ExperienceMax - 1 },
		"cap90": func(s *sim.GameSave) {
			owned := []string{}
			for _, id := range s.Tech.Owned {
				if id != "stone-roads" {
					owned = append(owned, id)
				}
			}
			s.Tech = &sim.TechState{Owned: owned}
		},
		"people29":    func(s *sim.GameSave) { s.Villagers = s.Villagers[:29] },
		"noLandTech":  func(s *sim.GameSave) { s.Tech = &sim.TechState{Owned: techsWithout(s.Tech.Owned, "land1")} },
		"noStoneHome": func(s *sim.GameSave) { s.Sites = s.Sites[:len(s.Sites)-1] },
		"noBricks":    func(s *sim.GameSave) { s.Tech = &sim.TechState{Owned: techsWithout(s.Tech.Owned, "bricks")} },
		"noToolForge": func(s *sim.GameSave) { s.Tech = &sim.TechState{Owned: techsWithout(s.Tech.Owned, "tool-forge")} },
		"noMachinery": func(s *sim.GameSave) { s.Tech = &sim.TechState{Owned: techsWithout(s.Tech.Owned, "machinery")} },
	}
	for name, mutate := range missingCases {
		save := ready
		expCopy := *ready.Experience
		save.Experience = &expCopy
		save.Tech = &sim.TechState{Owned: append([]string(nil), ready.Tech.Owned...)}
		save.Villagers = append([]sim.Villager(nil), ready.Villagers...)
		save.Sites = append([]sim.BuildSite(nil), ready.Sites...)
		mutate(&save)
		w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
		w.Tick()
		if got := w.Save().Chronicle.CityCompletedAt; got != nil {
			t.Fatalf("%s should not complete: %v", name, *got)
		}
	}

	// 目标条：未建城前按里程碑；全达成后按 age；达成当拍记时间，后续 tick 与读档不变
	pending := ready
	prior := []sim.MilestoneEntry{}
	for _, spec := range sim.MilestoneSpecs {
		if spec.Age < 3 {
			prior = append(prior, sim.MilestoneEntry{ID: spec.ID, At: 1})
		}
	}
	pending.Chronicle = &sim.ChronicleState{Milestones: prior, FoundedAt: &foundedAt, Events: []sim.ChronicleEvent{}}
	pw := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &pending})
	if goal := pw.View().Goal; goal.Kind != "milestone" || goal.ID != "new-land" || goal.XP != 4 || goal.Progress != nil {
		t.Fatalf("pending goal = %+v", goal)
	}
	near := ready
	nearExp := *ready.Experience
	nearExp.Value = 99
	near.Experience = &nearExp
	near.Chronicle = &sim.ChronicleState{Milestones: v048AllMilestones(), FoundedAt: &foundedAt, Events: []sim.ChronicleEvent{}}
	nw := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &near})
	g := nw.View().Goal
	if g.Kind != "age" || g.Age == nil || g.Age.Current != 99 || g.Age.Target != 100 {
		t.Fatalf("near goal = %+v", g)
	}
	world := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &ready})
	if !world.View().CityGoal.Met || world.View().CityGoal.CompletedAt != nil {
		t.Fatalf("ready cityGoal = %+v exp=%+v villagers=%d sites=%d parcels=%v tech=%v",
			world.View().CityGoal, world.View().Experience, len(ready.Villagers), len(ready.Sites), ready.Parcels, ready.Tech)
	}
	world.Tick()
	completedAt := world.View().CityGoal.CompletedAt
	if completedAt == nil || *completedAt != world.View().Seconds {
		t.Fatalf("completedAt = %v seconds=%v", completedAt, world.View().Seconds)
	}
	if world.View().Goal.Kind != "founded" {
		t.Fatalf("goal after complete = %+v", world.View().Goal)
	}
	if saved := world.Save().Chronicle.CityCompletedAt; saved == nil || *saved != *completedAt {
		t.Fatalf("saved cityCompletedAt = %v", saved)
	}
	world.Tick()
	if second := world.View().CityGoal.CompletedAt; second == nil || *second != *completedAt {
		t.Fatalf("completedAt changed: %v", second)
	}
	reloaded := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: func() *sim.GameSave { s := world.Save(); return &s }()})
	if got := reloaded.View().CityGoal; got.CompletedAt == nil || *got.CompletedAt != *completedAt || !got.Met {
		t.Fatalf("reloaded cityGoal = %+v", got)
	}
}

func techsWithout(owned []string, id string) []string {
	out := []string{}
	for _, each := range owned {
		if each != id {
			out = append(out, each)
		}
	}
	return out
}

// 保留 fmt 引用占位（避免未使用时误删 import）。
var _ = fmt.Sprintf
