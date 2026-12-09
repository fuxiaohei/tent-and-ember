// 村民场景层（P4.5-3a）：分工上工 / 干活 / 作息的状态机。
// 1:1 移植 TS render/sceneVillagers.ts 的对应段——13 种模式里 3a 用 9 种：
// hidden / idle / walk / backHome / toWork / atWork / enter / gone / staff；
// 采集跟进（toGather/gather）与推车（cart）归 P4.5-3b。
//
// 走位全在这一层算，不写世界——人口 / 住址 / 工作地来自驱动层快照；
// 分工与到岗时刻由世界按路网算好，这里用同一条路线走（sim.RouteBetween），
// 所以倍率下两边不会对不上。载入存档时已在岗的人直接站到工位（firstSync）。
//
// 时钟两根：走 / 等 / 计时用场景秒（scaledSeconds，跟倍率暂停不走），
// 摆姿相位也用场景秒（TS 同款：一根时间轴）。
package render

import (
	"fmt"
	"math"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
)

// 走路与作息常量（TS sceneVillagers.ts 头部，单位 = 场景秒 / 世界单位）。
const (
	walkSpeed    = 1.2
	enterSeconds = 0.45
	idleMin      = 2.0
	idleMax      = 10.0
	exitDelayMax = 2.0
	paceMin      = 0.85
	paceMax      = 1.15
	laneWidth    = 0.12 // 闲逛时往一侧让开的幅度
	workLane     = 0.16 // 上工路线上的横向车道（两工位一左一右）
	doorGap      = 0.15 // 门口并排的间距
	backExitCos  = -0.5 // 背面开口：目标方向与门朝向余弦小于它才从背面出来
	walkSalt     = 7717
	laneSalt     = 8819
	phaseSalt    = 9901
	paceSalt     = 4451
)

// edgeSeconds 上工路线每走一格的场景秒：跟世界的到岗时间同源（赶路比闲逛快）。
var edgeSeconds = float64(sim.VillagerTileGameSeconds) / float64(sim.GameSecondsPerRealSecond) / float64(sim.VillagerWorkWalkMultiplier)

// walkerMode 村民的当下状态（3a 子集；3b 补 toGather/gather/cart）。
type walkerMode int

const (
	walkerHidden   walkerMode = iota // 在屋里 / 等出门
	walkerIdle                       // 站在空位上歇
	walkerWalk                       // 闲逛（家门口空位间溜达）
	walkerBackHome                   // 收工沿路回家
	walkerToWork                     // 上工路上
	walkerAtWork                     // 在工位上（敲不敲看工地状态）
	walkerEnter                      // 走一步进建筑
	walkerGone                       // 建完进屋 / 收工不再出来
	walkerStaff                      // 仓库边上待机
	walkerToGather                   // 采集路上（3b）
	walkerGather                     // 站定采集：砍 / 采 / 钓（3b）
	walkerCart                       // 推车往返：位置全按世界进度摆（3b）
)

// villagerWalker 一个村民的运行态（TS Walker 的 Go 面）。
type villagerWalker struct {
	villager sim.Villager
	figure   *villagerFigure
	slot     int // 站位圈槽位（= ID % SpotSlots）
	lane     float64
	phase    float64 // 摆姿相位（逐人错开）
	pace     float64
	rng      func() float64 // 逐人随机（mixSeed(seed, walkSalt) 驱动）

	mode         walkerMode
	at           *sim.TileCoord // 站着的格子（在屋里为 nil）
	toSpot       *sim.TileCoord // 走到空位后站在哪儿（回门口为 nil）
	fromX, fromZ float64
	toX, toZ     float64
	timer        float64 // 待机剩余 / 走路已走（场景秒）
	duration     float64
	exitDelay    float64 // 出门倒计时：>0 在屋里等
	yaw, x, z    float64

	workplace  *sim.TileCoord // 工作地（nil = 闲人）
	workSlot   int            // 工地上的第几个工位
	route      []sim.TileCoord
	routeIndex int
	tool       string // 手里的家伙（动作名；"" = 空手）
	visible    bool

	harvest    *sim.TileCoord // 这一趟去采哪一格（nil = 正在走回去收工）（3b）
	returning  bool           // 收工路上：不重算路线（3b）
	fishing    bool           // 站在栈桥上钓（3b）
	gatherPose string         // 采集动作名（chop/quarry/harvest/fish；"" = 不是采集）（3b）

	// showcase 装饰人（固定动作不进状态机；P5 删）
	jobAction string
	cart      bool
}

// newVillagerWalker 造一个村民的运行态（TS spawn）：一切个性走 hashUnit，
// rng 流留给出门延迟 / 歇脚时长 / 目标抽选（顺序 = TS）。
func newVillagerWalker(villager sim.Villager, figure *villagerFigure) *villagerWalker {
	_, yaw := sim.SlotOffset(villager.ID, villager.Seed)
	return &villagerWalker{
		villager: villager,
		figure:   figure,
		slot:     villager.ID % sim.VillagerSpotSlots,
		lane:     (sim.HashUnit(villager.Seed, laneSalt) - 0.5) * 2 * laneWidth,
		phase:    sim.HashUnit(villager.Seed, phaseSalt) * 2 * math.Pi,
		pace:     paceMin + sim.HashUnit(villager.Seed, paceSalt)*(paceMax-paceMin),
		rng:      sim.Mulberry32(sim.MixSeed(villager.Seed, walkSalt)),
		mode:     walkerHidden,
		yaw:      yaw,
		// 出生在原点（TS 同款）：门口 / 工位摆位由 stepOut / doorPoint / arriveAtWork 负责
	}
}

// —— 场景数据小钩子（站点 / 空位圈）——

// siteOf 工地状态（按格查）；没有就 nil。
func (s *Scene) siteOf(coord *sim.TileCoord) *world.SiteView {
	if coord == nil {
		return nil
	}
	for i := range s.workSites {
		if s.workSites[i].Coord == *coord {
			return &s.workSites[i]
		}
	}
	return nil
}

