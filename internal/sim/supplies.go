package sim

// 住址工具架与仓库送货小车（TS core/supplies 1:1）：纯数据 + 纯函数，不碰 three / DOM。
// 住址架上三类资源（木板 / 石砖 / 工具）共 3 件容量；每类在架给住民 +5% 效率，
// 同种多件不重复。每天 03:00 随机损耗 2 件；仓库 9:00~18:00 整点按自身库存补货到户
// 并派小车逐户停留 30 分钟再回仓（货在派出时已扣已到，动画只是占位）。

import (
	"math"
)

// HomeSupplyKind 是住址工具架支持的资源种类。
type HomeSupplyKind = string

const homeSupplyDecaySalt uint32 = 4219

// HomeSupply 是一座住址的工具架：三类资源各几件，总量不超过 HomeSupplyCapacity。
type HomeSupply struct {
	Coord TileCoord `json:"coord"`
	Plank int       `json:"plank"`
	Brick int       `json:"brick"`
	Tools int       `json:"tools"`
}

// SupplySummary 是住址架对外读数：三件数 + 住民效率倍率（1.00 / 1.05 / 1.10 / 1.15）。
type SupplySummary struct {
	Plank int     `json:"plank"`
	Brick int     `json:"brick"`
	Tools int     `json:"tools"`
	Bonus float64 `json:"bonus"`
}

// HomeCartStop 是小车停靠的一站：到站与离站时刻（游戏秒）。
type HomeCartStop struct {
	Coord    TileCoord `json:"coord"`
	ArriveAt float64   `json:"arriveAt"`
	LeaveAt  float64   `json:"leaveAt"`
}

// HomeCartTrip 是从一座仓库出发的送货小车：按站序走，最后回仓；货在建趟时已结算。
type HomeCartTrip struct {
	Warehouse TileCoord      `json:"warehouse"`
	Stops     []HomeCartStop `json:"stops"`
	DepartAt  float64        `json:"departAt"`
	BackAt    float64        `json:"backAt"`
}

// HomeCartProgress 是小车当前走到哪一段：给场景插值摆位。
type HomeCartProgress struct {
	From    TileCoord `json:"from"`
	To      TileCoord `json:"to"`
	Phase   float64   `json:"phase"`
	Waiting bool      `json:"waiting"`
}

// SupplyState 是仓库派车所需的住址架、在途车与结算去重标记；整份入档。
type SupplyState struct {
	Homes         []HomeSupply   `json:"homes"`
	Carts         []HomeCartTrip `json:"carts"`
	LastDecayDay  int            `json:"lastDecayDay"`
	LastCheckHour int            `json:"lastCheckHour"`
}

// EmptyHomeSupply 是一座空的住址工具架。
func EmptyHomeSupply(coord TileCoord) HomeSupply {
	return HomeSupply{Coord: coord}
}

// HomeSupplyAt 按坐标找住址工具架；没有交回 nil（TS undefined）。
func HomeSupplyAt(homes []HomeSupply, coord TileCoord) *HomeSupply {
	for i := range homes {
		if SameCoord(&homes[i].Coord, &coord) {
			return &homes[i]
		}
	}
	return nil
}

// HomeSupplyTotal 是工具架上的总件数。
func HomeSupplyTotal(supply HomeSupply) int {
	return supply.Plank + supply.Brick + supply.Tools
}

// HomeSupplyKinds 报告在架种类数：同种多件只算一种。
func HomeSupplyKindsCount(supply HomeSupply) int {
	count := 0
	if supply.Plank > 0 {
		count++
	}
	if supply.Brick > 0 {
		count++
	}
	if supply.Tools > 0 {
		count++
	}
	return count
}

// SupplyBonusOf 是住民效率倍率：空架 1，每有一种资源 +5%（最多三种 +15%）。
func SupplyBonusOf(supply *HomeSupply) float64 {
	if supply == nil {
		return 1
	}
	return 1 + HomeSupplyBonus*float64(HomeSupplyKindsCount(*supply))
}

