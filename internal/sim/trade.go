package sim

import (
	"math"
	"slices"
)

// trade.go（TS core/trade 1:1）：交易——商队来访开的卖单：一次开 TRADE_OFFER_COUNT
// 种（池子不够就全开，池子大了就 n 选 6），每种带整步与估价。清单与价都按
// 「地图种子 + 年份」摇，同一趟不变，年年可以不同；成交在 world/systems/trade，
// 这里只出清单与算法。只产出数据，不依赖 three / DOM。

// TradeOffer 是一行卖单：这一步多少单位、换多少金币。
type TradeOffer struct {
	Kind  string  `json:"kind"`
	Lot   float64 `json:"lot"`
	Price float64 `json:"price"`
}

// TradeRequest 是一单交易：每种资源卖几个整步（0 或不写 = 不卖）。
type TradeRequest struct {
	Lots map[string]float64 `json:"lots"` // TS Partial<Record> 缺省 0
}

// tradeKindIndexOf 是资源在资源栏里的序（缺名交回 -1，同 TS indexOf）。
func tradeKindIndexOf(kind string) int {
	for index, item := range ResourceKinds {
		if item == kind {
			return index
		}
	}
	return -1
}

// TradeOfferOf 是本次来访的可卖清单：从 specs 里按「种子 + 年份」摇
// TRADE_OFFER_COUNT 种（不够就全开），价在带内摇整数；同一年永远同一批，
// 输出按资源栏顺序排。
func TradeOfferOf(specs []TradeSpec, seed uint32, year int) []TradeOffer {
	count := TradeOfferCount
	if len(specs) < count {
		count = len(specs)
	}
	type rankedSpec struct {
		spec TradeSpec
		rank float64
	}
	ranks := make([]rankedSpec, 0, len(specs))
	for _, spec := range specs {
		ranks = append(ranks, rankedSpec{
			spec: spec,
			rank: HashUnit(MixSeed(seed, u32(int64(year))), Fnv1a("trade:"+spec.Kind)),
		})
	}
	slices.SortStableFunc(ranks, func(a, b rankedSpec) int {
		switch {
		case a.rank < b.rank:
			return -1
		case a.rank > b.rank:
			return 1
		}
		return 0
	})
	offer := make([]TradeOffer, 0, count)
	for _, item := range ranks[:count] {
		spec := item.spec
		unit := HashUnit(MixSeed(seed, u32(int64(year))), Fnv1a("price:"+spec.Kind))
		offer = append(offer, TradeOffer{
			Kind:  spec.Kind,
			Lot:   float64(spec.Lot),
			Price: float64(spec.Band[0]) + math.Floor(unit*float64(spec.Band[1]-spec.Band[0]+1)),
		})
	}
	slices.SortStableFunc(offer, func(a, b TradeOffer) int {
		return tradeKindIndexOf(a.Kind) - tradeKindIndexOf(b.Kind)
	})
	return offer
}

// TradableLotsOf 是每行卖单按当前库存能凑出几个整步（余数不算），与清单同序。
func TradableLotsOf(offer []TradeOffer, stock ResourceStock) []int {
	out := make([]int, 0, len(offer))
	for _, item := range offer {
		out = append(out, int(math.Floor(stock.At(item.Kind)/item.Lot)))
	}
	return out
}
