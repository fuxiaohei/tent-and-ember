package sim

// 种植园的田（TS core/farm 1:1）：种下 → 生长 → 成熟 → 采摘 → 收获完，再等下一轮。
// 纯数据与纯函数；冬天、时刻、库存都从外面传进来。田按固定顺序轮转，
// 成熟时种下一格，采摘与生长可以并行。每座园记自己现在种什么，每格田记自己这一茬是什么：
// 改园里的作物只管以后新种的田。

import (
	"math"
	"slices"
)

// FarmField 是一种田里的一格：没种过时 PlantedAt 为 nil；收获完保留 HarvestedAt。
type FarmField struct {
	Coord TileCoord `json:"coord"`
	Home  TileCoord `json:"home"`
	// Crop 是这一茬种的是什么：改种植园的作物只管以后新种的田。
	Crop string `json:"crop"`
	// PlantedAt 是种下的时刻；null = 没种过。
	PlantedAt *float64 `json:"plantedAt"`
	// Yield 是这一轮的总产量：莓果 30~60、玉米 45~90；冬天枯萎后归 0。
	Yield float64 `json:"yield"`
	// GrownSeconds 是已经长过多少游戏秒（冬天不累加）。
	GrownSeconds float64 `json:"grownSeconds"`
	// RipenedAt 是第一次长到 18h 的时刻；null = 还没熟。
	RipenedAt *float64 `json:"ripenedAt"`
	// HarvestedAt 是采完 / 冬天枯萎的时刻。
	HarvestedAt *float64 `json:"harvestedAt"`
	// Collected 是已经从田里采进种植园库存的量。
	Collected float64 `json:"collected"`
}

// FarmHarvest 是正在采哪一块田、这一帧从什么时候算起。
type FarmHarvest struct {
	Field  int     `json:"field"`
	LastAt float64 `json:"lastAt"`
}

// PlantationFarm 是一座种植园的状态。
type PlantationFarm struct {
	Coord TileCoord `json:"coord"`
	// Order 是六格固定轮转顺序；只有可种的邻格进来。
	Order []TileCoord `json:"order"`
	// Fields 是每一块田的状态。
	Fields []FarmField `json:"fields"`
	// NextIndex 是下一块先看的田序号。
	NextIndex int `json:"nextIndex"`
	// PlantSeq 是第几轮种下的序号（喂给产量随机流）。
	PlantSeq int `json:"plantSeq"`
	// Crop 是这座园现在种什么：以后新种的田按它播种。
	Crop string `json:"crop"`
	// Stored 是种植园库存（食物）。
	Stored float64 `json:"stored"`
	// SendAt 是下一次发车的门槛（CART_LOAD..CART_LOAD+2 里挑）；旧档没有这个字段，按 CART_LOAD 读。
	SendAt *float64 `json:"sendAt,omitempty"`
	// PendingPlant 是到了种下一格的时刻，但可能还没找到可种的格子。
	PendingPlant bool `json:"pendingPlant"`
	// Harvest 是正在采的田；null = 没在采。
	Harvest *FarmHarvest `json:"harvest"`
	// LastAt 是上一次结算的生长 / 采摘时刻。
	LastAt float64 `json:"lastAt"`
}

// Equal 判两座种植园状态是否相同。
//
// TS 的 advanceFarm / growPlantations 用**引用恒等**判断「这帧换没换对象」；
// Go 值语义下降级为值相等（合同 §1）。这里是每帧每园的模拟热路径，手写比较
// 比 reflect.DeepEqual 快约 30 倍且零分配（实测 1.4µs → ~50ns，见 2026-12-13
// 的 DeepEqual 分析）。
func (f PlantationFarm) Equal(g PlantationFarm) bool {
	if f.Coord != g.Coord || f.NextIndex != g.NextIndex || f.PlantSeq != g.PlantSeq ||
		f.Crop != g.Crop || f.Stored != g.Stored || f.PendingPlant != g.PendingPlant ||
		f.LastAt != g.LastAt {
		return false
	}
	if !equalFloatPtr(f.SendAt, g.SendAt) {
		return false
	}
	if (f.Harvest == nil) != (g.Harvest == nil) {
		return false
	}
	if f.Harvest != nil && *f.Harvest != *g.Harvest {
		return false
	}
	if !slices.Equal(f.Order, g.Order) {
		return false
	}
	if len(f.Fields) != len(g.Fields) {
		return false
	}
	for i := range f.Fields {
		if !f.Fields[i].Equal(g.Fields[i]) {
			return false
		}
	}
	return true
}