// homeSpotsOf 住址的空位圈；没有就空表。
func (s *Scene) homeSpotsOf(home sim.TileCoord) []sim.TileCoord {
	for _, ring := range s.spots {
		if ring.Home == home {
			return ring.Spots
		}
	}
	if s.showcase != nil {
		for _, ring := range s.showcase.spotRings {
			if ring.Home == home {
				return ring.Spots
			}
		}
	}
	return nil
}

// —— 点位小几何（TS spotPoint / centerOf / doorPoint）——

// spotPoint 一格里的站位 → 世界坐标。
func spotPoint(coord sim.TileCoord, slot int, seed uint32) (float64, float64) {
	center := sim.TileCenter(coord.Col, coord.Row)
	off, _ := sim.SlotOffset(slot, seed)
	return center.X + off.X, center.Z + off.Z
}

// doorPoint 出门 / 回家的落点：目标在背面开口里就从背面出来，其余走正门。
// 站位序号沿这一侧的边并排，再叠一点自己的车道。
func (s *Scene) doorPoint(w *villagerWalker, towardX, towardZ float64) (float64, float64) {
	center := sim.TileCenter(w.villager.Home.Col, w.villager.Home.Row)
	building := "base-camp"
	var annex *sim.TileCoord
	if site := s.siteOf(&w.villager.Home); site != nil {
		building = site.Building
		annex = site.Annex
	}
	door := sim.HomeDoor(w.villager.Home, building, annex)
	dxDoor, dzDoor := door.X-center.X, door.Z-center.Z
	doorLength := math.Hypot(dxDoor, dzDoor)
	if doorLength == 0 {
		doorLength = 1
	}
	dx, dz := towardX-center.X, towardZ-center.Z
	length := math.Hypot(dx, dz)
	back := length > 0 && (dxDoor*dx+dzDoor*dz)/(doorLength*length) < backExitCos
	ux, uz := dxDoor/doorLength, dzDoor/doorLength
	if back {
		ux, uz = -ux, -uz
	}
	side := (float64(w.slot)-float64(sim.VillagerSpotSlots-1)/2)*doorGap + w.lane*0.5
	return center.X + ux*sim.VillagerDoorRadius - uz*side,
		center.Z + uz*sim.VillagerDoorRadius + ux*side
}

// standTileOf 这一座的人站在哪一格：渔场立在水上，用岸边那一格。
func (s *Scene) standTileOf(coord sim.TileCoord) sim.TileCoord {
	if site := s.siteOf(&coord); site != nil {
		return sim.AccessTileOf(coord, site.Building, s.tiles)
	}
	return coord
}

// advanceLane 走这一段（两侧让行）：位置写回 walker，交回走完没有与朝向。
func (w *villagerWalker) advanceLane(seconds float64, sideOf func(t float64, last bool) float64) (bool, float64) {
	w.timer += seconds
	t := math.Min(1, w.timer/w.duration)
	dx, dz := w.toX-w.fromX, w.toZ-w.fromZ
	length := math.Hypot(dx, dz)
	if length == 0 {
		length = 1
	}
	side := sideOf(t, w.routeIndex == len(w.route)-1)
	w.x = w.fromX + dx*t + (-dz/length)*side
	w.z = w.fromZ + dz*t + (dx/length)*side
	return t >= 1, math.Atan2(dx, dz)
}

// —— 状态迁移（TS beginX 系列）——

// beginWalk 从当前位置走到一点；toSpot 为 nil = 回门口。
func (w *villagerWalker) beginWalk(toX, toZ float64, toSpot *sim.TileCoord) {
	w.mode = walkerWalk
	w.at = nil
	w.toSpot = toSpot
	w.fromX, w.fromZ = w.x, w.z
	w.toX, w.toZ = toX, toZ
	w.timer = 0
	w.duration = math.Max(0.4, math.Hypot(toX-w.x, toZ-w.z)/(walkSpeed*w.pace))
}

// idleFor 歇脚时长（IDLE_MIN..IDLE_MAX 逐人不一）。
func (w *villagerWalker) idleFor() float64 {
	return idleMin + w.rng()*(idleMax-idleMin)
}

// beginWander 站在空位上歇够了：去相邻的另一个空位；没有相邻的就再歇。
func (s *Scene) beginWander(w *villagerWalker) {
	if w.at == nil {
		return
	}
	options := sim.WalkTargets(s.homeSpotsOf(w.villager.Home), *w.at)
	if len(options) == 0 {
		w.timer = w.idleFor()
		return
	}
	target := options[int(w.rng()*float64(len(options)))]
	x, z := spotPoint(target, w.slot, w.villager.Seed)
	w.beginWalk(x, z, &target)
}

// beginOut 该出门了：先在屋里错峰等一小会儿，到点由 step 从门口放出来。
func (w *villagerWalker) beginOut() {
	w.mode = walkerHidden
	w.at = nil
	w.toSpot = nil
	w.visible = false
	w.exitDelay = w.rng() * exitDelayMax
}

// stepOut 错峰到点：在朝空位那一侧的门口露面，走过去。
func (s *Scene) stepOut(w *villagerWalker) {
	w.exitDelay = 0
	spots := s.homeSpotsOf(w.villager.Home)
	if len(spots) == 0 {
		return
	}
	spot := spots[w.slot%len(spots)]
	tx, tz := spotPoint(spot, w.slot, w.villager.Seed)
	sx, sz := s.doorPoint(w, tx, tz)
	w.x, w.z = sx, sz
	w.beginWalk(tx, tz, &spot)
}

// beginHome 回家：走回同一侧的门口，到了就藏起来。
func (s *Scene) beginHome(w *villagerWalker) {
	x, z := s.doorPoint(w, w.x, w.z)
	w.beginWalk(x, z, nil)
}

