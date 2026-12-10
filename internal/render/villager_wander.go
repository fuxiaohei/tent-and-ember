// 作息闲逛（TS villagerWander 1:1）：出门/回家/歇脚/溜达状态机。
package render

import (
	"math"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
)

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

// doorPoint 出门 / 回家的落点：目标在背面开口里就从背面出来，其余走正门。
// 站位序号沿这一侧的边并排，再叠一点自己的车道。
func (s *Scene) doorPoint(w *villagerWalker, towardX, towardZ float64) (float64, float64) {
	center := sim.TileCenter(w.villager.Home.Col, w.villager.Home.Row)
	building := "base-camp"
	var annex *sim.TileCoord
	if site := s.siteOf(&w.villager.Home); site != nil {
		building = site.Building
		annex = site.FirstAnnex()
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

// idleFor 歇脚时长（IDLE_MIN..IDLE_MAX 逐人不一）。
func (w *villagerWalker) idleFor() float64 {
	return idleMin + w.rng()*(idleMax-idleMin)
}

// beginWander 站在空位上歇够了：去相邻的另一个空位；没有相邻的就再歇。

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

// beginOut 该出门了：先在屋里错峰等一小会儿，到点由 step 从门口放出来。
func (w *villagerWalker) beginOut() {
	w.mode = walkerHidden
	w.at = nil
	w.toSpot = nil
	w.visible = false
	w.exitDelay = w.rng() * exitDelayMax
}

// stepOut 错峰到点：在朝空位那一侧的门口露面，走过去。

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

// beginHome 回家：走回同一侧的门口，到了就藏起来。
func (s *Scene) beginHome(w *villagerWalker) {
	x, z := s.doorPoint(w, w.x, w.z)
	w.beginWalk(x, z, nil)
}

// homeRoute 收工回家走的路：沿路网从 start 回住址；路网断了就直连。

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

// settle 站到空位上歇：到点歇一会，再接着溜达。
func (w *villagerWalker) settle(spot sim.TileCoord) {
	w.mode = walkerIdle
	w.at = &spot
	w.toSpot = nil
	w.timer = w.idleFor()
	_, w.yaw = sim.SlotOffset(w.slot, w.villager.Seed)
}

// swapTool 换手里的家伙（action 为空 = 空手）；几何走村民批重建。
