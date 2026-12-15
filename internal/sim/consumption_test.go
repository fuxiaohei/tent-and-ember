package sim

import (
	"slices"
	"testing"
)

// 镜像 TS test/core/consumption.test.ts（rev 5b450ca）。

// consumptionFixedRng 镜像 TS 测试的 fixedRng：永远交回同一个数。
func consumptionFixedRng(value float64) func() float64 {
	return func() float64 { return value }
}

func TestConsumptionPickMealKindWeighted(t *testing.T) {
	// 按食物 / 鱼余量加权抽，单边为 0 时必选另一边，两边都空返回 null
	// 以下 TS 均省略 choices（缺省 = MEAL_KINDS）；Go 显式传 MealKinds
	balanced := ResourceStock{Food: 90, Fish: 10}
	if got, ok := PickMealKind(balanced, 0.5, MealKinds); !ok || got != "food" {
		t.Fatalf("pickMealKind(balanced, 0.5) = %q,%v，期望 food", got, ok)
	}
	if got, ok := PickMealKind(balanced, 0.95, MealKinds); !ok || got != "fish" {
		t.Fatalf("pickMealKind(balanced, 0.95) = %q,%v，期望 fish", got, ok)
	}
	if got, ok := PickMealKind(ResourceStock{Food: 1}, 0.999, MealKinds); !ok || got != "food" {
		t.Fatalf("只有食物时应选 food，得到 %q,%v", got, ok)
	}
	if got, ok := PickMealKind(ResourceStock{Fish: 1}, 0, MealKinds); !ok || got != "fish" {
		t.Fatalf("只有鱼时应选 fish，得到 %q,%v", got, ok)
	}
	if got, ok := PickMealKind(ResourceStock{}, 0.5, MealKinds); ok || got != "" {
		t.Fatalf("两边都空应交回 null，得到 %q,%v", got, ok)
	}
}

func TestConsumptionDeductPerPerson(t *testing.T) {
	// 按人头逐个扣食物 / 鱼；库存不足时只扣到 0 并记下没吃上的人
	// TS 缺省 share=1、fuelShare=share、choices=MEAL_KINDS
	mixed := ConsumeCycle(ResourceStock{Food: 2, Fish: 2}, 4, false, consumptionFixedRng(0), 1, 1, MealKinds, 1)
	if mixed.Tally != (MealTally{Food: 2, Fish: 2}) {
		t.Fatalf("mixed.tally = %+v", mixed.Tally)
	}
	if mixed.Stock.At("food") != 0 || mixed.Stock.At("fish") != 0 {
		t.Fatalf("mixed.stock 应扣光，得到 %+v", mixed.Stock)
	}

	short := ConsumeCycle(ResourceStock{Food: 2}, 4, false, consumptionFixedRng(0.5), 1, 1, MealKinds, 1)
	if short.Tally != (MealTally{Food: 2, Unfed: 2}) {
		t.Fatalf("short.tally = %+v", short.Tally)
	}
	if short.Stock.At("food") != 0 {
		t.Fatalf("short.stock.food = %v，期望 0", short.Stock.At("food"))
	}
}

func TestConsumptionWinterWood(t *testing.T) {
	// 冬天按人头扣木材，不够时记下没柴的人；非冬天不动木材
	winter := ConsumeCycle(ResourceStock{Food: 4, Wood: 3}, 4, true, consumptionFixedRng(0.5), 1, 1, MealKinds, 1)
	if winter.Tally != (MealTally{Food: 4, Wood: 3, Cold: 1}) {
		t.Fatalf("winter.tally = %+v", winter.Tally)
	}
	if winter.Stock.At("wood") != 0 {
		t.Fatalf("winter.stock.wood = %v，期望 0", winter.Stock.At("wood"))
	}

	spring := ConsumeCycle(ResourceStock{Food: 4, Wood: 3}, 4, false, consumptionFixedRng(0.5), 1, 1, MealKinds, 1)
	if spring.Tally.Wood != 0 || spring.Tally.Cold != 0 {
		t.Fatalf("spring.tally 不该动木材 / 记冷，得到 %+v", spring.Tally)
	}
	if spring.Stock.At("wood") != 3 {
		t.Fatalf("spring.stock.wood = %v，期望 3", spring.Stock.At("wood"))
	}
}

