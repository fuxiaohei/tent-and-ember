package sim

import (
	"slices"
	"testing"
)

// 镜像 TS test/core/hex/delivery.test.ts（rev acb1c08）。

var (
	deliveryCamp      = TileCoord{Col: 2, Row: 3} // TS const CAMP
	deliveryWarehouse = TileCoord{Col: 6, Row: 3} // TS const WAREHOUSE
	deliveryFar       = TileCoord{Col: 9, Row: 7} // TS const FAR
)

// deliveryAt 是 TS (col, row) => ({col, row})。
func deliveryAt(col, row int) TileCoord { return TileCoord{Col: col, Row: row} }

// deliveryStockOf 是 TS (kind, amount) => ({...EMPTY_RESOURCES, [kind]: amount})。
func deliveryStockOf(kind string, amount float64) ResourceStock {
	return EmptyResources.With(kind, amount)
}

// deliveryStore 是 TS store(coord, total, capacity = 600)。
func deliveryStore(coord TileCoord, total, capacity float64) StoreOption {
	return StoreOption{Coord: coord, Total: total, Capacity: capacity}
}

// TS it：路程至少一格；发车把目的地与三个时刻记下来，去程回程等长
func TestDeliveryTravelAndTripMoments(t *testing.T) {
	perEdge := VillagerTileGameSeconds / VillagerCartWalkMultiplier
	if !closeTo(CartTravelSeconds(3), perEdge*3, 2) {
		t.Fatal("三格应走 3×单格")
	}
	if !closeTo(CartTravelSeconds(0), perEdge, 2) {
		t.Fatal("路程至少一格")
	}
	if !closeTo(CartTravelSeconds(-2), perEdge, 2) {
		t.Fatal("负格数也按一格")
	}

	// 发车：记下目的地与三个时刻，没记成已送达
	trip := StartCartTrip(deliveryCamp, deliveryWarehouse, "wood", CartLoad, 1000, 2)
	if trip.Camp != deliveryCamp || trip.Dest != deliveryWarehouse || trip.Kind != "wood" ||
		trip.Load != CartLoad || trip.DepartAt != 1000 || trip.Delivered {
		t.Fatalf("发车记录不对：%+v", trip)
	}
	if !(trip.ArriveAt > trip.DepartAt) {
		t.Fatal("到货应晚于出发")
	}
	if !closeTo(trip.BackAt-trip.ArriveAt, trip.ArriveAt-trip.DepartAt, 2) {
		t.Fatal("去程回程应等长")
	}

	// 进度：去程 0~1、回程反向，出发前与回到场里都没有位置
	progressTrip := StartCartTrip(deliveryCamp, deliveryWarehouse, "wood", CartLoad, 1000, 2)
	progressTravel := CartTravelSeconds(2)
	if _, _, ok := CartProgressAt(progressTrip, 999); ok {
		t.Fatal("出发前没有位置")
	}
	phase, returning, ok := CartProgressAt(progressTrip, 1000)
	if !ok || phase != 0 || returning {
		t.Fatalf("出发那刻应 0 进度，实得 %v %v %v", phase, returning, ok)
	}
	phase, returning, ok = CartProgressAt(progressTrip, 1000+progressTravel/2)
	if !ok || phase != 0.5 || returning {
		t.Fatalf("半程应 0.5，实得 %v %v %v", phase, returning, ok)
	}
	// 到仓储那一刻就算回程起点
	phase, returning, ok = CartProgressAt(progressTrip, progressTrip.ArriveAt)
	if !ok || phase != 0 || !returning {
		t.Fatalf("到货那刻应回程 0，实得 %v %v %v", phase, returning, ok)
	}
	phase, _, _ = CartProgressAt(progressTrip, progressTrip.ArriveAt+progressTravel/4)
	if !closeTo(phase, 0.25, 2) {
		t.Fatalf("回程 1/4 应 0.25，实得 %v", phase)
	}
	if _, returning, ok = CartProgressAt(progressTrip, progressTrip.BackAt-1); !ok || !returning {
		t.Fatal("回到场里前应在回程")
	}
	if _, _, ok = CartProgressAt(progressTrip, progressTrip.BackAt+1); ok {
		t.Fatal("回到场里后没有位置")
	}
	explicit := StartCartTrip(deliveryCamp, deliveryWarehouse, "wood", CartLoad, 1000, 2, 500)
	if explicit.ArriveAt != 1500 || explicit.BackAt != 2000 {
		t.Fatalf("显式 travelSeconds = %v/%v", explicit.ArriveAt, explicit.BackAt)
	}
}

