package render

// sceneguests.go：门外客人（TS sceneGuests 178 行）：从入口点走到中心、门口等
// 答复；请回 / 超时后沿原路折返再拆。摆位与路线进度由世界给（GuestView 同构），
// 这一层只把小人画出来并走完折返——小人复用村民批（figureOf + newVillagerWalker，
// ID 用千段号不进闲人名册），draw 时与 s.walkers 合并进同一批。
//
// 折返脚速 guestLeaveRate = 0.25 路线进度/场景秒（TS GUEST_LEAVE_RATE 同款）。

import (
	"math"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
)

// guestLeaveRate 是折返脚速：每场景秒走这么多路线进度（TS GUEST_LEAVE_RATE）。
const guestLeaveRate = 0.25

// guestIDBase 是客人 walker 的 id 段（不与村民 id 相撞；TS 客人不进名册）。
const guestIDBase = 100000

// guestState 是一个客人（TS Guest）。
type guestState struct {
	index   int
	w       *villagerWalker
	points  []sim.HexPoint // 这一波的路线世界坐标（含两端）：折返也走它
	phase   float64        // 沿路线 0~1：走到中心是 1，请回往 0 走，走完拆
	leaving bool
}

// SetGuests 同步门外客人（TS scene.setGuests(next, leaving)）：nil 时 leaving
// 为真就沿路折返走回入口再拆，为假就地拆。
func (s *Scene) SetGuests(g *world.GuestView, leaving bool) {
	if g == nil {
		kept := s.guests[:0:0]
		for _, gs := range s.guests {
			if leaving {
				gs.leaving = true
				kept = append(kept, gs)
			} else {
				s.dropGuest(gs)
			}
		}
		s.guests = kept
		return
	}

	points := make([]sim.HexPoint, 0, len(g.Route))
	for _, c := range g.Route {
		points = append(points, sim.TileCenter(c.Col, c.Row))
	}
	center := sim.TileCenter(g.Center.Col, g.Center.Row)
	outLength := math.Hypot(g.Door.X-center.X, g.Door.Z-center.Z)
	if outLength == 0 {
		outLength = 1
	}
	outX := (g.Door.X - center.X) / outLength
	outZ := (g.Door.Z - center.Z) / outLength

	// 人数对齐只看还在场的：折返中的自会走完拆掉，不占新人的位（TS 同款）
	staying := make([]*guestState, 0, len(s.guests))
	for _, gs := range s.guests {
		if !gs.leaving {
			staying = append(staying, gs)
		}
	}
	for i, gs := range staying {
		if i >= len(g.People) {
			s.dropGuest(gs)
			s.removeGuest(gs)
		}
	}
	for len(s.stayingGuests()) < len(g.People) {
		index := len(s.stayingGuests())
		guest := s.spawnGuest(g.People[index].Seed, index, points)
		if guest == nil {
			continue // 拼装失败的人不挂（防 nil 进列表）
		}
		s.guests = append(s.guests, guest)
	}

	for _, gs := range s.guests {
		if gs.leaving {
			continue
		}
		if g.Phase == "walking" {
			// 一列纵队拉点距离，免得叠成一个人（TS index * 0.03）
			at := routePointAt(points, math.Max(0, g.Progress-float64(gs.index)*0.03))
			gs.w.x, gs.w.z, gs.w.yaw = at.x, at.z, at.yaw
			gs.phase = at.t
			gs.w.mode = walkerWalk
		} else {
			// 门口沿出向散开站定，面朝中心（TS side 摆位）
			side := float64(1)
			if gs.index%2 == 1 {
				side = -1
			}
			side *= 0.35 + float64(gs.index/2)*0.3
			gs.w.x = g.Door.X + outX*(0.5+float64(gs.index)*0.55) - outZ*side
			gs.w.z = g.Door.Z + outZ*(0.5+float64(gs.index)*0.55) + outX*side
			gs.w.yaw = math.Atan2(center.X-gs.w.x, center.Z-gs.w.z)
			gs.phase = 1
			gs.w.mode = walkerIdle
		}
		gs.w.visible = true
	}
}

