package sim

// 居民（TS core/villagers 1:1）：从哪来、叫什么、住哪、站成一圈时各自站在哪儿。
// 全部由「地图种子 + 住址格 + 建造顺序」派生：同一局同一座住址长出同一批人，
// 名字与 id 不重复、外貌种子互不相同。走动与姿态是画面的事，不在这里。
// 只产出数据，不依赖 three / DOM。

import (
	"encoding/json"
	"math"
	"slices"
)

// VillagerNames 是名字表：40 个，够十座住址；短、常见、不分性别。
var VillagerNames = [40]string{
	"Ada", "Bram", "Cora", "Drew", "Elsie", "Finn", "Greta", "Hugo",
	"Iris", "Jory", "Kira", "Leo", "Mabel", "Nell", "Otto", "Pia",
	"Quin", "Rosa", "Seth", "Tess", "Ulla", "Vera", "Wade", "Wren",
	"Yara", "Zane", "Alma", "Bo", "Cleo", "Dara", "Emil", "Fran",
	"Gil", "Hana", "Ines", "Jon", "Kit", "Lena", "Milo", "Nora",
}

// Villager 是一个人的数据：住址是营地或居住营地，工作地由岗位系统写。
type Villager struct {
	// ID 是从 0 起的序号，也是站位的圈号：同格的人不会站到同一个点。
	ID   int    `json:"id"`
	Name string `json:"name"`
	// Seed 是外貌种子，喂给 villagerRecipe。
	Seed uint32 `json:"seed"`
	// Home 是住址：营地或居住营地那一格。
	Home TileCoord `json:"home"`
	// Workplace 是工作地：闲人是 nil，派工后是工地那一格。
	Workplace *TileCoord `json:"workplace"`
	// Mood 是心情 0~100，开局 MoodBase（v0.4.0）；结算与档位在 mood.go。
	// 入档恒输出（TS `mood: number`）；旧档没有这一键按 MoodBase 读（TS `?? MOOD_BASE`，
	// 显式 0 保留 0 —— 走 UnmarshalJSON 判缺键）。
	Mood float64 `json:"mood"`
	// LeavingSince 是离乡计时起点（游戏秒）：心情挂进想走档那一刻起，回升清 nil（v0.4.0）。
	// 入档恒输出（TS `leavingSince: number | null`）；旧档没有这一键按没挂读（nil）。
	LeavingSince *float64 `json:"leavingSince"`
}

// UnmarshalJSON 读档判缺键：mood 缺失补 MoodBase（TS `villager.mood ?? MOOD_BASE`），
// 显式值（含 0）原样保留；其余字段走常规解码。
func (v *Villager) UnmarshalJSON(data []byte) error {
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}
	type plain Villager
	var decoded plain
	if err := json.Unmarshal(data, &decoded); err != nil {
		return err
	}
	if _, ok := raw["mood"]; !ok {
		decoded.Mood = MoodBase
	}
	*v = Villager(decoded)
	return nil
}

// —— 特质与心情（v0.4.0，TS core/villagers 的 traitOf 系）——

// TraitSalt 是特质摇取的盐：与名字 / 外貌分开，互不牵动。
const TraitSalt = 4231

// ArrivalSalt 是缺人摇号的盐：与名字 / 外貌分开。
const ArrivalSalt = 3313

// ArrivalCountOf 缺人档摇号：0 位不来、1 位来 1、2~3 位摇 1~2、≥4 位摇 2~3（同 salt 同结果）。
func ArrivalCountOf(vacancies int, salt uint32) int {
	if vacancies <= 0 {
		return 0
	}
	if vacancies == 1 {
		return 1
	}
	low, high := 1, 2
	if vacancies >= 4 {
		low, high = 2, 3
	}
	return low + int(HashUnit(salt, ArrivalSalt)*float64(high-low+1))
}

// TraitOf 这个人的特质：同种子永远同一种，不入档（TS traitOf）。
func TraitOf(seed uint32) TraitID {
	return TraitSpecs[int(HashUnit(seed, TraitSalt)*float64(len(TraitSpecs)))%len(TraitSpecs)].ID
}

// TraitMatches 这人对不对这座的口（TS traitMatches）。
func TraitMatches(trait TraitID, building PlaceableBuilding) bool {
	for _, spec := range TraitSpecs {
		if spec.ID != trait {
			continue
		}
		for _, b := range spec.Buildings {
			if b == building {
				return true
			}
		}
		return false
	}
	return false
}