// homeRoute 收工回家走的路：沿路网从 start 回住址；路网断了就直连。
func (s *Scene) homeRoute(start, home sim.TileCoord) []sim.TileCoord {
	if start == home {
		return []sim.TileCoord{home}
	}
	route := sim.RouteBetween(start, home, s.roads, s.tiles, false)
	if len(route) > 0 {
		return route
	}
	return []sim.TileCoord{start, home}
}

// beginGoHomeLeg 收工走回住址的下一格；走完了就进屋、白天再出来。
func (s *Scene) beginGoHomeLeg(w *villagerWalker) bool {
	if w.routeIndex >= len(w.route) {
		w.route = nil
		w.beginOut()
		return false
	}
	next := w.route[w.routeIndex]
	w.mode = walkerBackHome
	w.timer = 0
	w.duration = edgeSeconds
	w.fromX, w.fromZ = w.x, w.z
	center := sim.TileCenter(next.Col, next.Row)
	w.toX, w.toZ = center.X, center.Z
	w.visible = true
	return true
}

// beginGoHome 被调回闲人：沿路从当前格走回自己的住址。
func (s *Scene) beginGoHome(w *villagerWalker, start sim.TileCoord) {
	w.route = s.homeRoute(start, w.villager.Home)
	w.routeIndex = 1
	w.at = nil
	w.toSpot = nil
	if len(w.route) < 2 {
		w.beginOut()
		return
	}
	s.beginGoHomeLeg(w)
}

// settle 站到空位上歇：到点歇一会，再接着溜达。
func (w *villagerWalker) settle(spot sim.TileCoord) {
	w.mode = walkerIdle
	w.at = &spot
	w.toSpot = nil
	w.timer = w.idleFor()
	_, w.yaw = sim.SlotOffset(w.slot, w.villager.Seed)
}

// swapTool 换手里的家伙（action 为空 = 空手）；几何走村民批重建。
func (s *Scene) swapTool(w *villagerWalker, action string) {
	if w.tool == action {
		return
	}
	w.tool = action
	s.villagersDirty = true // 工具几何烘在村民批里，换家伙就重挂
}

// workRoute 上班路线：脚下这一格 → 绕自家外圈 → 沿路到工地。
// 住址那一格自己不走（相邻两格的直线不穿帐篷）。
func (s *Scene) workRoute(start, home, target sim.TileCoord) []sim.TileCoord {
	if start == target {
		return []sim.TileCoord{start}
	}
	base := sim.RouteBetween(home, target, s.roads, s.tiles, false)
	if len(base) == 0 {
		return []sim.TileCoord{start, target}
	}
	if start == home {
		return append([]sim.TileCoord{start}, base[1:]...)
	}
	if len(base) < 2 {
		return append([]sim.TileCoord{start}, base...)
	}
	ring := sim.HomeRingWalk(home, start, base[1], s.tiles)
	if len(ring) > 0 {
		return append(ring, base[2:]...)
	}
	return append([]sim.TileCoord{start}, base...)
}

// arriveAtWork 到站：站到自己那一侧工位，敲不敲由工地状态决定。
func (s *Scene) arriveAtWork(w *villagerWalker) {
	site := s.siteOf(w.workplace)
	if site == nil {
		w.mode = walkerHidden
		w.visible = false
		return
	}
	pos, yaw := sim.WorkerSpot(w.workSlot, s.standTileOf(site.Coord), site.Building)
	w.mode = walkerAtWork
	w.route = nil
	w.at = nil
	w.x, w.z, w.yaw = pos.X, pos.Z, yaw
	w.visible = true
}

// beginRouteLeg 走上路线上的下一格；最后一段直接奔自己的工位。
func (s *Scene) beginRouteLeg(w *villagerWalker) bool {
	if w.routeIndex >= len(w.route) {
		s.arriveAtWork(w)
		return false
	}
	next := w.route[w.routeIndex]
	last := w.routeIndex == len(w.route)-1
	w.mode = walkerToWork
	w.at = nil
	w.toSpot = nil
	w.timer = 0
	w.duration = edgeSeconds
	w.fromX, w.fromZ = w.x, w.z
	if last {
		if site := s.siteOf(w.workplace); site != nil {
			pos, _ := sim.WorkerSpot(w.workSlot, s.standTileOf(site.Coord), site.Building)
			w.toX, w.toZ = pos.X, pos.Z
		} else {
			center := sim.TileCenter(next.Col, next.Row)
			w.toX, w.toZ = center.X, center.Z
		}
	} else {
		center := sim.TileCenter(next.Col, next.Row)
		w.toX, w.toZ = center.X, center.Z
	}
	w.visible = true
	return true
}

// beginRoute 开始上班：算路线起步（从家里出发就先站到朝下一格那侧的门口）。
func (s *Scene) beginRoute(w *villagerWalker, home, target sim.TileCoord) {
	start := sim.TileAt(w.x, w.z)
	w.route = s.workRoute(start, home, s.standTileOf(target))
	w.routeIndex = 1
	if start == home && len(w.route) > 1 {
		at := w.route[1]
		center := sim.TileCenter(at.Col, at.Row)
		x, z := s.doorPoint(w, center.X, center.Z)
		w.x, w.z = x, z
	}
	s.beginRouteLeg(w)
}

// beginEnter 建完 / 收工：走一步进建筑，到了就藏起来（家伙撂在门口）。
func (s *Scene) beginEnter(w *villagerWalker) {
	site := s.siteOf(w.workplace)
	if site == nil {
		w.mode = walkerGone
		w.visible = false
		return
	}
	w.mode = walkerEnter
	w.fromX, w.fromZ = w.x, w.z
	center := sim.TileCenter(site.Coord.Col, site.Coord.Row)
	w.toX, w.toZ = center.X, center.Z
	w.timer = 0
	w.duration = enterSeconds
	w.visible = true
	w.fishing = false
	s.swapTool(w, "")
}

