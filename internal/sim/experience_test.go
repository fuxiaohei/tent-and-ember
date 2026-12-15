package sim

import "testing"

// 镜像 TS test/core/experience.test.ts（rev e8eced7）。

// TS 测试的 CLEAN / STARVED / SHORT_UPKEEP 三种小时事件。
var (
	expClean       = ExperienceEvents{Inhabited: true}
	expStarved     = ExperienceEvents{Starved: true, Inhabited: true}
	expShortUpkeep = ExperienceEvents{UpkeepShort: true, Inhabited: true}
)

// expHourAt 是某天某点的游戏秒：0 点起的第 day 天 + hour 点（TS 测试的 hourAt）。
func expHourAt(hour, day float64) float64 {
	return day*DayGameSeconds + hour*3600
}

// expStart 是开局时刻（08:00）：还没过任何结算点。
var expStart = expHourAt(8, 0)

// expSeeded 是开局状态换上指定当前值（TS 测试的 seeded）。
func expSeeded(value float64) ExperienceState {
	state := InitialExperience(expStart)
	state.Value = value
	return state
}

// expRun 是只看状态跑一小时的结算：变动队列另测；上限缺省是满格
// （TS run 的 cap 默认参 EXPERIENCE_MAX，Go 收成变参缺省）。
func expRun(state ExperienceState, events ExperienceEvents, at float64, cap ...float64) ExperienceState {
	limit := float64(ExperienceMax)
	if len(cap) > 0 {
		limit = cap[0]
	}
	return SettleExperienceHour(ExperienceRuntime{State: state}, events, at, limit).State
}

func TestExperienceDailyGainAtFourAndIncidents(t *testing.T) {
	clean := expRun(InitialExperience(expStart), expClean, expHourAt(10, 0))
	clean = expRun(clean, expClean, expHourAt(4, 1))
	if clean.Value != ExperienceDailyGain {
		t.Fatalf("平安日 value = %v，期望 %v", clean.Value, ExperienceDailyGain)
	}
	if clean.Incident {
		t.Fatal("平安日不该记 incident")
	}
	if clean.SettledAt != expHourAt(4, 1) {
		t.Fatalf("settledAt = %v，期望 %v", clean.SettledAt, expHourAt(4, 1))
	}
	// 同一结算点再结一次不再加
	if got := expRun(clean, expClean, expHourAt(5, 1)); got.Value != ExperienceDailyGain {
		t.Fatalf("重复结算 value = %v，期望 %v", got.Value, ExperienceDailyGain)
	}

	bad := expRun(InitialExperience(expStart), expStarved, expHourAt(10, 0))
	if !bad.Incident {
		t.Fatal("断粮小时应记 incident")
	}
	bad = expRun(bad, expClean, expHourAt(4, 1))
	if bad.Value != 0 {
		t.Fatalf("出过事的那天 value = %v，期望 0", bad.Value)
	}
	if bad.Incident {
		t.Fatal("标记应在结算后清零")
	}

	// 凌晨 4 点那一小时先记事再发奖：03:00→04:00 断粮的话 +3 不发
	atFour := expRun(InitialExperience(expStart), expStarved, expHourAt(4, 1))
	if atFour.Value != 0 || atFour.Incident {
		t.Fatalf("atFour = {%v %v}，期望 {0 false}", atFour.Value, atFour.Incident)
	}

	// 空镇不发平安日：没村民的日子不发 +3、结算点照常推进，进了人下一天照发
	empty := InitialExperience(expStart)
	empty = expRun(empty, ExperienceEvents{}, expHourAt(10, 0))
	empty = expRun(empty, ExperienceEvents{}, expHourAt(4, 1))
	if empty.Value != 0 || empty.SettledAt != expHourAt(4, 1) {
		t.Fatalf("空镇 = {%v %v}，期望 {0 ...}", empty.Value, empty.SettledAt)
	}
	if got := expRun(empty, expClean, expHourAt(4, 2)); got.Value != ExperienceDailyGain {
		t.Fatalf("进人后下一天 = %v，期望 %v", got.Value, ExperienceDailyGain)
	}
}

