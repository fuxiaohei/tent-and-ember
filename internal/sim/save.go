package sim

import (
	"encoding/json"
	"fmt"
)

// save.go（TS core/save 1:1）：存档格式——一局游戏的纯数据快照，JSON 存取。
// 只做格式与校验，不碰 DOM；读写 localStorage 在 game/saveStore。
//
// C3 存档红线：
//   - 所有 slice 序列化必须是 [] 不许 null（SerializeSave / ParseSave 前做 normalize）；
//   - `*T` 的 null / omitempty 语义照合同 §2/§4（指针 nil ⇔ TS null/缺省，序列化省略）；
//   - caravanPost 新旧两形状（{coord,placedAt} / 裸 {col,row}）与 fish 二元组
//     ["key",{…}] 自定义 Marshal/Unmarshal，形状原样保真。
//
// v0.4.0 合同（4B.5⑩ 换代完成，2026-12-10）：save +6 键（terrain 插 name 后、
// chronicle 插 experience 后、festival/petition/orders/arrivals 收尾；旧档缺省兼容，
// 指针 nil ⇔ TS 缺省省略、arrivals 恒输出 null）；villagers +mood/leavingSince 入档
//（旧档缺 mood 按 MoodBase 读——UnmarshalJSON 判缺键，显式 0 保留）。readings +10 键
// （chronicle/festival/founded/goal/greatCampUpgrade/guests/homes/omen/petition/
// selectedVillager）+ trade 扩 orders/buy/freeSpace。
//
// v0.4.8 合同（P7B.0 参考重钉 354c5b9，2026-12-15；SAVE_VERSION 仍为 1，新增字段全可选）。
// P9.0（2026-12-18，参考 v0.4.16 a6b4819）：core/save.ts 自 354c5b9 起**零改动**、存档形状不变；
// 存储键/存档目录/导出文件名随 D1（A 跟随上游）改 tent-and-ember（见 game/savestore.go、game/exportfile.go）：
//   - 已落（7B.1）：frame/expansion/parcels（旧档缺省 frame=32×40、expansion=seed 现摇、
//     parcels=[0]；cleared 按 frame ?? 32×40 解码；新档 props 只存已解锁格树石矿；
//     props.deposits 可选/缺省 []）；鱼表改成全图四块（主岛旧档按 land.fish + saved 合并）。
//   - 已达（7B.2/7B.3）：brickKilns/workshops 旧档空表、warehouses[].building 旧档按
//     warehouse、tech.offer（旧档未摆卡）、supplies（旧档补空架/无在途车、过 03:00 补当天
//     损耗；AGE I/II 存量为空）。
//   - 已达（7B.4）：storage 只写 camp/warehouses/trends；旧档 past/sampledAt 与旧结构
//     trends 读时忽略、一律平起步。
//   - 已达（7B.5）：snowCover（旧档 level 0 / hourAt 对齐 lastMealAt）、
//     chronicle.cityCompletedAt（旧档 null）、AGE III 经验上限与夹紧。
//   - 槽位（已落于 game/savestore + ParseLoadSlot）：SaveSlot manual/manual2/auto，
//     manualSlotFor 同 seed 覆同槽、空槽优先、都占着覆更早秒数。
//   - 当前 `isGameSave` 已按 v0.4.8 放宽（storage 不再要求 past/sampledAt，并校验可选
//     brickKilns/workshops/supplies 形状）；旧档 v0.2.16/v0.4.0 契约测试保持绿。
//   - 语料（7B.9 已收口）：已按 v0.4.8（354c5b9）重生成 **16 场景**（14 既有 + AGE III 完整线
//     + 雪/趋势）并全场景零差；旧 v0.4.0 语料（ff0bfb4）归档在 git 历史。

// SaveVersion 是存档格式版本。
const SaveVersion = 1

