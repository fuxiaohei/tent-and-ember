package render

// villager_festival.go：围欢（TS villagerFestival 94 行）：节庆开着时，闲人沿路
// 走到中心附近的站位，到位面向中心 cheer 举手踊（cheer 姿势 P4B 已备）；
// 散场（setFestival(null)）把 fest 态的人送回家。站位表 sim.FestivalSpotsOf
// （4B.5 世界侧），分配按到场序。
//
// 走段进复用 walker 的 from/to + timer/duration（villager_jobs 同款）；赶路的
// 脚步跟上工同倍率（TS VILLAGER_WORK_WALK_MULTIPLIER）。

import (
	"math"

	"tiny-town-go/internal/sim"
)

// festivalSpotOf 这一场里他的站位：先分先得，池子空了没份（TS festivalSpotOf）。
func (s *Scene) festivalSpotOf(w *villagerWalker, center sim.TileCoord, spots []sim.FestivalSpot) *sim.FestivalSpot {
	if spot, ok := s.festivalAssign[w.villager.ID]; ok {
		return &spot // 按 ok 判（零值站位 Coord{0,0} 也是合法分配）
	}
	if len(s.festivalAssign) >= len(spots) {
		return nil
	}
	spot := spots[len(s.festivalAssign)]
	s.festivalAssign[w.villager.ID] = spot
	return &spot
}

// stepFestivalWalkers 围欢一步（TS stepFestival）：沿路按上工速度走到站位，
// 到位 cheer；散场送回家。sceneSeconds 跟倍率。
func (s *Scene) stepFestivalWalkers(sceneSeconds, clock float64) {
	center := s.festival.center
	if center == nil {
		// 散场：fest 态的人送回家（TS setFestival(null) 另行处理同款）
		for _, w := range s.walkers {
			_, assigned := s.festivalAssign[w.villager.ID]
			if w.mode == walkerFest || (w.mode == walkerWalk && assigned) {
				delete(s.festivalAssign, w.villager.ID)
				delete(s.festivalWalk, w.villager.ID)
				if w.at != nil {
					s.beginGoHome(w, *w.at)
				} else {
					s.beginGoHomeLeg(w)
				}
			}
		}
		return
	}
	if sceneSeconds <= 0 {
		return
	}
	spots := s.festivalSpots // SetFestival 时算好
	if len(spots) == 0 {
		return
	}
	for _, w := range s.walkers {
		spot := s.festivalSpotOf(w, *center, spots)
		if spot == nil {
			continue
		}
		s.stepFestivalWalker(w, *spot, *center, sceneSeconds, clock)
	}
}

// stepFestivalWalker 一个围欢的人（TS stepFestival 单人段）。
func (s *Scene) stepFestivalWalker(w *villagerWalker, spot sim.FestivalSpot, center sim.TileCoord, sceneSeconds, clock float64) {
	if w.mode != walkerFest && !(w.mode == walkerWalk && s.festivalWalk[w.villager.ID]) {
		// 起步：从脚下到站位铺路（TS routeBetween）
		from := sim.TileCoord{Col: int(math.Round(w.x)), Row: int(math.Round(w.z))}
		if w.at != nil {
			from = *w.at
		}
		w.at = nil
		w.toSpot = nil
		w.route = sim.RouteBetween(from, spot.Coord, s.roads, s.tiles, true)
		w.routeIndex = 1
		s.beginFestivalLeg(w, spot, center)
	}
	if s.festivalWalk[w.villager.ID] {
		// 赶路（festWalk 段进，脚步跟上工同倍率）
		if s.advanceFestivalLeg(w, sceneSeconds) {
			w.routeIndex++
			s.beginFestivalLeg(w, spot, center)
		}
		w.x, w.z, w.yaw = w.toX, w.toZ, w.yaw
		return
	}
	// 到位 cheer：面向中心举手踊到散场
	w.mode = walkerFest
	p := festivalSpotPoint(spot, w.villager.Seed)
	c := sim.TileCenter(center.Col, center.Row)
	w.x, w.z = p.X, p.Z
	w.yaw = math.Atan2(c.X-w.x, c.Z-w.z)
	w.visible = true
	_ = clock
}

// beginFestivalLeg 起一段路（TS beginFestivalLeg）：最后一段收到站位上，
// 走完交回 cheer。
func (s *Scene) beginFestivalLeg(w *villagerWalker, spot sim.FestivalSpot, center sim.TileCoord) {
	p := festivalSpotPoint(spot, w.villager.Seed)
	if w.routeIndex >= len(w.route) {
		// 到位就欢呼
		s.festivalWalk[w.villager.ID] = false
		w.mode = walkerFest
		return
	}
	next := w.route[w.routeIndex]
	c := sim.TileCenter(next.Col, next.Row)
	toX, toZ := c.X, c.Z
	if w.routeIndex == len(w.route)-1 {
		toX, toZ = p.X, p.Z
	}
	w.fromX, w.fromZ = w.x, w.z
	w.toX, w.toZ = toX, toZ
	w.timer = 0
	w.duration = edgeSeconds
	w.mode = walkerWalk
	s.festivalWalk[w.villager.ID] = true
	w.visible = true
}

// advanceFestivalLeg 段进（walker.timer 段进器同款）：走完一段交回 true。
func (s *Scene) advanceFestivalLeg(w *villagerWalker, seconds float64) bool {
	w.timer += seconds
	t := w.timer / w.duration
	if t >= 1 {
		w.x, w.z = w.toX, w.toZ
		return true
	}
	w.x = w.fromX + (w.toX-w.fromX)*t
	w.z = w.fromZ + (w.toZ-w.fromZ)*t
	w.yaw = math.Atan2(w.toX-w.fromX, w.toZ-w.fromZ)
	return false
}

// allWalkers 是村民 + 客人进同一批（TS 客人独立 Group，批渲染下合并一套骨骼）。
func (s *Scene) allWalkers() []*villagerWalker {
	out := make([]*villagerWalker, 0, len(s.walkers)+len(s.guests))
	out = append(out, s.walkers...)
	for _, g := range s.guests {
		if g != nil && g.w != nil && g.w.visible {
			out = append(out, g.w)
		}
	}
	return out
}

// festivalSpotPoint 是站位的世界点（TS spotPoint：格心 + 槽位圈偏移）。
func festivalSpotPoint(spot sim.FestivalSpot, seed uint32) sim.HexPoint {
	c := sim.TileCenter(spot.Coord.Col, spot.Coord.Row)
	off, _ := sim.SlotOffset(spot.Slot, seed)
	return sim.HexPoint{X: c.X + off.X, Z: c.Z + off.Z}
}