// HomeSupplyBonusOf 按住址坐标查住民效率倍率：找不到住址按 1。
func HomeSupplyBonusOf(homes []HomeSupply, coord TileCoord) float64 {
	return SupplyBonusOf(HomeSupplyAt(homes, coord))
}

// SupplySummaryOf 是住址架读数。
func SupplySummaryOf(supply HomeSupply) SupplySummary {
	return SupplySummary{
		Plank: supply.Plank,
		Brick: supply.Brick,
		Tools: supply.Tools,
		Bonus: SupplyBonusOf(&supply),
	}
}

// HomeSupplyDecayAt 是每天损耗结算的时刻（游戏秒）：当天 03:00。
func HomeSupplyDecayAt(day int) float64 {
	return float64(day*DayGameSeconds) + HomeSupplyDecayHour*3600
}

// DecayHomeSupply 是每日损耗：从现有件里确定性抽 2 件丢掉，不足 2 件全丢；空架不变。
func DecayHomeSupply(supply HomeSupply, seed uint32, day int) HomeSupply {
	items := make([]HomeSupplyKind, 0, HomeSupplyTotal(supply))
	for _, kind := range HomeSupplyKinds {
		count := supply.Plank
		if kind == "brick" {
			count = supply.Brick
		} else if kind == "tools" {
			count = supply.Tools
		}
		for i := 0; i < count; i++ {
			items = append(items, kind)
		}
	}
	removeCount := HomeSupplyDecayPerDay
	if len(items) < removeCount {
		removeCount = len(items)
	}
	if removeCount == 0 {
		return supply
	}
	rng := Mulberry32(MixSeed(seed, u32(int64(day)), u32(int64(supply.Coord.Col)), u32(int64(supply.Coord.Row)), homeSupplyDecaySalt))
	plank, brick, tools := supply.Plank, supply.Brick, supply.Tools
	for i := 0; i < removeCount; i++ {
		picked := int(math.Floor(rng() * float64(len(items))))
		kind := items[picked]
		items = append(items[:picked], items[picked+1:]...)
		switch kind {
		case "plank":
			plank--
		case "brick":
			brick--
		case "tools":
			tools--
		}
	}
	return HomeSupply{Coord: supply.Coord, Plank: plank, Brick: brick, Tools: tools}
}

// SupplyCounts 是三类资源数量（可用量 / 本次取走量）。
type SupplyCounts struct {
	Plank float64
	Brick float64
	Tools float64
}

// FillHomeSupply 用一座仓库现有的三类资源补一座住址的工具架：
// 先按 plank → brick → tools 补住址还没有的种类（每类 1 件），再按剩余空位顺序补满；
// 受仓库现量与 3 件容量双重限制，仓库没有的种类跳过。
func FillHomeSupply(supply HomeSupply, available SupplyCounts) (HomeSupply, SupplyCounts) {
	left := available
	taken := SupplyCounts{}
	free := HomeSupplyCapacity - HomeSupplyTotal(supply)
	if free < 0 {
		free = 0
	}
	counts := map[string]*int{"plank": &supply.Plank, "brick": &supply.Brick, "tools": &supply.Tools}
	lefts := map[string]*float64{"plank": &left.Plank, "brick": &left.Brick, "tools": &left.Tools}
	takens := map[string]*float64{"plank": &taken.Plank, "brick": &taken.Brick, "tools": &taken.Tools}
	take := func(kind string) bool {
		if free <= 0 || *lefts[kind] < 1 {
			return false
		}
		*counts[kind]++
		*lefts[kind]--
		*takens[kind]++
		free--
		return true
	}
	for _, kind := range HomeSupplyKinds {
		if free <= 0 {
			break
		}
		if *counts[kind] == 0 {
			take(kind)
		}
	}
	for _, kind := range HomeSupplyKinds {
		for free > 0 && take(kind) {
		}
	}
	return supply, taken
}

// WithinDeliveryRadius 是仓库到住址是否在送货半径内（六邻距离 ≤ 48，含边界）。
func WithinDeliveryRadius(warehouse, home TileCoord) bool {
	return HexDistance(warehouse, home) <= WarehouseDeliveryRadius
}