// FishSaveEntry 是存档里的一条鱼表记录：TS `readonly [string, FishStock]` 二元组，
// JSON 形状 ["key",{…}]，自定义 Marshal/Unmarshal 形状保真。
type FishSaveEntry struct {
	Key   string
	Stock FishStock
}

// MarshalJSON 输出 ["key",{…}] 二元组。
func (e FishSaveEntry) MarshalJSON() ([]byte, error) {
	key, err := json.Marshal(e.Key)
	if err != nil {
		return nil, err
	}
	stock, err := json.Marshal(e.Stock)
	if err != nil {
		return nil, err
	}
	return []byte("[" + string(key) + "," + string(stock) + "]"), nil
}

// UnmarshalJSON 读 ["key",{…}] 二元组（TS 校验只看前两项，多余的不认不拒）。
func (e *FishSaveEntry) UnmarshalJSON(data []byte) error {
	var pair []json.RawMessage
	if err := json.Unmarshal(data, &pair); err != nil {
		return err
	}
	if len(pair) < 2 {
		return fmt.Errorf("sim: fish 条目要 [key, stock] 二元组，收到 %s", data)
	}
	if err := json.Unmarshal(pair[0], &e.Key); err != nil {
		return err
	}
	return json.Unmarshal(pair[1], &e.Stock)
}

// CaravanPostValue 是存档里的商队出现点：新档 {coord,placedAt}、0.2.7-2 旧档
// 裸 {col,row}、缺省 null——自定义 JSON 形状原样保真（旧档不折算成新档）。
type CaravanPostValue struct {
	// Spot 是新档形状：旗标格 + 市场落下的时刻。
	Spot *CaravanPostSpot
	// Legacy 是 0.2.7-2 旧档形状：裸格子。
	Legacy *TileCoord
}

// MarshalJSON 按存进来时的形状写回：新 {coord,placedAt} / 旧 {col,row} / 空 null。
func (v CaravanPostValue) MarshalJSON() ([]byte, error) {
	if v.Spot != nil {
		return json.Marshal(v.Spot)
	}
	if v.Legacy != nil {
		return json.Marshal(v.Legacy)
	}
	return []byte("null"), nil
}

// UnmarshalJSON 按形状分流：{coord,placedAt} 是新档、{col,row} 是旧档。
// JSON null 由 encoding/json 直接落成 nil 指针，不进本函数。
func (v *CaravanPostValue) UnmarshalJSON(data []byte) error {
	var probe struct {
		Coord    *TileCoord `json:"coord"`
		PlacedAt *float64   `json:"placedAt"`
		Col      *int       `json:"col"`
		Row      *int       `json:"row"`
	}
	if err := json.Unmarshal(data, &probe); err != nil {
		return err
	}
	*v = CaravanPostValue{}
	switch {
	case probe.Coord != nil && probe.PlacedAt != nil:
		v.Spot = &CaravanPostSpot{Coord: *probe.Coord, PlacedAt: *probe.PlacedAt}
	case probe.Col != nil && probe.Row != nil:
		v.Legacy = &TileCoord{Col: *probe.Col, Row: *probe.Row}
	}
	return nil
}

// TaxSave 是 0.2.10-2 的税收字段：只读，有它就当作已买 Taxation。
type TaxSave struct {
	LastTaxAt float64 `json:"lastTaxAt"`
}

// SavedPlantation 是存档里的种植园（TS core/save.SavedPlantation）：0.2.13-1 给园与田
// 各加了 Crop（种的是什么），旧档没有这两个字段。Go 侧同一个 PlantationFarm 承载，
// Crop 空串 ⇔ TS 缺键（合同 §2/§4 字符串惯例）：读档按 DefaultPlantationCrop 补
// （RestoreSavedPlantations），Save() 写全 crop 字段（Crop 的 json tag 不带 omitempty）。
type SavedPlantation = PlantationFarm