// standAtStaffPoint 仓储工人：站在建筑边上的工位待机，空着手。
func (s *Scene) standAtStaffPoint(w *villagerWalker, coord sim.TileCoord, building string) {
	if w.mode == walkerStaff {
		return
	}
	pos, yaw := sim.WorkerSpot(w.workSlot, s.standTileOf(coord), building)
	w.mode = walkerStaff
	w.route = nil
	w.at = nil
	w.toSpot = nil
	w.x, w.z, w.yaw = pos.X, pos.Z, yaw
	w.visible = true
	s.swapTool(w, "")
}

// workSlotOf 这个人在这一座工地上排第几：按上岗的 id 顺序分工位。
func workSlotOf(crew []sim.Villager, villager sim.Villager) int {
	index := -1
	for i, member := range crew {
		if member.ID == villager.ID {
			index = i
			break
		}
	}
	if index < 0 {
		return 0
	}
	return index % sim.VillagerWorkSlots
}

// syncWorker 工人的同步（3a 版，分支顺序照 TS）：挂上家伙，按工地状态走 / 等 / 敲 / 进屋。
// 采集跟进（toGather/gather）与推车（cart）归 P4.5-3b，这里先按「建完就进屋」处理。
// —— 采集跟进 / 推车往返（3b，TS beginHarvest / beginCart 系）——

const siteExitRadius = 0.6 // 出门点离场子格心的距离（TS SITE_EXIT_RADIUS）

// leaveSitePoint 出门点：场子格朝目标那一侧的边缘，人朝外（不穿帐篷）。
func leaveSitePoint(coord sim.TileCoord, towardX, towardZ float64) (x, z, yaw float64) {
	center := sim.TileCenter(coord.Col, coord.Row)
	dx, dz := towardX-center.X, towardZ-center.Z
	length := math.Hypot(dx, dz)
	if length == 0 {
		length = 1
	}
	x = center.X + dx/length*siteExitRadius
	z = center.Z + dz/length*siteExitRadius
	return x, z, math.Atan2(dx, dz)
}

// targetsOf 这一格里的树 / 石头：砍树对着树、采石对着石头（种植园没有）。
func (s *Scene) targetsOf(coord sim.TileCoord, building string) []sim.TreeSpot {
	if building == "plantation" || s.props == nil {
		return nil
	}
	out := make([]sim.TreeSpot, 0, 4)
	if building == "quarry" {
		for _, item := range s.props.Rocks {
			if item.TileCoord == coord {
				out = append(out, sim.TreeSpot{X: item.X, Z: item.Z})
			}
		}
		return out
	}
	for _, item := range s.props.Trees {
		if item.TileCoord == coord {
			out = append(out, sim.TreeSpot{X: item.X, Z: item.Z})
		}
	}
	return out
}

// gatherPoseOf 采集动作与手里的家伙：伐木场是斧子、采石场是镐、种植园是莓篓。
func gatherPoseOf(building string) string {
	if building == "plantation" {
		return "harvest"
	}
	if building == "quarry" {
		return "quarry"
	}
	return "chop"
}

// approachTile 采集目标格本身站不进去：路线先走到它旁边能站的一格。
func (s *Scene) approachTile(target sim.TileCoord, from sim.TileCoord) *sim.TileCoord {
	var picked *sim.TileCoord
	best := math.Inf(1)
	for _, next := range sim.Neighbors(target.Col, target.Row) {
		tile, ok := s.tiles.Get(next)
		if !ok || !sim.IsWalkable(tile) {
			continue
		}
		distance := float64(sim.HexDistance(from, next))
		if distance < best {
			coord := next
			picked = &coord
			best = distance
		}
	}
	return picked
}

// harvestRoute 采集路线：先走土路，再退最短空地，实在没路就直连。
func (s *Scene) harvestRoute(start, target sim.TileCoord) []sim.TileCoord {
	if start == target {
		return []sim.TileCoord{start}
	}
	goal := target
	if tile, ok := s.tiles.Get(target); !ok || !sim.IsWalkable(tile) {
		if next := s.approachTile(target, start); next != nil {
			goal = *next
		}
	}
	path := sim.RouteBetween(start, goal, s.roads, s.tiles, true)
	if len(path) > 0 && path[len(path)-1] == target {
		return path
	}
	return append(append([]sim.TileCoord(nil), path...), target)
}

// arriveAtHarvestPoint 走到采集位（或走回场子）就收尾：目标还在就开工，不在了就进屋。
func (s *Scene) arriveAtHarvestPoint(w *villagerWalker) {
	w.route = nil
	if w.harvest == nil {
		w.mode = walkerGone
		w.visible = false
		w.returning = false
		s.swapTool(w, "")
		return
	}
	site := s.siteOf(w.workplace)
	building := "lumber-camp"
	if site != nil {
		building = site.Building
	}
	pose := gatherPoseOf(building)
	pos, yaw := sim.HarvestSpot(*w.harvest, sim.HexPoint{X: w.x, Z: w.z}, s.targetsOf(*w.harvest, building), s.viewYaw)
	w.mode = walkerGather
	w.at = nil
	w.x, w.z, w.yaw = pos.X, pos.Z, yaw
	w.gatherPose = pose
	s.swapTool(w, pose)
	w.visible = true
}

// beginHarvestLeg 走上采集路线的下一格；最后一段收到采集位（回场则收到场子格心）。
func (s *Scene) beginHarvestLeg(w *villagerWalker) bool {
	if w.routeIndex >= len(w.route) {
		s.arriveAtHarvestPoint(w)
		return false
	}
	last := w.routeIndex == len(w.route)-1
	w.mode = walkerToGather
	w.at = nil
	w.toSpot = nil
	w.timer = 0
	w.duration = edgeSeconds
	w.fromX, w.fromZ = w.x, w.z
	if last && w.harvest != nil {
		site := s.siteOf(w.workplace)
		building := "lumber-camp"
		if site != nil {
			building = site.Building
		}
		pos, _ := sim.HarvestSpot(*w.harvest, sim.HexPoint{X: w.x, Z: w.z}, s.targetsOf(*w.harvest, building), s.viewYaw)
		w.toX, w.toZ = pos.X, pos.Z
	} else {
		center := sim.TileCenter(w.route[w.routeIndex].Col, w.route[w.routeIndex].Row)
		w.toX, w.toZ = center.X, center.Z
	}
	w.visible = true
	return true
}

