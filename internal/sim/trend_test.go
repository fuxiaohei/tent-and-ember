package sim

import (
	"testing"
)

// 镜像 TS test/core/trend.test.ts（v0.4.8）：资源趋势净速率。

func trendStockOf(over func(*ResourceStock)) ResourceStock {
	s := ResourceStock{Wood: 100, Stone: 100, Food: 100, Fish: 100}
	if over != nil {
		over(&s)
	}
	return s
}

func trendFacts(over func(*TrendFacts)) TrendFacts {
	f := TrendFacts{
		Hours:       12,
		Winter:      false,
		People:      0,
		Buildings:   0,
		Age:         1,
		FuelRate:    1,
		Stock:       trendStockOf(nil),
		MealChoices: []string{"food", "fish"},
		Gather:      []GatherRateFact{},
		Process:     []ProcessRateFact{},
		Farms:       []FarmRateFact{},
	}
	if over != nil {
		over(&f)
	}
	return f
}

func trendGather(over func(*GatherRateFact)) GatherRateFact {
	f := GatherRateFact{
		Resource:   "wood",
		Timing:     gatherTimingOf(LumberGather),
		Efficiency: 1,
		Ready:      true,
	}
	if over != nil {
		over(&f)
	}
	return f
}

func trendFishery(over func(*GatherRateFact)) GatherRateFact {
	f := GatherRateFact{
		Resource:   "fish",
		Timing:     gatherTimingOf(GatherSpecs["fishery"]),
		Efficiency: 1,
		Ready:      true,
	}
	if over != nil {
		over(&f)
	}
	return f
}

func trendShop(recipe ProcessRecipe, timing ProcessTiming, over func(*ProcessRateFact)) ProcessRateFact {
	f := ProcessRateFact{Recipe: recipe, Timing: timing, Efficiency: 1, Ready: true}
	if over != nil {
		over(&f)
	}
	return f
}

func trendFarm(crop string, over func(*FarmRateFact)) FarmRateFact {
	f := FarmRateFact{Crop: crop, Efficiency: 1, Ready: true}
	if over != nil {
		over(&f)
	}
	return f
}

func TestTrendGatherAndFisheryRates(t *testing.T) {
	rate := func(hours int, over func(*GatherRateFact)) float64 {
		return ResourceRates(trendFacts(func(f *TrendFacts) {
			f.Hours = hours
			f.Gather = []GatherRateFact{trendGather(over)}
		})).Wood
	}
	if rate(12, nil) != 1 || rate(22, nil) != 0.5 || rate(12, func(g *GatherRateFact) { g.Efficiency = 0.5 }) != 0.5 || rate(12, func(g *GatherRateFact) { g.Ready = false }) != 0 {
		t.Fatalf("gather rates day=%v night=%v half=%v idle=%v", rate(12, nil), rate(22, nil), rate(12, func(g *GatherRateFact) { g.Efficiency = 0.5 }), rate(12, func(g *GatherRateFact) { g.Ready = false }))
	}
	day := ResourceRates(trendFacts(func(f *TrendFacts) {
		f.Gather = []GatherRateFact{trendFishery(nil)}
	})).Fish
	frozen := ResourceRates(trendFacts(func(f *TrendFacts) {
		f.Winter = true
		f.Gather = []GatherRateFact{trendFishery(nil)}
	})).Fish
	if day != 1 || frozen != 0 {
		t.Fatalf("fishery day=%v frozen=%v", day, frozen)
	}
}

func TestTrendProcessRates(t *testing.T) {
	mill := ResourceRates(trendFacts(func(f *TrendFacts) {
		f.Process = []ProcessRateFact{trendShop(SawmillRecipe, SawmillTiming, nil)}
	}))
	if !closeTo(mill.Plank, 1.0/3, 9) || !closeTo(mill.Wood, -2.0/3, 9) {
		t.Fatalf("sawmill plank=%v wood=%v", mill.Plank, mill.Wood)
	}
	kiln := ResourceRates(trendFacts(func(f *TrendFacts) {
		f.Process = []ProcessRateFact{trendShop(BrickKilnRecipe, BrickKilnTiming, nil)}
	}))
	if !closeTo(kiln.Brick, 1.0/4.5, 9) || !closeTo(kiln.Wood, -2.0/4.5, 9) || !closeTo(kiln.Clay, -2.0/4.5, 9) {
		t.Fatalf("kiln brick=%v wood=%v clay=%v", kiln.Brick, kiln.Wood, kiln.Clay)
	}
	stopped := ResourceRates(trendFacts(func(f *TrendFacts) {
		f.Process = []ProcessRateFact{trendShop(SawmillRecipe, SawmillTiming, func(p *ProcessRateFact) { p.Ready = false })}
	}))
	if stopped.Plank != 0 || stopped.Wood != 0 {
		t.Fatalf("stopped plank=%v wood=%v", stopped.Plank, stopped.Wood)
	}
}

