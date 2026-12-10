package world

// migration_helpers_test.go：W3a 纯助手测试（离乡拍点 / 迁入波次 / 住处空位 / 门外客人）。
// 系统行为测试（迷你运行时直跑）在 W3b 从 TS test/world/migration.test.ts 翻译。

import (
	"testing"

	sim "tiny-town-go/internal/sim"
)

// TestDepartureGateAt 拍点卡 08:00：没过今天、正点撞上算它、过了明天。
func TestDepartureGateAt(t *testing.T) {
	day := sim.GameSecondsOf(1, "spring", 3, 0)
	want := day + 8*3600
	if got := DepartureGateAt(day + 7*3600); got != want {
		t.Errorf("早上 %v ≠ %v", got, want)
	}
	if got := DepartureGateAt(day + 8*3600); got != want {
		t.Errorf("正点 %v ≠ %v", got, want)
	}
	if got := DepartureGateAt(day + 9*3600); got != want+float64(sim.DayGameSeconds) {
		t.Errorf("过点 %v ≠ %v", got, want+float64(sim.DayGameSeconds))
	}
}

// TestArrivalWavesOf 波次卡春 D2 / 秋 D4 的 08:00。
func TestArrivalWavesOf(t *testing.T) {
	waves := ArrivalWavesOf(2)
	want := [2]float64{
		sim.GameSecondsOf(2, "spring", 2, 8),
		sim.GameSecondsOf(2, "autumn", 4, 8),
	}
	if waves != want {
		t.Errorf("波次 %v ≠ %v", waves, want)
	}
}

// TestVacancyRowsOf 空位只数建完的住处；满员 / 非住处 / 在建不出行。
func TestVacancyRowsOf(t *testing.T) {
	at := float64(sim.VillagerDepartureGameSeconds) // 随便一个够建成的时刻
	home := sim.TileCoord{Col: 3, Row: 3}
	started := at - 100000
	sites := []sim.BuildSite{
		{Building: "residence", Coord: home, StartedAt: &started},     // 完工：容量 4
		{Building: "residence", Coord: sim.TileCoord{Col: 5, Row: 5}}, // 在建：不出
		{Building: "warehouse", Coord: sim.TileCoord{Col: 7, Row: 7}}, // 非住处
	}
	villagers := []sim.Villager{
		{ID: 1, Home: home}, {ID: 2, Home: home},
	}
	rows := VacancyRowsOf(sites, villagers, at)
	if len(rows) != 1 || rows[0].Coord != home || rows[0].Left != 2 {
		t.Errorf("空位行 %+v ≠ [%+v 2]", rows, VacancyRow{Coord: home, Left: 2})
	}
	// 满员不出行
	full := append(villagers, sim.Villager{ID: 3, Home: home}, sim.Villager{ID: 4, Home: home})
	if rows := VacancyRowsOf(sites, full, at); len(rows) != 0 {
		t.Errorf("满员还出行：%+v", rows)
	}
}

// TestGuestOf 门外客人确定性：同种子同批；id 不消耗——同起始 id 同人。
func TestGuestOf(t *testing.T) {
	at := sim.TileCoord{Col: 1, Row: 1}
	first := sim.GuestOf(at, 77, 4, 3)
	again := sim.GuestOf(at, 77, 4, 3)
	if len(first) != 3 {
		t.Fatalf("人数 %d ≠ 3", len(first))
	}
	for i := range first {
		if first[i] != again[i] {
			t.Fatal("同种子同起始该同批人")
		}
		if first[i].Name == "" {
			t.Error("客人该有名字")
		}
	}
	// 起始 id 不同 = 不同的人
	other := sim.GuestOf(at, 77, 7, 3)
	if other[0] == first[0] {
		t.Error("不同起始 id 不该同人")
	}
}