// beginHarvest 出门去采这一格：从屋里出来的先站到朝目标那一侧的场子边缘。
// 换格 / 追砍也从这里：从脚下重新算路，不回家。
func (s *Scene) beginHarvest(w *villagerWalker, camp, target sim.TileCoord) {
	if w.mode == walkerHidden || w.mode == walkerGone || w.mode == walkerEnter {
		x, z, yaw := leaveSitePoint(camp, sim.TileCenter(target.Col, target.Row).X, sim.TileCenter(target.Col, target.Row).Z)
		w.x, w.z, w.yaw = x, z, yaw
	}
	w.harvest = &target
	w.returning = false
	w.fishing = false
	building := "lumber-camp"
	if site := s.siteOf(&camp); site != nil {
		building = site.Building
	}
	pose := gatherPoseOf(building)
	s.swapTool(w, pose)
	w.route = s.harvestRoute(sim.TileAt(w.x, w.z), target)
	w.routeIndex = 1
	s.beginHarvestLeg(w)
}

// beginHarvestReturn 收工：从采集格沿路走回场子，进了场子那一格就藏起来。
func (s *Scene) beginHarvestReturn(w *villagerWalker, camp sim.TileCoord) {
	w.harvest = nil
	w.returning = true
	w.route = s.harvestRoute(sim.TileAt(w.x, w.z), camp)
	w.routeIndex = 1
	s.beginHarvestLeg(w)
}

// standFishing 渔场钓鱼位：站在栈桥面上朝开阔水面，两人左右各一档。
func (s *Scene) standFishing(w *villagerWalker, coord sim.TileCoord) {
	if w.mode == walkerGather && w.fishing {
		return
	}
	shore := sim.TileCenter(s.standTileOf(coord).Col, s.standTileOf(coord).Row)
	pos, yaw := sim.FishingSpot(coord, shore)
	w.mode = walkerGather
	w.fishing = true
	w.harvest = nil
	w.returning = false
	w.route = nil
	w.routeIndex = 1
	w.at = nil
	w.toSpot = nil
	w.x, w.z, w.yaw = pos.X, pos.Z, yaw
	w.gatherPose = "fish"
	w.visible = true
	s.swapTool(w, "fish")
}

// stopFishing 渔场收工：栈桥外面没地方走，就在栈桥上「回屋」。
func (s *Scene) stopFishing(w *villagerWalker) {
	s.detachCart(w)
	if w.mode == walkerGone {
		return
	}
	s.swapTool(w, "")
	w.mode = walkerGone
	w.fishing = false
	w.harvest = nil
	w.route = nil
	w.visible = false
}

// beginCart 发车：撂下家伙挂上车，位置由 stepWalkers 按世界给的进度摆。
func (s *Scene) beginCart(w *villagerWalker) {
	s.swapTool(w, "")
	w.cart = true
	w.mode = walkerCart
	w.at = nil
	w.route = nil
	w.visible = true
}

// detachCart 车回到场里：把车摘掉。
func (s *Scene) detachCart(w *villagerWalker) {
	if !w.cart {
		return
	}
	w.cart = false
}

// cartPathOf 推车路线：场子边缘 → 沿路 → 营地边缘，折线按格心连；路网 / 坐标变了才重算。
func (s *Scene) cartPathOf(camp, base sim.TileCoord) []sim.HexPoint {
	key := fmt.Sprintf("%d,%d|%d,%d", camp.Col, camp.Row, base.Col, base.Row)
	if cached, ok := s.cartPaths[key]; ok {
		return cached
	}
	if s.cartPaths == nil {
		s.cartPaths = map[string][]sim.HexPoint{}
	}
	line := sim.RouteBetween(camp, base, s.roads, s.tiles, true)
	baseCenter := sim.TileCenter(base.Col, base.Row)
	campCenter := sim.TileCenter(camp.Col, camp.Row)
	sx, sz, _ := leaveSitePoint(camp, baseCenter.X, baseCenter.Z)
	ex, ez, _ := leaveSitePoint(base, campCenter.X, campCenter.Z)
	points := []sim.HexPoint{{X: sx, Z: sz}}
	for _, coord := range line[1:max(1, len(line)-1)] {
		center := sim.TileCenter(coord.Col, coord.Row)
		points = append(points, sim.HexPoint{X: center.X, Z: center.Z})
	}
	points = append(points, sim.HexPoint{X: ex, Z: ez})
	s.cartPaths[key] = points
	return points
}

// pathPointAt 折线上 t 处的位置与朝向（0 = 场子，1 = 营地）。
func pathPointAt(points []sim.HexPoint, t float64) (x, z, yaw float64) {
	if len(points) < 2 {
		if len(points) == 1 {
			return points[0].X, points[0].Z, 0
		}
		return 0, 0, 0
	}
	lengths := make([]float64, 0, len(points)-1)
	total := 0.0
	for i := 1; i < len(points); i++ {
		length := math.Hypot(points[i].X-points[i-1].X, points[i].Z-points[i-1].Z)
		lengths = append(lengths, length)
		total += length
	}
	t = math.Max(0, math.Min(1, t))
	remaining := t * total
	for i, length := range lengths {
		if remaining <= length || i == len(lengths)-1 {
			a, b := points[i], points[i+1]
			ratio := 0.0
			if length > 0 {
				ratio = math.Min(1, remaining/length)
			}
			return a.X + (b.X-a.X)*ratio, a.Z + (b.Z-a.Z)*ratio, math.Atan2(b.X-a.X, b.Z-a.Z)
		}
		remaining -= length
	}
	last := points[len(points)-1]
	return last.X, last.Z, 0
}

