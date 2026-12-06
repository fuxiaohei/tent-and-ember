package world

// 镜像 TS test/world/caravan.test.ts（rev acb1c08）。

import (
	"math"
	"slices"
	"testing"

	sim "tiny-town-go/internal/sim"
)

// carTown 开一局并把市场落在第一块空地上（此刻还没商队）。
func carTown(t *testing.T, startSeconds float64) *GameWorld {
	t.Helper()
	stock := sim.EmptyResources // TS {...EMPTY_RESOURCES, wood: 200, stone: 100, food: 100}
	stock.Wood = 200
	stock.Stone = 100
	stock.Food = 100
	w := CreateGameWorld(GameWorldOptions{
		Frame:        sim.GridFrame,
		StartSeconds: startSeconds,
		Resources:    &stock,
	})
	PlaceCamp(w, nil)
	market, ok := FreeSpot(w.View(), "market")
	if !ok {
		t.Fatal("carTown: 没有能落市场的空地")
	}
	w.Input.Place = &sim.PlaceRequest{Building: "market", Coord: market}
	w.Tick()
	return w
}

// carTripOf 当次行程（世界存档里那份）。
func carTripOf(t *testing.T, w *GameWorld) *sim.CaravanTrip {
	t.Helper()
	trip := w.Save().CaravanTrip
	if trip == nil {
		t.Fatal("carTripOf: 存档里没有当次行程")
	}
	return trip
}

func TestUpdateCaravanRegularTrip(t *testing.T) {
	// 春 D2 前落成走常规场：10:00 出场、当天扎营、秋 D4 16:00 收摊走人
	w := carTown(t, sim.GameSecondsOf(1, "spring", 1, 8))
	if idle := w.View().Caravan; idle != nil {
		t.Fatalf("idle = %+v, want nil", idle)
	}

	AdvanceTo(w, sim.GameSecondsOf(1, "spring", 2, 10)+300)
	trip := carTripOf(t, w)
	onRoad := w.View().Caravan
	walk := float64(len(trip.Route)-1) * sim.CaravanTileGameSeconds

	// 走到就歇脚，出场当天 18:00 扎营（晚到就走到再扎）
	AdvanceTo(w, math.Max(trip.StartAt+walk, sim.GameSecondsOf(1, "spring", 2, 18))+60)
	camped := w.View().Caravan
	AdvanceTo(w, sim.GameSecondsOf(1, "autumn", 4, 16)+60)
	leaving := w.View().Caravan
	AdvanceTo(w, sim.CaravanEndAt(*trip)+60)
	// 走完就归零：再推几帧也不能把行程又建出来（否则清了又建每帧翻状态）
	AdvanceTo(w, sim.CaravanEndAt(*trip)+120)

	got := struct {
		appeared bool
		walking  bool
		camped   bool
		packing  bool
		gone     bool // true = 行程还在（TS 非 null）
		settled  bool // true = 存档里还有行程
	}{
		appeared: onRoad != nil,
		walking:  onRoad != nil && onRoad.Stage == "walking",
		camped:   camped != nil && camped.Stage == "camped",
		packing:  leaving != nil && leaving.Stage == "returning",
		gone:     w.View().Caravan != nil,
		settled:  w.Save().CaravanTrip != nil,
	}
	want := struct {
		appeared bool
		walking  bool
		camped   bool
		packing  bool
		gone     bool
		settled  bool
	}{true, true, true, true, false, false}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestUpdateCaravanMakeupVisitAndNextYear(t *testing.T) {
	// 夏天落成次日 10:00 补一场；秋天落成今年不来，等下一年
	// 夏 D3 下午落成：当天不来，次日 10:00 来
	summer := carTown(t, sim.GameSecondsOf(1, "summer", 3, 15))
	AdvanceTo(summer, sim.GameSecondsOf(1, "summer", 3, 23))
	before := summer.View().Caravan
	AdvanceTo(summer, sim.GameSecondsOf(1, "summer", 4, 10)+300)
	catchUp := summer.View().Caravan
	// 秋 D2 落成：今年空窗，次年春 D2 10:00 才来
	autumn := carTown(t, sim.GameSecondsOf(1, "autumn", 2, 8))
	AdvanceTo(autumn, sim.GameSecondsOf(1, "autumn", 5, 12))
	thisYear := autumn.View().Caravan
	AdvanceTo(autumn, sim.GameSecondsOf(2, "spring", 2, 10)+300)
	nextYear := autumn.View().Caravan

	got := struct {
		summerNight   bool // true = 当晚已有行程（TS 非 null）
		summerNextDay bool
		autumnYear    bool // true = 今年已有行程（TS 非 null）
		nextSpring    bool
	}{
		summerNight:   before != nil,
		summerNextDay: catchUp != nil && catchUp.Stage == "walking",
		autumnYear:    thisYear != nil,
		nextSpring:    nextYear != nil && nextYear.Stage == "walking",
	}
	want := struct {
		summerNight   bool
		summerNextDay bool
		autumnYear    bool
		nextSpring    bool
	}{false, true, false, true}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestUpdateCaravanSaveRoundTrip(t *testing.T) {
	// 读档落在行程中间：存档走一遍 JSON，时刻 / 落脚格 / 路线不换，位置按时刻推
	w := carTown(t, sim.GameSecondsOf(1, "spring", 1, 8))
	AdvanceTo(w, sim.GameSecondsOf(1, "spring", 2, 10)+300)
	trip := carTripOf(t, w)
	walk := float64(len(trip.Route)-1) * sim.CaravanTileGameSeconds
	AdvanceTo(w, math.Max(trip.StartAt+walk, sim.GameSecondsOf(1, "spring", 2, 18))+60)
	before := w.View().Caravan
	saved, ok := sim.ParseSave(sim.SerializeSave(w.Save()))
	if !ok {
		t.Fatal("存档走一遍 JSON 就读不回来了")
	}
	restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &saved})
	after := carTripOf(t, restored)
	afterView := restored.View().Caravan

	sameStage := (afterView == nil) == (before == nil) &&
		(afterView == nil || afterView.Stage == before.Stage)
	sameProgress := (afterView == nil) == (before == nil) &&
		(afterView == nil || afterView.Progress == before.Progress)
	got := struct {
		sameStartAt  bool
		sameTarget   bool
		sameRoute    bool
		sameStage    bool
		sameProgress bool
		camped       bool
	}{
		sameStartAt: after.StartAt == trip.StartAt,
		// TS 以 sameCoord 断言；TileCoord 是值类型，直接值相等
		sameTarget: after.Target == trip.Target,
		// TS 以 JSON.stringify 比较整条路线；逐格值相等同义（合同 §8）
		sameRoute:    slices.Equal(after.Route, trip.Route),
		sameStage:    sameStage,
		sameProgress: sameProgress,
		camped:       afterView != nil && afterView.Stage == "camped",
	}
	want := struct {
		sameStartAt  bool
		sameTarget   bool
		sameRoute    bool
		sameStage    bool
		sameProgress bool
		camped       bool
	}{true, true, true, true, true, true}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}
