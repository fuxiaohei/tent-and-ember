// 村民场景层组合器（TS sceneVillagers 1:1 的组合段）：同步/步进调度。
//
// 走位全在这一层算，不写世界——人口 / 住址 / 工作地来自驱动层快照；
// 分工与到岗时刻由世界按路网算好，这里用同一条路线走（sim.RouteBetween），
// 所以倍率下两边不会对不上。载入存档时已在岗的人直接站到工位（firstSync）。
//
// 时钟两根：走 / 等 / 计时用场景秒（scaledSeconds，跟倍率暂停不走），
// 摆姿相位也用场景秒（TS 同款：一根时间轴）。
package render

import (
	"math"

	"tiny-town-go/internal/sim"
)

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