// RestoreSavedPlantations 是旧档兼容（TS createGameWorld 读档的 restoredPlantations）：
// 园与田的 Crop 空串按 DefaultPlantationCrop 补，已有值不动。交回新切片，不动入参的数据。
func RestoreSavedPlantations(plantations []SavedPlantation) []SavedPlantation {
	out := make([]SavedPlantation, len(plantations))
	copy(out, plantations)
	for i := range out {
		if out[i].Crop == "" {
			out[i].Crop = DefaultPlantationCrop
		}
		fields := make([]FarmField, len(out[i].Fields))
		copy(fields, out[i].Fields)
		for j := range fields {
			if fields[j].Crop == "" {
				fields[j].Crop = DefaultPlantationCrop
			}
		}
		out[i].Fields = fields
	}
	return out
}

// GameSave 是一局游戏的纯数据快照，JSON 存取。
// 字段序 = TS saveGame() 字面量序（新档序列化键序与 TS 逐字节一致，
// TestSaveSerializeShape 字节级 + P2.6 conformance 对拍双钉）；
// 旧档缺键的形状由「指针 + omitempty」保真（nil ⇔ 缺键），唯 tech/caravanPost/caravanTrip
// 三键在 TS saveGame() 恒输出（无值 = null），故不带 omitempty。
//
// 坏档口径（P2 review 裁决汇总，已裁决偏差）：
//   - 合法档（TS 产）全链 1:1；坏档保安全：越界 / 怪键不 panic、不污染合法状态
//     （itoa2 全值域安全、fish 怪键丢弃见 fish.go 注释）。
//   - 缺键 vs 显式零值：Go JSON 解码分不出（experience.age / consumption / name /
//     seed / seconds 的 `??` 回退类），零值按缺省补平——合法档等价（TS 产档恒写全键
//     且 age ≥ 1），手造档理论分叉。
//   - ParseSave 比 TS parseSave 严格（seed uint32、cleared []int32、fish Cap/Current int
//     等深层坏值拒收；TS 只做顶层 isGameSave 粗校验就原样交出）——拒收更早，方向良性。
//   - 回写归一：ParseSave → SerializeSave 未经世界时，Go 恒输出 tech/caravanPost/
//     caravanTrip 三键（null）；TS 原样保留缺键。正式存档路径恒经理世界 Save()，
//     与 TS 逐字节一致，不受此条影响。
type GameSave struct {
	// Version 是存档格式版本，不认得就当没有存档。
	Version int `json:"version"`
	// Seed 是地图种子：静态地形（网格 / 地块 / 树石基底）照它重建。
	Seed uint32 `json:"seed"`
	// Name 是地图名字：载入后时间栏显示它。
	Name string `json:"name"`
	// Terrain 是地形档（v0.4.0）：旧档没有 / 认不出都按标准读（terrainKindOf 归一）。
	// 指针 + omitempty：Save() 恒设（TS saveGame() 恒输出本键），旧档解析保持省略。
	Terrain *TerrainKind `json:"terrain,omitempty"`
	// Frame 是世界帧（v0.4.8）：cleared 键按它编解码；旧档没有按单块 32×40 读。
	Frame *TileFrame `json:"frame,omitempty"`
	// Expansion 是第二块地的方向：开局由 seed 摇定；旧档没有按 seed 现摇。
	Expansion *ExpansionDirection `json:"expansion,omitempty"`
	// Parcels 是已解锁的地块号（0 = 主岛）：旧档没有按只有主岛读。
	Parcels *[]int `json:"parcels,omitempty"`
	// Seconds 是游戏总秒数：时间 / 季节 / 日历全由它推。
	Seconds float64 `json:"seconds"`
	// Props 是树与石头的余量（被采过的痕迹）。
	Props MapProps `json:"props"`
	// Cleared 是元素已被采掉的格（帧内局部键）：树砍了 / 石采了。
	Cleared []int32 `json:"cleared"`
	// Fish 是每格鱼的储量（["key",{…}] 二元组）。
	Fish []FishSaveEntry `json:"fish"`
	// Sites 是已落下的建筑与工地。
	Sites []BuildSite `json:"sites"`
	// Roads 是土路。
	Roads []RoadLink `json:"roads"`
	// Harvests 是采集状态。
	Harvests []SiteHarvest `json:"harvests"`
	// Plantations 是种植园状态（六格轮种 / 采摘 / 场内库存）。
	// 园与田各带 Crop；旧档没有这两个字段，读档按 DefaultPlantationCrop 补（SavedPlantation）。
	Plantations []SavedPlantation `json:"plantations"`
	// Sawmills 是锯木厂加工状态：旧档没有这个字段，按空表读。
	// 指针 + omitempty：nil ⇔ TS 缺省（省略），&[] ⇔ TS `[]`（形状保真）。
	Sawmills *[]SawmillWork `json:"sawmills,omitempty"`
	// Smokehouses 是熏鱼坊生产状态：旧档没有这个字段，按空表读。
	Smokehouses *[]SmokehouseWork `json:"smokehouses,omitempty"`
	// BrickKilns 是砖窑生产状态：旧档没有这个字段，按空表读。
	BrickKilns *[]BrickKilnWork `json:"brickKilns,omitempty"`
	// Workshops 是工坊生产状态：旧档没有这个字段，按空表读。
	Workshops *[]WorkshopWork `json:"workshops,omitempty"`
	// Storage 是仓储：营地 + 各仓库 + 趋势快照。
	Storage StoreState `json:"storage"`
	// Carts 是在途推车。
	Carts []CartTrip `json:"carts"`
	// Supplies 是住址工具架与仓库送货小车：旧档没有这个字段，按空架 / 无在途车读。
	Supplies *SupplyState `json:"supplies,omitempty"`
	// Consumption 是消耗结算进度。
	Consumption ConsumptionState `json:"consumption"`
	// SnowCover 是积雪覆盖：旧档没有这个字段，按无雪读。
	SnowCover *SnowCoverState `json:"snowCover,omitempty"`
	// MealChoices 是小镇口粮选择：旧档没有这个字段，按默认（食物 + 鱼）读。
	MealChoices *[]string `json:"mealChoices,omitempty"`
	// Experience 是经验：旧档没有这个字段，按初始态读。
	Experience *ExperienceState `json:"experience,omitempty"`
	// Chronicle 是镇志（v0.4.0）：旧档没有，按空镇志读。
	// 指针 + omitempty：Save() 恒设，旧档解析保持省略（TS 同形）。
	Chronicle *ChronicleState `json:"chronicle,omitempty"`
	// Tech 是科技状态：null / 缺字段都是什么都没买，旧档按未解锁读。
	// 不带 omitempty：TS saveGame() 恒输出本键（没买 = null）。
	Tech *TechState `json:"tech"`
	// Tax 是 0.2.10-2 的税收字段：只读，有它就当作已买 Taxation。
	// TS saveGame() 不输出本键（只在旧档文本里出现），omitempty 保旧档回写形状。
	Tax *TaxSave `json:"tax,omitempty"`
	// Plantings 是植树：旧档没有这个字段，按还没开始长读。
	Plantings *[]PlantingWork `json:"plantings,omitempty"`
	// CaravanPost 是商队出现点：旗标格 + 市场落下的时刻；0.2.7-2 的旧档只有格子，
	// 没市场是 null。新旧形状原样保真。不带 omitempty：TS saveGame() 恒输出本键。
	CaravanPost *CaravanPostValue `json:"caravanPost"`
	// CaravanTrip 是当次来访的行程；空窗是 null，旧档没有这个字段。
	// 不带 omitempty：TS saveGame() 恒输出本键。
	CaravanTrip *CaravanTrip `json:"caravanTrip"`
	// Villagers 是居民。
	Villagers []Villager `json:"villagers"`
	// Festival 是节庆（v0.4.0）：确认与最近一场；旧档没有按缺省读。
	// 指针 + omitempty：Save() 恒设，旧档解析保持省略（TS 同形）。
	Festival *FestivalState `json:"festival,omitempty"`
	// Petition 是请愿（v0.4.0）：当前愿望 / 下一条节点 / 最近了结；旧档没有按缺省读。
	Petition *PetitionState `json:"petition,omitempty"`
	// Orders 是本次来访的订单 + 已交割序号（v0.4.0）；旧档没有按「没摇过」读。
	Orders *OrdersState `json:"orders,omitempty"`
	// Arrivals 是门外等答复的客人（v0.4.0）：空 = 门口没人。
	// 不带 omitempty：TS saveGame() 恒输出本键（没人 = null）。
	Arrivals *ArrivalsState `json:"arrivals"`
}