func TestConsumptionMealRngReproducible(t *testing.T) {
	// 同一局、同一餐的随机序列可复现
	first := MealRng(123, 7)
	second := MealRng(123, 7)
	a := []float64{first(), first(), first()}
	b := []float64{second(), second(), second()}
	if !slices.Equal(a, b) {
		t.Fatalf("同种子两串随机不一致: %v vs %v", a, b)
	}
}

func TestConsumptionHourlyShares(t *testing.T) {
	// 按小时只扣每人 1/12 份，柴火按自己的 1/8 份扣，与口粮份额无关
	hourly := ConsumeCycle(ResourceStock{Food: 10}, 4, false, consumptionFixedRng(0), 1.0/12, 1.0/12, MealKinds, 1)
	if !closeTo(hourly.Tally.Food, 4.0/12, 2) {
		t.Fatalf("hourly.tally.food = %v", hourly.Tally.Food)
	}
	if hourly.Tally.Unfed != 0 {
		t.Fatalf("hourly.tally.unfed = %v", hourly.Tally.Unfed)
	}
	if !closeTo(hourly.Stock.At("food"), 10-4.0/12, 2) {
		t.Fatalf("hourly.stock.food = %v", hourly.Stock.At("food"))
	}

	// 不传 fuelShare 时柴火跟口粮同一份（TS 缺省 fuelShare=share）
	winterHourly := ConsumeCycle(ResourceStock{Food: 10, Wood: 10}, 4, true, consumptionFixedRng(0), 1.0/12, 1.0/12, MealKinds, 1)
	if !closeTo(winterHourly.Tally.Wood, 4.0/12, 2) {
		t.Fatalf("winterHourly.tally.wood = %v", winterHourly.Tally.Wood)
	}
	if !closeTo(winterHourly.Stock.At("wood"), 10-4.0/12, 2) {
		t.Fatalf("winterHourly.stock.wood = %v", winterHourly.Stock.At("wood"))
	}

	winter := ConsumeCycle(ResourceStock{Food: 10, Wood: 10}, 4, true, consumptionFixedRng(0), 1.0/12, 1.0/8, MealKinds, 1)
	if !closeTo(winter.Tally.Food, 4.0/12, 2) {
		t.Fatalf("winter.tally.food = %v", winter.Tally.Food)
	}
	if !closeTo(winter.Tally.Wood, 4.0/8, 2) {
		t.Fatalf("winter.tally.wood = %v", winter.Tally.Wood)
	}
}

func TestConsumptionUpkeepCost(t *testing.T) {
	// 维护费：木头每座 1 点不变；石头每两座向上取整 1 点、AGE2 起才收，AGE1 只吃木头
	age1 := []ResourceStock{}
	age2 := []ResourceStock{}
	for _, count := range []int{0, 1, 2, 3, 5} {
		age1 = append(age1, UpkeepCostOf(count, 1))
		age2 = append(age2, UpkeepCostOf(count, 2))
	}
	wantAge1 := []ResourceStock{
		{Wood: 0, Stone: 0}, {Wood: 1, Stone: 0}, {Wood: 2, Stone: 0},
		{Wood: 3, Stone: 0}, {Wood: 5, Stone: 0},
	}
	wantAge2 := []ResourceStock{
		{Wood: 0, Stone: 0}, {Wood: 1, Stone: 1}, {Wood: 2, Stone: 1},
		{Wood: 3, Stone: 2}, {Wood: 5, Stone: 3},
	}
	if !slices.Equal(age1, wantAge1) || !slices.Equal(age2, wantAge2) {
		t.Fatalf("upkeepCostOf age1=%+v age2=%+v", age1, age2)
	}
}

