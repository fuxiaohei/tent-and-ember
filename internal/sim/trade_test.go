package sim

import (
	"encoding/json"
	"math"
	"slices"
	"strings"
	"testing"
)

// 镜像 TS test/core/trade.test.ts（rev 5b450ca）。

// tradeOfferJSON 是 TS JSON.stringify(tradeOfferOf(...)) 的对等物（比较稳定性用）。
func tradeOfferJSON(specs []TradeSpec, year int) string {
	data, _ := json.Marshal(TradeOfferOf(specs, 4242, year, 1))
	return string(data)
}

// tradeKinds 是清单的资源名列表（TS offer.map(row => row.kind)）。
func tradeKinds(offer []TradeOffer) []string {
	kinds := make([]string, 0, len(offer))
	for _, row := range offer {
		kinds = append(kinds, row.Kind)
	}
	return kinds
}

// TestTradeOfferFullPool 镜像「池子六种时每次全开：价落在带内、步长对、价永远比
// 一步的量小」。
func TestTradeOfferFullPool(t *testing.T) {
	offer := TradeOfferOf(TradeSpecs, 4242, 1, 1)

	// kinds：TS toEqual(TRADE_SPECS.map(spec => spec.kind)) → 逐项比较
	want := make([]string, 0, len(TradeSpecs))
	for _, spec := range TradeSpecs {
		want = append(want, spec.Kind)
	}
	if got := tradeKinds(offer); !dtSameReasons(got, want) {
		t.Errorf("kinds = %v, want %v", got, want)
	}

	for _, row := range offer {
		var band [2]int
		for _, spec := range TradeSpecs {
			if spec.Kind == row.Kind {
				band = spec.Band
			}
		}
		// inBand：Number.isInteger(price) && band[0] <= price <= band[1] && price < lot
		inBand := row.Price == math.Trunc(row.Price) &&
			row.Price >= float64(band[0]) &&
			row.Price <= float64(band[1]) &&
			row.Price < row.Lot
		if !inBand {
			t.Errorf("%s price %v not in band %v (lot %v)", row.Kind, row.Price, band, row.Lot)
		}
		// lotsRight：TRADE_SPECS.some(spec => spec.kind === row.kind && spec.lot === row.lot)
		lotsRight := false
		for _, spec := range TradeSpecs {
			if spec.Kind == row.Kind && float64(spec.Lot) == row.Lot {
				lotsRight = true
			}
		}
		if !lotsRight {
			t.Errorf("%s lot %v mismatch", row.Kind, row.Lot)
		}
	}
}

// TestTradeOfferStablePerYear 镜像「清单与价按「种子 + 年份」摇：同一年同一份，
// 年年可以不同」。
func TestTradeOfferStablePerYear(t *testing.T) {
	first := tradeOfferJSON(TradeSpecs, 1)
	years := map[string]bool{}
	for _, year := range []int{1, 2, 3, 4, 5, 6} {
		years[tradeOfferJSON(TradeSpecs, year)] = true
	}
	// TS 以 toEqual({stable, distinct}) 结构比较 → 逐项比较
	if first != tradeOfferJSON(TradeSpecs, 1) {
		t.Errorf("offer not stable within a year")
	}
	if len(years) <= 1 {
		t.Errorf("offers should differ across years, got %d distinct", len(years))
	}
}

// TestTradeOfferPicksSixFromPool 镜像「池子大了才真抽 6 选 n：一年一样、落下的那
// 一种年年可以不同」。
func TestTradeOfferPicksSixFromPool(t *testing.T) {
	// 七种规格（多一种假 coin）：每次只开 6 种，落选的换年份可以换人
	pool := append(append([]TradeSpec{}, TradeSpecs...), TradeSpec{Kind: "coin", Lot: 5, Band: [2]int{1, 2}})
	pick := func(year int) []string {
		kinds := tradeKinds(TradeOfferOf(pool, 4242, year, 1))
		slices.Sort(kinds) // TS .sort() 字典序
		return kinds
	}
	once := strings.Join(pick(1), ",") // TS .join()
	if len(pick(1)) != TradeOfferCount {
		t.Errorf("picked %d kinds, want %d", len(pick(1)), TradeOfferCount)
	}
	seen := map[string]bool{}
	for _, year := range []int{1, 2, 3, 4, 5, 6} {
		seen[strings.Join(pick(year), ",")] = true
	}
	// TS 以 toEqual({count, stable, distinct}) 结构比较 → 逐项比较
	if once != strings.Join(pick(1), ",") {
		t.Errorf("pick not stable within a year")
	}
	if len(seen) <= 1 {
		t.Errorf("picks should differ across years, got %d distinct", len(seen))
	}
}

// TestTradableLotsFloorDiv 镜像「可卖整步按库存凑：余数不算」。
func TestTradableLotsFloorDiv(t *testing.T) {
	offer := []TradeOffer{{Kind: "wood", Lot: 20, Price: 3}}
	stock := ResourceStock{Wood: 45}
	got := TradableLotsOf(offer, stock)
	// TS toEqual([2]) → 逐项比较
	if len(got) != 1 || got[0] != 2 {
		t.Errorf("tradableLotsOf = %v, want [2]", got)
	}
}