// ParseLoadSlot 是 `?load=` 的值 → 槽名（manual/manual2/auto）；不认识交回 false（TS null）。
// TS 的 null / undefined 入参在 Go 侧收敛为空串，同判不认识。
func ParseLoadSlot(raw string) (string, bool) {
	if raw == "manual" || raw == "manual2" || raw == "auto" {
		return raw, true
	}
	return "", false
}

// SerializeSave 是存档 → JSON 文本。先 normalize（所有 nil 切片补成空切片——
// 序列化必须是 [] 不许 null；nil *T 除外），float64 金额 / 时间走 Go 最短表示，
// 不带小数尾巴（与 JS JSON.stringify 同形）。
func SerializeSave(save GameSave) string {
	data, err := json.Marshal(normalizeSave(save))
	if err != nil {
		return ""
	}
	return string(data)
}

// ParseSave 是 JSON 文本 → 存档；版本不符 / 结构不对交回 false。
// 校验照抄 TS isGameSave（粗校验、不逐字段修复），再解码后 normalize
// （nil 切片补空，保证 [] 往返不掉形状）。
func ParseSave(raw string) (GameSave, bool) {
	var data any
	if err := json.Unmarshal([]byte(raw), &data); err != nil {
		return GameSave{}, false
	}
	if !isGameSave(data) {
		return GameSave{}, false
	}
	var save GameSave
	if err := json.Unmarshal([]byte(raw), &save); err != nil {
		return GameSave{}, false
	}
	return normalizeSave(save), true
}