// NextVillagerID 下一个可用 id：从现存最大 id 续号，离乡后人数缩水也不会撞号。
func NextVillagerID(villagers []Villager) int {
	highest := -1
	for _, v := range villagers {
		if v.ID > highest {
			highest = v.ID
		}
	}
	return highest + 1
}

// VillagerPick 是屏幕上的一个可选小人：Visible 为 false 的（在屋里 / 已收工）不进候选。
type VillagerPick struct {
	ID      int
	X, Y    float64
	Visible bool
}

// PickVillagerAt 指针 radius 像素以内最近的小人：超距 / 没有候选交 -1，
// 并列取 id 小的（TS pickVillagerAt）。屏幕坐标由调用方投影好再送进来。
func PickVillagerAt(candidates []VillagerPick, x, y, radius float64) (int, bool) {
	picked, best := 0, radius*radius
	found := false
	for _, candidate := range candidates {
		if !candidate.Visible {
			continue
		}
		dx, dy := candidate.X-x, candidate.Y-y
		distance := dx*dx + dy*dy
		if distance > best {
			continue
		}
		if distance == best && found && candidate.ID >= picked {
			continue
		}
		picked, best, found = candidate.ID, distance, true
	}
	return picked, found
}

// NameSalt / SeedSalt 是名字洗牌与外貌种子各用一档盐，换一档不会把名字和长相连在一起。
const NameSalt, SeedSalt = 6151, 9157

// VillagersAt 是一座住址的这批人：名字按全局 id 取洗好的名字表，多座住址之间不会重名；
// startID 让每座住址的 id 接着上一座排。
func VillagersAt(home TileCoord, mapSeed uint32, startID, count int) []Villager {
	names := Shuffle(VillagerNames[:], Mulberry32(MixSeed(mapSeed, u32(int64(NameSalt)))))
	villagers := make([]Villager, 0, max(0, count))
	for index := 0; index < count; index++ {
		id := startID + index
		villagers = append(villagers, Villager{
			ID:   id,
			Name: names[id%len(names)],
			Seed: MixSeed(mapSeed, u32(int64(home.Col)), u32(int64(home.Row)), u32(int64(SeedSalt)), u32(int64(id))),
			Home: home,
			Mood: MoodBase,
		})
	}
	return villagers
}

// HomeSpotRing 是一座住址周围的空位圈（TS interface HomeSpots；类型与函数撞名改此名）。
type HomeSpotRing struct {
	Home  TileCoord   `json:"home"`
	Spots []TileCoord `json:"spots"`
}

// VillagersOutAt 是这一刻人该不该在外面：hours 用时钟读数（10 分钟整点）。
// 18:00 整就算在屋里，17:50 还在外面。
func VillagersOutAt(hours int) bool {
	return hours >= VillagerDayStartHour && hours < VillagerDayEndHour
}

// VillagerDoorRadius 是门口离格心多远：帐篷前沿在 0.1 前后、栅栏 0.78 且正前方开口，取中间靠外一点。
const VillagerDoorRadius = 0.7

// HomeDoor 是住址门口：门朝 +z，叠上建筑本体的朝向。人从这里出门 / 回家，不穿帐篷壁。
// 双格建筑（大营）的模型按主 → 附方位摆，门口跟着同一方位。
func HomeDoor(home TileCoord, building string, annex *TileCoord) HexPoint {
	center := TileCenter(home.Col, home.Row)
	yaw := FacingYaw(FacingAt(home, building))
	if annex != nil {
		yaw = AnnexYawAt(home, *annex)
	}
	return HexPoint{
		X: center.X + math.Sin(yaw)*VillagerDoorRadius,
		Z: center.Z + math.Cos(yaw)*VillagerDoorRadius,
	}
}

// HomeSpots 是住址周围的站位格：六邻里走得过、又还没盖东西的格子，按固定邻序排。
// 住址自己不算 —— 那格上是帐篷。一格都没空时返回空数组，场景就不挂人。
func HomeSpots(home TileCoord, tiles *TileMap, sites []BuildSite) []TileCoord {
	spots := make([]TileCoord, 0, 6)
	for _, coord := range Neighbors(home.Col, home.Row) {
		tile, _ := tiles.Get(coord)
		if IsWalkable(tile) && !SiteCovers(sites, coord) {
			spots = append(spots, coord)
		}
	}
	return spots
}