// Equal 判这一格田的状态是否相同（指针字段按值比，不按地址）。
func (f FarmField) Equal(g FarmField) bool {
	return f.Coord == g.Coord && f.Home == g.Home && f.Crop == g.Crop &&
		f.Yield == g.Yield && f.GrownSeconds == g.GrownSeconds &&
		f.Collected == g.Collected &&
		equalFloatPtr(f.PlantedAt, g.PlantedAt) &&
		equalFloatPtr(f.RipenedAt, g.RipenedAt) &&
		equalFloatPtr(f.HarvestedAt, g.HarvestedAt)
}

// equalFloatPtr 是指针 float 的值比较（nil 与 nil 相等）。
func equalFloatPtr(a, b *float64) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

// CropChoicesOf 是这座种植园能选的作物：新作物要买下解锁它的科技卡（TS cropChoicesOf）。
func CropChoicesOf(owned []string) []string {
	choices := []string{"berry"}
	if slices.Contains(owned, "corn") {
		choices = append(choices, "corn")
	}
	if slices.Contains(owned, "cabbage-head") {
		choices = append(choices, "cabbage")
	}
	if slices.Contains(owned, "wheat-ear") {
		choices = append(choices, "wheat")
	}
	return choices
}

func cropSpecOf(crop string) CropSpec {
	if spec, ok := CropSpecs[crop]; ok {
		return spec
	}
	return BerrySpec
}

// FarmFieldView 是喂给场景 / 地块卡：只包含已经种下的田。
type FarmFieldView struct {
	Coord TileCoord `json:"coord"`
	Home  TileCoord `json:"home"`
	Crop  string    `json:"crop"`
	Stage string    `json:"stage"`
	// Progress 是长到熟的进度 0~1。
	Progress   float64 `json:"progress"`
	Yield      float64 `json:"yield"`
	Collected  float64 `json:"collected"`
	Remaining  float64 `json:"remaining"`
	Harvesting bool    `json:"harvesting"`
}

const (
	fieldYieldSalt = 3527
	fieldFirstSalt = 4639
)

// FieldStageOf 是这一格田现在处在哪一茬；没种过交回 false。
func FieldStageOf(field FarmField) (string, bool) {
	if field.PlantedAt == nil {
		return "", false
	}
	if field.HarvestedAt != nil {
		return "harvested", true
	}
	spec := cropSpecOf(field.Crop)
	if field.GrownSeconds < spec.SproutGameSeconds {
		return "sown", true
	}
	if field.GrownSeconds < spec.GrowGameSeconds {
		return "growing", true
	}
	return "ripe", true
}

// FieldRemainingOf 是田里还剩多少能采；没熟、已收完都是 0。
func FieldRemainingOf(field FarmField) float64 {
	if field.PlantedAt == nil || field.HarvestedAt != nil {
		return 0
	}
	return math.Max(0, field.Yield-field.Collected)
}

// FieldProgressOf 是田长到熟的进度 0~1：从种下算起，熟了封顶。
func FieldProgressOf(field FarmField) float64 {
	return math.Min(1, field.GrownSeconds/cropSpecOf(field.Crop).GrowGameSeconds)
}

// FarmSlots 是一座种植园能种的邻格：走得过、没树石、没建筑、没商队出现点、没别家田。
func FarmSlots(home TileCoord, tiles *TileMap, sites []BuildSite, claimed map[string]struct{}, post *TileCoord) []TileCoord {
	slots := make([]TileCoord, 0, 6)
	for _, coord := range Neighbors(home.Col, home.Row) {
		tile, _ := tiles.Get(coord)
		_, taken := claimed[TileKey(coord)]
		if IsWalkable(tile) && !SiteCovers(sites, coord) && !SameCoord(&coord, post) && !taken {
			slots = append(slots, coord)
		}
	}
	return slots
}