// emptyIfNil 是 nil 切片补成空切片（序列化不许 null）。
func emptyIfNil[T any](items []T) []T {
	if items == nil {
		return []T{}
	}
	return items
}

// normalizeOptSlice 是可选切片字段（*[]T）：nil 指针保持省略（TS 缺省），
// 非 nil 的内层 nil 切片补空（TS `[]`）。不改调用方的数据。
func normalizeOptSlice[T any](items *[]T) *[]T {
	if items == nil {
		return nil
	}
	fixed := emptyIfNil(*items)
	return &fixed
}

// normalizeSites 补 BuildSite 内嵌的 Workers 切片；不动调用方的底层数组。
func normalizeSites(sites []BuildSite) []BuildSite {
	out := emptyIfNil(sites)
	needs := false
	for i := range out {
		if out[i].Workers == nil {
			needs = true
			break
		}
	}
	if !needs {
		return out
	}
	fixed := make([]BuildSite, len(out))
	copy(fixed, out)
	for i := range fixed {
		fixed[i].Workers = emptyIfNil(fixed[i].Workers)
	}
	return fixed
}

// normalizePlantations 补 PlantationFarm 内嵌的 Order / Fields 切片；
// crop 缺省补莓果（0.2.13-1 之前的旧档没有 crop，TS 读档时按莓果补——
// P6.2 真档语料回归抓出的缺口，落 normalize 与 mood 补全同口径）。
func normalizePlantations(plantations []PlantationFarm) []PlantationFarm {
	out := emptyIfNil(plantations)
	needs := false
	for i := range out {
		if out[i].Order == nil || out[i].Fields == nil || out[i].Crop == "" {
			needs = true
			break
		}
		for j := range out[i].Fields {
			if out[i].Fields[j].Crop == "" {
				needs = true
				break
			}
		}
		if needs {
			break
		}
	}
	if !needs {
		return out
	}
	fixed := make([]PlantationFarm, len(out))
	copy(fixed, out)
	for i := range fixed {
		if fixed[i].Crop == "" {
			fixed[i].Crop = "berry" // 旧档缺 crop 按莓果（TS 0.2.13-1 迁移）
		}
		for j := range fixed[i].Fields {
			if fixed[i].Fields[j].Crop == "" {
				fixed[i].Fields[j].Crop = "berry"
			}
		}
		fixed[i].Order = emptyIfNil(fixed[i].Order)
		fixed[i].Fields = emptyIfNil(fixed[i].Fields)
	}
	return fixed
}