// HomeCartLegInput 是小车一段行程的输入。
type HomeCartLegInput struct {
	Coord TileCoord
	// Edges 是从上一处到这一站的路网格数。
	Edges int
	// TravelSeconds 是这一段已按路面计时算好的游戏秒；nil 按 edges 的普通速度算。
	TravelSeconds *float64
}

// ScheduleHomeCartTrip 按站序排时刻表：每站到达后停 30 分钟，最后一段回仓。
func ScheduleHomeCartTrip(warehouse TileCoord, legs []HomeCartLegInput, returnEdges int, now float64, returnTravelSeconds *float64) HomeCartTrip {
	stops := []HomeCartStop{}
	cursor := now
	for _, leg := range legs {
		travel := CartTravelSeconds(leg.Edges)
		if leg.TravelSeconds != nil {
			travel = *leg.TravelSeconds
		}
		arriveAt := cursor + travel
		leaveAt := arriveAt + WarehouseDeliveryStopGameSeconds
		stops = append(stops, HomeCartStop{Coord: leg.Coord, ArriveAt: arriveAt, LeaveAt: leaveAt})
		cursor = leaveAt
	}
	returnTravel := CartTravelSeconds(returnEdges)
	if returnTravelSeconds != nil {
		returnTravel = *returnTravelSeconds
	}
	backAt := cursor + returnTravel
	return HomeCartTrip{Warehouse: warehouse, Stops: stops, DepartAt: now, BackAt: backAt}
}

// HomeCartProgressAt 是小车这一帧的位置段：没出发或已回仓交回 false。
func HomeCartProgressAt(trip HomeCartTrip, now float64) (HomeCartProgress, bool) {
	if now < trip.DepartAt || now >= trip.BackAt {
		return HomeCartProgress{}, false
	}
	previous := trip.Warehouse
	cursor := trip.DepartAt
	for _, stop := range trip.Stops {
		if now < stop.ArriveAt {
			span := stop.ArriveAt - cursor
			phase := 1.0
			if span > 0 {
				phase = (now - cursor) / span
			}
			return HomeCartProgress{From: previous, To: stop.Coord, Phase: phase, Waiting: false}, true
		}
		if now < stop.LeaveAt {
			return HomeCartProgress{From: stop.Coord, To: stop.Coord, Phase: 1, Waiting: true}, true
		}
		previous = stop.Coord
		cursor = stop.LeaveAt
	}
	span := trip.BackAt - cursor
	phase := 1.0
	if span > 0 {
		phase = (now - cursor) / span
	}
	return HomeCartProgress{From: previous, To: trip.Warehouse, Phase: phase, Waiting: false}, true
}

// RestoreSupplyState 是读档 / 开局的供给状态：旧档缺字段按「现存已建成住址补空架、无在途车」读；
// 已有的住址条目保留存量，升级换格子（坐标不变）沿用原架。
func RestoreSupplyState(saved *SupplyState, finishedHomeCoords []TileCoord, startSeconds float64) SupplyState {
	day := int(math.Floor(startSeconds / float64(DayGameSeconds)))
	hour := int(math.Floor(startSeconds / 3600))
	missingDecayDay := day
	if startSeconds >= HomeSupplyDecayAt(day) {
		missingDecayDay = day - 1
	}
	homes := []HomeSupply{}
	carts := []HomeCartTrip{}
	lastDecayDay := missingDecayDay
	lastCheckHour := hour
	if saved == nil {
		// 旧档缺 supplies：现存已建成住址补空架、无在途车
		homes = make([]HomeSupply, 0, len(finishedHomeCoords))
		for _, coord := range finishedHomeCoords {
			homes = append(homes, EmptyHomeSupply(coord))
		}
	} else {
		// 已有 supplies：原样保留条目（AGE I/II 不启用时 homes 为空也稳定往返）
		homes = append(homes, saved.Homes...)
		carts = append(carts, saved.Carts...)
		lastDecayDay = saved.LastDecayDay
		lastCheckHour = saved.LastCheckHour
	}
	return SupplyState{Homes: homes, Carts: carts, LastDecayDay: lastDecayDay, LastCheckHour: lastCheckHour}
}