// emptyField 是一块还没种过的田。
func emptyField(coord, home TileCoord, crop CropId) FarmField {
	return FarmField{
		Coord:        coord,
		Home:         home,
		Crop:         crop,
		PlantedAt:    nil,
		Yield:        0,
		GrownSeconds: 0,
		RipenedAt:    nil,
		HarvestedAt:  nil,
		Collected:    0,
	}
}

// yieldOf 是一格的产量：地图种子 + 种植园格 + 田格 + 第几轮；区间按作物取。
func yieldOf(seed uint32, home, coord TileCoord, plantSeq int, crop CropId) float64 {
	unit := HashUnit(
		MixSeed(seed, u32(int64(home.Col)), u32(int64(home.Row)), u32(int64(coord.Col)), u32(int64(coord.Row)), u32(int64(fieldYieldSalt)), u32(int64(plantSeq))),
		u32(int64(fieldYieldSalt)),
	)
	spec := CropSpecs[crop]
	return spec.YieldMin + math.Floor(unit*(spec.YieldMax-spec.YieldMin+1))
}

// plantField 是种下一格：重置这一轮的生长与采摘状态。
func plantField(field FarmField, now float64, seed uint32, plantSeq int, crop CropId) FarmField {
	plantedAt := now
	return FarmField{
		Coord:        field.Coord,
		Home:         field.Home,
		Crop:         crop,
		PlantedAt:    &plantedAt,
		Yield:        yieldOf(seed, field.Home, field.Coord, plantSeq, crop),
		GrownSeconds: 0,
		RipenedAt:    nil,
		HarvestedAt:  nil,
		Collected:    0,
	}
}

// nextPlantable 是从 nextIndex 往后找第一块能种的田（没种过 / 收获完）。
func nextPlantable(fields []FarmField, nextIndex int) (int, bool) {
	if len(fields) == 0 {
		return 0, false
	}
	for step := 0; step < len(fields); step++ {
		index := (nextIndex + step) % len(fields)
		field := fields[index]
		if field.PlantedAt == nil || field.HarvestedAt != nil {
			return index, true
		}
	}
	return 0, false
}

// winterAt 是不是冬天。
func winterAt(seconds float64) bool {
	return IsFrozenSeason(CalendarAt(seconds).Season)
}

// farmNextSeasonSwitch 是下一次换季的绝对游戏秒（TS 私有 nextSeasonSwitch；与 planting 撞名改此前缀）。
func farmNextSeasonSwitch(seconds float64) float64 {
	// TS 模块常量 DAY_SECONDS = 24*3600、SEASON_SECONDS = DAYS_PER_SEASON * DAY_SECONDS
	const season = DaysPerSeason * DayGameSeconds
	return (math.Floor(seconds/season) + 1) * season
}

// ActiveFarmSecondsBetween 是 from → to 里不在冬天的秒数：冬天不生长。
func ActiveFarmSecondsBetween(from, to float64) float64 {
	if !(to > from) {
		return 0
	}
	cursor := from
	seconds := 0.0
	for cursor < to {
		end := math.Min(to, farmNextSeasonSwitch(cursor))
		if !winterAt(cursor) {
			seconds += end - cursor
		}
		cursor = end
	}
	return seconds
}

// FarmWorkSecondsBetween 是 from → to 里既不在冬天、又在种植园工作时段内的秒数。
func FarmWorkSecondsBetween(from, to float64) float64 {
	if !(to > from) {
		return 0
	}
	workHours := WorkHoursOf("plantation")
	cursor := from
	seconds := 0.0
	for cursor < to {
		end := math.Min(to, farmNextSeasonSwitch(cursor))
		if !winterAt(cursor) {
			seconds += WorkSecondsBetween(cursor, end, workHours)
		}
		cursor = end
	}
	return seconds
}

// workTime 是种植园的工作时段内。
func workTime(seconds float64) bool {
	return IsWorkHour(ClockAt(seconds).Hours, WorkHoursOf("plantation"))
}