// normalizeOptPlantings 补可选植树表外层与 GroveWork 切片。
func normalizeOptPlantings(plantings *[]PlantingWork) *[]PlantingWork {
	if plantings == nil {
		return nil
	}
	items := emptyIfNil(*plantings)
	fixed := make([]PlantingWork, len(items))
	copy(fixed, items)
	for i := range fixed {
		fixed[i].Groves = emptyIfNil(fixed[i].Groves)
	}
	return &fixed
}

// normalizeSave 是序列化前的整形：所有 nil 切片补成空切片（含内嵌），
// nil *T 保持 nil（omitempty 省略）；不改调用方的数据。
func normalizeSave(save GameSave) GameSave {
	out := save
	out.Props.Trees = emptyIfNil(out.Props.Trees)
	out.Props.Rocks = emptyIfNil(out.Props.Rocks)
	out.Props.Deposits = emptyIfNil(out.Props.Deposits)
	out.Cleared = emptyIfNil(out.Cleared)
	out.Fish = emptyIfNil(out.Fish)
	out.Sites = normalizeSites(out.Sites)
	if out.CaravanTrip != nil {
		trip := *out.CaravanTrip
		trip.Route = emptyIfNil(trip.Route)
		out.CaravanTrip = &trip
	}
	out.Roads = emptyIfNil(out.Roads)
	out.Harvests = emptyIfNil(out.Harvests)
	out.Plantations = normalizePlantations(out.Plantations)
	out.Sawmills = normalizeOptSlice(out.Sawmills)
	out.Smokehouses = normalizeOptSlice(out.Smokehouses)
	out.BrickKilns = normalizeOptSlice(out.BrickKilns)
	out.Workshops = normalizeOptSlice(out.Workshops)
	out.Storage.Warehouses = emptyIfNil(out.Storage.Warehouses)
	out.Carts = emptyIfNil(out.Carts)
	if out.Supplies != nil {
		supplies := *out.Supplies
		supplies.Homes = emptyIfNil(supplies.Homes)
		carts := make([]HomeCartTrip, len(supplies.Carts))
		copy(carts, supplies.Carts)
		for i := range carts {
			carts[i].Stops = emptyIfNil(carts[i].Stops)
		}
		supplies.Carts = carts
		out.Supplies = &supplies
	}
	out.MealChoices = normalizeOptSlice(out.MealChoices)
	if out.Parcels != nil {
		parcels := emptyIfNil(*out.Parcels)
		out.Parcels = &parcels
	}
	if out.Tech != nil {
		tech := *out.Tech
		tech.Owned = emptyIfNil(tech.Owned)
		if tech.Offer != nil {
			offer := *tech.Offer
			offer.IDs = emptyIfNil(offer.IDs)
			tech.Offer = &offer
		}
		out.Tech = &tech
	}
	out.Plantings = normalizeOptPlantings(out.Plantings)
	out.Villagers = emptyIfNil(out.Villagers)
	if out.Chronicle != nil {
		chronicle := *out.Chronicle
		chronicle.Milestones = emptyIfNil(chronicle.Milestones)
		chronicle.Events = emptyIfNil(chronicle.Events)
		out.Chronicle = &chronicle
	}
	if out.Orders != nil {
		orders := *out.Orders
		orders.Orders = emptyIfNil(orders.Orders)
		orders.Done = emptyIfNil(orders.Done)
		out.Orders = &orders
	}
	if out.Arrivals != nil {
		arrivals := *out.Arrivals
		arrivals.Route = emptyIfNil(arrivals.Route)
		arrivals.People = emptyIfNil(arrivals.People)
		out.Arrivals = &arrivals
	}
	return out
}

