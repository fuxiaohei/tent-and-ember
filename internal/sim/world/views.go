package world

// views.go（TS world/view.ts + readModel 的 v0.4.0 视图段 1:1）：目标条 / 镇志 /
// 建镇总结 / 节庆 / 年景 / 请愿 / 住户 / 门外客人 / 村民名片 九面读数。
// 形状以 v0.4.8（354c5b9）语料为准；条件键（serial / building / wish）走指针 +
// conformance 的 modeOptional，GoalView 变体键走自定义 MarshalJSON。

import (
	"encoding/json"

	sim "tiny-town-go/internal/sim"
)

// —— BuildingRef：坐标 + 建筑 + 编号（唯一建筑不带编号）——

// BuildingRef 是一处建筑的名片引用（TS view 的 refOf 形状）。
type BuildingRef struct {
	Coord    sim.TileCoord `json:"coord"`
	Building string        `json:"building"`
	Serial   *int          `json:"serial,omitempty"` // 唯一建筑不带（TS 条件展开）
}

func buildingRefOf(sites []sim.BuildSite, coord sim.TileCoord, building string) BuildingRef {
	ref := BuildingRef{Coord: coord, Building: building}
	if serial, ok := sim.BuildingSerialOf(sites, coord); ok {
		ref.Serial = &serial
	}
	return ref
}

// —— GoalView：目标条（TS GoalView 判别联合）——

// GoalAgeProgress 是升纪元的目标进度。
type GoalAgeProgress struct {
	Current float64 `json:"current"`
	Target  float64 `json:"target"`
}

// GoalView 是目标条：camp / age / milestone / founded 四态（TS GoalView）。
// 变体键按 kind 条件展开——自定义 MarshalJSON 出语料形状。
type GoalView struct {
	Kind     string
	ID       string
	XP       float64
	Progress *sim.MilestoneProgress
	Age      *GoalAgeProgress
}

// MarshalJSON 出 TS 形状：`{kind}` / `{kind,progress}` / `{kind,id,xp,progress}`。
func (g GoalView) MarshalJSON() ([]byte, error) {
	switch g.Kind {
	case "age":
		return json.Marshal(map[string]any{"kind": "age", "progress": g.Age})
	case "milestone":
		return json.Marshal(map[string]any{"kind": "milestone", "id": g.ID, "xp": g.XP, "progress": g.Progress})
	default:
		return json.Marshal(map[string]any{"kind": g.Kind})
	}
}

// CityGoalView 是建城收尾读数：完成时刻与当前是否满足条件。
type CityGoalView struct {
	CompletedAt *float64 `json:"completedAt"`
	Met         bool     `json:"met"`
}

// —— ChronicleView：镇志面板（全部里程碑 + 大事记）——

// ChronicleEntryView 是镇志面板一行：规格 + 达成时刻（没达成是 nil ⇔ TS null）。
type ChronicleEntryView struct {
	ID  string   `json:"id"`
	Age int      `json:"age"`
	XP  float64  `json:"xp"`
	At  *float64 `json:"at"`
}

// ChronicleView 是镇志面板读数。
type ChronicleView struct {
	Entries []ChronicleEntryView `json:"entries"`
	Events  []sim.ChronicleEvent `json:"events"`
}

// —— FoundedView：建镇总结——

// FoundedView 是建镇总结（TS FoundedView）。
type FoundedView struct {
	At         float64             `json:"at"`
	Days       int                 `json:"days"`
	Population int                 `json:"population"`
	Buildings  []sim.BuildingCount `json:"buildings"`
	TradeValue float64             `json:"tradeValue"`
	Festivals  int                 `json:"festivals"`
	Departures int                 `json:"departures"`
}

// —— FestivalView：节庆读数——

// FestivalView 是节庆读数（TS FestivalView）。
type FestivalView struct {
	ID        sim.FestivalID   `json:"id"`
	At        float64          `json:"at"`
	Cost      sim.FestivalCost `json:"cost"`
	Confirmed bool             `json:"confirmed"`
	Open      bool             `json:"open"`
	Result    *string          `json:"result"` // nil / "grand" / "missed"
	Holding   bool             `json:"holding"`
}

// —— OmenView：年景读数——

// OmenView 是年景读数（TS omen 段）。
type OmenView struct {
	ID     sim.Omen       `json:"id"`
	Season sim.SeasonKind `json:"season"`
	Active bool           `json:"active"`
}