// VillagerSpotSlots 是一格最多站几个人 = 圈上的位置数；一座住址住 VillagersPerHome 个。
const VillagerSpotSlots = VillagersPerHome

// VillagerSpotRadius 是站位圈的半径（世界单位）：格半径是 1，站开一点不碰肩。
const VillagerSpotRadius = 0.4

// SlotStartAngle / SlotAngleStep 是站位圈的角度（45° 起步，四等分）。
const (
	SlotStartAngle = math.Pi / 4
	SlotAngleStep  = math.Pi / 2
)

// 每档抖动的盐。
const (
	SlotTurnSalt   = 3319
	SlotRadiusSalt = 4423
	SlotYawSalt    = 5527
)

// WalkTargets 是从这一格能走到的空位：只收它的邻格 —— 相邻两格的直线不会穿过营地或其他格子，
// 对角的两个空位不从中间直穿。
func WalkTargets(spots []TileCoord, at TileCoord) []TileCoord {
	around := Neighbors(at.Col, at.Row)
	out := make([]TileCoord, 0, len(spots))
	for _, coord := range spots {
		for _, next := range around {
			if next == coord {
				out = append(out, coord)
				break
			}
		}
	}
	return out
}

// HomeRingWalk 是绕着住址那一格走：从 from 沿住址的六格邻位走到 to，先走近的一边、那边不通再绕远的一边。
// 两端不在住址邻位上、或者两边都有格子走不过去，交回空 —— 调用方退回直接走。
func HomeRingWalk(home TileCoord, from, to TileCoord, tiles *TileMap) []TileCoord {
	if from == to {
		return []TileCoord{from}
	}
	ring := Neighbors(home.Col, home.Row)
	fromIndex := -1
	toIndex := -1
	for index, coord := range ring {
		if coord == from && fromIndex < 0 {
			fromIndex = index
		}
		if coord == to && toIndex < 0 {
			toIndex = index
		}
	}
	if fromIndex < 0 || toIndex < 0 {
		return []TileCoord{}
	}
	forward := (toIndex - fromIndex + len(ring)) % len(ring)
	backward := len(ring) - forward
	type ringDirection struct{ steps, step int }
	var directions [2]ringDirection
	if forward <= backward {
		directions = [2]ringDirection{{forward, 1}, {backward, -1}}
	} else {
		directions = [2]ringDirection{{backward, -1}, {forward, 1}}
	}
	for _, direction := range directions {
		path := []TileCoord{from}
		blocked := false
		for index := 1; index <= direction.steps; index++ {
			at := ring[(((fromIndex+direction.step*index)%len(ring))+len(ring))%len(ring)]
			tile, _ := tiles.Get(at)
			if !IsWalkable(tile) {
				blocked = true
				break
			}
			path = append(path, at)
		}
		if !blocked {
			return path
		}
	}
	return []TileCoord{}
}

// JobPickScore 是派工挑人的分数：距离 60% + 特质 40%，低者先上。
// 距离按候选群最远的一人归一到 0~1（分只在同一工地的候选之间排序，跨工地不可比）；
// 特质对口当 0、不对口当 1。
func JobPickScore(distance, maxDistance float64, matched bool) float64 {
	far := math.Max(1, maxDistance)
	trait := 1.0
	if matched {
		trait = 0
	}
	return VILLAGER_PICK_DISTANCE_WEIGHT*(distance/far) + VILLAGER_PICK_TRAIT_WEIGHT*trait
}

// IdleVillagers 是还空着的人：按 scoreOf 的分升序取前 count 个（同分按 id 升序），
// scoreOf 不给就只按 id；count 不是上限之外的补贴，取不到就少派几个。
func IdleVillagers(villagers []Villager, count int, scoreOf func(Villager) float64) []Villager {
	if count <= 0 {
		return []Villager{}
	}
	idle := make([]Villager, 0, len(villagers))
	for _, villager := range villagers {
		if villager.Workplace == nil {
			idle = append(idle, villager)
		}
	}
	score := func(v Villager) float64 {
		if scoreOf == nil {
			return 0
		}
		return scoreOf(v)
	}
	slices.SortStableFunc(idle, func(a, b Villager) int {
		sa, sb := score(a), score(b)
		if sa < sb {
			return -1
		}
		if sa > sb {
			return 1
		}
		return a.ID - b.ID
	})
	if len(idle) > count {
		idle = idle[:count]
	}
	return idle
}