// CreateFarm 是新建一座种植园：不是冬天就先随机种一格；冬天先空着，等春天。
// crop 形参对应 TS 缺省参数 crop = DEFAULT_PLANTATION_CROP，调用方显式传。
func CreateFarm(home TileCoord, slots []TileCoord, now float64, seed uint32, frozen bool, crop CropId) PlantationFarm {
	fields := make([]FarmField, len(slots))
	for index, coord := range slots {
		fields[index] = emptyField(coord, home, crop)
	}
	if len(fields) == 0 {
		return PlantationFarm{
			Coord:        home,
			Order:        slots,
			Fields:       fields,
			NextIndex:    0,
			PlantSeq:     0,
			Crop:         crop,
			Stored:       0,
			PendingPlant: false,
			Harvest:      nil,
			LastAt:       now,
		}
	}
	if frozen {
		return PlantationFarm{
			Coord:        home,
			Order:        slots,
			Fields:       fields,
			NextIndex:    0,
			PlantSeq:     0,
			Crop:         crop,
			Stored:       0,
			PendingPlant: true,
			Harvest:      nil,
			LastAt:       now,
		}
	}
	first := int(math.Floor(
		HashUnit(MixSeed(seed, u32(int64(home.Col)), u32(int64(home.Row)), u32(int64(fieldFirstSalt))), u32(int64(fieldFirstSalt))) *
			float64(len(fields)),
	))
	planted := make([]FarmField, len(fields))
	for index, field := range fields {
		if index == first {
			planted[index] = plantField(field, now, seed, 0, crop)
		} else {
			planted[index] = field
		}
	}
	return PlantationFarm{
		Coord:        home,
		Order:        slots,
		Fields:       planted,
		NextIndex:    (first + 1) % len(fields),
		PlantSeq:     1,
		Crop:         crop,
		Stored:       0,
		PendingPlant: false,
		Harvest:      nil,
		LastAt:       now,
	}
}

