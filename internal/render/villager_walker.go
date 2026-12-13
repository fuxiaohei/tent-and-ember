// 村民运行态与蒙皮（TS villagerWalker + villagerMount 的运行面）：生成/换家伙/骨矩阵。
package render

import (
	"math"

	"tiny-town-go/internal/sim"
)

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

// detachCart 车回到场里：把车摘掉。
func (s *Scene) detachCart(w *villagerWalker) {
	if !w.cart {
		return
	}
	w.cart = false
}

// cartPathOf 推车路线：场子边缘 → 沿路 → 营地边缘，折线按格心连；路网 / 坐标变了才重算。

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

// action 当下动作（摆姿用）：采集 / 走路 / 到岗 / 待机各归各。
func (w *villagerWalker) action() string {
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
	case walkerFest:
		return "cheer" // 围欢举手踊（5.9-3，TS 'cheer'）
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
