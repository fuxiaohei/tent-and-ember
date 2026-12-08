// 村民走动（P4.5-2）：家边闲逛的状态机——错峰出门、站位圈上溜达、到点歇脚。
// 1:1 移植 TS render/sceneVillagers.ts 的闲逛段（常量同源）；上工路线 / 干活 /
// 推车 / 驴车商队归 P4.5-3（routeBetween / siteWork / donkey）。
//
// 时钟两根：走 / 歇计时用场景秒（scaledSeconds，跟倍率），摆姿相位用现实秒
// （暂停时人定住但还在呼吸——TS MountedVillager.pose 喂现实秒同款）。
package render

import (
	"math"

	"tiny-town-go/internal/sim"
)

// 闲逛常量（TS sceneVillagers.ts 头部注释区，单位 = 场景秒 / 世界单位）。
const (
	walkSpeed         = 1.2 // 走路速度（世界单位 / 场景秒）
	idleMin           = 2   // 到站歇多久
	idleMax           = 10
	exitDelayMax      = 2 // 出门错峰：同一批人不齐步涌出
	paceMin           = 0.85
	paceMax           = 1.15 // 走路快慢的个性
	villagerPhaseSalt = 9901
)

// walkerMode 村民的当下状态。
type walkerMode int

const (
	walkerHidden walkerMode = iota // 在屋里（夜 / 未出门）
	walkerIdle                     // 站着歇（待机姿）
	walkerWalk                     // 走向下一格（走路姿）
)

// villagerWalker 一个村民的运行态：站位 / 朝向 / 状态机 / 姿态相位。
type villagerWalker struct {
	villager            sim.Villager
	figure              *villagerFigure
	slot                int // 站位圈槽位（= ID）
	x, z                float64
	yaw                 float64
	mode                walkerMode
	timer               float64 // idle 剩余 / hidden 出门倒计时
	fromX, fromZ        float64
	toX, toZ            float64
	walkT, walkDuration float64
	pace                float64
	rng                 func() float64 // 逐人随机（外观种子驱动，回放一致）
	phase               float64        // 摆姿相位（逐人错开）
	jobAction           string         // 固定动作（干活人：站桩做动作不溜达）
	tool                string         // 手里的家伙（动作名 → villager-tool.<动作>.glb）
	cart                bool           // 推着车（车挂根骨，+z 朝前）
}

// newVillagerWalker 造一个村民的运行态：站位圈槽位落脚、错峰出门。
func newVillagerWalker(villager sim.Villager, figure *villagerFigure) *villagerWalker {
	random := sim.Mulberry32(villager.Seed)
	// 同一个随机源按固定顺序抽：出门延迟、歇脚时长、步速（TS walker.rng 同源同序）
	exitDelay := random() * exitDelayMax
	pace := paceMin + random()*(paceMax-paceMin)
	center := sim.TileCenter(villager.Home.Col, villager.Home.Row)
	offX, offZ, yaw := villagerSlotOffset(villager.ID, villager.Seed)
	return &villagerWalker{
		villager: villager,
		figure:   figure,
		slot:     villager.ID,
		x:        center.X + offX,
		z:        center.Z + offZ,
		yaw:      yaw,
		mode:     walkerHidden,
		timer:    exitDelay,
		pace:     pace,
		rng:      random,
		phase:    float64(villager.ID)*0.7 + sim.HashUnit(villager.Seed, villagerPhaseSalt)*6,
	}
}

// beginWalk 走向目标点（世界坐标）：速度按距离与个性步速折算。
func (w *villagerWalker) beginWalk(toX, toZ float64) {
	w.mode = walkerWalk
	w.fromX, w.fromZ = w.x, w.z
	w.toX, w.toZ = toX, toZ
	distance := math.Hypot(toX-w.x, toZ-w.z)
	w.walkT = 0
	w.walkDuration = math.Max(0.05, distance/(walkSpeed*w.pace))
}

