package game

import (
	"testing"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
)

func gdCityReadySave(t *testing.T) sim.GameSave {
	t.Helper()
	seed := uint32(11)
	stock := sim.ResourceStock{
		Wood: 10000, Stone: 10000, Food: 10000, Fish: 10000,
		Plank: 10000, SmokedFish: 10000, Coin: 10000,
		Clay: 10000, Brick: 10000, Metal: 10000, Tools: 10000,
	}
	w := world.CreateGameWorld(world.GameWorldOptions{
		Frame: sim.GridFrame, Seed: &seed, StartSeconds: 3000, Resources: &stock,
	})
	camp := gdPlaceCamp(t, w)
	save := w.Save()
	exp := sim.ExperienceState{Value: sim.ExperienceMax, Age: 3, SettledAt: save.Seconds}
	save.Experience = &exp
	save.Tech = &sim.TechState{Owned: []string{
		"cabbage-head", "wheat-ear", "stone-residence", "bricks", "dig-stone",
		"tool-forge", "machinery", "stone-roads", "land1",
	}}
	parcels := []int{0, 1}
	save.Parcels = &parcels
	nb := sim.Neighbors(camp.Col, camp.Row)[0]
	save.Sites = append(save.Sites, sim.BuildSite{
		Building: "stone-residence", Coord: nb, StartedAt: gdPtr(0.0), Workers: []sim.BuildWorker{},
	})
	save.Villagers = sim.VillagersAt(camp, save.Seed, 0, 30)
	foundedAt := save.Seconds - 100
	allDone := make([]sim.MilestoneEntry, 0, len(sim.MilestoneSpecs))
	for _, spec := range sim.MilestoneSpecs {
		allDone = append(allDone, sim.MilestoneEntry{ID: spec.ID, At: 1})
	}
	save.Chronicle = &sim.ChronicleState{
		Milestones: allDone, FoundedAt: &foundedAt, CityCompletedAt: nil,
		Events: []sim.ChronicleEvent{},
	}
	save.Consumption.LastMealAt = save.Seconds
	return save
}

func TestDriverCityCompletedEvent(t *testing.T) {
	save := gdCityReadySave(t)
	var events []GameEvent
	driver := NewGameDriver(GameDriverOptions{
		Frame: sim.GridFrame, Save: &save,
		OnEvent: func(ev GameEvent) { events = append(events, ev) },
	})
	if driver.View().CityGoal.CompletedAt != nil {
		t.Fatal("initial completedAt should be nil")
	}
	driver.Step(0)
	count := 0
	for _, ev := range events {
		if _, ok := ev.(CityCompletedEvent); ok {
			count++
		}
	}
	if count != 1 || driver.View().CityGoal.CompletedAt == nil {
		t.Fatalf("city-completed events = %d goal=%+v", count, driver.View().CityGoal)
	}
	driver.Step(0)
	count = 0
	for _, ev := range events {
		if _, ok := ev.(CityCompletedEvent); ok {
			count++
		}
	}
	if count != 1 {
		t.Fatalf("repeat tick emitted city-completed: %d", count)
	}
	// 读档不补弹：已完成的档初始 lastCityCompletedAt 对齐
	saved := driver.SaveGame()
	var reloadedEvents []GameEvent
	reloaded := NewGameDriver(GameDriverOptions{
		Frame: sim.GridFrame, Save: &saved,
		OnEvent: func(ev GameEvent) { reloadedEvents = append(reloadedEvents, ev) },
	})
	reloaded.Step(0)
	for _, ev := range reloadedEvents {
		if _, ok := ev.(CityCompletedEvent); ok {
			t.Fatal("reload should not re-emit city-completed")
		}
	}
}