// —— 校验（照抄 TS isGameSave 及其私有助手） ——

// isRecord 是 TS `typeof value === 'object' && value !== null`（数组也算）。
func isRecord(value any) bool {
	switch value.(type) {
	case map[string]any, []any:
		return true
	}
	return false
}

// isArray 是 TS Array.isArray。
func isArray(value any) bool {
	_, ok := value.([]any)
	return ok
}

// saveProp 是 TS `record[key]`：非对象（含数组）当缺字段（得 undefined）。
func saveProp(value any, key string) (any, bool) {
	object, ok := value.(map[string]any)
	if !ok {
		return nil, false
	}
	item, ok := object[key]
	return item, ok
}

// isNumber 是 TS `typeof value === 'number'`。
func isNumber(value any) bool {
	_, ok := value.(float64)
	return ok
}

// isTileCoord 是 TS isTileCoord：`{col: number, row: number}`。
func isTileCoord(value any) bool {
	col, ok := saveProp(value, "col")
	if !ok || !isNumber(col) {
		return false
	}
	row, ok := saveProp(value, "row")
	return ok && isNumber(row)
}

// isTechState 是科技状态：owned 是字符串数组、lastTaxAt 是数字。
func isTechState(value any) bool {
	if !isRecord(value) {
		return false
	}
	owned, ok := saveProp(value, "owned")
	if !ok || !isArray(owned) {
		return false
	}
	for _, id := range owned.([]any) {
		if _, ok := id.(string); !ok {
			return false
		}
	}
	lastTaxAt, ok := saveProp(value, "lastTaxAt")
	return ok && isNumber(lastTaxAt)
}

// isCaravanPostValue 是出现点：老档只存格子，新档带 coord + placedAt。
func isCaravanPostValue(value any) bool {
	if value == nil {
		return true
	}
	if isTileCoord(value) {
		return true
	}
	if !isRecord(value) {
		return false
	}
	coord, ok := saveProp(value, "coord")
	if !ok || !isTileCoord(coord) {
		return false
	}
	placedAt, ok := saveProp(value, "placedAt")
	return ok && isNumber(placedAt)
}