// —— PetitionView：请愿读数（当前愿望或最近了结的那条）——

// PetitionView 是请愿读数（TS petition 段 / PetitionWish 同形）。
type PetitionView struct {
	Kind       string  `json:"kind"`
	Building   *string `json:"building,omitempty"` // kind=building 才带
	VillagerID int     `json:"villagerId"`
	Name       string  `json:"name"`
	RaisedAt   float64 `json:"raisedAt"`
	DueAt      float64 `json:"dueAt"`
	Left       float64 `json:"left"`
	Result     *string `json:"result"` // 还在等是 nil
}

// —— HomeOccupancy：住户占位（census）——

// HomeOccupancy 是一座住处住几人 / 空几位（TS HomeOccupancy）。
type HomeOccupancy struct {
	Coord     sim.TileCoord `json:"coord"`
	Building  string        `json:"building"`
	Serial    *int          `json:"serial,omitempty"` // 唯一建筑不带
	Residents int           `json:"residents"`
	Capacity  int           `json:"capacity"`
}

// HomesOf 住处占位：按 (col,row) 升序，现算不入档（TS homesOf）。
func HomesOf(sites []sim.BuildSite, villagers []sim.Villager) []HomeOccupancy {
	out := []HomeOccupancy{}
	for _, site := range sites {
		if sim.HousingOf(site.Building) <= 0 {
			continue
		}
		entry := HomeOccupancy{
			Coord:     site.Coord,
			Building:  site.Building,
			Residents: 0,
			Capacity:  sim.HousingOf(site.Building),
		}
		if serial, ok := sim.BuildingSerialOf(sites, site.Coord); ok {
			entry.Serial = &serial
		}
		for _, villager := range villagers {
			if sim.SameCoord(&villager.Home, &site.Coord) {
				entry.Residents++
			}
		}
		out = append(out, entry)
	}
	// 按 (col,row) 升序（TS sort 同款）
	for i := 1; i < len(out); i++ {
		for j := i; j > 0; j-- {
			a, b := out[j-1], out[j]
			if a.Coord.Col < b.Coord.Col || (a.Coord.Col == b.Coord.Col && a.Coord.Row <= b.Coord.Row) {
				break
			}
			out[j-1], out[j] = b, a
		}
	}
	return out
}

// —— GuestView：门外客人读数——

// GuestPerson 是门外客人一个（含特质）。
type GuestPerson struct {
	Name  string      `json:"name"`
	Seed  uint32      `json:"seed"`
	Trait sim.TraitID `json:"trait"`
}

// GuestView 是门外客人的读数（TS GuestView）。
type GuestView struct {
	Phase    string          `json:"phase"` // "walking" / "waiting"
	Progress float64         `json:"progress"`
	Route    []sim.TileCoord `json:"route"`
	Center   sim.TileCoord   `json:"center"`
	Door     sim.HexPoint    `json:"door"`
	Deadline float64         `json:"deadline"`
	People   []GuestPerson   `json:"people"`
}

// GuestViewOf 门外客人的读数：还在路上给进度，到场给门口站位与截止时刻（TS guestViewOf）。
func GuestViewOf(arrivals *sim.ArrivalsState, sites []sim.BuildSite, now float64) *GuestView {
	if arrivals == nil {
		return nil
	}
	var camp *sim.BuildSite
	for i := range sites {
		if sim.IsCampBuilding(sites[i].Building) {
			camp = &sites[i]
			break
		}
	}
	if camp == nil {
		return nil
	}
	walking := now < arrivals.ArriveAt
	span := arrivals.ArriveAt - arrivals.DepartAt
	progress := 1.0
	if walking {
		progress = min(1, max(0, (now-arrivals.DepartAt)/(spanOr1(span))))
	}
	people := make([]GuestPerson, 0, len(arrivals.People))
	for _, person := range arrivals.People {
		people = append(people, GuestPerson{Name: person.Name, Seed: person.Seed, Trait: sim.TraitOf(person.Seed)})
	}
	return &GuestView{
		Phase:    map[bool]string{true: "walking", false: "waiting"}[walking],
		Progress: progress,
		Route:    arrivals.Route,
		Center:   camp.Coord,
		Door:     sim.HomeDoor(camp.Coord, camp.Building, camp.FirstAnnex()),
		Deadline: arrivals.ArriveAt + sim.GuestWaitGameSeconds,
		People:   people,
	}
}