// TS it：发车门槛在 CART_LOAD..+2 里随机挑：同一局同一场同一时刻同值，不同场各抽各的
func TestDeliveryDepartThreshold(t *testing.T) {
	at := 3600.0
	first := CartDepartThreshold(20261113, at, deliveryCamp)
	if first < CartLoad || first > CartLoad+CartDepartJitter {
		t.Fatalf("门槛应落在 %v..%v，实得 %v", CartLoad, CartLoad+CartDepartJitter, first)
	}
	if CartDepartThreshold(20261113, at, deliveryCamp) != first {
		t.Fatal("同局同场同时刻应同值")
	}
	// 不同场 / 不同时刻各自抽，不会全场锁成同一个门槛
	rolls := map[float64]struct{}{}
	for i := 0; i < 50; i++ {
		rolls[CartDepartThreshold(20261113, at+float64(i), deliveryCamp)] = struct{}{}
		rolls[CartDepartThreshold(20261113, at, TileCoord{Col: deliveryCamp.Col + i, Row: deliveryCamp.Row})] = struct{}{}
	}
	if len(rolls) <= 1 {
		t.Fatal("门槛应有变化")
	}
}

// TS it：空位把在途车的货预留掉：同格空位只让一座场发车，已送达 / 送别处的不占
func TestDeliveryInFlightReserve(t *testing.T) {
	options := []StoreOption{{Coord: deliveryWarehouse, Capacity: 100, Total: 90}}
	bound := StartCartTrip(deliveryCamp, deliveryWarehouse, "wood", CartLoad, 1000, 2)
	// 一辆在途车占住刚空出的 10：别的场挑不到这座仓
	if _, ok := PickStoreForCart(StoreOptionsWithInFlight(options, []CartTrip{bound}), CartLoad, func(TileCoord) int { return 1 }); ok {
		t.Fatal("在途车应占住空位")
	}
	// 已到货（回程中）的货已在仓储账上不再占；送别处的不占这座仓
	done := bound
	done.Delivered = true
	elsewhere := StartCartTrip(deliveryCamp, deliveryFar, "wood", CartLoad, 1000, 2)
	if _, ok := PickStoreForCart(StoreOptionsWithInFlight(options, []CartTrip{done, elsewhere}), CartLoad, func(TileCoord) int { return 1 }); !ok {
		t.Fatal("已送达 / 送别处的不该占这座仓")
	}
}

// TS it：发车随机序：同一局同一刻永远同序，且是原表的一个排列
func TestDeliveryCartQueueOrder(t *testing.T) {
	items := []int{1, 2, 3, 4, 5, 6, 7, 8}
	first := CartQueueOrder(20261113, 3600, items)
	if !slices.Equal(CartQueueOrder(20261113, 3600, items), first) {
		t.Fatal("同局同刻应同序")
	}
	sorted := append([]int(nil), first...)
	slices.Sort(sorted)
	if !slices.Equal(sorted, items) {
		t.Fatalf("应是原表的一个排列，实得 %v", first)
	}
}

// TS it：挑仓储：最近的且还装得下一车；一样近按传入顺序，全满不发车
func TestDeliveryPickStoreForCart(t *testing.T) {
	edges := map[TileCoord]int{
		deliveryCamp:      6,
		deliveryWarehouse: 2,
		deliveryFar:       2,
	}
	edgesTo := func(coord TileCoord) int {
		if value, ok := edges[coord]; ok {
			return value
		}
		return 99
	}

	// 最近的仓库胜出；营地更远
	picked, ok := PickStoreForCart([]StoreOption{
		deliveryStore(deliveryCamp, 0, 400),
		deliveryStore(deliveryWarehouse, 0, 600),
		deliveryStore(deliveryFar, 0, 600),
	}, CartLoad, edgesTo)
	if !ok || picked.Coord != deliveryWarehouse {
		t.Fatalf("应挑最近的仓库，实得 %+v", picked)
	}

	// 最近的装不下：跳到下一座；一样近时取传入顺序里的前一座
	picked, ok = PickStoreForCart([]StoreOption{
		deliveryStore(deliveryCamp, 0, 400),
		deliveryStore(deliveryWarehouse, 600-CartLoad+1, 600),
		deliveryStore(deliveryFar, 0, 600),
	}, CartLoad, edgesTo)
	if !ok || picked.Coord != deliveryFar {
		t.Fatalf("最近的装不下应跳下一座，实得 %+v", picked)
	}
	picked, ok = PickStoreForCart([]StoreOption{
		deliveryStore(deliveryWarehouse, 0, 600),
		deliveryStore(deliveryFar, 0, 600),
	}, CartLoad, edgesTo)
	if !ok || picked.Coord != deliveryWarehouse {
		t.Fatalf("一样近应取传入顺序里前一座，实得 %+v", picked)
	}

	// 都满了：不发车
	if _, ok := PickStoreForCart([]StoreOption{
		deliveryStore(deliveryCamp, 400, 400),
		deliveryStore(deliveryWarehouse, 600, 600),
		deliveryStore(deliveryFar, 600, 600),
	}, CartLoad, edgesTo); ok {
		t.Fatal("都满了不该发车")
	}
}