// isGameSave 是粗校验：关键字段在且类型对；不逐字段修复。
// 顺序与分支逐条照抄 TS isGameSave（含 TS 不检查 sawmills 的既有行为）。
func isGameSave(data any) bool {
	if !isRecord(data) {
		return false
	}
	version, ok := saveProp(data, "version")
	if !ok || !isNumber(version) || version.(float64) != SaveVersion {
		return false
	}
	seed, ok := saveProp(data, "seed")
	if !ok || !isNumber(seed) {
		return false
	}
	name, ok := saveProp(data, "name")
	if !ok {
		return false
	}
	if _, ok := name.(string); !ok {
		return false
	}
	seconds, ok := saveProp(data, "seconds")
	if !ok || !isNumber(seconds) {
		return false
	}
	props, ok := saveProp(data, "props")
	if !ok || !isRecord(props) {
		return false
	}
	trees, ok := saveProp(props, "trees")
	if !ok || !isArray(trees) {
		return false
	}
	rocks, ok := saveProp(props, "rocks")
	if !ok || !isArray(rocks) {
		return false
	}
	cleared, ok := saveProp(data, "cleared")
	if !ok || !isArray(cleared) {
		return false
	}
	for _, key := range cleared.([]any) {
		if !isNumber(key) {
			return false
		}
	}
	fish, ok := saveProp(data, "fish")
	if !ok || !isArray(fish) {
		return false
	}
	for _, item := range fish.([]any) {
		entry, ok := item.([]any)
		if !ok || len(entry) == 0 {
			return false
		}
		if _, ok := entry[0].(string); !ok {
			return false
		}
		if len(entry) < 2 || !isRecord(entry[1]) {
			return false
		}
	}
	for _, key := range []string{"sites", "roads", "harvests", "plantations", "carts", "villagers"} {
		item, ok := saveProp(data, key)
		if !ok || !isArray(item) {
			return false
		}
	}
	storage, ok := saveProp(data, "storage")
	if !ok || !isRecord(storage) {
		return false
	}
	if camp, ok := saveProp(storage, "camp"); !ok || !isRecord(camp) {
		return false
	}
	if warehouses, ok := saveProp(storage, "warehouses"); !ok || !isArray(warehouses) {
		return false
	}
	consumption, ok := saveProp(data, "consumption")
	if !ok || !isRecord(consumption) {
		return false
	}
	lastMealAt, ok := saveProp(consumption, "lastMealAt")
	if !ok || !isNumber(lastMealAt) {
		return false
	}
	// TS 三元尾部条件，逐条照抄
	if experience, ok := saveProp(data, "experience"); ok && !isRecord(experience) {
		return false
	}
	if tech, ok := saveProp(data, "tech"); ok && tech != nil && !isTechState(tech) {
		return false
	}
	if plantings, ok := saveProp(data, "plantings"); ok && !isArray(plantings) {
		return false
	}
	if smokehouses, ok := saveProp(data, "smokehouses"); ok && !isArray(smokehouses) {
		return false
	}
	if brickKilns, ok := saveProp(data, "brickKilns"); ok && !isArray(brickKilns) {
		return false
	}
	if workshops, ok := saveProp(data, "workshops"); ok && !isArray(workshops) {
		return false
	}
	if mealChoices, ok := saveProp(data, "mealChoices"); ok && !isArray(mealChoices) {
		return false
	}
	if supplies, ok := saveProp(data, "supplies"); ok {
		if !isRecord(supplies) {
			return false
		}
		homes, ok := saveProp(supplies, "homes")
		if !ok || !isArray(homes) {
			return false
		}
		carts, ok := saveProp(supplies, "carts")
		if !ok || !isArray(carts) {
			return false
		}
	}
	if tax, ok := saveProp(data, "tax"); ok && tax != nil {
		lastTaxAt, ok := saveProp(tax, "lastTaxAt")
		if !ok || !isNumber(lastTaxAt) {
			return false
		}
	}
	if !isCaravanPostValue(mustProp(data, "caravanPost")) {
		return false
	}
	if trip, ok := saveProp(data, "caravanTrip"); ok && trip != nil {
		if !isRecord(trip) {
			return false
		}
		year, ok := saveProp(trip, "year")
		if !ok || !isNumber(year) {
			return false
		}
		startAt, ok := saveProp(trip, "startAt")
		if !ok || !isNumber(startAt) {
			return false
		}
		target, ok := saveProp(trip, "target")
		if !ok || !isTileCoord(target) {
			return false
		}
		route, ok := saveProp(trip, "route")
		if !ok || !isArray(route) {
			return false
		}
		for _, cell := range route.([]any) {
			if !isTileCoord(cell) {
				return false
			}
		}
	}
	return true
}

// mustProp 是 TS `data.caravanPost`：缺字段得 undefined（Go 侧归一成 nil）。
func mustProp(value any, key string) any {
	item, _ := saveProp(value, key)
	return item
}