func (s *Scene) syncWorker(villager sim.Villager, crew []sim.Villager, firstSync bool) {
	coord := villager.Workplace
	if coord == nil {
		return
	}
	w := s.walkerByID(villager.ID)
	arrived := false
	if w != nil && w.workplace == nil {
		// 刚从闲人转成工人：只补一把锤子；还没出门就先摆到自家门口
		s.swapTool(w, "build")
		if w.mode == walkerHidden {
			center := sim.TileCenter(coord.Col, coord.Row)
			x, z := s.doorPoint(w, center.X, center.Z)
			w.x, w.z = x, z
		}
	} else if w == nil {
		figure := s.figureOf(villager.Seed)
		if figure == nil {
			return // 拼装失败的人不挂（assemble 已记日志）
		}
		w = newVillagerWalker(villager, figure)
		s.applyShowcaseJob(w)
		s.swapTool(w, "build")
		if firstSync {
			arrived = true // 载入后第一帧：人早已到岗，直接站工位
		} else {
			center := sim.TileCenter(coord.Col, coord.Row)
			x, z := s.doorPoint(w, center.X, center.Z)
			w.x, w.z = x, z
		}
		s.walkers = append(s.walkers, w)
	}
	w.workplace = coord
	w.workSlot = workSlotOf(crew, villager)
	if arrived {
		s.arriveAtWork(w)
	}
	site := s.siteOf(coord)
	// 渔场立在水上：人只站在栈桥上钓，不走采集路线；冬天冻住 / 没鱼就收竿回屋
	if site != nil && site.Stage == "finished" && site.Building == "fishery" {
		harvester, hasHarvester := sim.HarvestVillager(crew, *coord)
		picked := hasHarvester && harvester.ID == villager.ID
		carrier := hasHarvester && !picked && len(crew) >= 2
		if site.Cart != nil && carrier {
			if w.mode != walkerCart {
				s.beginCart(w)
			}
			return
		}
		if !picked || !site.WorkNow || site.Paused || (site.Harvest != nil && (site.Harvest.Full || site.Harvest.Target == nil)) {
			s.stopFishing(w)
			return
		}
		s.standFishing(w, *coord)
		return
	}
	// 仓库没有采集：工作时段站在边上待机，收工进屋（TS warehouse 分支）
	if site != nil && site.Stage == "finished" && site.Building == "warehouse" {
		if !site.WorkNow {
			if w.mode != walkerEnter && w.mode != walkerGone {
				s.beginEnter(w)
			}
			return
		}
		s.standAtStaffPoint(w, *coord, "warehouse")
		return
	}
	// 种植园：采摘工跟着田走，另一个推车；没活时站在田边待机
	if site != nil && site.Stage == "finished" && site.Building == "plantation" {
		harvester, hasHarvester := sim.HarvestVillager(crew, *coord)
		picked := hasHarvester && harvester.ID == villager.ID
		carrier := hasHarvester && !picked && len(crew) >= 2
		if site.Cart != nil && carrier {
			if w.mode != walkerCart {
				s.beginCart(w)
			}
			return
		}
		var target *sim.TileCoord
		harvesting := false
		if site.Farm != nil {
			target, harvesting = site.Farm.Target, site.Farm.Harvesting
		}
		working := !site.Paused && site.WorkNow && target != nil && harvesting
		if picked && working && target != nil {
			already := w.mode == walkerToGather || w.mode == walkerGather
			if !already || w.harvest == nil || *w.harvest != *target {
				s.beginHarvest(w, *coord, *target)
			}
			return
		}
		if w.mode == walkerToGather || w.mode == walkerGather {
			if !w.returning {
				s.beginHarvestReturn(w, *coord)
			}
			return
		}
		if !site.WorkNow {
			if w.mode != walkerEnter && w.mode != walkerGone {
				s.beginEnter(w)
			}
			return
		}
		if w.mode == walkerCart {
			s.detachCart(w)
		}
		if picked || carrier {
			s.standAtStaffPoint(w, *coord, "plantation")
		}
		return
	}
	// 建成的采集场（伐木场 / 采石场）：采摘工追着目标格砍，另一个推车
	if site != nil && site.Stage == "finished" {
		var target *sim.TileCoord
		full := false
		if site.Harvest != nil {
			target, full = site.Harvest.Target, site.Harvest.Full
		}
		working := !site.Paused && site.WorkNow && target != nil && !full
		harvester, hasHarvester := sim.HarvestVillager(crew, *coord)
		picked := hasHarvester && harvester.ID == villager.ID
		// 两个工人里不砍树的那一个推车；只有一个人手时没人送
		carrier := hasHarvester && !picked && len(crew) >= 2
		if site.Cart != nil && carrier {
			if w.mode != walkerCart {
				s.beginCart(w)
			}
			return
		}
		if w.mode == walkerCart {
			// 车回到场里了：撂下车，走一步进屋
			s.detachCart(w)
			s.beginEnter(w)
			return
		}
		if picked && working && target != nil {
			// 这一格砍完 / 换到下一格：从脚下重新算路，不回家
			already := w.mode == walkerToGather || w.mode == walkerGather
			if !already || w.harvest == nil || *w.harvest != *target {
				s.beginHarvest(w, *coord, *target)
			}
			return
		}
		// 收工（入夜 / 满仓 / 没得砍）：在外面就先沿路走回场子（只改道一次）
		if w.mode == walkerToGather || w.mode == walkerGather {
			if !w.returning {
				s.beginHarvestReturn(w, *coord)
			}
			return
		}
		if w.mode != walkerEnter && w.mode != walkerGone {
			s.beginEnter(w)
		}
		return
	}
	// 在建：沿路去工地敲
	if w.mode == walkerHidden || w.mode == walkerIdle || w.mode == walkerWalk {
		s.beginRoute(w, villager.Home, *coord)
	}
}