// TS it：只搬得出手一车的仓储，取最近的；正好一车不搬
func TestDeliveryPickStockSourceLoad(t *testing.T) {
	stores := []StockStore{
		{Coord: deliveryAt(2, 1), Stock: deliveryStockOf("wood", 10)},
		{Coord: deliveryAt(3, 1), Stock: deliveryStockOf("wood", 20)},
	}
	// 最近的只有 10（= 一车）：搬不动，退而找远一点的
	got, ok := PickStockSource(deliveryAt(1, 1), stores, "wood", 10)
	if !ok || got != deliveryAt(3, 1) {
		t.Fatalf("应退而找远一点的，实得 %+v", got)
	}
	// 最近的有 11：就搬它
	got, ok = PickStockSource(deliveryAt(1, 1), []StockStore{{Coord: deliveryAt(2, 1), Stock: deliveryStockOf("wood", 11)}}, "wood", 10)
	if !ok || got != deliveryAt(2, 1) {
		t.Fatalf("最近的够一车应搬它，实得 %+v", got)
	}
	// 所有仓储都拿不出一车：等
	even := []StockStore{
		{Coord: deliveryAt(2, 1), Stock: deliveryStockOf("wood", 10)},
		{Coord: deliveryAt(3, 1), Stock: deliveryStockOf("wood", 10)},
	}
	if _, ok := PickStockSource(deliveryAt(1, 1), even, "wood", 10); ok {
		t.Fatal("都拿不出一车应等")
	}
	if _, ok := PickStockSource(deliveryAt(1, 1), nil, "wood", 10); ok {
		t.Fatal("没有仓储应等")
	}
}

// TS it：同距并列按 row、再按 col 挑；只看传入的那种原料
func TestDeliveryPickStockSourceTieBreak(t *testing.T) {
	stores := []StockStore{
		{Coord: deliveryAt(2, 1), Stock: deliveryStockOf("wood", 20)},
		{Coord: deliveryAt(0, 1), Stock: deliveryStockOf("wood", 20).With("fish", 20)},
	}
	if got, ok := PickStockSource(deliveryAt(1, 1), stores, "wood", 10); !ok || got != deliveryAt(0, 1) {
		t.Fatalf("同距应按 col 挑，实得 %+v", got)
	}
	// 只有第二座有鱼：挑它
	if got, ok := PickStockSource(deliveryAt(1, 1), stores, "fish", 10); !ok || got != deliveryAt(0, 1) {
		t.Fatalf("应挑有鱼的那座，实得 %+v", got)
	}
}

func TestDeliveryMaxEdgesBoundary(t *testing.T) {
	near := deliveryAt(8, 8)
	far := deliveryAt(9, 9)
	edges := map[TileCoord]int{
		near: CART_DELIVERY_MAX_EDGES,
		far:  CART_DELIVERY_MAX_EDGES + 1,
	}
	edgesTo := func(coord TileCoord) int {
		if value, ok := edges[coord]; ok {
			return value
		}
		return 99
	}
	store := func(coord TileCoord, total float64) StoreOption {
		return StoreOption{Coord: coord, Capacity: 600, Total: total}
	}
	picked, ok := PickStoreForCart([]StoreOption{store(near, 0)}, CartLoad, edgesTo)
	if !ok || picked.Coord != near {
		t.Fatalf("at limit should pick near: %+v/%v", picked, ok)
	}
	if _, ok := PickStoreForCart([]StoreOption{store(far, 0)}, CartLoad, edgesTo); ok {
		t.Fatal("beyond limit should not pick")
	}
	if _, ok := PickStoreForCart([]StoreOption{store(near, 600), store(far, 0)}, CartLoad, edgesTo); ok {
		t.Fatal("near full and far beyond limit should not pick")
	}
	stock := func(kind string, amount float64) ResourceStock {
		return EmptyResources.With(kind, amount)
	}
	edge := deliveryAt(1+CART_DELIVERY_MAX_EDGES, 1)
	beyond := deliveryAt(1+CART_DELIVERY_MAX_EDGES+1, 1)
	if got, ok := PickStockSource(deliveryAt(1, 1), []StockStore{{Coord: edge, Stock: stock("wood", 100)}}, "wood", 10); !ok || got != edge {
		t.Fatalf("stock at edge = %+v/%v", got, ok)
	}
	if _, ok := PickStockSource(deliveryAt(1, 1), []StockStore{{Coord: beyond, Stock: stock("wood", 100)}}, "wood", 10); ok {
		t.Fatal("stock beyond edge should not pick")
	}
}
