package render

// selection.go（TS sceneSelection 的状态段 1:1 + scenePointer 的村民拾取半边）：
// v0.4.0 新增——选中人圈跟随、镜头飞行、找人拾取。选中格描边在 outline/scene（P4.7）。
//
// 找人：脚底世界坐标投到屏幕，命中半径内最近的可见者（TS villagerAtPointer +
// core pickVillagerAt）；hidden / gone 不算在场。拖拽 / 滚轮 / 捏合一动手动接管镜头，
// 飞行让位（TS onPointerDown / onWheel 的 cancelFly，挂在 host 的输入入口）。

import (
	"math"

	"tiny-town-go/internal/sim"
)

// villagerPickPx 找人命中半径（TS VILLAGER_PICK_PX）。
const villagerPickPx = 18

// flyRun 镜头飞行一段（TS Fly）：起点 / 终点 / 已飞多久。
type flyRun struct {
	fromX, fromZ, toX, toZ float64
	at, duration           float64
}

// flyToPoint 镜头飞到这个世界点：越远越久（0.3s 起、0.8s 封顶），缓入缓出（TS flyToPoint）。
func (s *Scene) flyToPoint(toX, toZ float64) {
	fromX, fromZ := s.rig.targetPoint()
	s.fly = &flyRun{
		fromX: fromX, fromZ: fromZ, toX: toX, toZ: toZ,
		duration: math.Min(0.3+math.Hypot(toX-fromX, toZ-fromZ)*0.02, 0.8),
	}
}

// FlyToVillager 镜头飞到这个人脚底（TS flyToVillager）；没这个人不动。
func (s *Scene) FlyToVillager(id int) {
	for _, w := range s.walkers {
		if w.villager.ID == id {
			s.flyToPoint(w.x, w.z)
			return
		}
	}
}

// FlyToTile 镜头飞到这一格中心（TS flyToTile）。
func (s *Scene) FlyToTile(coord sim.TileCoord) {
	center := sim.TileCenter(coord.Col, coord.Row)
	s.flyToPoint(center.X, center.Z)
}

// CancelFly 手动接管镜头：飞行让位（TS cancelFly）。
func (s *Scene) CancelFly() {
	s.fly = nil
}

// advanceFly 推一帧镜头飞行；返回这一帧镜头有没有动（TS advance 的飞行段，现实秒）。
func (s *Scene) advanceFly(realSeconds float64) bool {
	if s.fly == nil {
		return false
	}
	f := s.fly
	f.at += realSeconds
	t := math.Min(f.at/f.duration, 1)
	eased := smoothstep01(t)
	s.rig.moveTo(f.fromX+(f.toX-f.fromX)*eased, f.fromZ+(f.toZ-f.fromZ)*eased)
	if t >= 1 {
		s.fly = nil
	}
	return true
}

// SetSelectedVillager 选中人圈跟这个人；nil 收起（TS selectVillager）。
// 与选中格并存：格圈管覆盖范围，人圈跟着人走。
func (s *Scene) SetSelectedVillager(id *int) {
	if s.disposed {
		return
	}
	s.selectedVillager = id
	s.outlineDirty = true
}

// VillagerAtScreenPoint 屏幕点 → 村民 id（TS villagerAtPointer + core pickVillagerAt）：
// 命中半径内最近的可见者，同距取小 id；没中返回 nil。
func (s *Scene) VillagerAtScreenPoint(px, py float64) *int {
	best := float64(villagerPickPx * villagerPickPx)
	var picked *int
	for _, w := range s.walkers {
		if w.mode == walkerHidden || w.mode == walkerGone {
			continue
		}
		sx, sy := s.rig.anchorAt(w.x, 0, w.z, s.rectX, s.rectY, s.rectWidth, s.rectHeight)
		dx, dy := sx-px, sy-py
		dist := dx*dx + dy*dy
		if dist > best {
			continue
		}
		if dist == best && picked != nil && w.villager.ID >= *picked {
			continue
		}
		id := w.villager.ID
		picked = &id
		best = dist
	}
	return picked
}