func TestExperienceStarveDeductsEverySixHours(t *testing.T) {
	state := expSeeded(10)
	for hour := 1.0; hour <= ExperienceStarveHours; hour++ {
		state = expRun(state, expStarved, expHourAt(4+hour, 0))
	}
	// TS toMatchObject({ value: 9, starveHours: 0 }) —— 部分匹配
	if state.Value != 9 || state.StarveHours != 0 {
		t.Fatalf("满 6 小时 = {%v %d}，期望 {9 0}", state.Value, state.StarveHours)
	}

	// 五次断粮夹三次没事，再断一次：计数不清空，满 6 照样扣
	state = expSeeded(10)
	for _, events := range []ExperienceEvents{
		expStarved, expStarved, expStarved, expStarved, expStarved,
		expClean, expClean, expClean,
		expStarved,
	} {
		state = expRun(state, events, expHourAt(1, 0))
	}
	if state.Value != 9 || state.StarveHours != 0 {
		t.Fatalf("夹着没事的小时 = {%v %d}，期望 {9 0}", state.Value, state.StarveHours)
	}

	state = InitialExperience(expStart)
	for hour := 0.0; hour < ExperienceStarveHours*2; hour++ {
		state = expRun(state, expStarved, expHourAt(1, 0))
	}
	if state.Value != 0 {
		t.Fatalf("值 0 再扣停在 0，得到 %v", state.Value)
	}
}

func TestExperienceUpkeepDeductsEveryTwelveHours(t *testing.T) {
	state := expSeeded(10)
	for hour := 0.0; hour < ExperienceUpkeepHours; hour++ {
		state = expRun(state, expShortUpkeep, expHourAt(1, 0))
	}
	if state.Value != 9 || state.UpkeepHours != 0 || state.StarveHours != 0 {
		t.Fatalf("满 12 小时 = {%v %d %d}，期望 {9 0 0}", state.Value, state.UpkeepHours, state.StarveHours)
	}

	// 12 小时双事发：断粮扣两次（满 6、满 12 各一），欠费满 12 扣一次
	state = expSeeded(10)
	both := ExperienceEvents{Starved: true, UpkeepShort: true, Inhabited: true}
	for hour := 0.0; hour < ExperienceUpkeepHours; hour++ {
		state = expRun(state, both, expHourAt(1, 0))
	}
	if state.Value != 7 || state.StarveHours != 0 || state.UpkeepHours != 0 {
		t.Fatalf("双事发 = {%v %d %d}，期望 {7 0 0}", state.Value, state.StarveHours, state.UpkeepHours)
	}
}

// it「涨到传入的上限就停、不攒：cap 40 时 +20 只到 40，日奖励也封在 40」
func TestAddExperienceCapsAtGivenLimit(t *testing.T) {
	capped := AddExperience(expSeeded(30), 20, 40)
	if capped.Value != 40 {
		t.Fatalf("cap 40 时 +20 = %v，期望 40", capped.Value)
	}
	// TS 显式 incident: false（seeded 本就 false），日奖励也封在 40
	day := expRun(expSeeded(39), expClean, expHourAt(4, 1), 40)
	if day.Value != 40 {
		t.Fatalf("日奖励封在 40，得到 %v", day.Value)
	}
	day = AddExperience(expSeeded(ExperienceMax-1), ExperienceCampGain, ExperienceMax)
	if day.Value != ExperienceMax {
		t.Fatalf("显式 cap 封顶 = %v，期望 %v", day.Value, ExperienceMax)
	}
}