// stepOut 错峰到点：在住址站位圈露面，走向一个空位格。
func (w *villagerWalker) stepOut(spots []sim.TileCoord) {
	w.timer = 0
	w.mode = walkerIdle
	center := sim.TileCenter(w.villager.Home.Col, w.villager.Home.Row)
	offX, offZ, yaw := villagerSlotOffset(w.slot, w.villager.Seed)
	w.x, w.z, w.yaw = center.X+offX, center.Z+offZ, yaw
	// 先往一个空位格走（家边溜达）；没有空位就在原地歇
	if target, ok := w.pickSpot(spots); ok {
		w.beginWalk(target[0], target[1])
	} else {
		w.timer = w.idleFor()
	}
}

// pickSpot 从住址的空位圈挑一格（世界坐标）；空圈回 false。
func (w *villagerWalker) pickSpot(spots []sim.TileCoord) ([2]float64, bool) {
	if len(spots) == 0 {
		return [2]float64{}, false
	}
	index := int(w.rng() * float64(len(spots)))
	if index >= len(spots) {
		index = len(spots) - 1
	}
	center := sim.TileCenter(spots[index].Col, spots[index].Row)
	return [2]float64{center.X, center.Z}, true
}

// idleFor 歇脚时长（IDLE_MIN..IDLE_MAX 逐人不一）。
func (w *villagerWalker) idleFor() float64 {
	return idleMin + w.rng()*(idleMax-idleMin)
}

// step 推进一个场景秒：出门 / 歇脚 / 走路。spots 是住址的空位圈（家边溜达目标）。
func (w *villagerWalker) step(dt float64, spots []sim.TileCoord) {
	if w.jobAction != "" {
		return // 干活人站桩做动作，不溜达
	}
	switch w.mode {
	case walkerHidden:
		w.timer -= dt
		if w.timer <= 0 {
			w.stepOut(spots)
		}
	case walkerIdle:
		w.timer -= dt
		if w.timer <= 0 {
			if target, ok := w.pickSpot(spots); ok {
				w.beginWalk(target[0], target[1])
			} else {
				w.timer = w.idleFor()
			}
		}
	case walkerWalk:
		w.walkT += dt
		k := w.walkT / w.walkDuration
		if k >= 1 {
			w.x, w.z = w.toX, w.toZ
			w.mode = walkerIdle
			w.timer = w.idleFor()
			_, _, yaw := villagerSlotOffset(w.slot, w.villager.Seed)
			w.yaw = yaw
			return
		}
		w.x = w.fromX + (w.toX-w.fromX)*k
		w.z = w.fromZ + (w.toZ-w.fromZ)*k
		if dist := math.Hypot(w.toX-w.fromX, w.toZ-w.fromZ); dist > 1e-6 {
			w.yaw = math.Atan2(w.toX-w.fromX, w.toZ-w.fromZ) // +z 是面朝方向
		}
	}
}

// action 当下动作（walk / idle）。
func (w *villagerWalker) action() string {
	if w.jobAction != "" {
		return w.jobAction // 固定动作（干活人）
	}
	if w.mode == walkerWalk {
		return "walk"
	}
	return "idle"
}

// boneMatrices 当下姿态的 12 个骨矩阵（列主序 mat4x4；index 11 = 根，影 / 推车用）。
// realSeconds 是现实秒摆姿时钟（暂停照常呼吸）。
func (w *villagerWalker) boneMatrices(realSeconds float64) [12][16]float32 {
	pose := villagerPoseOf(w.action(), w.phase+realSeconds)
	at := [2]float64{w.x, w.z}
	xforms := w.figure.jointWorld(pose, at, w.yaw)
	var out [12][16]float32
	for i, xform := range xforms {
		out[i] = mat4Of(xform)
	}
	// 根 = T(x,0,z)·Ry(yaw)（影与推车挂在根上）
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
