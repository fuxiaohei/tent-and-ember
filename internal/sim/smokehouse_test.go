package sim

import "testing"

// 镜像 TS test/core/smokehouse.test.ts（rev 5b450ca）。

const smokehouseHour = 3600

// mockSmokehouseWork 镜像 TS 测试的 work() 构造器：coord (1,1)、原料各 10、其余 0。
func mockSmokehouseWork() SmokehouseWork {
	return SmokehouseWork{Coord: TileCoord{Col: 1, Row: 1}, RawWood: 10, RawFish: 10}
}

// smokehouseBothFetchable 是两种原料都有来源（TS { wood: true, fish: true }）。
var smokehouseBothFetchable = struct{ Wood, Fish bool }{Wood: true, Fish: true}

func TestSmokehouseDayNightRates(t *testing.T) {
	// 白天 3 游戏小时出 1 条熏鱼、每条吃 1 鱼 + 1 木头；夜里 6 小时一条，攒不满不落账
	// 08:00~11:00 全在工作时段（工作时段 8~18）
	day := mockSmokehouseWork()
	day.LastAt = 8 * smokehouseHour
	got := StepSmoke(day, 11*smokehouseHour, 1)
	if got.RawWood != 9 || got.RawFish != 9 || got.Stored != 1 {
		t.Fatalf("白天 = %v / %v / %v，期望 9 / 9 / 1", got.RawWood, got.RawFish, got.Stored)
	}
	// 20:00~22:00 是夜里，2 小时只攒 1/3 条：不落账但原料不动
	night := mockSmokehouseWork()
	night.LastAt = 20 * smokehouseHour
	got = StepSmoke(night, 22*smokehouseHour, 1)
	if got.RawWood != 10 || got.RawFish != 10 || got.Stored != 0 {
		t.Fatalf("夜里 = %v / %v / %v，期望 10 / 10 / 0", got.RawWood, got.RawFish, got.Stored)
	}
	if !closeTo(got.Progress, 1.0/3, 2) {
		t.Fatalf("夜里进度 = %v，期望 1/3", got.Progress)
	}
	// 夜里攒满 6 小时正好一条
	longNight := mockSmokehouseWork()
	longNight.LastAt = 20 * smokehouseHour
	got = StepSmoke(longNight, 26*smokehouseHour, 1)
	if got.RawWood != 9 || got.RawFish != 9 || got.Stored != 1 {
		t.Fatalf("长夜 = %v / %v / %v，期望 9 / 9 / 1", got.RawWood, got.RawFish, got.Stored)
	}
}

func TestSmokehouseStarveAndFull(t *testing.T) {
	// 断料停产不补：任一原料不足 1 时只推时间；满仓同理
	// 鱼断了就不产，木头也别扣
	noFish := mockSmokehouseWork()
	noFish.RawFish = 0
	noFish.LastAt = 8 * smokehouseHour
	got := StepSmoke(noFish, 14*smokehouseHour, 1)
	if got.RawWood != 10 || got.RawFish != 0 || got.Stored != 0 || got.Progress != 0 {
		t.Fatalf("断鱼 = %+v，期望 10 / 0 / 0 / progress 0", got)
	}
	if got.LastAt != 14*smokehouseHour {
		t.Fatalf("断料也应推时间，lastAt = %v", got.LastAt)
	}
	// 木头断了同理
	noWood := mockSmokehouseWork()
	noWood.RawWood = 0
	noWood.LastAt = 8 * smokehouseHour
	got = StepSmoke(noWood, 14*smokehouseHour, 1)
	if got.Stored != 0 {
		t.Fatalf("断木不该产出，stored = %v", got.Stored)
	}
	full := mockSmokehouseWork()
	full.Stored = GatherCapacity
	full.LastAt = 8 * smokehouseHour
	got = StepSmoke(full, 14*smokehouseHour, 1)
	if got.Stored != GatherCapacity {
		t.Fatalf("满仓 = %v", got.Stored)
	}
	if got.LastAt != 14*smokehouseHour {
		t.Fatalf("满仓也应推时间，lastAt = %v", got.LastAt)
	}
}

func TestSmokehouseSameTimeNoop(t *testing.T) {
	// 同一时刻重复结算原样交回，不新建对象
	state := mockSmokehouseWork()
	state.LastAt = 5
	// TS 以引用恒等断言「原样交回」；Go 值语义降级为值相等
	if got := StepSmoke(state, 5, 1); got != state {
		t.Fatalf("同一时刻应原样交回，得到 %+v", got)
	}
}

func TestSmokehousePickFetchKindLowest(t *testing.T) {
	// 两种都缺时先补存量低的；平手先木后鱼
	both := mockSmokehouseWork()
	both.RawWood = 5
	both.RawFish = 3
	if got, ok := PickFetchKind(both, smokehouseBothFetchable); !ok || got != "fish" {
		t.Fatalf("存量低的是鱼，得到 %q,%v", got, ok)
	}
	// 平手：木头先走
	tie := mockSmokehouseWork()
	tie.RawWood = 5
	tie.RawFish = 5
	if got, ok := PickFetchKind(tie, smokehouseBothFetchable); !ok || got != "wood" {
		t.Fatalf("平手应先木，得到 %q,%v", got, ok)
	}
}

func TestSmokehousePickFetchKindFilter(t *testing.T) {
	// 够门槛的不挑、拿不出一车的不参与挑选；都挑不出交回 null
	// 木头虽少但已过门槛：补鱼
	woodOk := mockSmokehouseWork()
	woodOk.RawWood = SmokehouseFetchAt
	woodOk.RawFish = 4
	if got, ok := PickFetchKind(woodOk, smokehouseBothFetchable); !ok || got != "fish" {
		t.Fatalf("木头过门槛应补鱼，得到 %q,%v", got, ok)
	}
	// 木头更低但没来源：跳过它补鱼
	woodPoor := mockSmokehouseWork()
	woodPoor.RawWood = 1
	woodPoor.RawFish = 4
	if got, ok := PickFetchKind(woodPoor, struct{ Wood, Fish bool }{Wood: false, Fish: true}); !ok || got != "fish" {
		t.Fatalf("没来源的木头应跳过，得到 %q,%v", got, ok)
	}
	// 只剩过门槛的：不补
	if got, ok := PickFetchKind(woodOk, struct{ Wood, Fish bool }{Wood: true, Fish: false}); ok || got != "" {
		t.Fatalf("只剩过门槛的应交回 null，得到 %q,%v", got, ok)
	}
	if got, ok := PickFetchKind(mockSmokehouseWork(), smokehouseBothFetchable); ok || got != "" {
		t.Fatalf("都过门槛应交回 null，得到 %q,%v", got, ok)
	}
}
