package sim

import (
	"fmt"
	"testing"
)

// golden 的 time / villagers 章节对拍（P2.3）：夹具生成逻辑见 TS scripts/collect.ts。
// 与 golden_map_test 的 random/maps 章节同一套 loadGoldenFixture。

func TestGoldenTime(t *testing.T) {
	g := loadGoldenFixture(t)

	for _, c := range g.Time.Clock {
		clock := ClockAt(float64(c.Seconds))
		got := fmt.Sprintf("%d:%02d", clock.Hours, clock.Minutes)
		if got != c.Clock {
			t.Fatalf("clockAt(%d) = %q，golden 期望 %q", c.Seconds, got, c.Clock)
		}
	}
	for _, c := range g.Time.Calendar {
		cal := CalendarAt(float64(c.Seconds))
		got := fmt.Sprintf("%s d%d y%d", cal.Season, cal.Day, cal.Year)
		if got != c.Calendar {
			t.Fatalf("calendarAt(%d) = %q，golden 期望 %q", c.Seconds, got, c.Calendar)
		}
	}
	for _, c := range g.Time.Advance {
		got := AdvanceGameSeconds(c.Input[0], c.Input[1], int(c.Input[2]))
		if got != c.Seconds {
			t.Fatalf("advanceGameSeconds(%v) = %v，golden 期望 %v", c.Input, got, c.Seconds)
		}
	}
}

func TestGoldenVillagers(t *testing.T) {
	g := loadGoldenFixture(t)
	v := g.Villagers
	camp := TileCoord{Col: v.Camp[0], Row: v.Camp[1]}
	roster := VillagersAt(camp, u(float64(v.MapSeed)), 0, VillagersPerHome)
	if len(roster) != len(v.Roster) {
		t.Fatalf("villagersAt 名单 %d 人，golden 期望 %d", len(roster), len(v.Roster))
	}
	for i, want := range v.Roster {
		got := roster[i]
		if got.ID != want.ID || got.Name != want.Name || uint64(got.Seed) != uint64(want.Seed) {
			t.Fatalf("villager[%d] = {%d %s %d}，golden 期望 {%d %s %d}",
				i, got.ID, got.Name, got.Seed, want.ID, want.Name, want.Seed)
		}
	}
}