// stepGuests 推进折返（TS guestLayer.advance(sceneSeconds, clock)）：
// 返回这一帧有没有人在折返（有就继续推）。
func (s *Scene) stepGuests(sceneSeconds float64) bool {
	if sceneSeconds <= 0 {
		return false
	}
	moving := false
	for _, gs := range s.guests {
		if !gs.leaving {
			continue
		}
		moving = true
		gs.phase = math.Max(0, gs.phase-sceneSeconds*guestLeaveRate)
		at := routePointAt(gs.points, gs.phase)
		gs.w.x, gs.w.z = at.x, at.z
		gs.w.yaw = at.yaw + math.Pi // 折返：背对前进方向（TS yaw + π）
		gs.w.mode = walkerWalk
		gs.w.visible = true
	}
	for _, gs := range s.guests {
		if gs.leaving && gs.phase <= 0 {
			s.dropGuest(gs)
			s.removeGuest(gs)
		}
	}
	return moving
}

// spawnGuest 挂一个客人小人（TS spawn：与村民同一套素材，不进闲人名册）。
func (s *Scene) spawnGuest(seed uint32, index int, points []sim.HexPoint) *guestState {
	figure := s.figureOf(seed)
	if figure == nil {
		return nil // 拼装失败的人不挂（村民同款）
	}
	v := sim.Villager{ID: guestIDBase + index, Seed: seed}
	w := newVillagerWalker(v, figure)
	w.visible = true
	return &guestState{index: index, w: w, points: points, phase: 1}
}

// dropGuest 拆小人（TS drop：下树 + 释放几何——批渲染下只需退出批）。
func (s *Scene) dropGuest(gs *guestState) {
	if gs == nil || gs.w == nil {
		return
	}
	gs.w.visible = false
}

// removeGuest 从列表里摘掉。
func (s *Scene) removeGuest(gs *guestState) {
	kept := s.guests[:0:0]
	for _, g := range s.guests {
		if g != gs {
			kept = append(kept, g)
		}
	}
	s.guests = kept
}

// stayingGuests 是还在场（没在折返）的客人。
func (s *Scene) stayingGuests() []*guestState {
	out := make([]*guestState, 0, len(s.guests))
	for _, gs := range s.guests {
		if !gs.leaving {
			out = append(out, gs)
		}
	}
	return out
}

// routePointAt 是沿折线取点（TS villagerMotion.routePointAt）：t 0~1 按弧长
// 均分；返回位置、朝向与弧长参数（客人 walking 摆位与折返共用）。
func routePointAt(points []sim.HexPoint, t float64) (at struct{ x, z, yaw, t float64 }) {
	if len(points) == 0 {
		return
	}
	if len(points) == 1 {
		at.x, at.z = points[0].X, points[0].Z
		return
	}
	total := 0.0
	for i := 1; i < len(points); i++ {
		total += math.Hypot(points[i].X-points[i-1].X, points[i].Z-points[i-1].Z)
	}
	if total == 0 {
		at.x, at.z = points[0].X, points[0].Z
		return
	}
	t = math.Max(0, math.Min(1, t))
	want := t * total
	acc := 0.0
	for i := 1; i < len(points); i++ {
		seg := math.Hypot(points[i].X-points[i-1].X, points[i].Z-points[i-1].Z)
		if acc+seg >= want || i == len(points)-1 {
			u := 0.0
			if seg > 0 {
				u = (want - acc) / seg
			}
			at.x = points[i-1].X + (points[i].X-points[i-1].X)*u
			at.z = points[i-1].Z + (points[i].Z-points[i-1].Z)*u
			at.yaw = math.Atan2(points[i].X-points[i-1].X, points[i].Z-points[i-1].Z)
			at.t = t
			return
		}
		acc += seg
	}
	return
}
