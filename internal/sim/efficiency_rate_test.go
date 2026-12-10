package sim

// efficiency_rate_test.go：W2 前置的 rate/growTime 参数语义与站点效率助手
//（TS gatherPointsBetween/advanceFarm 的 rate、各生产系统 efficiencyOf 固定形态）。
// 这些参数在调用点恒 1，⑩ 语料换代时才接真值——这里先钉住数学。

import "testing"

// TestGatherRate 有效工时乘 rate：0.5 半产、1 原样。
func TestGatherRate(t *testing.T) {
	base := GatherPointsBetween(SawmillTiming, 0, 24*3600, 1)
	half := GatherPointsBetween(SawmillTiming, 0, 24*3600, 0.5)
	if half*2 != base {
		t.Errorf("rate 0.5 应半产：%v×2 ≠ %v", half, base)
	}
}

// TestStepTimberRate 加工进度乘 rate。
func TestStepTimberRate(t *testing.T) {
	work := SawmillWork{Raw: 10, LastAt: 0}
	full := StepTimber(work, 8*3600, 1)
	half := StepTimber(work, 8*3600, 0.5)
	// 原料消耗 = 进度兑现的板数×2；半速的消耗应是全速的一半（差在进度上）
	if !(half.Raw > full.Raw) {
		t.Errorf("半速不该比全速产得多：%v vs %v", half.Raw, full.Raw)
	}
}

// TestAdvanceFarmGrowTime 生长工时除以 growTime：2 倍生长时间 = 半速生长。
func TestAdvanceFarmGrowTime(t *testing.T) {
	base := CreateFarm(TileCoord{}, nil, 0, 7, false, CropId("berry"))
	// 摆一格播种田（emptyField 未播种不生长）
	field := plantField(emptyField(TileCoord{Col: 1, Row: 0}, TileCoord{}, CropId("berry")), 0, 7, 0, CropId("berry"))
	base.Fields = []FarmField{field}

	fast := AdvanceFarm(base, 10*3600, 7, false, false, true, 1, 1)
	slow := AdvanceFarm(base, 10*3600, 7, false, false, true, 1, 2)
	if !(slow.Fields[0].GrownSeconds < fast.Fields[0].GrownSeconds) {
		t.Errorf("growTime 2 生长该减半：%v vs %v", slow.Fields[0].GrownSeconds, fast.Fields[0].GrownSeconds)
	}
}

// TestSiteEfficiencyOf 心情 0 的系数是心情 60 的一半（0.5 谷底）；对口 ×1.25 同乘两边。
func TestSiteEfficiencyOf(t *testing.T) {
	worker := BuildWorker{ID: 1, ArriveAt: 0}
	calm := Villager{ID: 1, Seed: 1, Mood: 60}
	gloomy := Villager{ID: 1, Seed: 1, Mood: 0}
	rate1 := SiteEfficiencyOf("lumber-camp", []BuildWorker{worker}, []Villager{calm}, 10)
	rate0 := SiteEfficiencyOf("lumber-camp", []BuildWorker{worker}, []Villager{gloomy}, 10)
	if diff := rate0/rate1 - 0.5; diff > 1e-9 || diff < -1e-9 {
		t.Errorf("心情 0/60 系数比 %v ≠ 0.5", rate0/rate1)
	}
}