// it「上限跟着纪元与解锁项走：AGE I 不看解锁项恒 100；AGE II 从 20 起每项抬 20，
// 四项到满格后不再涨；升级归零、age 进一位」
func TestExperienceCapFollowsAgeUnlocksAndUpgrade(t *testing.T) {
	// TS expect([0, 4].map(...)).toEqual([MAX, MAX])
	for _, unlocks := range []int{0, 4} {
		if got := ExperienceCapOf(1, unlocks); got != ExperienceMax {
			t.Fatalf("AGE I unlocks = %d 时上限 = %v，期望 %v", unlocks, got, ExperienceMax)
		}
	}
	// TS expect([0, 1, 2, 3, 4, 9].map(...)).toEqual([...])
	unlocksList := []int{0, 1, 2, 3, 4, 9}
	want := []float64{
		ExperienceAge2Max,
		ExperienceAge2Max + ExperienceUnlockCap,
		ExperienceAge2Max + 2*ExperienceUnlockCap,
		ExperienceAge2Max + 3*ExperienceUnlockCap,
		ExperienceMax,
		ExperienceMax,
	}
	for i, unlocks := range unlocksList {
		if got := ExperienceCapOf(2, unlocks); got != want[i] {
			t.Fatalf("AGE II unlocks = %d 时上限 = %v，期望 %v", unlocks, got, want[i])
		}
	}
	// TS 显式 age: 1（seeded 本就 1）
	upgraded := UpgradeExperience(expSeeded(ExperienceMax))
	if upgraded.Value != 0 || upgraded.Age != 2 {
		t.Fatalf("升级 = {%v %d}，期望 {0 2}", upgraded.Value, upgraded.Age)
	}
	// 纪元不设终点：从 AGE II 再升一级就进下一个纪元
	age2Up := expSeeded(ExperienceAge2Max)
	age2Up.Age = 2
	next := UpgradeExperience(age2Up)
	if next.Value != 0 || next.Age != 3 {
		t.Fatalf("AGE II 再升 = {%v %d}，期望 {0 3}", next.Value, next.Age)
	}
	// AGE II 什么都没解锁时封在 20
	age2 := expSeeded(0)
	age2.Age = 2
	if got := AddExperience(age2, 30, ExperienceCapOf(2, 0)); got.Value != ExperienceAge2Max {
		t.Fatalf("AGE II 封顶 = %v，期望 %v", got.Value, ExperienceAge2Max)
	}
	// AGE III 同样从 20 起，每张常规科技 +10，八张到 100，再多不涨
	wantAge3 := []float64{20, 30, 40, 50, 60, 70, 80, 90, 100, 100}
	for unlocks, wantCap := range wantAge3 {
		if got := ExperienceCapOf(3, unlocks); got != wantCap {
			t.Fatalf("AGE III unlocks=%d cap=%v want %v", unlocks, got, wantCap)
		}
	}
	clamped := ClampExperience(ExperienceState{Value: 100, Age: 3}, 30)
	if clamped.Value != 30 {
		t.Fatalf("clamp = %v want 30", clamped.Value)
	}
	if view := ExperienceViewOf(ExperienceState{Value: 100, Age: 3}, 1, nil); view.Value != 30 || view.Cap != 30 {
		t.Fatalf("view clamp = %+v", view)
	}
}

// it「解锁项数 = 已落位的市场 + 已买下的科技：没市场没科技是 0，别的建筑不算，tech 为 null 不炸」
func TestAge2UnlocksCountsMarketAndTech(t *testing.T) {
	startedAt := 0.0
	market := BuildSite{
		Building:  "market",
		Coord:     TileCoord{Col: 0, Row: 0},
		StartedAt: &startedAt,
		Workers:   []BuildWorker{},
		Paused:    false,
	}
	// TS const owned = (ids) => ({ owned: ids, lastTaxAt: 0 })
	owned := func(ids ...string) *TechState {
		return &TechState{Owned: ids, LastTaxAt: 0}
	}
	if got := Age2Unlocks([]BuildSite{}, nil); got != 0 {
		t.Fatalf("没市场没科技 = %d，期望 0", got)
	}
	other := market
	other.Building = "lumber-camp"
	if got := Age2Unlocks([]BuildSite{other}, owned("tax")); got != 1 {
		t.Fatalf("别的建筑 + tax = %d，期望 1", got)
	}
	if got := Age2Unlocks([]BuildSite{market}, owned("tree-planting", "corn", "tax")); got != 4 {
		t.Fatalf("市场 + 三张科技 = %d，期望 4", got)
	}
	if got := Age3Unlocks(nil); got != 0 {
		t.Fatalf("AGE3Unlocks(nil) = %d", got)
	}
	if got := Age3Unlocks(owned("land1")); got != 0 {
		t.Fatalf("land1 不抬 = %d", got)
	}
	if got := Age3Unlocks(owned("tree-planting", "corn", "tax")); got != 0 {
		t.Fatalf("AGE2 科技不算 AGE3 = %d", got)
	}
	allAge3 := owned("cabbage-head", "wheat-ear", "stone-residence", "bricks", "dig-stone", "tool-forge", "machinery", "stone-roads", "land1", "bricks")
	if got := Age3Unlocks(allAge3); got != 8 {
		t.Fatalf("AGE3 八张 = %d", got)
	}
	if got := ExperienceUnlocksOf(3, []BuildSite{market}, allAge3); got != 8 {
		t.Fatalf("ExperienceUnlocksOf AGE3 = %d", got)
	}
	if got := ExperienceUnlocksOf(2, []BuildSite{market}, owned("tree-planting", "corn", "tax")); got != 4 {
		t.Fatalf("ExperienceUnlocksOf AGE2 = %d", got)
	}
}

