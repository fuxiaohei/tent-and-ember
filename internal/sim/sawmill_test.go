package sim

import "testing"

// 镜像 TS test/core/sawmill.test.ts（rev 5b450ca）。

const sawmillHour = 3600

// mockSawmillWork 镜像 TS 测试的 work() 构造器：coord (1,1)、raw=10、其余 0。
func mockSawmillWork() SawmillWork {
	return SawmillWork{Coord: TileCoord{Col: 1, Row: 1}, Raw: 10}
}

func TestSawmillDayNightRates(t *testing.T) {
	// 白天 3 游戏小时出 1 块板、每块吃 2 木；夜里 6 小时一块，攒不满不落账
	// 08:00~11:00 全在工作时段（工作时段 8~18）
	day := mockSawmillWork()
	day.LastAt = 8 * sawmillHour
	got := StepTimber(day, 11*sawmillHour, 1)
	if got.Raw != 8 || got.Stored != 1 {
		t.Fatalf("白天 = raw %v / stored %v，期望 8 / 1", got.Raw, got.Stored)
	}
	// 20:00~22:00 是夜里，2 小时只攒 1/3 块：不落账但原料不动
	night := mockSawmillWork()
	night.LastAt = 20 * sawmillHour
	got = StepTimber(night, 22*sawmillHour, 1)
	if got.Raw != 10 || got.Stored != 0 {
		t.Fatalf("夜里 = raw %v / stored %v，期望 10 / 0", got.Raw, got.Stored)
	}
	if !closeTo(got.Progress, 1.0/3, 2) {
		t.Fatalf("夜里进度 = %v，期望 1/3", got.Progress)
	}
	// 夜里攒满 6 小时正好一块
	longNight := mockSawmillWork()
	longNight.LastAt = 20 * sawmillHour
	got = StepTimber(longNight, 26*sawmillHour, 1)
	if got.Raw != 8 || got.Stored != 1 {
		t.Fatalf("长夜 = raw %v / stored %v，期望 8 / 1", got.Raw, got.Stored)
	}
}

func TestSawmillStarveAndFull(t *testing.T) {
	// 断料停产不补：原料不足 2 时只推时间；满仓同理
	starved := mockSawmillWork()
	starved.Raw = 1
	starved.LastAt = 8 * sawmillHour
	got := StepTimber(starved, 14*sawmillHour, 1)
	if got.Raw != 1 || got.Stored != 0 || got.Progress != 0 {
		t.Fatalf("断料 = %+v，期望 raw 1 / stored 0 / progress 0", got)
	}
	if got.LastAt != 14*sawmillHour {
		t.Fatalf("断料也应推时间，lastAt = %v", got.LastAt)
	}
	full := mockSawmillWork()
	full.Stored = GatherCapacity
	full.LastAt = 8 * sawmillHour
	got = StepTimber(full, 14*sawmillHour, 1)
	if got.Stored != GatherCapacity {
		t.Fatalf("满仓 = %v", got.Stored)
	}
	if got.LastAt != 14*sawmillHour {
		t.Fatalf("满仓也应推时间，lastAt = %v", got.LastAt)
	}
}

func TestSawmillSameTimeNoop(t *testing.T) {
	// 同一时刻重复结算原样交回，不新建对象
	state := mockSawmillWork()
	state.LastAt = 5
	// TS 以引用恒等断言「原样交回」；Go 值语义降级为值相等
	if got := StepTimber(state, 5, 1); got != state {
		t.Fatalf("同一时刻应原样交回，得到 %+v", got)
	}
}
