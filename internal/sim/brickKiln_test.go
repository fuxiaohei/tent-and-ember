package sim

import "testing"

func brickWork(over func(*BrickKilnWork)) BrickKilnWork {
	work := BrickKilnWork{Coord: TileCoord{Col: 1, Row: 1}, RawWood: 10, RawClay: 10, LastAt: 0}
	if over != nil {
		over(&work)
	}
	return work
}

func TestBrickKilnTimingAndFetch(t *testing.T) {
	const hour = 3600.0
	day := StepBrick(brickWork(func(w *BrickKilnWork) { w.LastAt = 8 * hour }), 12.5*hour, 1)
	if day.RawWood != 8 || day.RawClay != 8 || day.Stored != 1 {
		t.Fatalf("day = %+v", day)
	}
	night := StepBrick(brickWork(func(w *BrickKilnWork) { w.LastAt = 20 * hour }), 23*hour, 1)
	if night.RawWood != 10 || night.RawClay != 10 || night.Stored != 0 || !closeTo(night.Progress, 1.0/3, 6) {
		t.Fatalf("night = %+v", night)
	}
	longNight := StepBrick(brickWork(func(w *BrickKilnWork) { w.LastAt = 20 * hour }), 29*hour, 1)
	if longNight.RawWood != 8 || longNight.RawClay != 8 || longNight.Stored != 1 {
		t.Fatalf("longNight = %+v", longNight)
	}
	noClay := StepBrick(brickWork(func(w *BrickKilnWork) { w.RawClay = 1; w.LastAt = 8 * hour }), 14*hour, 1)
	noWood := StepBrick(brickWork(func(w *BrickKilnWork) { w.RawWood = 1; w.LastAt = 8 * hour }), 14*hour, 1)
	full := StepBrick(brickWork(func(w *BrickKilnWork) { w.Stored = GatherCapacity; w.LastAt = 8 * hour }), 14*hour, 1)
	if noClay.RawClay != 1 || noClay.Progress != 0 || noClay.LastAt != 14*hour ||
		noWood.RawWood != 1 || noWood.Progress != 0 || full.Progress != 0 || full.Stored != GatherCapacity {
		t.Fatalf("blocked: %+v %+v %+v", noClay, noWood, full)
	}
	state := brickWork(func(w *BrickKilnWork) { w.LastAt = 5 })
	if got := StepBrick(state, 5, 1); got != state {
		t.Fatal("同一时刻应原样交回")
	}

	pick := func(work BrickKilnWork, wood, clay bool) string {
		kind, ok := PickBrickFetchKind(work, BrickFetchable{Wood: wood, Clay: clay})
		if !ok {
			return ""
		}
		return kind
	}
	if got := pick(brickWork(func(w *BrickKilnWork) { w.RawWood = 5; w.RawClay = 3 }), true, true); got != "clay" {
		t.Fatalf("low = %q", got)
	}
	if got := pick(brickWork(func(w *BrickKilnWork) { w.RawWood = 5; w.RawClay = 5 }), true, true); got != "wood" {
		t.Fatalf("tie = %q", got)
	}
	if got := pick(brickWork(func(w *BrickKilnWork) { w.RawWood = SmokehouseFetchAt; w.RawClay = 4 }), true, true); got != "clay" {
		t.Fatalf("overGate = %q", got)
	}
	if got := pick(brickWork(func(w *BrickKilnWork) { w.RawWood = 1; w.RawClay = 4 }), false, true); got != "clay" {
		t.Fatalf("noSource = %q", got)
	}
	if got := pick(brickWork(func(w *BrickKilnWork) { w.RawWood = SmokehouseFetchAt; w.RawClay = 4 }), true, false); got != "" {
		t.Fatalf("onlyOverGate = %q", got)
	}
	if got := pick(brickWork(nil), true, true); got != "" {
		t.Fatalf("full = %q", got)
	}
}
