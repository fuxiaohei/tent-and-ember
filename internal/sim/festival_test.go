package sim

import "testing"

func TestFestivalCostOf(t *testing.T) {
	cost := func(year int, seed uint32, people int) FestivalCost {
		return FestivalCostOf(people, seed, year)
	}
	base := cost(1, 77, 40)
	double := cost(1, 77, 80)
	if double.Food != base.Food*2 || double.Wood != base.Wood*2 {
		t.Fatalf("口粮柴火按人头: %+v %+v", base, double)
	}
	if base.Coins != float64(int(base.Coins)) {
		t.Fatalf("金币应整数: %v", base.Coins)
	}
	if diff := double.Coins - base.Coins*2; diff < -1 || diff > 1 {
		t.Fatalf("金币随人头: %v %v", base.Coins, double.Coins)
	}
	if base.Coins < 40*FestivalCoinRateLow || base.Coins > 40*FestivalCoinRateHigh {
		t.Fatalf("金币应在费率带内: %v", base.Coins)
	}
	if cost(1, 77, 40).Coins != base.Coins {
		t.Fatal("同年同种子应稳定")
	}
	yearShifts := false
	for _, year := range []int{2, 3, 4, 5} {
		if cost(year, 77, 40).Coins != base.Coins {
			yearShifts = true
		}
	}
	if !yearShifts || cost(1, 78, 40).Coins == base.Coins {
		t.Fatal("换年或换种子应变价")
	}
}
