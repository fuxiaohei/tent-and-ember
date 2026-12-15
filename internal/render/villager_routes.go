// 路线（TS villagerRoutes 1:1）：回家/上工/采集路线与路点。
package render

import (
	"math"

	"tiny-town-go/internal/sim"
)

// edgeSeconds 上工路线每走一格的场景秒：跟世界的到岗时间同源（赶路比闲逛快）。
var edgeSeconds = float64(sim.VillagerTileGameSeconds) / float64(sim.GameSecondsPerRealSecond) / float64(sim.VillagerWorkWalkMultiplier)

// edgeSecondsOf 这一格走多少场景秒：石板路科技在路面边上按 STONE_ROAD_SPEED 缩短。
func (s *Scene) edgeSecondsOf(from, to sim.TileCoord) float64 {
	if s.stoneRoads && sim.HasRoadLink(from, to, s.roads) {
		return edgeSeconds / sim.STONE_ROAD_SPEED
	}
	return edgeSeconds
}

// edgeSecondsForLeg 当前这一段路走多少场景秒：上一格取 route[routeIndex-1]，缺省脚下格。
func (s *Scene) edgeSecondsForLeg(w *villagerWalker) float64 {
	previous := sim.TileAt(w.x, w.z)
	if w.routeIndex > 0 && w.routeIndex-1 < len(w.route) {
		previous = w.route[w.routeIndex-1]
	}
	return s.edgeSecondsOf(previous, w.route[w.routeIndex])
}

// walkerMode 村民的当下状态（3a 子集；3b 补 toGather/gather/cart）。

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

const siteExitRadius = 0.6 // 出门点离场子格心的距离（TS SITE_EXIT_RADIUS）

// leaveSitePoint 出门点：场子格朝目标那一侧的边缘，人朝外（不穿帐篷）。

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

// targetsOf 这一格里的树 / 石头：砍树对着树、采石对着石头（种植园没有）。
func (s *Scene) targetsOf(coord sim.TileCoord, building string) []sim.TreeSpot {
	if building == "plantation" || s.props == nil {
		return nil
	}
	out := make([]sim.TreeSpot, 0, 4)
	if isQuarryBuilding(building) {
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

// gatherPoseOf 采集动作与手里的家伙：伐木场是斧子、采石场是镐、种植园是莓篓。
func gatherPoseOf(building string) string {
	if building == "plantation" {
		return "harvest"
	}
	if isQuarryBuilding(building) {
		return "quarry"
	}
	return "chop"
}

// isQuarryBuilding 是采石类建筑：采石场与它升级后的石料场共用同一套规则（TS isQuarryBuilding）。
func isQuarryBuilding(building string) bool {
	return building == "quarry" || building == "stone-yard"
}

// approachTile 采集目标格本身站不进去：路线先走到它旁边能站的一格。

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
