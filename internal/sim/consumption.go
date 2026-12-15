package sim

// 消耗（TS core/consumption 1:1）：人口按勾选的口粮吃饭、冬天烧柴；建筑日常维护按天吃木石。
// 只产数据，不碰仓储；世界按这里算出的数量统一从营地与仓库扣。
// 熏鱼 1 条折 SmokedFishMealValue 份口粮：抽取权重与实际扣账都按这个价值。

import (
	"math"
	"slices"
)

// consumptionSeedSalt 是食物 / 鱼按各自余量加权抽取的盐：换一档不会和别的随机域撞在一起。
const consumptionSeedSalt = 8377

// MealKind 是能当口粮的三种货物之一。
type MealKind = string

// MealKinds 是能当口粮的三种货物：顺序就是面板里的行序与补着吃的顺序。
var MealKinds = []string{"food", "fish", "smoked-fish"}

// MealValue 是一份口粮值多少：食物 / 鱼 1，熏鱼按 3 份算。
var MealValue = map[string]float64{"food": 1, "fish": 1, "smoked-fish": SmokedFishMealValue}

// DefaultMealKinds 是默认口粮：只吃食物与鱼，熏鱼留给商队。
var DefaultMealKinds = []string{"food", "fish"}

// MealTally 是一餐的消耗与缺口。
type MealTally struct {
	Food       float64 `json:"food"`
	Fish       float64 `json:"fish"`
	SmokedFish float64 `json:"smokedFish"` // 实际吃掉的熏鱼条数（可以带小数）
	Wood       float64 `json:"wood"`
	Unfed      float64 `json:"unfed"` // 这一餐缺的食物份数（按人 × 每份计算，可以带小数）
	Cold       float64 `json:"cold"`  // 这一餐冬天缺的柴火份数
}

// EmptyMealTally 是空的一餐：开局与没有居民时用。
var EmptyMealTally = MealTally{}

// PersonMiss 是一顿里一个人的缺额：没吃到的份额 / 没烧到的柴（v0.4.0）。
type PersonMiss struct {
	Unfed float64 `json:"unfed"`
	Cold  float64 `json:"cold"`
}

// MealResult 是一餐跑完的库存与账目。
type MealResult struct {
	Stock ResourceStock `json:"stock"`
	Tally MealTally     `json:"tally"`
	// People 是按人头逐个记的缺额（v0.4.0）：合计恒等于 tally 的 Unfed / Cold。
	People []PersonMiss `json:"people"`
}

// PeopleSeedSalt 是「第几个人是哪个村民」的置换盐：与吃哪种的抽取分开（v0.4.0）。
const PeopleSeedSalt = 5231

// MealPeopleOf 第几个人是哪个村民：另一条随机序列摇的置换，同餐同结果（TS mealPeopleOf）。
func MealPeopleOf(mapSeed uint32, mealIndex int, ids []int) []int {
	return Shuffle(ids, Mulberry32(MixSeed(mapSeed, uint32(mealIndex), PeopleSeedSalt)))
}

// NormalizeMealChoices 收成合法集合：只留口粮、去重、按 MealKinds 序；空 / 缺省 / 全非法按默认（至少一种）。
func NormalizeMealChoices(choices []string) []string {
	if choices == nil {
		return DefaultMealKinds
	}
	kept := make([]string, 0, len(MealKinds))
	for _, kind := range MealKinds {
		if slices.Contains(choices, kind) {
			kept = append(kept, kind)
		}
	}
	if len(kept) > 0 {
		return kept
	}
	return DefaultMealKinds
}

// ToggleMealChoice 开 / 关一种口粮；关最后一种原样交回（至少留一种）。
func ToggleMealChoice(choices []string, kind string) []string {
	on := slices.Contains(choices, kind)
	if on && len(choices) == 1 {
		return choices
	}
	var next []string
	if on {
		next = make([]string, 0, len(choices)-1)
		for _, each := range choices {
			if each != kind {
				next = append(next, each)
			}
		}
	} else {
		next = make([]string, 0, len(choices)+1)
		next = append(next, choices...)
		next = append(next, kind)
	}
	return NormalizeMealChoices(next)
}

// PickMealKind 按勾选种类的价值抽这一餐吃哪种：权重是 stock[kind] * MealValue[kind]，
// 没勾 / 没货的权重自然是 0；全都抽不出返回 false。
func PickMealKind(stock ResourceStock, roll float64, choices []string) (string, bool) {
	total := 0.0
	for _, kind := range choices {
		total += stock.At(kind) * MealValue[kind]
	}
	if !(total > 0) {
		return "", false
	}
	point := roll * total
	for _, kind := range choices {
		value := stock.At(kind) * MealValue[kind]
		if point < value {
			return kind, true
		}
		point -= value
	}
	if len(choices) == 0 {
		return "", false
	}
	return choices[len(choices)-1], true
}

// MealRng 是某一餐的随机序列：同一局、同一餐永远一样，方便回放与测试。
func MealRng(mapSeed uint32, mealIndex int) func() float64 {
	return Mulberry32(MixSeed(mapSeed, u32(int64(mealIndex)), u32(int64(consumptionSeedSalt))))
}

