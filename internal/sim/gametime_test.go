package sim

import (
	"math"
	"testing"
)

// 镜像 TS test/core/gameTime.test.ts（rev 5b450ca）。

func TestAdvanceGameSecondsScalesWithSpeed(t *testing.T) {
	if got := AdvanceGameSeconds(0, 1, 1); got != 600 {
		t.Fatalf("1× 现实 1 秒推进 600，得到 %v", got)
	}
	if got := AdvanceGameSeconds(0, 1, 2); got != 1200 {
		t.Fatalf("2× 推进 1200，得到 %v", got)
	}
	if got := AdvanceGameSeconds(0, 0.5, 4); got != 1200 {
		t.Fatalf("4× 半秒推进 1200，得到 %v", got)
	}
	if got := AdvanceGameSeconds(123, 0, 1); got != 123 {
		t.Fatalf("零时长原样，得到 %v", got)
	}
	if got := AdvanceGameSeconds(123, -1, 4); got != 123 {
		t.Fatalf("负时长原样，得到 %v", got)
	}
	if got := AdvanceGameSeconds(123, math.NaN(), 2); got != 123 {
		t.Fatalf("非法时长原样，得到 %v", got)
	}
	// 0 = 暂停
	if got := AdvanceGameSeconds(123, 1, 0); got != 123 {
		t.Fatalf("暂停不动，得到 %v", got)
	}
}

func TestClockAtFloorsToTenMinutes(t *testing.T) {
	cases := []struct {
		seconds float64
		want    GameClock
	}{
		{8 * 3600, GameClock{Hours: 8, Minutes: 0}},
		{8*3600 + 10*60 + 7, GameClock{Hours: 8, Minutes: 10}},
		{11*3600 + 17*60, GameClock{Hours: 11, Minutes: 10}},
		{24*3600 + 5*60, GameClock{Hours: 0, Minutes: 0}},
		// 负数也按一天回绕：23:59:59 读作 23:50
		{-1, GameClock{Hours: 23, Minutes: 50}},
		{math.NaN(), GameClock{Hours: 0, Minutes: 0}},
	}
	for _, c := range cases {
		if got := ClockAt(c.seconds); got != c.want {
			t.Fatalf("clockAt(%v) = %+v，期望 %+v", c.seconds, got, c.want)
		}
	}
}

func TestCalendarAtSeasonsAndYears(t *testing.T) {
	cases := []struct {
		seconds float64
		want    GameCalendar
	}{
		{StartGameSeconds, GameCalendar{Season: "spring", Day: 1, Year: 1}},
		// 第 5 天最后一秒还是春季 D5，跨过去才进夏季 D1
		{5*DayGameSeconds - 1, GameCalendar{Season: "spring", Day: 5, Year: 1}},
		{5 * DayGameSeconds, GameCalendar{Season: "summer", Day: 1, Year: 1}},
		// 冬季最后一秒 → 第二年春季 D1
		{20*DayGameSeconds - 1, GameCalendar{Season: "winter", Day: 5, Year: 1}},
		{20 * DayGameSeconds, GameCalendar{Season: "spring", Day: 1, Year: 2}},
		{math.NaN(), GameCalendar{Season: "spring", Day: 1, Year: 1}},
		{-1, GameCalendar{Season: "spring", Day: 1, Year: 1}},
	}
	for _, c := range cases {
		if got := CalendarAt(c.seconds); got != c.want {
			t.Fatalf("calendarAt(%v) = %+v，期望 %+v", c.seconds, got, c.want)
		}
	}
}

func TestWinterDaysLeftAtCountsRemainingDays(t *testing.T) {
	day := float64(DayGameSeconds)
	// 春 / 夏 / 秋的任何时刻都还没过冬
	for _, seconds := range []float64{0, 4 * day, 10 * day, 14*day + 3600} {
		if got := WinterDaysLeftAt(seconds); got != 5 {
			t.Fatalf("winterDaysLeftAt(%v) = %d，期望 5", seconds, got)
		}
	}
	// 冬天第 1 / 3 / 5 天：含今天分别剩 5 / 3 / 1 天
	if got := WinterDaysLeftAt(15*day + StartGameSeconds); got != 5 {
		t.Fatalf("冬天 D1 = %d，期望 5", got)
	}
	if got := WinterDaysLeftAt(17*day + StartGameSeconds); got != 3 {
		t.Fatalf("冬天 D3 = %d，期望 3", got)
	}
	if got := WinterDaysLeftAt(20*day - 1); got != 1 {
		t.Fatalf("冬天 D5 = %d，期望 1", got)
	}
}

func TestWorkHoursAndSecondsBetween(t *testing.T) {
	dayHours := WorkHours{Start: 8, End: 18}
	// TS 用 [7.9, 8, 17.9, 18, 0]（小数小时）；Go 签名（合同 §4）是 int，
	// 传整点 7/8/17/18/0 —— 左闭右开整点边界下归属相同，断言值照抄。
	dayWant := []bool{false, true, true, false, false}
	for i, hours := range []int{7, 8, 17, 18, 0} {
		if got := IsWorkHour(hours, dayHours); got != dayWant[i] {
			t.Fatalf("isWorkHour(%d, day) = %v，期望 %v", hours, got, dayWant[i])
		}
	}
	if got := WorkSecondsBetween(0, DayGameSeconds, dayHours); got != 10*3600 {
		t.Fatalf("白天一天工作秒数 = %v，期望 %v", got, float64(10*3600))
	}
	if got := WorkSecondsBetween(8*3600, 18*3600, dayHours); got != 10*3600 {
		t.Fatalf("08~18 工作秒数 = %v，期望 %v", got, float64(10*3600))
	}

	// 夜班：20:00~次日 04:00，跨零点照样算
	night := WorkHours{Start: 20, End: 4}
	// TS 用 [19.9, 20, 3.9, 4, 12]；同上按整点镜像，断言值照抄。
	nightWant := []bool{false, true, true, false, false}
	for i, hours := range []int{19, 20, 3, 4, 12} {
		if got := IsWorkHour(hours, night); got != nightWant[i] {
			t.Fatalf("isWorkHour(%d, night) = %v，期望 %v", hours, got, nightWant[i])
		}
	}
	if got := WorkSecondsBetween(0, DayGameSeconds, night); got != 8*3600 {
		t.Fatalf("夜班一天工作秒数 = %v，期望 %v", got, float64(8*3600))
	}
	// 19:00 → 次日 05:00 里只有 20~24 与 0~4 两段
	if got := WorkSecondsBetween(19*3600, 29*3600, night); got != 8*3600 {
		t.Fatalf("跨零点工作秒数 = %v，期望 %v", got, float64(8*3600))
	}
	// 起止相同 = 不工作；非法区间交回 0
	if got := IsWorkHour(12, WorkHours{Start: 9, End: 9}); got {
		t.Fatal("起止相同不工作")
	}
	if got := WorkSecondsBetween(0, DayGameSeconds, WorkHours{Start: 9, End: 9}); got != 0 {
		t.Fatalf("起止相同 = %v，期望 0", got)
	}
	if got := WorkSecondsBetween(10, 10, dayHours); got != 0 {
		t.Fatalf("空区间 = %v，期望 0", got)
	}
	if got := WorkSecondsBetween(20, 10, dayHours); got != 0 {
		t.Fatalf("倒序区间 = %v，期望 0", got)
	}
}