func TestConsumptionNoMutationNoPeople(t *testing.T) {
	// 不改入参；没有居民时什么都不扣
	before := ResourceStock{Food: 3, Fish: 2, Wood: 1}
	result := ConsumeCycle(before, 0, true, consumptionFixedRng(0.5), 1, 1, MealKinds, 1)
	if result.Stock != before {
		t.Fatalf("result.stock = %+v，期望原样 %+v", result.Stock, before)
	}
	if result.Tally != (MealTally{}) {
		t.Fatalf("result.tally = %+v，期望全 0", result.Tally)
	}
	if before != (ResourceStock{Food: 3, Fish: 2, Wood: 1}) {
		t.Fatalf("入参被改动: %+v", before)
	}
}

func TestConsumptionNormalizeMealChoices(t *testing.T) {
	// 收回合法集合：缺省 / 空 / 未知项回到默认，去重且按口粮序排
	// TS 无参调用（choices = undefined）；Go 以 nil 表达缺省
	if got := NormalizeMealChoices(nil); !slices.Equal(got, DefaultMealKinds) {
		t.Fatalf("normalizeMealChoices() = %v", got)
	}
	if got := NormalizeMealChoices([]string{}); !slices.Equal(got, DefaultMealKinds) {
		t.Fatalf("normalizeMealChoices([]) = %v", got)
	}
	if got := NormalizeMealChoices([]string{"coin"}); !slices.Equal(got, DefaultMealKinds) {
		t.Fatalf("normalizeMealChoices(['coin']) = %v", got)
	}
	if got := NormalizeMealChoices([]string{"fish", "food", "fish"}); !slices.Equal(got, []string{"food", "fish"}) {
		t.Fatalf("normalizeMealChoices(['fish','food','fish']) = %v", got)
	}
	if got := NormalizeMealChoices([]string{"smoked-fish"}); !slices.Equal(got, []string{"smoked-fish"}) {
		t.Fatalf("normalizeMealChoices(['smoked-fish']) = %v", got)
	}
	want := []string{"food", "fish", "smoked-fish"}
	if got := NormalizeMealChoices([]string{"smoked-fish", "fish", "food"}); !slices.Equal(got, want) {
		t.Fatalf("normalizeMealChoices(三种乱序) = %v", got)
	}
}

func TestConsumptionToggleMealChoice(t *testing.T) {
	// 开 / 关一种口粮；关最后一种原样交回
	if got := ToggleMealChoice([]string{"food", "fish"}, "smoked-fish"); !slices.Equal(got, []string{"food", "fish", "smoked-fish"}) {
		t.Fatalf("开熏鱼 = %v", got)
	}
	if got := ToggleMealChoice([]string{"food", "fish"}, "food"); !slices.Equal(got, []string{"fish"}) {
		t.Fatalf("关食物 = %v", got)
	}
	if got := ToggleMealChoice([]string{"fish"}, "smoked-fish"); !slices.Equal(got, []string{"fish", "smoked-fish"}) {
		t.Fatalf("fish 开熏鱼 = %v", got)
	}
	last := []string{"food"}
	// TS 以引用恒等断言「没写回」；Go 值语义降级为值相等
	if got := ToggleMealChoice(last, "food"); !slices.Equal(got, last) {
		t.Fatalf("关最后一种应原样交回，得到 %v", got)
	}
}

func TestConsumptionPickMealKindByValue(t *testing.T) {
	// 只在勾选的种类里按价值抽：熏鱼 1 条顶 3 份，条数少也照样占权重
	// 食物 10、熏鱼 10：价值 10 : 30，过半就抽熏鱼
	rich := ResourceStock{Food: 10, SmokedFish: 10}
	if got, ok := PickMealKind(rich, 0.2, []string{"food", "smoked-fish"}); !ok || got != "food" {
		t.Fatalf("rich 0.2 = %q,%v", got, ok)
	}
	if got, ok := PickMealKind(rich, 0.3, []string{"food", "smoked-fish"}); !ok || got != "smoked-fish" {
		t.Fatalf("rich 0.3 = %q,%v", got, ok)
	}
	// 只有 2 条熏鱼（值 6）也还有 6/16 的权重
	few := ResourceStock{Food: 10, SmokedFish: 2}
	if got, ok := PickMealKind(few, 0.6, []string{"food", "smoked-fish"}); !ok || got != "food" {
		t.Fatalf("few 0.6 = %q,%v", got, ok)
	}
	if got, ok := PickMealKind(few, 0.8, []string{"food", "smoked-fish"}); !ok || got != "smoked-fish" {
		t.Fatalf("few 0.8 = %q,%v", got, ok)
	}
	// 没勾的即使堆成山也不抽
	loaded := ResourceStock{Food: 10, Fish: 999}
	if got, ok := PickMealKind(loaded, 0.99, []string{"food"}); !ok || got != "food" {
		t.Fatalf("loaded 0.99 = %q,%v", got, ok)
	}
	if got, ok := PickMealKind(ResourceStock{Fish: 10}, 0.5, []string{"food"}); ok || got != "" {
		t.Fatalf("没勾的食物不该被抽，得到 %q,%v", got, ok)
	}
	if got, ok := PickMealKind(ResourceStock{Fish: 10}, 0.5, []string{}); ok || got != "" {
		t.Fatalf("空勾选应交回 null，得到 %q,%v", got, ok)
	}
}

