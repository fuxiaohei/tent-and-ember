// 干活行为（TS villagerJobs 1:1）：上工/采集/渔场/推车与分工同步。
package render

import (
	"fmt"

	"tiny-town-go/internal/sim"
)

// standTileOf 这一座的人站在哪一格：渔场立在水上，用岸边那一格。
func (s *Scene) standTileOf(coord sim.TileCoord) sim.TileCoord {
	if site := s.siteOf(&coord); site != nil {
		return sim.AccessTileOf(coord, site.Building, s.tiles)
	}
	return coord
}

// advanceLane 走这一段（两侧让行）：位置写回 walker，交回走完没有与朝向。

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
	w.duration = s.edgeSecondsForLeg(w)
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
	w.duration = s.edgeSecondsForLeg(w)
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

// beginHarvestReturn 收工：从采集格沿路走回场子，进了场子那一格就藏起来。
func (s *Scene) beginHarvestReturn(w *villagerWalker, camp sim.TileCoord) {
	w.harvest = nil
	w.returning = true
	w.route = s.harvestRoute(sim.TileAt(w.x, w.z), camp)
	w.routeIndex = 1
	s.beginHarvestLeg(w)
}

// standFishing 渔场钓鱼位：站在栈桥面上朝开阔水面，两人左右各一档。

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

// supplyPathOf 仓库补货小车路线：沿线格心连成折线（TS supplyPathOf；独立缓存前缀避免与推车路串）。
func (s *Scene) supplyPathOf(from, to sim.TileCoord) []sim.HexPoint {
	key := fmt.Sprintf("supply:%d,%d|%d,%d", from.Col, from.Row, to.Col, to.Row)
	if cached, ok := s.cartPaths[key]; ok {
		return cached
	}
	if s.cartPaths == nil {
		s.cartPaths = map[string][]sim.HexPoint{}
	}
	line := sim.RouteBetween(from, to, s.roads, s.tiles, true)
	points := make([]sim.HexPoint, 0, len(line))
	for _, coord := range line {
		center := sim.TileCenter(coord.Col, coord.Row)
		points = append(points, sim.HexPoint{X: center.X, Z: center.Z})
	}
	s.cartPaths[key] = points
	return points
}

// pathPointAt 折线上 t 处的位置与朝向（0 = 场子，1 = 营地）。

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
	// 仓库没有采集：送货车在外时当车夫；空闲工作时段站边上待机，收工进屋
	if site != nil && site.Stage == "finished" && site.Building == "warehouse" {
		if site.SupplyCart != nil {
			if w.mode != walkerCart {
				s.beginCart(w)
			}
			return
		}
		if w.mode == walkerCart {
			s.detachCart(w)
			w.mode = walkerHidden
			w.visible = false
		}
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
