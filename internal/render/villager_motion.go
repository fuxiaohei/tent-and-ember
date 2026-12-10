// 走位基元（TS villagerMotion 1:1）：站位坐标、分道推进。
package render

import (
	"math"

	"tiny-town-go/internal/sim"
)

// spotPoint 一格里的站位 → 世界坐标。
func spotPoint(coord sim.TileCoord, slot int, seed uint32) (float64, float64) {
	center := sim.TileCenter(coord.Col, coord.Row)
	off, _ := sim.SlotOffset(slot, seed)
	return center.X + off.X, center.Z + off.Z
}

// doorPoint 出门 / 回家的落点：目标在背面开口里就从背面出来，其余走正门。
// 站位序号沿这一侧的边并排，再叠一点自己的车道。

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
