package world

import (
	"testing"

	sim "tiny-town-go/internal/sim"
)

func TestMoodProbe(t *testing.T) {
	seed := uint32(1)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, Name: "probe"})
	spot, ok := FreeSpot(w.View(), "base-camp")
	if !ok {
		t.Fatal("no camp spot")
	}
	PlaceCamp(w, &spot)
	for step := 0; step < 12; step++ {
		w.Input.RealSeconds = 2.4
		w.Tick()
		v := w.View()
		moods := []float64{}
		ls := []float64{}
		for _, p := range v.Villagers {
			moods = append(moods, p.Mood)
			if p.LeavingSince != nil {
				ls = append(ls, *p.LeavingSince)
			}
		}
		t.Logf("step=%d sec=%.0f n=%d food=%.2f wood=%.2f moods=%v leaving=%v meal=%+v",
			step+1, v.Seconds, len(v.Villagers), v.Storage.Food, v.Storage.Wood, moods, ls, v.Meal)
	}
}
