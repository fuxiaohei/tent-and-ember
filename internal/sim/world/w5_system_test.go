package world

// w5_system_test.go（TS test/world/trade.test.ts 的订单交割/买入段 1:1 翻译）：
// 交割：整组扣货一口价金币、已交割/货不够当没点；买入：整步清单、
// 金币先营地后仓库、货按营地→仓库放、放不下整单拒绝。系统暂不进调度——迷你运行时直跑。

import (
	"testing"

	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// w5Harness 订单交割/买入一套资源。
type w5Harness struct {
	rt         *ecs.Runtime
	time       *sim.WorldTime
	storage    *sim.StoreState
	orders     *OrdersState
	chronicle  *ChronicleState
	experience *sim.ExperienceRuntime
	input      *HostInputState
}

func newW5Harness(t *testing.T, now float64, camp sim.ResourceStock, order sim.TradeOrder) *w5Harness {
	t.Helper()
	trip := &sim.CaravanTrip{
		Year:    1,
		StartAt: sim.GameSecondsOf(1, "autumn", 1, 10),
		Target:  sim.TileCoord{Col: 4, Row: 4},
		Route:   []sim.TileCoord{{Col: 2, Row: 2}, {Col: 4, Row: 4}},
	}
	h := &w5Harness{
		time:       &sim.WorldTime{Seconds: now, LastAt: now},
		storage:    &sim.StoreState{Camp: camp},
		orders:     &OrdersState{Orders: []sim.TradeOrder{order}, Done: []int{}},
		chronicle:  &ChronicleState{Milestones: []MilestoneEntry{}, Events: []ChronicleEvent{}},
		experience: &sim.ExperienceRuntime{State: sim.ExperienceState{Age: 2}},
		input:      &HostInputState{},
	}
	sites := []sim.BuildSite{{Building: "base-camp", Coord: sim.TileCoord{Col: 8, Row: 8}}}
	tech := (*sim.TechState)(nil)
	h.rt = mustRuntime(t, []ecs.Entry{
		ecs.EntryOf(Time, h.time),
		ecs.EntryOf(Caravan, trip),
		ecs.EntryOf(Sites, &sites),
		ecs.EntryOf(Tech, tech),
		ecs.EntryOf(Storage, h.storage),
		ecs.EntryOf(Orders, h.orders),
		ecs.EntryOf(Experience, h.experience),
		ecs.EntryOf(Chronicle, h.chronicle),
	}, []ecs.Entry{ecs.EntryOf(HostInput, h.input)})
	return h
}

func (h *w5Harness) storageNow() sim.StoreState {
	value, _ := ecs.ResValue[*sim.StoreState](h.rt, Storage)
	return *value
}

func (h *w5Harness) ordersNow() *OrdersState {
	value, _ := ecs.ResValue[*OrdersState](h.rt, Orders)
	return value
}

func (h *w5Harness) chronicleNow() *ChronicleState {
	value, _ := ecs.ResValue[*ChronicleState](h.rt, Chronicle)
	return value
}

// TestDeliverOrder 交割：整组扣货、一口价金币当场面清；已交割 / 货不够当没点。
func TestDeliverOrder(t *testing.T) {
	order := sim.TradeOrder{
		Items: []sim.OrderItem{{Kind: "wood", Units: 20}, {Kind: "stone", Units: 10}},
		Coins: 80,
	}
	h := newW5Harness(t, sim.GameSecondsOf(1, "autumn", 1, 12),
		sim.ResourceStock{Wood: 30, Stone: 10, Coin: 5}, order)
	index := 0
	h.input.DeliverOrder = &index
	h.rt.Tick(ecs.NewSchedule(DeliverOrder))

	got := h.storageNow().Camp
	if got.Wood != 10 || got.Stone != 0 || got.Coin != 85 {
		t.Errorf("交割账不对：%+v", got)
	}
	if orders := h.ordersNow(); len(orders.Done) != 1 || orders.Done[0] != 0 {
		t.Errorf("该记已交割：%+v", orders.Done)
	}
	if c := h.chronicleNow(); c.Orders != 1 {
		t.Errorf("镇志 %d 单 ≠ 1", c.Orders)
	}

	// 已交割再来：当没点
	h.input.DeliverOrder = &index
	h.rt.Tick(ecs.NewSchedule(DeliverOrder))
	if got := h.storageNow().Camp; got.Coin != 85 {
		t.Errorf("重复交割不该再收钱：%+v", got)
	}

	// 货不够：当没点，账不动
	poor := newW5Harness(t, sim.GameSecondsOf(1, "autumn", 1, 12),
		sim.ResourceStock{Wood: 5, Stone: 10}, order)
	poor.input.DeliverOrder = &index
	poor.rt.Tick(ecs.NewSchedule(DeliverOrder))
	if got := poor.storageNow().Camp; got.Wood != 5 || got.Coin != 0 {
		t.Errorf("货不够不该动账：%+v", got)
	}

	// 商队不在场（歇脚窗口外）：当没点
	away := newW5Harness(t, sim.GameSecondsOf(1, "autumn", 4, 17),
		sim.ResourceStock{Wood: 30, Stone: 10}, order)
	away.input.DeliverOrder = &index
	away.rt.Tick(ecs.NewSchedule(DeliverOrder))
	if got := away.storageNow().Camp; got.Coin != 0 {
		t.Errorf("商队不在场不该成交：%+v", got)
	}
}

// TestBuyResources 买入：整步清单换货；金币不够 / 放不下整单都当没点，账不动。
func TestBuyResources(t *testing.T) {
	h := newW5Harness(t, sim.GameSecondsOf(1, "autumn", 1, 12),
		sim.ResourceStock{Coin: 100}, sim.TradeOrder{})
	buy := sim.BuyOfferOf(sim.TradeSpecs)
	wood := buy[0] // wood 一行
	h.input.Buy = &sim.TradeRequest{Lots: map[string]float64{"wood": 1}}
	h.rt.Tick(ecs.NewSchedule(BuyResources))

	got := h.storageNow().Camp
	if got.Wood != wood.Lot {
		t.Errorf("买进木 %v ≠ %v", got.Wood, wood.Lot)
	}
	if got.Coin != 100-wood.Price {
		t.Errorf("金币 %v ≠ %v", got.Coin, 100-wood.Price)
	}
	if c := h.chronicleNow(); c.TradeValue != wood.Price {
		t.Errorf("镇志成交额 %v ≠ %v", c.TradeValue, wood.Price)
	}

	// 金币不够：整单拒绝
	poor := newW5Harness(t, sim.GameSecondsOf(1, "autumn", 1, 12),
		sim.ResourceStock{Coin: 1}, sim.TradeOrder{})
	poor.input.Buy = &sim.TradeRequest{Lots: map[string]float64{"wood": 1}}
	poor.rt.Tick(ecs.NewSchedule(BuyResources))
	if got := poor.storageNow().Camp; got.Wood != 0 || got.Coin != 1 {
		t.Errorf("金币不够不该动账：%+v", got)
	}

	// 非整步当没点
	bad := newW5Harness(t, sim.GameSecondsOf(1, "autumn", 1, 12),
		sim.ResourceStock{Coin: 100}, sim.TradeOrder{})
	bad.input.Buy = &sim.TradeRequest{Lots: map[string]float64{"wood": 1.5}}
	bad.rt.Tick(ecs.NewSchedule(BuyResources))
	if got := bad.storageNow().Camp; got.Wood != 0 {
		t.Errorf("非整步不该成交：%+v", got)
	}
}
