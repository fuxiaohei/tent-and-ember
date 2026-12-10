package sim

// omen_test.go（TS test/core/omen.test.ts 1:1 翻译）：确定性 / 归季 / 权重分布 / 柴火倍率。

import "testing"

// TestOmenOf 同种子同年永远同一条；不同年各摇各的。
func TestOmenOf(t *testing.T) {
	for year := 1; year <= 10; year++ {
		if OmenOf(77, year) != OmenOf(77, year) {
			t.Fatalf("seed=77 year=%d 不稳定", year)
		}
	}
	kinds := map[Omen]bool{}
	for year := 1; year <= 12; year++ {
		kinds[OmenOf(77, year)] = true
	}
	if len(kinds) <= 1 {
		t.Error("不同年该各摇各的")
	}
}

// TestOmenSeasonOf 每条年景只落在自己那一季。
func TestOmenSeasonOf(t *testing.T) {
	want := map[Omen]SeasonKind{
		OmenColdSpring:  "spring",
		OmenFishBoom:    "summer",
		OmenFishFamine:  "summer",
		OmenAutumnRain:  "autumn",
		OmenWarmWinter:  "winter",
		OmenHarshWinter: "winter",
	}
	for omen, season := range want {
		if got := OmenSeasonOf(omen); got != season {
			t.Errorf("%s 归 %s ≠ %s", omen, got, season)
		}
	}
}

// TestOmenDistribution 扫一批种子：六种都出过，冬季两种合计约占一半且每条都比别的常见。
func TestOmenDistribution(t *testing.T) {
	counts := map[Omen]int{}
	for seed := 1; seed <= 40; seed++ {
		for year := 1; year <= 40; year++ {
			counts[OmenOf(uint32(seed), year)]++
		}
	}
	total := 40 * 40
	if len(counts) != 6 {
		t.Fatalf("只出了 %d 种，期望 6", len(counts))
	}
	winter := counts[OmenWarmWinter] + counts[OmenHarshWinter]
	// 权重 2:2:1:1:1:1 → 冬天合计一半
	if diff := absInt(winter - (total - winter)); diff >= total*5/100 {
		t.Errorf("冬季合计 %d 偏离一半 %d（门限 %d）", winter, total/2, total*5/100)
	}
	winterMin := min(counts[OmenWarmWinter], counts[OmenHarshWinter])
	otherMax := max(max(counts[OmenColdSpring], counts[OmenFishBoom]), max(counts[OmenFishFamine], counts[OmenAutumnRain]))
	if winterMin <= otherMax {
		t.Errorf("冬季单条最少 %d 该比别的最多 %d 常见", winterMin, otherMax)
	}
}

// TestFuelRateOf 柴火倍率：暖冬 0.7 / 严冬 1.3，其余 1。
func TestFuelRateOf(t *testing.T) {
	if got := FuelRateOf(OmenWarmWinter); got != OmenFuelWarm {
		t.Errorf("暖冬 %v ≠ %v", got, OmenFuelWarm)
	}
	if got := FuelRateOf(OmenHarshWinter); got != OmenFuelHarsh {
		t.Errorf("严冬 %v ≠ %v", got, OmenFuelHarsh)
	}
	for _, omen := range []Omen{OmenColdSpring, OmenFishBoom, OmenFishFamine, OmenAutumnRain} {
		if got := FuelRateOf(omen); got != 1 {
			t.Errorf("%s 倍率 %v ≠ 1", omen, got)
		}
	}
}