// syncVillagers 名单 / 工作地同步（TS setVillagers 的逐人循环，3a 版）。
// 按 id 续命（身份，TS walkers 同款），人没了拆掉；工人走 syncWorker，闲人走出门 / 回家。
// reconfigure = 名单 / 空位 / 作息真变了（TS outChanged||spotsChanged 同款门控）：
// 作息迁移与空位重置只在这一刻跑，免得工具换手等无关同步反复重置出门延迟。
func (s *Scene) syncVillagers(firstSync, reconfigure bool) {
	if s.villagerAssets == nil {
		return
	}
	all := s.villagers
	if s.showcase != nil {
		all = append(append([]sim.Villager(nil), s.villagers...), s.showcase.villagers...)
	}
	// 拆掉不在名单上的（按 id）
	wanted := map[int]bool{}
	for _, villager := range all {
		wanted[villager.ID] = true
	}
	kept := s.walkers[:0:0]
	for _, w := range s.walkers {
		if wanted[w.villager.ID] {
			kept = append(kept, w)
		}
	}
	s.walkers = kept

	for _, villager := range all {
		if villager.Workplace != nil {
			crew := make([]sim.Villager, 0, len(all))
			for _, member := range all {
				if member.Workplace != nil && *member.Workplace == *villager.Workplace {
					crew = append(crew, member)
				}
			}
			s.syncWorker(villager, crew, firstSync)
			continue
		}
		w := s.walkerByID(villager.ID)
		demoted := w != nil && w.workplace != nil
		var goHomeFrom sim.TileCoord
		// 被调回闲人：摘工具，白天沿路走回自家，夜里直接回屋
		if demoted {
			previous := w.workplace
			s.swapTool(w, "")
			s.detachCart(w)
			w.workplace = nil
			w.harvest = nil
			w.returning = false
			w.fishing = false
			at := sim.TileAt(w.x, w.z)
			goHomeFrom = at
			if tile, ok := s.tiles.Get(at); previous != nil && (!ok || !sim.IsWalkable(tile)) {
				// 渔场站在水上：从岸边接入格起步
				goHomeFrom = s.standTileOf(*previous)
			}
			if goHomeFrom != at {
				center := sim.TileCenter(goHomeFrom.Col, goHomeFrom.Row)
				w.x, w.z = center.X, center.Z
			}
			w.route = nil
			w.at = nil
			w.visible = false
		}
		// 家门口没空位就不挂人（装饰人豁免：站桩做动作不看空位圈）
		jobbed := s.showcase != nil
		if jobbed {
			_, ok := s.showcase.villagerJobs[villager.Seed]
			jobbed = ok
		}
		around := s.homeSpotsOf(villager.Home)
		if len(around) == 0 && !jobbed {
			if demoted {
				w.visible = false
			}
			continue
		}
		if demoted {
			if s.villOut {
				s.beginGoHome(w, goHomeFrom)
			} else {
				w.beginOut()
			}
			continue
		}
		if w == nil {
			figure := s.figureOf(villager.Seed)
			if figure == nil {
				continue // 拼装失败的人不挂
			}
			created := newVillagerWalker(villager, figure)
			s.applyShowcaseJob(created)
			s.walkers = append(s.walkers, created)
			if s.villOut && created.jobAction == "" {
				created.beginOut()
			}
			continue
		}
		// 空位圈变了：站着的 / 要去的那一格没了就退回第一格（TS settle 重置，spotsChanged 门控）
		if reconfigure {
			if w.mode == walkerIdle && w.at != nil && !containsCoord(around, *w.at) {
				w.settle(around[0])
			}
			if w.mode == walkerWalk && w.toSpot != nil && !containsCoord(around, *w.toSpot) {
				w.settle(around[0])
			}
			// 作息开关：到点出门 / 回家（路上的人直接改道）
			if s.villOut {
				if w.mode == walkerHidden || (w.mode == walkerWalk && w.toSpot == nil) {
					w.beginOut()
				}
			} else if w.mode == walkerIdle || (w.mode == walkerWalk && w.toSpot != nil) {
				s.beginHome(w)
			}
		}
	}
}

// containsCoord 格子表里有没有这一格。
func containsCoord(list []sim.TileCoord, coord sim.TileCoord) bool {
	for _, one := range list {
		if one == coord {
			return true
		}
	}
	return false
}

// walkerByID 按村民 id 找运行态（TS walkers Map<number, Walker> 同款身份键）；没有就 nil。
func (s *Scene) walkerByID(id int) *villagerWalker {
	for _, w := range s.walkers {
		if w.villager.ID == id {
			return w
		}
	}
	return nil
}

// figureOf 按种子拼装几何（拼过就缓存在 walker 上；这里只给新建的用）。
func (s *Scene) figureOf(seed uint32) *villagerFigure {
	figure, err := s.villagerAssets.assemble(seed)
	if err != nil {
		return nil // 拼不出来的人不挂（assemble 已记日志）
	}
	return figure
}

