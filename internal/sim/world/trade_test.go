package world

// 镜像 TS test/world/trade.test.ts（rev acb1c08）。

import (
	"fmt"
	"math"
	"testing"

	sim "tiny-town-go/internal/sim"
)

// tradeTown 开一局（有钱可卖），可选把市场落在第一块空地上。
func tradeTown(t *testing.T, startSeconds float64, market bool) *GameWorld {
	t.Helper()
	stock := sim.EmptyResources // TS {...EMPTY_RESOURCES, wood: 1000, stone: 1000, food: 1000, fish: 1000}
	stock.Wood = 1000
	stock.Stone = 1000
	stock.Food = 1000
	stock.Fish = 1000
	w := CreateGameWorld(GameWorldOptions{
		Frame:        sim.GridFrame,
		StartSeconds: startSeconds,
		Resources:    &stock,
	})
	PlaceCamp(w, nil)
	if market {
		spot, ok := FreeSpot(w.View(), "market")
		if !ok {
			t.Fatal("tradeTown: 没有能落市场的空地")
		}
		w.Input.Place = &sim.PlaceRequest{Building: "market", Coord: spot}
		w.Tick()
	}
	return w
}

// tradeCampedAt 推到商队扎营那一段（出场后走完路、过了当天 18:00）。
func tradeCampedAt(t *testing.T, w *GameWorld) {
	t.Helper()
	AdvanceTo(w, sim.GameSecondsOf(1, "summer", 4, 10)+300)
	trip := carTripOf(t, w)
	walk := float64(len(trip.Route)-1) * sim.CaravanTileGameSeconds
	AdvanceTo(w, math.Max(trip.StartAt+walk, sim.GameSecondsOf(1, "summer", 4, 18))+60)
}

// tradeStoreOf 找某一类仓储的读值（TS stores.find(...)!）。
func tradeStoreOf(t *testing.T, view *WorldView, building string) StoreView {
	t.Helper()
	for _, store := range view.Stores {
		if store.Building == building {
			return store
		}
	}
	t.Fatalf("tradeStoreOf: 没有 %s 的仓储", building)
	return StoreView{}
}

