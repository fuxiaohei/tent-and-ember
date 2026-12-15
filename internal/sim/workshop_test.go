package sim

import "testing"

func toolWork(over func(*WorkshopWork)) WorkshopWork {
	work := WorkshopWork{Coord: TileCoord{Col: 1, Row: 1}, RawWood: 10, RawMetal: 10, LastAt: 0}
	if over != nil {
		over(&work)
	}
	return work
}

func TestWorkshopTimingAndFetch(t *testing.T) {
	const hour = 3600.0
	day := StepTool(toolWork(func(w *WorkshopWork) { w.LastAt = 8 * hour }), 12.5*hour, 1)
	if day.RawWood != 8 || day.RawMetal != 8 || day.Stored != 1 {
		t.Fatalf("day = %+v", day)
	}
	night := StepTool(toolWork(func(w *WorkshopWork) { w.LastAt = 20 * hour }), 23*hour, 1)
	if night.RawWood != 10 || night.RawMetal != 10 || night.Stored != 0 || !closeTo(night.Progress, 1.0/3, 6) {
		t.Fatalf("night = %+v", night)
	}
	longNight := StepTool(toolWork(func(w *WorkshopWork) { w.LastAt = 20 * hour }), 29*hour, 1)
	if longNight.RawWood != 8 || longNight.RawMetal != 8 || longNight.Stored != 1 {
		t.Fatalf("longNight = %+v", longNight)
	}
	noMetal := StepTool(toolWork(func(w *WorkshopWork) { w.RawMetal = 1; w.LastAt = 8 * hour }), 14*hour, 1)
	full := StepTool(toolWork(func(w *WorkshopWork) { w.Stored = GatherCapacity; w.LastAt = 8 * hour }), 14*hour, 1)
	if noMetal.RawMetal != 1 || noMetal.Progress != 0 || noMetal.LastAt != 14*hour || full.Progress != 0 {
		t.Fatalf("blocked: %+v %+v", noMetal, full)
	}
	state := toolWork(func(w *WorkshopWork) { w.LastAt = 5 })
	if got := StepTool(state, 5, 1); got != state {
		t.Fatal("同一时刻应原样交回")
	}
	pick := func(work WorkshopWork, wood, metal bool) string {
		kind, ok := PickToolFetchKind(work, ToolFetchable{Wood: wood, Metal: metal})
		if !ok {
			return ""
		}
		return kind
	}
	if got := pick(toolWork(func(w *WorkshopWork) { w.RawWood = 5; w.RawMetal = 3 }), true, true); got != "metal" {
		t.Fatalf("low = %q", got)
	}
	if got := pick(toolWork(func(w *WorkshopWork) { w.RawWood = 5; w.RawMetal = 5 }), true, true); got != "wood" {
		t.Fatalf("tie = %q", got)
	}
	if got := pick(toolWork(func(w *WorkshopWork) { w.RawWood = SmokehouseFetchAt; w.RawMetal = 4 }), true, true); got != "metal" {
		t.Fatalf("over = %q", got)
	}
	if got := pick(toolWork(func(w *WorkshopWork) { w.RawWood = 1; w.RawMetal = 4 }), false, true); got != "metal" {
		t.Fatalf("poor = %q", got)
	}
	if got := pick(toolWork(func(w *WorkshopWork) { w.RawWood = SmokehouseFetchAt; w.RawMetal = 4 }), true, false); got != "" {
		t.Fatalf("none = %q", got)
	}
}
