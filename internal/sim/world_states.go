package sim

// world_states.go（TS world/schema 的 v0.4.0 状态段 1:1）：镇志 / 节庆 / 请愿 /
// 订单 / 迁入五态。TS 侧这些类型在 game/world/schema、core/save 引它们入档；
// Go 侧 save.go 在本包，故类型落 sim、world/schema.go 留别名（依赖方向镜像）。
//
// ⚠ FestivalState.LastResult 是 *string：TS `lastResult: 'grand'|'missed'|null`
// 三态，空 ⇔ null（不是空串），序列化形状以语料为准。

// MilestoneEntry 是镇志里的一条：哪张里程碑、什么时候达成。
type MilestoneEntry struct {
	ID string  `json:"id"`
	At float64 `json:"at"`
}

// ChronicleEvent 是大事记一条：离乡 / 迁入（节庆 / 请愿 / 订单后片往里加类型）。
type ChronicleEvent struct {
	Type string  `json:"type"` // "departure" / "arrival"
	At   float64 `json:"at"`
	Name string  `json:"name"`
}

// ChronicleState 是镇志：已达成的里程碑与几件会数的事（TS world/schema.ChronicleState）。
type ChronicleState struct {
	Milestones      []MilestoneEntry `json:"milestones"`
	Deliveries      int              `json:"deliveries"`
	Trades          int              `json:"trades"`
	TradeValue      float64          `json:"tradeValue"`
	IncidentAt      *float64         `json:"incidentAt"`
	Festivals       int              `json:"festivals"`
	Petitions       int              `json:"petitions"`
	Orders          int              `json:"orders"`
	FoundedAt       *float64         `json:"foundedAt"`
	CityCompletedAt *float64         `json:"cityCompletedAt"`
	Events          []ChronicleEvent `json:"events"`
	Departures      int              `json:"departures"`
}

// ArrivalPerson 是门外客人一个：名字与外貌种子（id / 住址在收下那刻才定）。
type ArrivalPerson struct {
	Name string `json:"name"`
	Seed uint32 `json:"seed"`
}

// ArrivalsState 是这一波在等答复的客人：入口点 → 中心一路走进来，等 GuestWaitGameSeconds。
type ArrivalsState struct {
	DepartAt float64         `json:"departAt"` // 从入口点出发的时刻（波次 08:00 那拍）
	ArriveAt float64         `json:"arriveAt"` // 走到中心的时刻
	Route    []TileCoord     `json:"route"`    // 入口点 → 中心的路线（含两端）
	People   []ArrivalPerson `json:"people"`
}

// FestivalState 是节庆：确认过的那一场、最近一场的时刻与结果；入档。
type FestivalState struct {
	// ConfirmedFor 是确认过的那场的开席游戏秒；和当年那场对不上就当没确认（跨年自动作废）。
	ConfirmedFor   *float64 `json:"confirmedFor"`
	LastFestivalAt *float64 `json:"lastFestivalAt"`
	LastResult     *string  `json:"lastResult"` // nil ⇔ TS null；"grand" / "missed"
}

// PetitionLast 是最近了结的那条愿望与结果。
type PetitionLast struct {
	Petition Petition `json:"petition"`
	Result   string   `json:"result"` // "done" / "fall"
}

// PetitionState 是请愿：当前这条愿望、下一条的提出时刻、最近了结的一条；入档。
type PetitionState struct {
	Current *Petition     `json:"current"` // nil = 没有愿望
	NextAt  *float64      `json:"nextAt"`  // nil = 还没定节点（营地没建成）
	Last    *PetitionLast `json:"last"`    // nil = 还没有了结过
}

// OrdersState 是本次来访的订单：到场摇好的组合单 + 已交割的序号；
// 行程结束即清，入档只为读档不丢交割（TS world/schema.OrdersState）。
type OrdersState struct {
	Orders []TradeOrder `json:"orders"`
	Done   []int        `json:"done"` // 已交割的订单序号
}