func TestTradeResourcesLockFollowsState(t *testing.T) {
	// 锁因跟着状态走：没市场 → 没商队 → 驻扎解锁；成交扣整步、金币按当次价进营地
	idle := tradeTown(t, sim.GameSecondsOf(1, "summer", 3, 15), false).View().Trade
	w := tradeTown(t, sim.GameSecondsOf(1, "summer", 3, 15), true)
	waiting := w.View().Trade
	tradeCampedAt(t, w)
	before := w.View()
	row := before.Trade.Offer[0]
	w.Input.Trade = &sim.TradeRequest{Lots: map[string]float64{row.Kind: 1}}
	w.Tick()
	after := w.View()

	type tradeLockRead struct {
		noMarket  string
		noCaravan string
		unlocked  string
		sold      float64
		gained    float64
		rate      string
	}
	got := tradeLockRead{
		noMarket:  idle.Reason,
		noCaravan: waiting.Reason,
		unlocked:  before.Trade.Reason, // TS null ⇔ Go 空串
		sold:      before.Storage.At(row.Kind) - after.Storage.At(row.Kind),
		gained:    after.Storage.Coin - before.Storage.Coin,
		// TS 的 rate 断言期望就是同一表达式（恒真），照抄保留（合同 §8）
		rate: fmt.Sprintf("%v:%v", row.Lot, row.Price),
	}
	want := tradeLockRead{
		noMarket:  "no-market",
		noCaravan: "no-caravan",
		unlocked:  "",
		sold:      row.Lot,
		gained:    row.Price,
		rate:      fmt.Sprintf("%v:%v", row.Lot, row.Price),
	}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestTradeResourcesRejectsInvalidOrders(t *testing.T) {
	// 不合法的单当没点：超上限 / 非整数 / 全零 / 商队不在场，库存与金币都不动
	w := tradeTown(t, sim.GameSecondsOf(1, "summer", 3, 15), true)
	// 商队没来：整单不认
	early := w.View()
	w.Input.Trade = &sim.TradeRequest{Lots: map[string]float64{"wood": 1}}
	w.Tick()
	skipped := w.View()
	tradeCampedAt(t, w)
	before := w.View()
	row := before.Trade.Offer[0]
	for _, lots := range []map[string]float64{
		{row.Kind: float64(row.Max) + 1}, // 超上限
		{row.Kind: 1.5},                  // 非整数
		{},                               // 全零
	} {
		w.Input.Trade = &sim.TradeRequest{Lots: lots}
		w.Tick()
	}
	after := w.View()
	// 走完行程后也不认
	trip := carTripOf(t, w)
	AdvanceTo(w, sim.CaravanEndAt(*trip)+60)
	gone := w.View()
	w.Input.Trade = &sim.TradeRequest{Lots: map[string]float64{row.Kind: 1}}
	w.Tick()

	got := struct {
		beforeCaravan float64
		untouched     bool
		coins         bool
		afterVisit    bool
	}{
		beforeCaravan: skipped.Storage.Wood - early.Storage.Wood,
		untouched:     after.Storage.At(row.Kind) == before.Storage.At(row.Kind),
		coins:         after.Storage.Coin == before.Storage.Coin,
		afterVisit:    w.View().Storage.Coin == gone.Storage.Coin,
	}
	want := struct {
		beforeCaravan float64
		untouched     bool
		coins         bool
		afterVisit    bool
	}{0, true, true, true}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestTradeResourcesWholeOrder(t *testing.T) {
	// 整单一次成交：先扣营地、再扣仓库，金币按两行价合计
	w := tradeTown(t, sim.GameSecondsOf(1, "summer", 3, 15), true)
	tradeCampedAt(t, w)
	offer := w.View().Trade.Offer
	fromCamp := offer[0]
	fromWarehouse := offer[1]
	save := w.Save()
	// TS {...EMPTY_RESOURCES, [kind]: lot * 2}：营地 / 仓库各只装一种货
	camp := sim.EmptyResources.With(fromCamp.Kind, fromCamp.Lot*2)
	warehouse := sim.EmptyResources.With(fromWarehouse.Kind, fromWarehouse.Lot*2)
	changed := save
	changed.Storage.Camp = camp
	changed.Storage.Warehouses = []sim.WarehouseStore{{Coord: save.Sites[0].Coord, Stock: warehouse}}
	restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &changed})
	before := restored.View()
	campBefore := tradeStoreOf(t, before, "base-camp")
	warehouseBefore := tradeStoreOf(t, before, "warehouse")
	restored.Input.Trade = &sim.TradeRequest{Lots: map[string]float64{fromCamp.Kind: 1, fromWarehouse.Kind: 1}}
	restored.Tick()
	after := restored.View()
	campAfter := tradeStoreOf(t, after, "base-camp")
	warehouseAfter := tradeStoreOf(t, after, "warehouse")

	got := struct {
		campSold           float64
		warehouseSold      float64
		campUntouched      float64
		warehouseUntouched float64
		coins              float64
	}{
		campSold:           campBefore.Stock.At(fromCamp.Kind) - campAfter.Stock.At(fromCamp.Kind),
		warehouseSold:      warehouseBefore.Stock.At(fromWarehouse.Kind) - warehouseAfter.Stock.At(fromWarehouse.Kind),
		campUntouched:      campAfter.Stock.At(fromWarehouse.Kind),
		warehouseUntouched: warehouseAfter.Stock.At(fromCamp.Kind),
		coins:              after.Storage.Coin - before.Storage.Coin,
	}
	want := struct {
		campSold           float64
		warehouseSold      float64
		campUntouched      float64
		warehouseUntouched float64
		coins              float64
	}{fromCamp.Lot, fromWarehouse.Lot, 0, 0, fromCamp.Price + fromWarehouse.Price}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestTradeResourcesCoinsSurviveSaveRoundTrip(t *testing.T) {
	// 成交的金币过一遍存档往返还在
	w := tradeTown(t, sim.GameSecondsOf(1, "summer", 3, 15), true)
	tradeCampedAt(t, w)
	row := w.View().Trade.Offer[0]
	w.Input.Trade = &sim.TradeRequest{Lots: map[string]float64{row.Kind: 1}}
	w.Tick()
	coins := w.View().Storage.Coin
	save := w.Save()
	restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	roundTripped, ok := sim.ParseSave(sim.SerializeSave(w.Save()))
	if !ok {
		t.Fatal("存档走一遍 JSON 就读不回来了")
	}

	got := struct {
		coins  float64
		loaded float64
		saved  float64
	}{
		coins:  coins,
		loaded: restored.View().Storage.Coin,
		saved:  roundTripped.Storage.Camp.Coin,
	}
	want := struct {
		coins  float64
		loaded float64
		saved  float64
	}{row.Price, row.Price, row.Price}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}
