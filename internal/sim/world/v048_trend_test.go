package world

import (
	"encoding/json"
	"testing"

	sim "tiny-town-go/internal/sim"
)

func v048FarmTown(t *testing.T, startSeconds float64) *GameWorld {
	t.Helper()
	save, _ := wtCampSave(t, startSeconds)
	probe := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	coord := wtFree(t, probe.View(), "plantation")
	fields := make([]sim.FarmField, 0, 6)
	neighbors := sim.Neighbors(coord.Col, coord.Row)
	for index := 0; index < 6 && index < len(neighbors); index++ {
		fields = append(fields, sim.FarmField{
			Coord:        neighbors[index],
			Home:         coord,
			Crop:         "berry",
			PlantedAt:    fp(0),
			Yield:        60,
			GrownSeconds: sim.CropGrowGameSeconds,
			RipenedAt:    fp(1),
			HarvestedAt:  nil,
			Collected:    0,
		})
	}
	workers := []sim.BuildWorker{}
	for _, villager := range save.Villagers {
		if len(workers) >= 2 {
			break
		}
		workers = append(workers, sim.BuildWorker{ID: villager.ID, ArriveAt: 0})
	}
	save.Sites = append(append([]sim.BuildSite(nil), save.Sites...), sim.BuildSite{
		Building: "plantation", Coord: coord, StartedAt: fp(0), Workers: workers, Paused: false,
	})
	save.Plantations = []sim.PlantationFarm{{
		Coord:        coord,
		Order:        []sim.TileCoord{},
		Fields:       fields,
		NextIndex:    0,
		PlantSeq:     6,
		Crop:         "berry",
		Stored:       0,
		PendingPlant: false,
		Harvest:      nil,
		LastAt:       0,
	}}
	return CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
}

func TestV048TrendNetRateWorld(t *testing.T) {
	world := v048FarmTown(t, 3000)
	AdvanceTo(world, 12*3600)
	noon := world.View()
	if noon.ResourceTrends.Food != "up" || noon.ResourceTrends.Wood != "flat" ||
		noon.ResourceTrends.Stone != "flat" || noon.ResourceTrends.Coin != "flat" {
		t.Fatalf("noon trends = food:%q wood:%q stone:%q coin:%q",
			noon.ResourceTrends.Food, noon.ResourceTrends.Wood, noon.ResourceTrends.Stone, noon.ResourceTrends.Coin)
	}
	AdvanceTo(world, 22*3600)
	if got := world.View().ResourceTrends.Food; got != "down" {
		t.Fatalf("night food trend = %q want down", got)
	}

	slotWorld := v048FarmTown(t, 3000)
	AdvanceTo(slotWorld, 18*3600+20*60)
	if got := slotWorld.View().ResourceTrends.Food; got != "up" {
		t.Fatalf("18:20 food trend = %q want up", got)
	}
	AdvanceTo(slotWorld, 18*3600+40*60)
	if got := slotWorld.View().ResourceTrends.Food; got != "down" {
		t.Fatalf("18:40 food trend = %q want down", got)
	}

	winter := float64(3*sim.DaysPerSeason) * sim.DayGameSeconds
	seed := uint32(77)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, StartSeconds: winter + sim.StartGameSeconds})
	PlaceCamp(w, nil)
	AdvanceTo(w, w.View().Seconds+3600)
	if got := w.View().ResourceTrends.Wood; got != "down" {
		t.Fatalf("winter wood trend = %q want down", got)
	}
}

func TestV048StorageTrendsContract(t *testing.T) {
	save, _ := wtCampSave(t, 3000)
	probe := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	view := probe.View()
	year := sim.CalendarAt(view.Festival.At).Year
	wantCost := sim.FestivalCostOf(len(view.Villagers), save.Seed, year)
	if view.Festival.Cost != wantCost {
		t.Fatalf("festival cost = %+v want %+v", view.Festival.Cost, wantCost)
	}
	// 旧档 trends 是旧结构，past/sampledAt 也不该写回新档
	raw, _ := json.Marshal(save)
	var obj map[string]any
	_ = json.Unmarshal(raw, &obj)
	storage := obj["storage"].(map[string]any)
	storage["past"] = map[string]any{"wood": 5, "stone": 1, "food": 2, "fish": 3}
	storage["trends"] = map[string]any{"wood": map[string]any{"shown": "up", "pending": nil}}
	oldRaw, _ := json.Marshal(obj)
	parsed, ok := sim.ParseSave(string(oldRaw))
	if !ok {
		t.Fatal("旧 trends 档应能解析")
	}
	parsedWorld := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &parsed})
	for _, kind := range sim.ResourceKinds {
		if got := parsedWorld.View().ResourceTrends.At(kind); got != "flat" {
			t.Fatalf("旧档 %s 趋势应为 flat，得到 %q", kind, got)
		}
	}
	out := parsedWorld.Save()
	outRaw, _ := json.Marshal(out)
	var outObj map[string]any
	_ = json.Unmarshal(outRaw, &outObj)
	outStorage := outObj["storage"].(map[string]any)
	if _, ok := outStorage["past"]; ok {
		t.Fatal("新档 storage 不该写 past")
	}
	if _, ok := outStorage["sampledAt"]; ok {
		t.Fatal("新档 storage 不该写 sampledAt")
	}
	if _, ok := outStorage["trends"]; !ok {
		t.Fatal("新档 storage 该写 trends")
	}
}
