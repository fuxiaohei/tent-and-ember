package sim

// citygoals.go（TS core/cityGoals 1:1）：建城收尾条件——纯函数，只读世界读数。
// 100 经验的上限由 AGE III 的 8 张常规科技全买齐才抬到 100，所以 cap 满格也隐含 8 张全买。
// 其余条件单列，land1 / 第二块土地 / 石院居所 / 三张指定科技缺一不可。

// CityGoalFacts 是建城判定要的读数。
type CityGoalFacts struct {
	Value           float64
	Cap             float64
	People          int
	TechOwned       []string
	Parcels         []int
	StoneResidences int
}

var cityGoalRequiredTechs = []string{"bricks", "tool-forge", "machinery"}

// CityGoalMet 是建城条件是否全满足。
func CityGoalMet(facts CityGoalFacts) bool {
	if facts.Value < ExperienceMax || facts.Cap < ExperienceMax ||
		facts.People < CityGoalPopulation ||
		!containsString(facts.TechOwned, "land1") ||
		len(facts.Parcels) <= 1 ||
		facts.StoneResidences < 1 {
		return false
	}
	for _, id := range cityGoalRequiredTechs {
		if !containsString(facts.TechOwned, id) {
			return false
		}
	}
	return true
}
