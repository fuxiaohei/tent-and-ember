package sim

import "encoding/json"

// schema.go（TS world/schema 1:1）：世界状态的纯数据类型登记，不含逻辑。
// ECS 描述符（Resource/Service）留给 P2.4；本文件只移植纯数据部分。
// 字段序与 JSON 键名逐字照 TS（键序 = JSON.stringify 的输出序）。

// CaravanPostSpot 是商队出现点：旗标格 + 市场落下的时刻（判补场）。
type CaravanPostSpot struct {
	Coord    TileCoord `json:"coord"`
	PlacedAt float64   `json:"placedAt"`
}

// SawmillWork 是锯木厂一条生产记录：原料仓（木头）与产品仓（木板）分开记账，
// 都不进资源栏。Progress 是下一块板攒到哪（0..1），停产时不动；
// SendAt / LastAt 语义同 SiteHarvest。
type SawmillWork struct {
	Coord    TileCoord `json:"coord"`
	Raw      float64   `json:"raw"`
	Stored   float64   `json:"stored"`
	Progress float64   `json:"progress"`
	SendAt   *float64  `json:"sendAt,omitempty"`
	LastAt   float64   `json:"lastAt"`
}

// SmokehouseWork 是熏鱼坊一条生产记录：原料仓（木头 / 鱼）与产品仓（熏鱼）
// 分开记账，都不进资源栏。Progress 是下一条熏鱼攒到哪（0..1）。
type SmokehouseWork struct {
	Coord    TileCoord `json:"coord"`
	RawWood  float64   `json:"rawWood"`
	RawFish  float64   `json:"rawFish"`
	Stored   float64   `json:"stored"`
	Progress float64   `json:"progress"`
	SendAt   *float64  `json:"sendAt,omitempty"`
	LastAt   float64   `json:"lastAt"`
}

// WarehouseStore 是一座仓储节点（仓库 / 迁移者营地）的存量。
type WarehouseStore struct {
	Coord TileCoord `json:"coord"`
	// Building 是哪一座建筑在收货：仓库 / 迁移者营地，容量按它查；旧档没写按仓库读。
	Building string        `json:"building,omitempty"`
	Stock    ResourceStock `json:"stock"`
}

// StoreState 是镇上仓储：营地一份 + 每座仓库一份 + 资源栏趋势方向。
type StoreState struct {
	// Camp 是基础营地那一份：开局就有。
	Camp ResourceStock `json:"camp"`
	// Warehouses 是每座仓库一条，落下即登记。
	Warehouses []WarehouseStore `json:"warehouses"`
	// Trends 是每种资源的趋势方向（v0.4.8 起按生产消费净速率算）。
	Trends TrendStates `json:"trends"`
}

// UnmarshalJSON 读仓储：旧档的 past / sampledAt 与旧结构 trends 都忽略，读档一律平起步。
func (s *StoreState) UnmarshalJSON(data []byte) error {
	var raw struct {
		Camp       ResourceStock    `json:"camp"`
		Warehouses []WarehouseStore `json:"warehouses"`
		Trends     json.RawMessage  `json:"trends"`
	}
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}
	s.Camp = raw.Camp
	s.Warehouses = raw.Warehouses
	s.Trends = FlatTrends
	if len(raw.Trends) > 0 && string(raw.Trends) != "null" {
		var trends TrendStates
		if err := json.Unmarshal(raw.Trends, &trends); err == nil {
			for _, kind := range ResourceKinds {
				if trends.At(kind) != "" {
					s.Trends = s.Trends.With(kind, trends.At(kind))
				}
			}
		}
	}
	return nil
}

// ConsumptionLast 是最近一餐的结果 + 那一餐的结算时刻
// （TS `MealTally & { at: number }` 交叉类型，内嵌展平）。
type ConsumptionLast struct {
	MealTally
	At float64 `json:"at"`
}

// ConsumptionState 是人口消耗：上一次结算的整点与那一餐的结果。
type ConsumptionState struct {
	// LastMealAt 是上一次已经结算过的 6 小时整点（游戏秒）。
	LastMealAt float64 `json:"lastMealAt"`
	// Last 是最近一餐的结果，给界面提示。
	Last ConsumptionLast `json:"last"`
}

// MealPlanState 是小镇口粮选择：只吃勾选的种类，至少一种
// （读档时由 NormalizeMealChoices 兜底）。
type MealPlanState struct {
	Choices []string `json:"choices"`
}

// GroveWork 是一格正在长的幼林。
type GroveWork struct {
	Coord TileCoord `json:"coord"`
	// Cover 是长成是密林还是疏林：决定成熟要几个生长期日。
	Cover TreeCover `json:"cover"`
	// Grown 是已经长了多少生长期秒。
	Grown float64 `json:"grown"`
}

// PlantingWork 是一座 timber camp 的补种：同时在长的几格 + 下一格的计时。
type PlantingWork struct {
	Camp TileCoord `json:"camp"`
	// Groves 是同时在长的几格。
	Groves []GroveWork `json:"groves"`
	// Elapsed 是距下一格攒了多少生长期秒；到 PLANTING_INTERVAL_SECONDS 就种。
	Elapsed float64 `json:"elapsed"`
	LastAt  float64 `json:"lastAt"`
}

// TechOffer 是商队本期摆出来的科技卡：按当年池子抽 3 张，买走的空着，换行程 / 升代重抽。
type TechOffer struct {
	// At 是抽卡当时的行程出场时刻：来年换行程就重抽。
	At float64 `json:"at"`
	// Age 是抽卡当时的纪元：升代重抽。
	Age int      `json:"age"`
	IDs []string `json:"ids"`
}

// TechState 是科技状态：买下了哪些、Taxation 上一次结算在哪个正午、本期商队摆的卡。
type TechState struct {
	// Owned 是已买下的科技，按买下顺序。
	Owned []string `json:"owned"`
	// LastTaxAt 是 Taxation 上一次结算的正午；没买过时保持 0。
	LastTaxAt float64 `json:"lastTaxAt"`
	// Offer 是本期商队摆的卡；旧档没有按「还没摆出来」读。
	Offer *TechOffer `json:"offer,omitempty"`
}

// BrickKilnWork 是砖窑一条生产记录：原料仓（木头 / 黏土）与产品仓（砖）分开记账。
type BrickKilnWork struct {
	Coord    TileCoord `json:"coord"`
	RawWood  float64   `json:"rawWood"`
	RawClay  float64   `json:"rawClay"`
	Stored   float64   `json:"stored"`
	Progress float64   `json:"progress"`
	SendAt   *float64  `json:"sendAt,omitempty"`
	LastAt   float64   `json:"lastAt"`
}

// WorkshopWork 是工坊一条生产记录：原料仓（木头 / 金属）与产品仓（工具）分开记账。
type WorkshopWork struct {
	Coord    TileCoord `json:"coord"`
	RawWood  float64   `json:"rawWood"`
	RawMetal float64   `json:"rawMetal"`
	Stored   float64   `json:"stored"`
	Progress float64   `json:"progress"`
	SendAt   *float64  `json:"sendAt,omitempty"`
	LastAt   float64   `json:"lastAt"`
}

// WorldTime 是世界唯一的时间轴：游戏总秒数 + 倍率。
type WorldTime struct {
	Seconds float64   `json:"seconds"`
	Speed   GameSpeed `json:"speed"`
	// LastAt 是上一拍的秒数（判「这一拍跨过了什么」用；TS WorldTime.lastAt，v0.4.0）。
	LastAt float64 `json:"-"`
}