func spanOr1(span float64) float64 {
	if span == 0 {
		return 1
	}
	return span
}

// —— SelectedVillagerView：村民名片——

// SelectedVillagerView 是选中那个人的名片读数（TS SelectedVillagerView）。
// ⚠ wish 是**原始 Petition 对象**（TS `wish: PetitionWish` 类型写窄了、运行时放的是
// 整条 Petition）：形状 = {kind, building?, villagerId, raisedAt, dueAt}——
// 不是 petition 面板那条 PetitionView（没有 name/left/result）。
type SelectedVillagerView struct {
	ID        int                `json:"id"`
	Name      string             `json:"name"`
	Seed      uint32             `json:"seed"`
	Mood      float64            `json:"mood"`
	Home      BuildingRef        `json:"home"`
	Workplace *BuildingRef       `json:"workplace"`        // 闲人是 nil
	Wish      *sim.Petition      `json:"wish"`             // 他提的愿望（原始形状）；没提是 nil
	Supply    *sim.SupplySummary `json:"supply,omitempty"` // 住址工具架读数与加成；AGE I/II 或没住址不带
}

// SelectedVillagerOf 名片读数：id 是 HostInput.selectVillager；人不在了 / 没选中 /
// 住处或工作地找不到建筑都交回 nil（TS selectedVillagerOf）。
func SelectedVillagerOf(villagers []sim.Villager, sites []sim.BuildSite, id *int, petition *sim.Petition, supplies []sim.HomeSupply, age int) *SelectedVillagerView {
	if id == nil {
		return nil
	}
	var villager *sim.Villager
	for i := range villagers {
		if villagers[i].ID == *id {
			villager = &villagers[i]
			break
		}
	}
	if villager == nil {
		return nil
	}
	homeBuilding := ""
	found := false
	for _, site := range sites {
		if sim.SameCoord(&site.Coord, &villager.Home) {
			homeBuilding, found = site.Building, true
			break
		}
	}
	if !found {
		return nil
	}
	wish := (*sim.Petition)(nil)
	if petition != nil && petition.VillagerID == villager.ID {
		wish = petition
	}
	var supplyView *sim.SupplySummary
	if age >= 3 {
		if supply := sim.HomeSupplyAt(supplies, villager.Home); supply != nil {
			summary := sim.SupplySummaryOf(*supply)
			supplyView = &summary
		}
	}
	view := &SelectedVillagerView{
		ID:     villager.ID,
		Name:   villager.Name,
		Seed:   villager.Seed,
		Mood:   villager.Mood,
		Home:   buildingRefOf(sites, villager.Home, homeBuilding),
		Wish:   wish,
		Supply: supplyView,
	}
	if villager.Workplace == nil {
		return view
	}
	workBuilding := ""
	found = false
	for _, site := range sites {
		if sim.SameCoord(&site.Coord, villager.Workplace) {
			workBuilding, found = site.Building, true
			break
		}
	}
	if !found {
		return nil
	}
	ref := buildingRefOf(sites, *villager.Workplace, workBuilding)
	view.Workplace = &ref
	return view
}

// petitionViewOf 请愿读数（TS petition IIFE）：当前愿望或最近了结那条；
// name 是提愿人的名字（认不出给空串），result 是了结结果（还在等给 nil）。
func petitionViewOf(wish *sim.Petition, result *string, name string, now float64) *PetitionView {
	if wish == nil {
		return nil
	}
	view := &PetitionView{
		Kind:       wish.Kind,
		VillagerID: wish.VillagerID,
		Name:       name,
		RaisedAt:   wish.RaisedAt,
		DueAt:      wish.DueAt,
		Left:       max(wish.DueAt-now, 0),
		Result:     result,
	}
	if wish.Building != "" {
		building := wish.Building
		view.Building = &building
	}
	return view
}

// mealKindsOf 口粮串 → 口粮种类（MealChoices 资源存串表）。
func mealKindsOf(choices []string) []sim.MealKind {
	out := make([]sim.MealKind, 0, len(choices))
	for _, choice := range choices {
		out = append(out, sim.MealKind(choice))
	}
	return out
}
