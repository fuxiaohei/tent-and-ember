package sim

// trade_orders_test.go（TS test/core/trade.test.ts 新增段 1:1 翻译）：
// priceRate 赶集加价 / 买入清单 / 订单池 / 一张组合单。

import (
	"math"
	"testing"
)

// TestTradeOfferPriceRate priceRate 把价乘完向上取整；缺省与传 1 都不动价。
func TestTradeOfferPriceRate(t *testing.T) {
	base := TradeOfferOf(TradeSpecs, 4242, 1, 1)
	for _, offer := range base {
		// 恒等
		for _, spec := range TradeSpecs {
			if spec.Kind == offer.Kind && (offer.Price < float64(spec.Band[0]) || offer.Price > float64(spec.Band[1])) {
				t.Errorf("%s 价 %v 出带 [%d,%d]", offer.Kind, offer.Price, spec.Band[0], spec.Band[1])
			}
		}
	}
	rated := TradeOfferOf(TradeSpecs, 4242, 1, 1.5)
	for index, offer := range rated {
		want := math.Ceil(base[index].Price * 1.5)
		if offer.Price != want {
			t.Errorf("%s 赶集价 %v ≠ ceil(%v×1.5)=%v", offer.Kind, offer.Price, base[index].Price, want)
		}
	}
}

// TestBuyOfferOf 买入四种基本货：步长与卖单同，价恒高于卖价上限（买来转卖不赚）。
func TestBuyOfferOf(t *testing.T) {
	buy := BuyOfferOf(TradeSpecs)
	if len(buy) != len(BasicResourceKinds) {
		t.Fatalf("买入 %d 行 ≠ %d", len(buy), len(BasicResourceKinds))
	}
	for index, row := range buy {
		if row.Kind != BasicResourceKinds[index] {
			t.Errorf("行序 %s ≠ %s", row.Kind, BasicResourceKinds[index])
		}
		for _, spec := range TradeSpecs {
			if spec.Kind != row.Kind {
				continue
			}
			if row.Lot != float64(spec.Lot) {
				t.Errorf("%s 步长 %v ≠ %v", row.Kind, row.Lot, spec.Lot)
			}
			if row.Price <= float64(spec.Band[1]) {
				t.Errorf("%s 买价 %v 该高于卖价上限 %v", row.Kind, row.Price, spec.Band[1])
			}
		}
	}
}

// TestOrderPoolOf 死单不进池：产得出（有建成产线）或仓里有货的才收。
func TestOrderPoolOf(t *testing.T) {
	started := float64(0)
	sites := []BuildSite{
		{Building: "lumber-camp", Coord: TileCoord{Col: 1, Row: 1}, StartedAt: &started}, // 木有产线
		{Building: "quarry", Coord: TileCoord{Col: 2, Row: 2}},                           // 在建：不算
	}
	stock := ResourceStock{Fish: 5} // 鱼仓里有货
	pool := OrderPoolOf(TradeSpecs, sites, stock, 100000)
	want := map[string]bool{"wood": true, "fish": true}
	got := map[string]bool{}
	for _, kind := range pool {
		got[kind] = true
	}
	for _, kind := range []string{"wood", "stone", "food", "fish", "plank", "smoked-fish"} {
		if got[kind] != want[kind] {
			t.Errorf("%s 进池 %v ≠ %v", kind, got[kind], want[kind])
		}
	}
}

// TestTradeOrdersOf 一张组合单：2~3 项货、量是整步且在日产 × 8~15 天的带内；
// 一口价 = 各项按卖价上限 × 2 合计；同种子同池同结果。
func TestTradeOrdersOf(t *testing.T) {
	pool := []string{"wood", "stone", "food", "fish"}
	orders := TradeOrdersOf(pool, TradeSpecs, 4242, 1)
	if len(orders) != 1 {
		t.Fatalf("订单 %d 张 ≠ 1", len(orders))
	}
	items := orders[0].Items
	if len(items) < OrderItemMin || len(items) > OrderItemMax {
		t.Errorf("项数 %d ∉ [%d,%d]", len(items), OrderItemMin, OrderItemMax)
	}
	distinct := map[string]bool{}
	coins := 0.0
	for _, item := range items {
		distinct[item.Kind] = true
		spec := TradeSpec{}
		for _, candidate := range TradeSpecs {
			if candidate.Kind == item.Kind {
				spec = candidate
			}
		}
		daily := DailyOutput[item.Kind]
		if math.Mod(item.Units, float64(spec.Lot)) != 0 {
			t.Errorf("%s 量 %v 不是整步", item.Kind, item.Units)
		}
		low := math.Round((daily*OrderDaysMin)/float64(spec.Lot)) * float64(spec.Lot)
		high := math.Round((daily*OrderDaysMax)/float64(spec.Lot)) * float64(spec.Lot)
		if item.Units < low || item.Units > high {
			t.Errorf("%s 量 %v 出带 [%v,%v]", item.Kind, item.Units, low, high)
		}
		coins += (item.Units / float64(spec.Lot)) * float64(spec.Band[1]) * OrderPriceRate
	}
	if len(distinct) != len(items) {
		t.Error("项该两两不同")
	}
	if orders[0].Coins != math.Round(coins) {
		t.Errorf("一口价 %v ≠ %v", orders[0].Coins, math.Round(coins))
	}
	again := TradeOrdersOf(pool, TradeSpecs, 4242, 1)
	if len(again) != 1 || len(again[0].Items) != len(items) || again[0].Coins != orders[0].Coins {
		t.Error("同种子同池该同结果")
	}
	// 池不足 2 项不成单
	if got := TradeOrdersOf(pool[:1], TradeSpecs, 4242, 1); len(got) != 0 {
		t.Errorf("池不足不该成单：%+v", got)
	}
}