// AdvanceFarm 是这一帧种田、生长、采摘；冬天先结算枯萎，再冻结未熟的田。
// paused = 整座暂停：生长照旧，不采、不补种；staffed = 场里有工人，没工人也不采。
func AdvanceFarm(farm PlantationFarm, now float64, seed uint32, frozen, paused, staffed bool, rate, growTime float64) PlantationFarm {
	if len(farm.Fields) == 0 {
		if farm.LastAt == now {
			return farm
		}
		out := farm
		out.LastAt = now
		return out
	}

	if frozen {
		// 入冬这一帧先把入冬前那一段长完，再把成熟 / 在采的田冻掉
		preWinter := ActiveFarmSecondsBetween(farm.LastAt, now) / growTime
		fields := make([]FarmField, len(farm.Fields))
		for index, field := range farm.Fields {
			if field.PlantedAt == nil || field.HarvestedAt != nil {
				fields[index] = field
				continue
			}
			spec := cropSpecOf(field.Crop)
			grown := math.Min(spec.GrowGameSeconds, field.GrownSeconds+preWinter)
			harvesting := farm.Harvest != nil && farm.Harvest.Field == index
			if !harvesting && grown < spec.GrowGameSeconds {
				field.GrownSeconds = grown
				fields[index] = field
				continue
			}
			field.Yield = 0
			field.Collected = 0
			harvestedAt := now
			field.HarvestedAt = &harvestedAt
			field.RipenedAt = nil
			field.GrownSeconds = grown
			fields[index] = field
		}
		out := farm
		out.Fields = fields
		out.Stored = farm.Stored
		out.PendingPlant = false
		out.Harvest = nil
		out.LastAt = now
		return out
	}

	growSeconds := ActiveFarmSecondsBetween(farm.LastAt, now) / growTime
	pendingPlant := farm.PendingPlant
	fields := make([]FarmField, len(farm.Fields))
	for index, field := range farm.Fields {
		if field.PlantedAt == nil || field.HarvestedAt != nil {
			fields[index] = field
			continue
		}
		spec := cropSpecOf(field.Crop)
		grown := math.Min(spec.GrowGameSeconds, field.GrownSeconds+growSeconds)
		if grown == field.GrownSeconds {
			fields[index] = field
			continue
		}
		justRipe := grown >= spec.GrowGameSeconds && field.RipenedAt == nil
		if justRipe {
			pendingPlant = true
		}
		field.GrownSeconds = grown
		if field.RipenedAt == nil && justRipe {
			ripenedAt := now
			field.RipenedAt = &ripenedAt
		}
		fields[index] = field
	}

	nextIndex := farm.NextIndex
	plantSeq := farm.PlantSeq
	// 春天回来时如果六格全空 / 都已收完，先补种下一格
	if !pendingPlant {
		allPlantable := true
		for _, field := range fields {
			if field.PlantedAt != nil && field.HarvestedAt == nil {
				allPlantable = false
				break
			}
		}
		if allPlantable {
			pendingPlant = true
		}
	}
	if !paused && pendingPlant {
		if index, ok := nextPlantable(fields, nextIndex); ok {
			planted := make([]FarmField, len(fields))
			for at, field := range fields {
				if at == index {
					planted[at] = plantField(field, now, seed, plantSeq, farm.Crop)
				} else {
					planted[at] = field
				}
			}
			fields = planted
			nextIndex = (index + 1) % len(fields)
			plantSeq += 1
			pendingPlant = false
		}
	}

	stored := farm.Stored
	var harvest *FarmHarvest
	if !paused && staffed && farm.Harvest != nil {
		picked := *farm.Harvest
		harvest = &picked
	}
	if harvest != nil {
		// TS fields[harvest.field] === undefined → 推掉；Go 侧索引越界同义
		valid := harvest.Field >= 0 && harvest.Field < len(fields)
		if valid {
			field := fields[harvest.Field]
			stage, ok := FieldStageOf(field)
			valid = field.PlantedAt != nil && field.HarvestedAt == nil && ok && stage == "ripe"
		}
		if !valid {
			harvest = nil
		} else {
			field := fields[harvest.Field]
			workSeconds := FarmWorkSecondsBetween(harvest.LastAt, now)
			room := math.Max(0, GatherCapacity-stored)
			gain := math.Min(((workSeconds*rate)/3600)*CropSpecs[field.Crop].HarvestPerHour, math.Min(FieldRemainingOf(field), room))
			if gain > 0 {
				fields[harvest.Field].Collected += gain
				stored += gain
			}
			current := fields[harvest.Field]
			if current.Collected >= current.Yield-1e-9 {
				harvestedAt := now
				fields[harvest.Field].HarvestedAt = &harvestedAt
				harvest = nil
			} else {
				harvest.LastAt = now
			}
		}
	}

	if !paused && staffed && harvest == nil && workTime(now) && stored < GatherCapacity {
		picked := -1
		for index := 0; index < len(fields); index++ {
			field := fields[index]
			stage, ok := FieldStageOf(field)
			if !ok || stage != "ripe" || FieldRemainingOf(field) <= 0 {
				continue
			}
			if picked < 0 {
				picked = index
				continue
			}
			ripened := math.Inf(1)
			if field.RipenedAt != nil {
				ripened = *field.RipenedAt
			}
			bestRipened := math.Inf(1)
			if fields[picked].RipenedAt != nil {
				bestRipened = *fields[picked].RipenedAt
			}
			if ripened < bestRipened {
				picked = index
			}
		}
		if picked >= 0 {
			harvest = &FarmHarvest{Field: picked, LastAt: now}
		}
	}

	out := farm
	out.Fields = fields
	out.NextIndex = nextIndex
	out.PlantSeq = plantSeq
	out.Stored = stored
	out.PendingPlant = pendingPlant
	out.Harvest = harvest
	out.LastAt = now
	return out
}

// FarmFieldViews 是从所有种植园收集田的读模型；只交已经种下的。
func FarmFieldViews(farms []PlantationFarm) []FarmFieldView {
	views := []FarmFieldView{}
	for _, farm := range farms {
		for index, field := range farm.Fields {
			stage, ok := FieldStageOf(field)
			if !ok {
				continue
			}
			views = append(views, FarmFieldView{
				Coord:      field.Coord,
				Home:       farm.Coord,
				Crop:       field.Crop,
				Stage:      stage,
				Progress:   FieldProgressOf(field),
				Yield:      field.Yield,
				Collected:  math.Floor(field.Collected),
				Remaining:  math.Ceil(FieldRemainingOf(field)),
				Harvesting: farm.Harvest != nil && farm.Harvest.Field == index,
			})
		}
	}
	return views
}
