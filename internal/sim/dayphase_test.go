package sim

import (
	"math"
	"testing"
)

// 镜像 TS test/core/dayPhase.test.ts（rev 5b450ca）。

// phaseSeconds 是某天某点的游戏秒（TS 测试的 at(hours, minutes)）。
func phaseSeconds(hours, minutes float64) float64 {
	return hours*3600 + minutes*60
}

func TestDayPhaseAtBoundariesAndProgress(t *testing.T) {
	cases := []struct {
		seconds float64
		want    DayMoment
	}{
		{phaseSeconds(4, 59), DayMoment{Phase: "night", Progress: 0}},
		{phaseSeconds(23, 59), DayMoment{Phase: "night", Progress: 0}},
		{phaseSeconds(6, 0), DayMoment{Phase: "day", Progress: 0}},
		{phaseSeconds(18, 0), DayMoment{Phase: "night", Progress: 0}},
	}
	for _, c := range cases {
		if got := DayPhaseAt(c.seconds); got != c.want {
			t.Fatalf("dayPhaseAt(%v) = %+v，期望 %+v", c.seconds, got, c.want)
		}
	}
	phaseCases := []struct {
		seconds float64
		want    DayPhase
	}{
		{phaseSeconds(5, 0), "dawn"},
		{phaseSeconds(5, 59), "dawn"},
		{phaseSeconds(6, 0), "day"},
		{phaseSeconds(16, 59), "day"},
		{phaseSeconds(17, 0), "dusk"},
		{phaseSeconds(17, 59), "dusk"},
		{phaseSeconds(18, 0), "night"},
	}
	for _, c := range phaseCases {
		if got := DayPhaseAt(c.seconds).Phase; got != c.want {
			t.Fatalf("dayPhaseAt(%v).phase = %q，期望 %q", c.seconds, got, c.want)
		}
	}

	// 清晨与黄昏按时长匀速走，其余时段为 0
	if got := DayPhaseAt(phaseSeconds(5, 0)).Progress; got != 0 {
		t.Fatalf("清晨起点 progress = %v，期望 0", got)
	}
	if got := DayPhaseAt(phaseSeconds(5, 30)).Progress; !closeTo(got, 0.5, 2) {
		t.Fatalf("清晨半程 progress = %v，期望 0.5", got)
	}
	if got := DayPhaseAt(phaseSeconds(17, 30)).Progress; !closeTo(got, 0.5, 2) {
		t.Fatalf("黄昏半程 progress = %v，期望 0.5", got)
	}
}

func TestDayPhaseAtWrapsAndInvalid(t *testing.T) {
	// 跨天与负秒数按一天回绕，非法值按 0 点处理
	if got, want := DayPhaseAt(phaseSeconds(7, 0)+DayGameSeconds*3), DayPhaseAt(phaseSeconds(7, 0)); got != want {
		t.Fatalf("跨天 = %+v，期望 %+v", got, want)
	}
	if got, want := DayPhaseAt(-60), DayPhaseAt(DayGameSeconds-60); got != want {
		t.Fatalf("负秒回绕 = %+v，期望 %+v", got, want)
	}
	if got := DayPhaseAt(math.NaN()); got != (DayMoment{Phase: "night", Progress: 0}) {
		t.Fatalf("非法值 = %+v，期望 night/0", got)
	}
}
