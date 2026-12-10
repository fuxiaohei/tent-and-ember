package sim

// mood_test.go（TS test/core/mood.test.ts 1:1 翻译）：基准线 / 步进 / 抖动 / 四档。

import (
	"math"
	"testing"
)

// 一定对口渔场 / 一定乐天 / 一定斧手（普通、不对口渔场）的种子：扫固定的前 200 个。
func moodSeeds(t *testing.T) (fisher, optimist, plain uint32) {
	t.Helper()
	for seed := uint32(1); seed <= 200; seed++ {
		switch {
		case TraitOf(seed) == "optimist" && optimist == 0:
			optimist = seed
		case TraitMatches(TraitOf(seed), "fishery") && fisher == 0:
			fisher = seed
		case TraitOf(seed) == "axer" && plain == 0:
			plain = seed
		}
	}
	if fisher == 0 || optimist == 0 || plain == 0 {
		t.Fatalf("扫 200 个种子没凑齐三类：%d %d %d", fisher, optimist, plain)
	}
	return fisher, optimist, plain
}

func TestMoodBaseOf(t *testing.T) {
	fisher, optimist, plain := moodSeeds(t)
	villager := func(seed uint32) Villager {
		return Villager{ID: 1, Name: "V", Seed: seed, Home: TileCoord{}, Mood: 60}
	}
	fishery := PlaceableBuilding("fishery")
	quarry := PlaceableBuilding("quarry")

	got := map[string]float64{
		"fisherIdle":    MoodBaseOf(villager(fisher), nil),
		"fisherMatched": MoodBaseOf(villager(fisher), &fishery),
		"fisherWrong":   MoodBaseOf(villager(fisher), &quarry),
		"optimist":      MoodBaseOf(villager(optimist), nil),
		"plain":         MoodBaseOf(villager(plain), nil),
	}
	want := map[string]float64{
		"fisherIdle":    60,
		"fisherMatched": 60 + MoodMatchBonus,
		"fisherWrong":   60,
		"optimist":      70,
		"plain":         60,
	}
	for key, w := range want {
		if got[key] != w {
			t.Errorf("%s = %v ≠ %v", key, got[key], w)
		}
	}
}

func TestMoodHourOf(t *testing.T) {
	got := map[string]float64{
		"starved":          MoodHourOf(60, 60, 1, 0, 0),
		"frozenAndStarved": MoodHourOf(60, 60, 1, 1, 0),
		"half":             MoodHourOf(60, 60, 0.5, 0, 0),
		// 有缺额就不回升：低于基准也只往下
		"hungryBelow":   MoodHourOf(50, 60, 1, 0, 0),
		"recoverUp":     MoodHourOf(50, 60, 0, 0, 0),
		"recoverDown":   MoodHourOf(70, 60, 0, 0, 0),
		"settled":       MoodHourOf(60, 60, 0, 0, 0),
		"ceiling":       MoodHourOf(99, 100, 0, 0, 0),
		"floor":         MoodHourOf(3, 60, 1, 0, 0),
		"jittered":      MoodHourOf(60, 60, 0, 0, 1),
		"jitterCeiling": MoodHourOf(100, 100, 0, 0, 1),
		"jitterFloor":   MoodHourOf(3, 60, 1, 0, -1),
	}
	want := map[string]float64{
		"starved":          60 - MoodDrop,
		"frozenAndStarved": 60 - 2*MoodDrop,
		"half":             60 - MoodDrop/2,
		"hungryBelow":      50 - MoodDrop,
		"recoverUp":        52,
		"recoverDown":      69,
		"settled":          60,
		"ceiling":          100,
		"floor":            0,
		"jittered":         61,
		"jitterCeiling":    100,
		"jitterFloor":      0,
	}
	for key, w := range want {
		if got[key] != w {
			t.Errorf("%s = %v ≠ %v", key, got[key], w)
		}
	}
}

func TestMoodJitterAt(t *testing.T) {
	first := MoodJitterAt(7, 3600, 1)
	samples := []float64{
		MoodJitterAt(7, 3600, 1),
		MoodJitterAt(7, 7200, 1),
		MoodJitterAt(7, 3600, 2),
		MoodJitterAt(8, 3600, 1),
	}
	if samples[0] != first {
		t.Error("同拍同人该同结果")
	}
	if MoodJitterAt(7, 7200, 1) == first {
		t.Error("换拍该变")
	}
	if MoodJitterAt(7, 3600, 2) == first {
		t.Error("换人该变")
	}
	for _, value := range samples {
		if math.Abs(value) > MoodJitterAmp {
			t.Errorf("抖动 %v 超 ±%v", value, MoodJitterAmp)
		}
	}
}

func TestMoodBandOf(t *testing.T) {
	cases := map[float64]MoodBand{
		100:  MoodCheerful,
		75:   MoodCheerful,
		74.5: MoodSteady,
		40:   MoodSteady,
		39.5: MoodDownBand,
		20.5: MoodDownBand,
		20:   MoodLeaving,
		0:    MoodLeaving,
	}
	for mood, want := range cases {
		if got := MoodBandOf(mood); got != want {
			t.Errorf("moodBandOf(%v) = %s ≠ %s", mood, got, want)
		}
	}
}