func TestTrendFarmRates(t *testing.T) {
	at := func(hours int, winter bool, crop string, ready bool) float64 {
		return ResourceRates(trendFacts(func(f *TrendFacts) {
			f.Hours = hours
			f.Winter = winter
			f.Farms = []FarmRateFact{trendFarm(crop, func(farm *FarmRateFact) { farm.Ready = ready })}
		})).Food
	}
	if at(12, false, "berry", true) != 4 || at(22, false, "berry", true) != 0 ||
		at(12, true, "berry", true) != 0 || at(12, false, "berry", false) != 0 ||
		at(12, false, "corn", true) != 6 {
		t.Fatalf("farm rates day=%v night=%v winter=%v noRipe=%v corn=%v",
			at(12, false, "berry", true), at(22, false, "berry", true),
			at(12, true, "berry", true), at(12, false, "berry", false), at(12, false, "corn", true))
	}
}

func TestTrendMealWeightedRates(t *testing.T) {
	even := ResourceRates(trendFacts(func(f *TrendFacts) {
		f.People = 4
		f.Stock = trendStockOf(func(s *ResourceStock) { s.Food = 50; s.Fish = 50 })
		f.MealChoices = []string{"food", "fish"}
	}))
	if !closeTo(even.Food, -4.0/12/2, 9) || !closeTo(even.Fish, -4.0/12/2, 9) {
		t.Fatalf("even food=%v fish=%v", even.Food, even.Fish)
	}
	empty := ResourceRates(trendFacts(func(f *TrendFacts) {
		f.People = 4
		f.Stock = trendStockOf(func(s *ResourceStock) { s.Food = 50; s.Fish = 0 })
		f.MealChoices = []string{"food", "fish"}
	}))
	if empty.Fish != 0 || !closeTo(empty.Food, -4.0/12, 9) {
		t.Fatalf("empty food=%v fish=%v", empty.Food, empty.Fish)
	}
	smoked := ResourceRates(trendFacts(func(f *TrendFacts) {
		f.People = 4
		f.Stock = trendStockOf(func(s *ResourceStock) { s.SmokedFish = 30 })
		f.MealChoices = []string{"smoked-fish"}
	}))
	if smoked.Food != 0 || !closeTo(smoked.SmokedFish, -4.0/12/3, 9) {
		t.Fatalf("smoked food=%v smoked=%v", smoked.Food, smoked.SmokedFish)
	}
}

func TestTrendFuelUpkeepAndDryStock(t *testing.T) {
	winter := ResourceRates(trendFacts(func(f *TrendFacts) {
		f.People = 4
		f.Winter = true
		f.FuelRate = 1.3
		f.Stock = trendStockOf(func(s *ResourceStock) { s.Food = 100; s.Fish = 0 })
	}))
	if !closeTo(winter.Food, -4.0/8, 9) || !closeTo(winter.Wood, -(4.0/8)*1.3, 9) {
		t.Fatalf("winter food=%v wood=%v", winter.Food, winter.Wood)
	}
	age1 := ResourceRates(trendFacts(func(f *TrendFacts) { f.Buildings = 5; f.Age = 1 }))
	age2 := ResourceRates(trendFacts(func(f *TrendFacts) { f.Buildings = 5; f.Age = 2 }))
	if !closeTo(age1.Wood, -5.0/24, 9) || age1.Stone != 0 || !closeTo(age2.Stone, -3.0/24, 9) {
		t.Fatalf("upkeep age1 wood=%v stone=%v age2 stone=%v", age1.Wood, age1.Stone, age2.Stone)
	}
	dry := ResourceRates(trendFacts(func(f *TrendFacts) {
		f.People = 4
		f.Buildings = 5
		f.Age = 2
		f.Winter = true
		f.Stock = EmptyResources
	}))
	if dry.Food != 0 || dry.Wood != 0 || dry.Stone != 0 {
		t.Fatalf("dry food=%v wood=%v stone=%v", dry.Food, dry.Wood, dry.Stone)
	}
}

func TestTrendCoinAndNetDirection(t *testing.T) {
	if !closeTo(ResourceRates(trendFacts(func(f *TrendFacts) { f.People = 5 })).Coin, 2.0/24, 9) {
		t.Fatal("5 人每时金币应 2/24")
	}
	if ResourceRates(trendFacts(func(f *TrendFacts) { f.People = 4 })).Coin != 0 {
		t.Fatal("4 人金币应为 0")
	}
	five := ResourceTrends(trendFacts(func(f *TrendFacts) { f.People = 5 })).Coin
	four := ResourceTrends(trendFacts(func(f *TrendFacts) { f.People = 4 })).Coin
	if five != "up" || four != "flat" {
		t.Fatalf("coin trends five=%q four=%q", five, four)
	}
	half := func(g *GatherRateFact) { g.Efficiency = 0.5 }
	day := ResourceTrends(trendFacts(func(f *TrendFacts) {
		f.Hours = 12
		f.Buildings = 2
		f.Gather = []GatherRateFact{trendGather(half)}
	})).Wood
	night := ResourceTrends(trendFacts(func(f *TrendFacts) {
		f.Hours = 22
		f.Buildings = 2
		f.Gather = []GatherRateFact{trendGather(half)}
	})).Wood
	if day != "up" || night != "flat" {
		t.Fatalf("wood trends day=%q night=%q", day, night)
	}
}

func TestTrendSlotAt(t *testing.T) {
	before := TrendSlotAt(18*3600 + 29*60)
	at := TrendSlotAt(18*3600 + 30*60)
	after := TrendSlotAt(18*3600 + 31*60)
	if before != 17*3600+1800 || at != 18*3600+1800 || after != 18*3600+1800 {
		t.Fatalf("slots = %v %v %v", before, at, after)
	}
}