func TestConsumptionUnpickedKindsUntouched(t *testing.T) {
	// 没勾的种类一口不动：只吃鱼时食物原样留着，鱼吃光也饿着
	onlyFish := ResourceStock{Food: 5, Fish: 1}
	fed := ConsumeCycle(onlyFish, 1, false, consumptionFixedRng(0), 1, 1, []string{"fish"}, 1)
	if fed.Stock != (ResourceStock{Food: 5}) {
		t.Fatalf("fed.stock = %+v，期望 只剩食物 5", fed.Stock)
	}
	if fed.Tally != (MealTally{Fish: 1}) {
		t.Fatalf("fed.tally = %+v", fed.Tally)
	}
	// 鱼没了：食物还在也不能吃
	starved := ConsumeCycle(fed.Stock, 2, false, consumptionFixedRng(0), 1, 1, []string{"fish"}, 1)
	if starved.Stock.At("food") != 5 || starved.Tally.Unfed != 2 {
		t.Fatalf("starved = 食物 %v / unfed %v", starved.Stock.At("food"), starved.Tally.Unfed)
	}
}

func TestConsumptionSmokedFishPortions(t *testing.T) {
	// 只勾熏鱼时 1 条顶 3 份：1/3 条一条，吃光后记缺口
	three := ConsumeCycle(ResourceStock{SmokedFish: 1}, 3, false, consumptionFixedRng(0), 1, 1, []string{"smoked-fish"}, 1)
	if !closeTo(three.Stock.At("smoked-fish"), 0, 2) {
		t.Fatalf("three.stock.smoked-fish = %v", three.Stock.At("smoked-fish"))
	}
	if !closeTo(three.Tally.SmokedFish, 1, 2) {
		t.Fatalf("three.tally.smokedFish = %v", three.Tally.SmokedFish)
	}
	if !closeTo(three.Tally.Unfed, 0, 2) {
		t.Fatalf("three.tally.unfed = %v", three.Tally.Unfed)
	}

	four := ConsumeCycle(ResourceStock{SmokedFish: 1}, 4, false, consumptionFixedRng(0), 1, 1, []string{"smoked-fish"}, 1)
	if !closeTo(four.Stock.At("smoked-fish"), 0, 2) {
		t.Fatalf("four.stock.smoked-fish = %v", four.Stock.At("smoked-fish"))
	}
	if !closeTo(four.Tally.SmokedFish, 1, 2) {
		t.Fatalf("four.tally.smokedFish = %v", four.Tally.SmokedFish)
	}
	if !closeTo(four.Tally.Unfed, 1, 2) {
		t.Fatalf("four.tally.unfed = %v", four.Tally.Unfed)
	}
}

func TestConsumptionTopUpByMealKindOrder(t *testing.T) {
	// 抽中的不够一份就吃光它，剩下的按口粮序找其余勾选的补
	// 食物只剩半份：先吃它，再用鱼补剩下半份
	split := ConsumeCycle(ResourceStock{Food: 0.5, Fish: 5}, 1, false, consumptionFixedRng(0), 1, 1, []string{"food", "fish"}, 1)
	if split.Tally != (MealTally{Food: 0.5, Fish: 0.5}) {
		t.Fatalf("split.tally = %+v", split.Tally)
	}
	if !closeTo(split.Stock.At("food"), 0, 2) {
		t.Fatalf("split.stock.food = %v", split.Stock.At("food"))
	}
	if !closeTo(split.Stock.At("fish"), 4.5, 2) {
		t.Fatalf("split.stock.fish = %v", split.Stock.At("fish"))
	}
}

