package sim

import "testing"

func snowSteps(level float64, count int, snowing bool) float64 {
	for i := 0; i < count; i++ {
		level = StepSnowLevel(level, snowing)
	}
	return level
}

func TestStepSnowLevel(t *testing.T) {
	if got := snowSteps(0, 21, true); got != 0.2 {
		t.Fatalf("filled = %v", got)
	}
	if got := snowSteps(0, 40, true); got != 0.2 {
		t.Fatalf("over = %v", got)
	}
	if got := snowSteps(0.2, 7, false); got != 0 {
		t.Fatalf("melted = %v", got)
	}
	if got := StepSnowLevel(0.01, false); got != 0 {
		t.Fatalf("floor = %v", got)
	}
	if got := StepSnowLevel(0.05, true); !(got > 0.05) {
		t.Fatalf("kept = %v", got)
	}
	_ = closeTo
}

func TestSnowCoveredAt(t *testing.T) {
	items := make([]SnowCoverItem, 24)
	for i := range items {
		items[i] = SnowCoverItem{X: float64(i) * 0.37, Z: float64(i) * -0.19}
	}
	covered := func(year int, level float64) int {
		n := 0
		for _, item := range items {
			if SnowCoveredAt(SnowCoverStamp{Seed: 7, Year: year, Level: level}, "tree", item) {
				n++
			}
		}
		return n
	}
	if covered(3, 0) != 0 || covered(3, 1) != 24 {
		t.Fatalf("empty/full = %d/%d", covered(3, 0), covered(3, 1))
	}
	partial := covered(3, 0.5)
	if !(partial > 0 && partial < 24) {
		t.Fatalf("partial = %d", partial)
	}
	if SnowCoveredAt(SnowCoverStamp{Seed: 7, Year: 3, Level: 1}, "tree", SnowCoverItem{X: 1.5, Z: -0.25, Young: true}) {
		t.Fatal("幼林不该盖雪")
	}
	rerolled := false
	for _, item := range items {
		if SnowCoveredAt(SnowCoverStamp{Seed: 7, Year: 3, Level: 0.5}, "tree", item) !=
			SnowCoveredAt(SnowCoverStamp{Seed: 7, Year: 4, Level: 0.5}, "tree", item) {
			rerolled = true
			break
		}
	}
	if !rerolled {
		t.Fatal("换年应重新摇")
	}
}