// VillagerWorkSlots 是工地上的干活位置数：取所有建筑里最多的岗位数，工位圈不会重叠。
var VillagerWorkSlots = func() int {
	slots := 0
	for _, spec := range BuildSpecs {
		if spec.Jobs > slots {
			slots = spec.Jobs
		}
	}
	return slots
}()

// WorkSlotSide / WorkSlotFront 是工位：格子前半边一左一右，离格心多远。
const (
	WorkSlotSide  = 0.26
	WorkSlotFront = 0.38
)

// WorkerSpot 是工地的第 slot 个干活位置：按工地朝向转到同一侧，人朝着格心。
// 两个位置都在本格内、互不重叠。
func WorkerSpot(slot int, coord TileCoord, building string) (pos HexPoint, yaw float64) {
	center := TileCenter(coord.Col, coord.Row)
	facing := FacingYaw(FacingAt(coord, building))
	side := -WorkSlotSide
	if slot != 0 {
		side = WorkSlotSide
	}
	x := center.X + side*math.Cos(facing) + WorkSlotFront*math.Sin(facing)
	z := center.Z - side*math.Sin(facing) + WorkSlotFront*math.Cos(facing)
	return HexPoint{X: x, Z: z}, math.Atan2(center.X-x, center.Z-z)
}

// SlotOffset 是一格里的第几个位置（0~3）：站一圈，再按种子微转、半径微抖、朝向随机。
func SlotOffset(slot int, seed uint32) (pos HexPoint, yaw float64) {
	turn := (HashUnit(seed, u32(int64(SlotTurnSalt))) - 0.5) * 0.5
	angle := SlotStartAngle + float64(slot)*SlotAngleStep + turn
	radius := VillagerSpotRadius * (0.86 + HashUnit(seed, u32(int64(SlotRadiusSalt)))*0.28)
	return HexPoint{X: math.Cos(angle) * radius, Z: math.Sin(angle) * radius},
		HashUnit(seed, u32(int64(SlotYawSalt))) * math.Pi * 2
}

// HarvestVillager 是建成的伐木场派谁出门砍树：这座场在岗的人里 id 最小的那个。
// 另一人留在屋里 —— 一座场只动一个人，多座场各派各的。
func HarvestVillager(villagers []Villager, camp TileCoord) (Villager, bool) {
	picked := Villager{}
	found := false
	for _, villager := range villagers {
		if villager.Workplace == nil || *villager.Workplace != camp {
			continue
		}
		if !found || villager.ID < picked.ID {
			picked = villager
			found = true
		}
	}
	return picked, found
}

// 砍树 / 钓鱼站位的常量。
const (
	HarvestStandRadius = 0.44        // 目标格没有树时的兜底：离格心多远
	HarvestStandGap    = 0.5         // 离树干多远：树冠最下一层半径 0.36，站到冠外才不被枝叶挡住
	HarvestStandTurn   = math.Pi / 6 // 站位相对「树 → 镜头」方向再偏多少弧度：偏一点才不是正背影
	HarvestStandEdge   = 0.72        // 站位最多离格心多远：向外收着，别站到隔壁格去（格内切圆 0.866）
	FishingEdge        = 0.5         // 钓鱼站位朝水面偏多少：帐篷占着格心，站到帐篷外、栈桥面板靠水的一边
)

// TreeSpot 是树在地面上的一个点（MapProps.trees 里挑出来的那几棵）。
type TreeSpot struct {
	X float64 `json:"x"`
	Z float64 `json:"z"`
}

// chopTree 是目标格里的树挑一棵来砍：离镜头最近的那棵（同距按树表顺序，结果确定）。
// 挑最前面那棵，人站到它前头，别的树都在身后，谁也挡不住。
func chopTree(coord TileCoord, trees []TreeSpot, viewYaw float64) (TreeSpot, bool) {
	center := TileCenter(coord.Col, coord.Row)
	camera := HexPoint{X: math.Sin(viewYaw), Z: math.Cos(viewYaw)}
	picked := TreeSpot{}
	found := false
	best := math.Inf(-1)
	for _, tree := range trees {
		front := (tree.X-center.X)*camera.X + (tree.Z-center.Z)*camera.Z
		if front > best {
			picked = tree
			best = front
			found = true
		}
	}
	return picked, found
}