func TestConsumptionThreeKindChoices(t *testing.T) {
	// 勾选的种类可以多于两种：三种全勾时抽中熏鱼后仍会补其余种类
	// 只有 0.1 条熏鱼（值 0.3 份），抽中它后按序补食物
	mixed := ConsumeCycle(ResourceStock{Food: 5, SmokedFish: 0.1}, 1, false, consumptionFixedRng(0.99), 1, 1, append([]string(nil), MealKinds...), 1)
	if !closeTo(mixed.Tally.SmokedFish, 0.1, 2) {
		t.Fatalf("mixed.tally.smokedFish = %v", mixed.Tally.SmokedFish)
	}
	if !closeTo(mixed.Tally.Food, 0.7, 2) {
		t.Fatalf("mixed.tally.food = %v", mixed.Tally.Food)
	}
	if !closeTo(mixed.Tally.Unfed, 0, 2) {
		t.Fatalf("mixed.tally.unfed = %v", mixed.Tally.Unfed)
	}
}

func TestConsumptionDailyPeacetime(t *testing.T) {
	// 平时每天：口粮 2 份/人、木 1 点/座、石每两座 1 点；AGE1 只吃木头
	if got := DailyConsumptionOf(4, 3, false, 2, 1); got != (DailyConsumption{Meals: 8, Wood: 3, Stone: 2}) {
		t.Fatalf("daily(4,3,false,2) = %+v", got)
	}
	if got := DailyConsumptionOf(0, 0, false, 2, 1); got != (DailyConsumption{}) {
		t.Fatalf("daily(0,0,false,2) = %+v", got)
	}
	if got := DailyConsumptionOf(2, 1, false, 2, 1); got != (DailyConsumption{Meals: 4, Wood: 1, Stone: 1}) {
		t.Fatalf("daily(2,1,false,2) = %+v", got)
	}
	if got := DailyConsumptionOf(4, 3, false, 1, 1); got != (DailyConsumption{Meals: 8, Wood: 3, Stone: 0}) {
		t.Fatalf("daily(4,3,false,1) = %+v", got)
	}
}

func TestConsumptionDailyWinter(t *testing.T) {
	// 冬天每天：口粮 3 份/人，木里再加每人 3 点柴火
	if got := DailyConsumptionOf(4, 3, true, 2, 1); got != (DailyConsumption{Meals: 12, Wood: 15, Stone: 2}) {
		t.Fatalf("daily(4,3,true,2) = %+v", got)
	}
	if got := DailyConsumptionOf(0, 2, true, 2, 1); got != (DailyConsumption{Meals: 0, Wood: 2, Stone: 1}) {
		t.Fatalf("daily(0,2,true,2) = %+v", got)
	}
}

func TestConsumptionWinterTotal(t *testing.T) {
	// 过冬总量 = 冬季每天 × 天数；0 天全 0；AGE1 不收石头
	if got := WinterConsumptionOf(4, 1, 5, 2, 1); got != (DailyConsumption{Meals: 60, Wood: 65, Stone: 5}) {
		t.Fatalf("winter(4,1,5,2) = %+v", got)
	}
	if got := WinterConsumptionOf(4, 1, 0, 2, 1); got != (DailyConsumption{}) {
		t.Fatalf("winter(4,1,0,2) = %+v", got)
	}
	if got := WinterConsumptionOf(2, 2, 3, 2, 1); got != (DailyConsumption{Meals: 18, Wood: 24, Stone: 3}) {
		t.Fatalf("winter(2,2,3,2) = %+v", got)
	}
	if got := WinterConsumptionOf(4, 1, 5, 1, 1); got != (DailyConsumption{Meals: 60, Wood: 65, Stone: 0}) {
		t.Fatalf("winter(4,1,5,1) = %+v", got)
	}
}
