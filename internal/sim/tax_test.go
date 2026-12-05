package sim

import "testing"

// 镜像 TS test/core/tax.test.ts（rev 5b450ca）。

// taxNoonOf 是第 day 天（0 起）的 12:00。
func taxNoonOf(day int) float64 {
	return float64(day)*DayGameSeconds + 12*3600
}

func TestTaxCoinsOfPeopleGroups(t *testing.T) {
	// TS [0, 4, 5, 9, 10, 24].map(taxCoinsOf) → [0, 0, 2, 2, 4, 8]
	people := []int{0, 4, 5, 9, 10, 24}
	want := []int{0, 0, 2, 2, 4, 8}
	for i, p := range people {
		if got := TaxCoinsOf(p); got != want[i] {
			t.Fatalf("taxCoinsOf(%d) = %d，期望 %d", p, got, want[i])
		}
	}
}

func TestTaxCoinsOfNegativeAndFractional(t *testing.T) {
	// TS [taxCoinsOf(-3), taxCoinsOf(7.9)] → [0, 2]；
	// Go 签名（合同 §4）是 int，7.9 按向下取整传 7，断言值照抄。
	if got := TaxCoinsOf(-3); got != 0 {
		t.Fatalf("taxCoinsOf(-3) = %d，期望 0", got)
	}
	if got := TaxCoinsOf(7); got != 2 {
		t.Fatalf("taxCoinsOf(7.9→7) = %d，期望 2", got)
	}
}

func TestTaxGateAtNoonBoundary(t *testing.T) {
	day := float64(3 * DayGameSeconds)
	// TS 期望 [noonOf(2), noonOf(3), noonOf(3)]：11:59 算前一天，12:00 与 12:01 算当天
	got := []float64{
		TaxGateAt(day + 11*3600 + 59*60),
		TaxGateAt(day + 12*3600),
		TaxGateAt(day + 12*3600 + 60),
	}
	want := []float64{taxNoonOf(2), taxNoonOf(3), taxNoonOf(3)}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("taxGateAt[%d] = %v，期望 %v", i, got[i], want[i])
		}
	}
}