// stepWalkers 推进全员一个场景秒（TS advance，3a 版）。
// 返回这一帧有没有人在外面活动（可见性供上层参考）。
func (s *Scene) stepWalkers(seconds float64) {
	if seconds <= 0 || len(s.walkers) == 0 {
		return
	}
	for _, w := range s.walkers {
		if w.jobAction != "" {
			w.visible = true // showcase 装饰人：站桩做固定动作，不进状态机
			continue
		}
		switch w.mode {
		case walkerGone:
			continue

		case walkerAtWork:
			// 到站之后由工地状态决定露面 / 开敲 / 进屋
			site := s.siteOf(w.workplace)
			if site != nil && site.Stage == "finished" {
				s.beginEnter(w)
			} else if site == nil || !site.Working {
				w.visible = false
				continue
			} else {
				w.visible = true
			}

		case walkerCart:
			// 推车的人：位置与朝向全按世界给的进度摆，场景不自己计时
			site := s.siteOf(w.workplace)
			if site == nil || site.Cart == nil {
				s.detachCart(w)
				w.mode = walkerHidden
				w.visible = false
				continue
			}
			cart := site.Cart
			stand := s.standTileOf(site.Coord)
			t := cart.Phase
			yawOffset := 0.0
			if cart.Returning {
				t = 1 - cart.Phase
				yawOffset = math.Pi
			}
			x, z, yaw := pathPointAt(s.cartPathOf(stand, cart.Dest), t)
			w.x, w.z, w.yaw = x, z, yaw+yawOffset
			w.visible = true
			continue

		case walkerStaff, walkerGather, walkerEnter:
			// staff / gather 站定待机或抡家伙；enter 是最后一步
			if w.mode == walkerStaff || w.mode == walkerGather {
				w.visible = true
				continue
			}
			w.timer += seconds
			t := math.Min(1, w.timer/w.duration)
			w.x = w.fromX + (w.toX-w.fromX)*t
			w.z = w.fromZ + (w.toZ-w.fromZ)*t
			if t >= 1 {
				w.mode = walkerGone
				w.visible = false
			}

		case walkerHidden:
			// 在屋里等着出门：错峰到点才放出来
			if w.exitDelay > 0 {
				w.exitDelay -= seconds
				if w.exitDelay <= 0 && s.villOut && len(s.homeSpotsOf(w.villager.Home)) > 0 {
					s.stepOut(w)
					w.visible = true
				}
			}
			continue

		case walkerWalk:
			// 中段往一侧让开：两头仍落在各自的站位 / 门口上
			done, yaw := w.advanceLane(seconds, func(t float64, last bool) float64 {
				return w.lane * math.Sin(math.Pi*t)
			})
			w.yaw = yaw
			if done {
				if w.toSpot == nil {
					w.mode = walkerHidden // 到家：进屋
					w.visible = false
					continue
				}
				w.settle(*w.toSpot)
			}
			w.visible = true

		case walkerBackHome:
			// 收工回家：车道同闲逛，走完一节接下一节
			done, yaw := w.advanceLane(seconds, func(t float64, last bool) float64 {
				return w.lane * math.Sin(math.Pi*t)
			})
			w.yaw = yaw
			if done {
				w.routeIndex++
				if !s.beginGoHomeLeg(w) {
					continue
				}
			}
			w.visible = true

		case walkerToWork, walkerToGather:
			// 各走各的车道；最后一段收到工位 / 采集位上
			done, yaw := w.advanceLane(seconds, func(t float64, last bool) float64 {
				side := workLane
				if w.workSlot == 0 {
					side = -workLane
				}
				if last {
					return side * (1 - t)
				}
				return side
			})
			w.yaw = yaw
			if done {
				w.routeIndex++
				advanced := false
				if w.mode == walkerToGather {
					advanced = s.beginHarvestLeg(w)
				} else {
					advanced = s.beginRouteLeg(w)
				}
				if !advanced {
					continue
				}
			}
			w.visible = true

		default: // walkerIdle：站着歇，歇够接着溜达
			if w.at == nil {
				continue
			}
			x, z := spotPoint(*w.at, w.slot, w.villager.Seed)
			w.x, w.z = x, z
			w.timer -= seconds
			w.visible = true
			if w.timer <= 0 {
				s.beginWander(w)
			}
		}
	}
}

// action 当下动作（摆姿用）：固定动作优先；采集 / 走路 / 到岗 / 待机各归各。
func (w *villagerWalker) action() string {
	if w.jobAction != "" {
		return w.jobAction
	}
	switch w.mode {
	case walkerToWork, walkerToGather, walkerBackHome, walkerEnter:
		return "walk"
	case walkerAtWork:
		return "build"
	case walkerGather:
		if w.gatherPose != "" {
			return w.gatherPose
		}
		return "idle"
	case walkerCart:
		return "cart"
	case walkerStaff:
		return "idle"
	}
	if w.mode == walkerWalk {
		return "walk"
	}
	return "idle"
}

// boneMatrices 当下姿态的 12 个骨矩阵（列主序 mat4x4；index 11 = 根，影 / 推车用）。
// clock 是场景秒摆姿时钟（TS 同款：跟倍率、暂停不走）。
func (w *villagerWalker) boneMatrices(clock float64) [12][16]float32 {
	speed := 1.0
	if w.mode == walkerToWork || w.mode == walkerToGather {
		speed = float64(sim.VillagerWorkWalkMultiplier) // 赶路时脚步也快，不然脚底打滑（TS toWork/toGather）
	} else if w.mode == walkerCart {
		speed = float64(sim.VillagerCartWalkMultiplier) // 推车的人跟车速走（TS CART_WALK）
	}
	pose := villagerPoseOf(w.action(), clock*speed+w.phase)
	at := [2]float64{w.x, w.z}
	xforms := w.figure.jointWorld(pose, at, w.yaw)
	var out [12][16]float32
	for i, xform := range xforms {
		out[i] = mat4Of(xform)
	}
	root := boneXform{rot: eulerXYZ(0, w.yaw, 0), t: [3]float64{w.x, 0, w.z}}
	out[11] = mat4Of(root)
	return out
}

// mat4Of 旋转向量 + 平移 → 列主序 mat4x4（WGSL 布局：列连续）。
func mat4Of(xform boneXform) [16]float32 {
	return [16]float32{
		float32(xform.rot[0][0]), float32(xform.rot[1][0]), float32(xform.rot[2][0]), 0,
		float32(xform.rot[0][1]), float32(xform.rot[1][1]), float32(xform.rot[2][1]), 0,
		float32(xform.rot[0][2]), float32(xform.rot[1][2]), float32(xform.rot[2][2]), 0,
		float32(xform.t[0]), float32(xform.t[1]), float32(xform.t[2]), 1,
	}
}

// modeName 模式的日志名（状态一览用）。
func (w *villagerWalker) modeName() string {
	switch w.mode {
	case walkerHidden:
		return "hidden"
	case walkerIdle:
		return "idle"
	case walkerWalk:
		return "walk"
	case walkerBackHome:
		return "backHome"
	case walkerToWork:
		return "toWork"
	case walkerAtWork:
		return "atWork"
	case walkerEnter:
		return "enter"
	case walkerGone:
		return "gone"
	case walkerStaff:
		return "staff"
	}
	return "?"
}
