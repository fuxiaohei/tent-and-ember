package sim

import "math"

// 生产建筑上交（TS core/hex/delivery 1:1）：一车资源白天由场子送到最近的仓储（基础营地或仓库）。
//
// 一趟车在世界上只有三个时刻（出发 / 到仓储 / 回到场里），走位由渲染层按同一份时刻插值，
// 所以暂停、倍率、切后台回来都不会和画面对不上。全是纯函数。

// StockStore 是一座有整份库存的仓储：补料从这里搬。
type StockStore struct {
	Coord TileCoord     `json:"coord"`
	Stock ResourceStock `json:"stock"`
}

// CartTrip 是在途的一车：从哪座场出发、送到哪座仓储、装了多少、三个时刻。
type CartTrip struct {
	Camp TileCoord `json:"camp"`
	// Dest 是这一车送到哪一格：基础营地或仓库。
	Dest TileCoord `json:"dest"`
	// Kind 是这一车拉的是什么：伐木场是木头、采石场是石头。
	Kind     string  `json:"kind"`
	Load     float64 `json:"load"`
	DepartAt float64 `json:"departAt"`
	ArriveAt float64 `json:"arriveAt"`
	// BackAt 是卸完货走回场里的时刻。
	BackAt float64 `json:"backAt"`
	// Delivered 是已经结算过：同一车不会加两次。
	Delivered bool `json:"delivered"`
}

// StoreOption 是一座能收货的仓储：坐标、合计上限、现量合计。
type StoreOption struct {
	Coord    TileCoord `json:"coord"`
	Capacity float64   `json:"capacity"`
	Total    float64   `json:"total"`
}

// PickStoreForCart 是挑这一车去哪座仓储：只要还装得下一车，取路网格数最少的那座；
// 一样近保传入顺序（营地在前、仓库按建造先后）。都装不下返回 false。
func PickStoreForCart(options []StoreOption, load float64, edgesTo func(TileCoord) int) (StoreOption, bool) {
	var picked *StoreOption
	best := math.Inf(1)
	for index := range options {
		option := &options[index]
		if option.Capacity-option.Total < load {
			continue
		}
		edges := edgesTo(option.Coord)
		if edges > CART_DELIVERY_MAX_EDGES {
			continue
		}
		if float64(edges) < best {
			picked = option
			best = float64(edges)
		}
	}
	if picked == nil {
		return StoreOption{}, false
	}
	return *picked, true
}

// PickStockSource 是补料来源：该原料余额超过一车（load）的仓储里取最近的，并列按 row、再按 col。
// 所有仓储都拿不出一车就交回 false。
func PickStockSource(coord TileCoord, stores []StockStore, kind string, load float64) (TileCoord, bool) {
	var best *StockStore
	for index := range stores {
		store := &stores[index]
		if store.Stock.At(kind) <= load {
			continue
		}
		if HexDistance(coord, store.Coord) > CART_DELIVERY_MAX_EDGES {
			continue
		}
		if best == nil {
			best = store
			continue
		}
		distance := HexDistance(coord, store.Coord)
		bestDistance := HexDistance(coord, best.Coord)
		if distance != bestDistance {
			if distance < bestDistance {
				best = store
			}
			continue
		}
		if store.Coord.Row != best.Coord.Row {
			if store.Coord.Row < best.Coord.Row {
				best = store
			}
			continue
		}
		if store.Coord.Col < best.Coord.Col {
			best = store
		}
	}
	if best == nil {
		return TileCoord{}, false
	}
	return best.Coord, true
}

// ResourceTrendGameSeconds 是资源趋势的采样间隔：每过一个游戏小时把持有量合计抄进 past。
const ResourceTrendGameSeconds = 60 * 60

// CartTravelSeconds 是走一格要多少游戏秒：推车按闲逛的 1.5 倍速度走。
func CartTravelSeconds(edges int) float64 {
	steps := max(1, edges)
	return float64(steps) * VillagerTileGameSeconds / VillagerCartWalkMultiplier
}

// CartDepartSeedSalt 是发车门槛随机的盐：换一档不会和别的随机域撞在一起。
const CartDepartSeedSalt = 5291

// CartQueueSeedSalt 是发车顺序随机的盐：换一档不会和别的随机域撞在一起。
const CartQueueSeedSalt = 7331

// CartDepartThreshold 是下一次发车的门槛：一车量..一车量+2 里随机挑一个，一车仍装一车量。
// 同一局、同一场、同一时刻永远同值，方便回放与测试；load 缺省为 CartLoad。
func CartDepartThreshold(mapSeed uint32, at float64, camp TileCoord, loads ...float64) float64 {
	load := float64(CartLoad)
	if len(loads) > 0 {
		load = loads[0]
	}
	random := Mulberry32(MixSeed(mapSeed, u32(int64(at)), u32(int64(camp.Col)), u32(int64(camp.Row)), CartDepartSeedSalt))
	return load + math.Floor(random()*float64(CartDepartJitter+1))
}

// CartQueueOrder 是发车候选的随机序：同一局同一刻永远同序，方便回放与测试。
// 空位只够一车时由这个序决定谁先发。
func CartQueueOrder[T any](mapSeed uint32, at float64, items []T) []T {
	random := Mulberry32(MixSeed(mapSeed, u32(int64(at)), CartQueueSeedSalt))
	queue := append([]T(nil), items...)
	for i := len(queue) - 1; i > 0; i-- {
		j := int(math.Floor(random() * float64(i+1)))
		picked := queue[i]
		queue[i] = queue[j]
		queue[j] = picked
	}
	return queue
}

// StoreOptionsWithInFlight 是把在途车的货算进仓储占用：发车那一刻就扣空位，到货只是转成实账。
// 只算还没到货的车（已送达的货已经在仓储账上）。
func StoreOptionsWithInFlight(options []StoreOption, carts []CartTrip) []StoreOption {
	out := make([]StoreOption, len(options))
	for index, option := range options {
		total := option.Total
		for _, trip := range carts {
			if !trip.Delivered && SameCoord(&trip.Dest, &option.Coord) {
				total += trip.Load
			}
		}
		out[index] = StoreOption{Coord: option.Coord, Capacity: option.Capacity, Total: total}
	}
	return out
}

// StartCartTrip 是发车：记下三个时刻，now 是发车那一刻的游戏秒。
func StartCartTrip(camp, dest TileCoord, kind string, load, now float64, edges int) CartTrip {
	travel := CartTravelSeconds(edges)
	arriveAt := now + travel
	return CartTrip{
		Camp:      camp,
		Dest:      dest,
		Kind:      kind,
		Load:      load,
		DepartAt:  now,
		ArriveAt:  arriveAt,
		BackAt:    arriveAt + travel,
		Delivered: false,
	}
}

// CartProgressAt 是这一趟走到哪一步：
// 去程返回 returning=false 与 0~1 的进度；回程返回 returning=true。
// 还没出发或者已经回到场里交出 ok=false。
func CartProgressAt(trip CartTrip, now float64) (phase float64, returning, ok bool) {
	if now < trip.DepartAt {
		return 0, false, false
	}
	if now < trip.ArriveAt {
		span := trip.ArriveAt - trip.DepartAt
		phase := 1.0
		if span > 0 {
			phase = (now - trip.DepartAt) / span
		}
		return Clamp01(phase), false, true
	}
	if now < trip.BackAt {
		span := trip.BackAt - trip.ArriveAt
		phase := 1.0
		if span > 0 {
			phase = (now - trip.ArriveAt) / span
		}
		return Clamp01(phase), true, true
	}
	return 0, false, false
}