// HarvestSpot 是砍树站哪、朝哪：对着格子里那棵树 —— 站在朝镜头那一侧、离树干一臂，面朝树干。
//
// 树在人身后：从镜头看过去人不会被树冠挡住，斧子抡起来的动作也看得清。
// 再往边上偏一点（HarvestStandTurn），免得只是个背影。
// viewYaw 是相机方位角（镜头在格心 → (sin, cos) 方向）；两侧各算一次，
// 选离格心近的那边（格子边上的树也能站得住），再收到格内。
// 目标格没有树（还没长出来 / 已经被采掉）就退回来路那一侧的格边，朝格心。
func HarvestSpot(coord TileCoord, from HexPoint, trees []TreeSpot, viewYaw float64) (pos HexPoint, yaw float64) {
	center := TileCenter(coord.Col, coord.Row)
	if tree, ok := chopTree(coord, trees, viewYaw); ok {
		camera := HexPoint{X: math.Sin(viewYaw), Z: math.Cos(viewYaw)}
		cos := math.Cos(HarvestStandTurn)
		sin := math.Sin(HarvestStandTurn)
		sides := [2]HexPoint{
			{X: camera.X*cos - camera.Z*sin, Z: camera.X*sin + camera.Z*cos},
			{X: camera.X*cos + camera.Z*sin, Z: -camera.X*sin + camera.Z*cos},
		}
		best := HexPoint{X: tree.X, Z: tree.Z}
		bestDistance := math.Inf(1)
		for _, side := range sides {
			dx := tree.X + side.X*HarvestStandGap - center.X
			dz := tree.Z + side.Z*HarvestStandGap - center.Z
			distance := math.Hypot(dx, dz)
			scale := 1.0
			if distance > HarvestStandEdge {
				scale = HarvestStandEdge / distance
			}
			x := center.X + dx*scale
			z := center.Z + dz*scale
			spotDistance := math.Hypot(x-center.X, z-center.Z)
			if spotDistance < bestDistance {
				best = HexPoint{X: x, Z: z}
				bestDistance = spotDistance
			}
		}
		return best, math.Atan2(tree.X-best.X, tree.Z-best.Z)
	}

	dx := from.X - center.X
	dz := from.Z - center.Z
	length := math.Hypot(dx, dz)
	ux := 0.0
	uz := 1.0
	if length > 0 {
		ux = dx / length
		uz = dz / length
	}
	x := center.X + ux*HarvestStandRadius
	z := center.Z + uz*HarvestStandRadius
	return HexPoint{X: x, Z: z}, math.Atan2(center.X-x, center.Z-z)
}

// FishingSpot 是渔场上的钓鱼位：格心往背离岸边（away）的方向偏一点，站到帐篷外靠水的一侧，
// 人面朝开阔水面。away 跟格心重合时朝负 z。
func FishingSpot(coord TileCoord, away HexPoint) (pos HexPoint, yaw float64) {
	center := TileCenter(coord.Col, coord.Row)
	dx := center.X - away.X
	dz := center.Z - away.Z
	length := math.Hypot(dx, dz)
	ux := 0.0
	uz := -1.0
	if length > 0 {
		ux = dx / length
		uz = dz / length
	}
	return HexPoint{
			X: center.X + ux*FishingEdge,
			Z: center.Z + uz*FishingEdge,
		},
		math.Atan2(ux, uz)
}

// VillagerGuest 是门外客人一个：名字与外貌种子（id / 住址在收下那刻才定）。
type VillagerGuest struct {
	Name string
	Seed uint32
}

// GuestOf 门外客人：按「地图种子 + 预分 id」给名字与外貌种子（住址还没定，种子挂旗标格）。
// id 不消耗——被请回的人下一波同 id 同人（TS guestOf）。
func GuestOf(at TileCoord, mapSeed uint32, startID, count int) []VillagerGuest {
	villagers := VillagersAt(at, mapSeed, startID, count)
	guests := make([]VillagerGuest, 0, len(villagers))
	for _, v := range villagers {
		guests = append(guests, VillagerGuest{Name: v.Name, Seed: v.Seed})
	}
	return guests
}
