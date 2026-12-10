package sim

// efficiency_test.go（TS test/core/efficiency.test.ts 1:1 翻译）：满编摊分 / 对口 / 到岗口径。

import "testing"

func TestEfficiencyOf(t *testing.T) {
	// 一定对口伐木场 / 一定不对口的种子：扫固定的前 200 个
	var matched, plain []uint32
	for seed := uint32(1); seed <= 200; seed++ {
		if TraitMatches(TraitOf(seed), "lumber-camp") {
			matched = append(matched, seed)
		} else {
			plain = append(plain, seed)
		}
	}
	if len(matched) == 0 || len(plain) == 0 {
		t.Fatal("扫 200 个种子没凑齐对口/不对口")
	}
	axer := Villager{ID: 1, Name: "V1", Seed: matched[0], Home: TileCoord{Col: 1, Row: 1}, Mood: 60}
	other := Villager{ID: 2, Name: "V2", Seed: plain[0], Home: TileCoord{Col: 1, Row: 1}, Mood: 60}

	got := map[string]float64{
		"empty":       EfficiencyOf("lumber-camp", nil, []Villager{axer}, 10, nil),
		"enRoute":     EfficiencyOf("lumber-camp", []BuildWorker{{ID: 1, ArriveAt: 50}}, []Villager{axer}, 10, nil),
		"matched":     EfficiencyOf("lumber-camp", []BuildWorker{{ID: 1, ArriveAt: 0}}, []Villager{axer}, 10, nil),
		"plain":       EfficiencyOf("lumber-camp", []BuildWorker{{ID: 2, ArriveAt: 0}}, []Villager{other}, 10, nil),
		"mixed":       EfficiencyOf("lumber-camp", []BuildWorker{{ID: 1, ArriveAt: 0}, {ID: 2, ArriveAt: 0}}, []Villager{axer, other}, 10, nil),
		"halfArrived": EfficiencyOf("lumber-camp", []BuildWorker{{ID: 1, ArriveAt: 0}, {ID: 2, ArriveAt: 50}}, []Villager{axer, other}, 10, nil),
		"factor":      WorkerFactor("lumber-camp", axer, 1),
	}
	want := map[string]float64{
		"empty":       0,
		"enRoute":     0,
		"matched":     TraitMatchBonus / 2,
		"plain":       0.5,
		"mixed":       (1 + TraitMatchBonus) / 2,
		"halfArrived": TraitMatchBonus / 2,
		"factor":      TraitMatchBonus,
	}
	for key, w := range want {
		if got[key] != w {
			t.Errorf("%s = %v ≠ %v", key, got[key], w)
		}
	}
}
