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

// TradePoolOf 是卖池按纪元分档：AGE3 起才卖黏土 / 砖 / 金属 / 工具，之前只有六种基础货。
func TradePoolOf(age int) []TradeSpec {
	if age >= 3 {
		return TradeSpecs
	}
	out := []TradeSpec{}
	for _, spec := range TradeSpecs {
		if spec.Kind == "clay" || spec.Kind == "brick" || spec.Kind == "metal" || spec.Kind == "tools" {
			continue
		}
		out = append(out, spec)
	}
	return out
}

// TradeOfferOf 是本次来访的可卖清单：从 specs 里按「种子 + 年份」摇
// TRADE_OFFER_COUNT 种（不够就全开），价在带内摇整数；同一年永远同一批，
// 输出按资源栏顺序排。
func TradeOfferOf(specs []TradeSpec, seed uint32, year int, priceRate float64) []TradeOffer {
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
		// priceRate 是加价乘数（赶集用，缺省 1）：乘完向上取整（TS v0.4.0）
		offer = append(offer, TradeOffer{
			Kind:  spec.Kind,
			Lot:   float64(spec.Lot),
			Price: math.Ceil((float64(spec.Band[0]) + math.Floor(unit*float64(spec.Band[1]-spec.Band[0]+1))) * priceRate),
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

// —— 买入与订单（v0.4.0，TS core/trade 的 buyOfferOf/orderPoolOf/tradeOrdersOf）——

// BuyOffer 是一行买入单：一步多少单位、一步多少金币。
type BuyOffer struct {
	Kind  string  `json:"kind"`
	Lot   float64 `json:"lot"`
	Price float64 `json:"price"`
}

// BuyOfferOf 买入清单：四种基本货各一行，一步的量与卖单同，
// 价 = 卖价上限 × TradeBuyRate + TradeBuyMarkup，一次来访不变（TS buyOfferOf）。
func BuyOfferOf(specs []TradeSpec) []BuyOffer {
	offers := []BuyOffer{}
	for _, kind := range BasicResourceKinds {
		for _, spec := range specs {
			if spec.Kind == kind {
				offers = append(offers, BuyOffer{
					Kind:  kind,
					Lot:   float64(spec.Lot),
					Price: float64(spec.Band[1]*TradeBuyRate + TradeBuyMarkup),
				})
				break
			}
		}
	}
	return offers
}

// OrderItem 是订单要的一项货：哪种、要多少单位（恒是步长的整数倍）。
type OrderItem struct {
	Kind  string  `json:"kind"`
	Units float64 `json:"units"`
}

// TradeOrder 是一张订单：一组货的一口价收购单——一次给足整组才交割。
type TradeOrder struct {
	Items []OrderItem `json:"items"`
	Coins float64     `json:"coins"`
}

// OrderProducers 是产得出这种货的建筑：订单进池判定用（TS ORDER_PRODUCERS）。
var OrderProducers = map[string][]string{
	"wood":        {"lumber-camp", "timber-camp"},
	"stone":       {"quarry", "stone-yard"},
	"food":        {"plantation"},
	"fish":        {"fishery"},
	"plank":       {"sawmill"},
	"smoked-fish": {"smokehouse"},
	"clay":        {"clay-pit"},
	"brick":       {"brick-kiln"},
	"metal":       {"iron-mine"},
	"tools":       {"workshop"},
}

// OrderPoolOf 进池的货：产得出（有对应产线，只数建成的）或仓里有货——
// 产不出又没货的是死单（TS orderPoolOf）。
func OrderPoolOf(specs []TradeSpec, sites []BuildSite, stock ResourceStock, now float64) []string {
	pool := []string{}
	for _, spec := range specs {
		producers := OrderProducers[spec.Kind]
		built := false
		for _, site := range sites {
			for _, producer := range producers {
				if site.Building == producer && StageAt(site, now) == "finished" {
					built = true
				}
			}
		}
		if built || stock.At(spec.Kind) > 0 {
			pool = append(pool, spec.Kind)
		}
	}
	return pool
}

// TradeOrdersOf 到场摇单：一张组合单——池里按「种子 + 年份」排序取前 2~3 项，
// 每项的量 = 日产 × 8~15 天折整步，一口价 = 各项按卖价上限 × OrderPriceRate 合计。
// 同种子同池同结果；池不足 OrderItemMin 不成单（TS tradeOrdersOf）。
func TradeOrdersOf(pool []string, specs []TradeSpec, seed uint32, year int) []TradeOrder {
	type rankedKind struct {
		kind string
		rank float64
	}
	base := MixSeed(seed, uint32(year))
	ranked := make([]rankedKind, 0, len(pool))
	for _, kind := range pool {
		ranked = append(ranked, rankedKind{kind: kind,
			rank: HashUnit(base, Fnv1a("order:"+kind))})
	}
	for i := 0; i < len(ranked); i++ {
		for j := i + 1; j < len(ranked); j++ {
			if ranked[j].rank < ranked[i].rank {
				ranked[i], ranked[j] = ranked[j], ranked[i]
			}
		}
	}
	if len(ranked) < OrderItemMin {
		return nil
	}
	size := OrderItemMin + int(HashUnit(base, Fnv1a("order-size"))*float64(OrderItemMax-OrderItemMin+1))
	if size > len(ranked) {
		size = len(ranked)
	}
	items := []OrderItem{}
	coins := 0.0
	for _, entry := range ranked[:size] {
		spec := TradeSpec{}
		for _, candidate := range specs {
			if candidate.Kind == entry.kind {
				spec = candidate
				break
			}
		}
		unit := HashUnit(base, Fnv1a("order-days:"+entry.kind))
		days := float64(OrderDaysMin) + math.Floor(unit*float64(OrderDaysMax-OrderDaysMin+1))
		steps := math.Max(1, math.Round((DailyOutput[entry.kind]*days)/float64(spec.Lot)))
		items = append(items, OrderItem{Kind: entry.kind, Units: steps * float64(spec.Lot)})
		coins += steps * float64(spec.Band[1]) * OrderPriceRate
	}
	return []TradeOrder{{Items: items, Coins: math.Round(coins)}}
}