func TestExperienceFirstWindowDailyGain(t *testing.T) {
	state := InitialExperience(expStart)
	state = expRun(state, expClean, expHourAt(23, 0))
	state = expRun(state, expClean, expHourAt(4, 1))
	if state.Value != ExperienceDailyGain {
		t.Fatalf("开局第一个窗口 value = %v，期望 %v", state.Value, ExperienceDailyGain)
	}
	// TS experienceViewOf(state, 0) 用缺省 notices: []；Go 传 nil，切片按长度 + 逐项比较
	view := ExperienceViewOf(state, 0, nil)
	if view.Value != ExperienceDailyGain || view.Cap != ExperienceMax ||
		view.Max != ExperienceMax || view.Age != 1 || len(view.Notices) != 0 {
		t.Fatalf("view = %+v，期望 {%v %v %v 1 []}", view, ExperienceDailyGain, ExperienceMax, ExperienceMax)
	}
}

func TestExperienceNoticesInOrder(t *testing.T) {
	// 封顶：39 / 40 发 +3 只真涨 1，通知也只报 1
	day := SettleExperienceHour(
		ExperienceRuntime{State: expSeeded(39)}, // TS 显式 incident: false（seeded 本就 false）
		expClean,
		expHourAt(4, 1),
		40,
	)
	if len(day.Notices) != 1 || day.Notices[0].Reason != "daily" || day.Notices[0].Delta != 1 {
		t.Fatalf("封顶通知 = %+v，期望 [['daily', 1]]", day.Notices)
	}

	// 同一小时断粮满 6 与欠费满 12：两条，按发生顺序、id 自增
	ready := expSeeded(10)
	ready.StarveHours = ExperienceStarveHours - 1
	ready.UpkeepHours = ExperienceUpkeepHours - 1
	both := SettleExperienceHour(
		ExperienceRuntime{State: ready},
		ExperienceEvents{Starved: true, UpkeepShort: true, Inhabited: true},
		expHourAt(1, 0),
		ExperienceMax,
	)
	type noticeWant struct {
		id     int
		reason string
		delta  float64
	}
	want := []noticeWant{{1, "starve", -1}, {2, "upkeep", -1}}
	if len(both.Notices) != len(want) {
		t.Fatalf("双事发通知 %d 条，期望 %d 条：%+v", len(both.Notices), len(want), both.Notices)
	}
	for i, w := range want {
		got := both.Notices[i]
		if got.ID != w.id || got.Reason != w.reason || got.Delta != w.delta {
			t.Fatalf("notice[%d] = {%d %q %v}，期望 {%d %q %v}",
				i, got.ID, got.Reason, got.Delta, w.id, w.reason, w.delta)
		}
	}

	// 触底：值 0 再扣没真变，不报变动
	floored := expSeeded(0)
	floored.StarveHours = ExperienceStarveHours - 1
	floorRun := SettleExperienceHour(ExperienceRuntime{State: floored}, expStarved, expHourAt(1, 0), ExperienceMax)
	if len(floorRun.Notices) != 0 {
		t.Fatalf("触底不该报变动：%+v", floorRun.Notices)
	}
}