// ConsumeCycle 跑一顿饭：按人头依次抽勾选的口粮，冬天顺带扣木材。
// share 是这一轮每人吃几份（整餐 1，按小时结算是 1/12 或冬天 1/8）；
// fuelShare 是这一轮每人烧几份（每人 8 小时 1 点，按小时结算就是 1/8），与 share 相同时柴火同份额。
// 每抽完一个人就扣一份，后面的人按新的余量算权重；抽中的不够一份就吃光它，
// 剩下的份数按 MealKinds 序找其余勾选的种类补，都没了记 unfed。
func ConsumeCycle(stock ResourceStock, people int, winter bool, rng func() float64, share, fuelShare float64, choices []string, fuelRate float64) MealResult {
	next := stock
	food := 0.0
	fish := 0.0
	smokedFish := 0.0
	wood := 0.0
	unfed := 0.0
	cold := 0.0
	count := max(0, people)
	portion := math.Max(0, share)
	fuelPortion := math.Max(0, fuelShare) * fuelRate // 柴火倍率（年景）：只乘柴火不动口粮（v0.4.0）
	misses := make([]PersonMiss, 0, count)

	// eatFrom 从一种口粮里吃掉尽量多的份数：交回还缺多少份。
	eatFrom := func(kind string, needed float64) float64 {
		value := MealValue[kind]
		take := math.Min(needed, next.At(kind)*value)
		if take <= 0 {
			return needed
		}
		next = next.With(kind, next.At(kind)-take/value)
		if kind == "food" {
			food += take
		} else if kind == "fish" {
			fish += take
		} else {
			smokedFish += take / value
		}
		return needed - take
	}

	for index := 0; index < count; index++ {
		needed := portion
		if picked, ok := PickMealKind(next, rng(), choices); ok {
			needed = eatFrom(picked, needed)
			for _, kind := range choices {
				if needed <= 0 {
					break
				}
				if kind == picked {
					continue
				}
				needed = eatFrom(kind, needed)
			}
		}
		if needed > 0 {
			unfed += needed
		}

		missedCold := 0.0
		if winter {
			fuel := fuelPortion
			if next.At("wood") > 0 {
				burned := math.Min(fuel, next.At("wood"))
				next = next.With("wood", next.At("wood")-burned)
				wood += burned
				fuel -= burned
			}
			if fuel > 0 {
				cold += fuel
			}
			missedCold = fuel
		}
		misses = append(misses, PersonMiss{Unfed: math.Max(needed, 0), Cold: missedCold})
	}

	return MealResult{Stock: next, Tally: MealTally{Food: food, Fish: fish, SmokedFish: smokedFish, Wood: wood, Unfed: unfed, Cold: cold}, People: misses}
}

// UpkeepCostOf 是 n 座建成建筑一天的维护费：木头 n 点、石头 n/2 向上取整（不算 0.5）。
// AGE1 只收木头，AGE2 起加石头。只数已经建成的（含营地），工地不算。
func UpkeepCostOf(buildings, age int) ResourceStock {
	count := max(0, buildings)
	stone := 0.0
	if age >= 2 {
		stone = math.Ceil(float64(count) / 2)
	}
	return ResourceStock{Wood: float64(count), Stone: stone}
}

// DailyConsumption 是一整天的消耗：口粮按「份」算（1 份 = 1 食物 / 1 鱼），木含维护与冬季柴火。
type DailyConsumption struct {
	Meals float64 `json:"meals"`
	Wood  float64 `json:"wood"`
	Stone float64 `json:"stone"`
}

// DailyConsumptionOf 是当前季节一整天的消耗：口粮按人头摊（平时 12h 一份、冬天 8h 一份），
// 木 = 维护 + 冬季柴火（每人 8h 一点，fuelRate 是年景柴火倍率），石 = 维护（AGE2 起）。
// 人数 / 建筑数先向下取整。
func DailyConsumptionOf(people, buildings int, winter bool, age int, fuelRate float64) DailyConsumption {
	count := max(0, people)
	upkeep := UpkeepCostOf(buildings, age)
	mealSeconds := float64(VillagerMealGameSeconds)
	if winter {
		mealSeconds = VillagerWinterMealGameSeconds
	}
	meals := float64(count) * (DayGameSeconds / mealSeconds)
	fuel := 0.0
	if winter {
		fuel = float64(count) * (DayGameSeconds / VillagerFuelGameSeconds) * fuelRate
	}
	return DailyConsumption{Meals: meals, Wood: upkeep.Wood + fuel, Stone: upkeep.Stone}
}

// WinterConsumptionOf 是过冬总量：days 天都按冬季速率算，0 天全 0。
func WinterConsumptionOf(people, buildings, days, age int, fuelRate float64) DailyConsumption {
	daily := DailyConsumptionOf(people, buildings, true, age, fuelRate)
	span := max(0, days)
	return DailyConsumption{Meals: daily.Meals * float64(span), Wood: daily.Wood * float64(span), Stone: daily.Stone * float64(span)}
}
