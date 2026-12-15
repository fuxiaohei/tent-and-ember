package sim

import "testing"

func TestCityGoalMet(t *testing.T) {
	ready := CityGoalFacts{
		Value: ExperienceMax, Cap: ExperienceMax, People: CityGoalPopulation,
		TechOwned: []string{"land1", "bricks", "tool-forge", "machinery"},
		Parcels:   []int{0, 1}, StoneResidences: 1,
	}
	without := func(id string) []string {
		out := []string{}
		for _, each := range ready.TechOwned {
			if each != id {
				out = append(out, each)
			}
		}
		return out
	}
	cases := map[string]CityGoalFacts{
		"ready":       ready,
		"value99":     func() CityGoalFacts { f := ready; f.Value = ExperienceMax - 1; return f }(),
		"cap99":       func() CityGoalFacts { f := ready; f.Cap = ExperienceMax - 1; return f }(),
		"people29":    func() CityGoalFacts { f := ready; f.People = CityGoalPopulation - 1; return f }(),
		"noLand":      func() CityGoalFacts { f := ready; f.TechOwned = without("land1"); return f }(),
		"locked":      func() CityGoalFacts { f := ready; f.Parcels = []int{0}; return f }(),
		"noStone":     func() CityGoalFacts { f := ready; f.StoneResidences = 0; return f }(),
		"noBricks":    func() CityGoalFacts { f := ready; f.TechOwned = without("bricks"); return f }(),
		"noForge":     func() CityGoalFacts { f := ready; f.TechOwned = without("tool-forge"); return f }(),
		"noMachinery": func() CityGoalFacts { f := ready; f.TechOwned = without("machinery"); return f }(),
		"empty":       CityGoalFacts{Cap: 20},
	}
	for name, facts := range cases {
		if got, want := CityGoalMet(facts), name == "ready"; got != want {
			t.Errorf("%s = %v want %v", name, got, want)
		}
	}
}
