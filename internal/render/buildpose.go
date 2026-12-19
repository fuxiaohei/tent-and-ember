package render

// buildpose.go（TS render/buildPose + sceneSites 的 rig 姿态，P9.2）：
// 施工骨架的姿态落点——本体绕锚点缩放 / 倾斜 / 抬升，影子留在地面、只跟着缩放摊开；
// 揭开线按三角形重心裁（帆布线下、骨架线上）。素材页与游戏工地共用这一套写法。
//
// TS 是 three.js 节点变换（position + rotation.x + scale），Go 合批走 CPU 顶点变换，
// 矩阵同构：p' = T(anchor 补偿 + lift) · Rx(tilt) · S(s, scaleY, s) · p。

import (
	"math"

	"tiny-town-go/internal/assets"
	"tiny-town-go/internal/sim"
)

// buildBoneAnchor 骨的进场缩放锚点（TS anchorOf）：enter.From 点名了就用它（布从帆布卷
// 那儿铺开），没点名是件自己的中心（body 包围盒 x/z 中心）。
func buildBoneAnchor(enter assets.BuildEnterRec, bodyBBox assets.BBox) (float64, float64) {
	if enter.From != nil {
		return enter.From.X, enter.From.Z
	}
	return (bodyBBox.Min[0] + bodyBBox.Max[0]) / 2, (bodyBBox.Min[2] + bodyBBox.Max[2]) / 2
}

// poseVertices 骨姿态 → 顶点变换（TS poseBuildBone 的节点矩阵逐顶点）。
// shadow=true 是影通道：不抬升不倾斜，只随缩放绕同一锚点摊开（TS shadowNode）。
func poseVertices(pose sim.BonePose, anchorX, anchorZ float64, verts []float32, shadow bool) []float32 {
	s := pose.Scale
	if shadow {
		out := make([]float32, len(verts))
		for i := 0; i+2 < len(verts); i += 3 {
			out[i] = float32(float64(verts[i])*s + anchorX*(1-s))
			out[i+1] = verts[i+1]
			out[i+2] = float32(float64(verts[i+2])*s + anchorZ*(1-s))
		}
		return out
	}
	sin, cos := math.Sincos(pose.Tilt)
	out := make([]float32, len(verts))
	for i := 0; i+2 < len(verts); i += 3 {
		x := float64(verts[i]) * s
		y := float64(verts[i+1]) * pose.ScaleY
		z := float64(verts[i+2]) * s
		// 绕 x 轴倾斜（three rotation.x = tilt）
		y, z = y*cos-z*sin, y*sin+z*cos
		out[i] = float32(x + anchorX*(1-s))
		out[i+1] = float32(y + s*anchorZ*sin + pose.Lift)
		out[i+2] = float32(z + anchorZ*(1-s*cos))
	}
	return out
}

// posePoint 骨姿态 → 一个点的变换（flameAt / smokeAt 锚点跟着骨走，同本体矩阵）。
func posePoint(pose sim.BonePose, anchorX, anchorZ float64, x, y, z float64) [3]float64 {
	s := pose.Scale
	sin, cos := math.Sincos(pose.Tilt)
	px := x * s
	py := y * pose.ScaleY
	pz := z * s
	py, pz = py*cos-pz*sin, py*sin+pz*cos
	return [3]float64{px + anchorX*(1-s), py + s*anchorZ*sin + pose.Lift, pz + anchorZ*(1-s*cos)}
}

// clipRevealVertices 揭开线按三角形重心裁：above=true 留重心在线上的三角形（骨架），
// false 留线下的（帆布）。线高 = reveal 推进 × revealTop（TS 的 GPU 裁剪平面，这里是三角形粒度）。
func clipRevealVertices(verts []float32, lineY float64, above bool) []float32 {
	out := make([]float32, 0, len(verts))
	for i := 0; i+8 < len(verts); i += 9 {
		mid := (float64(verts[i+1]) + float64(verts[i+4]) + float64(verts[i+7])) / 3
		if (mid >= lineY) == above {
			out = append(out, verts[i:i+9]...)
		}
	}
	return out
}

// needsGroundShadow 落 / 升的件把影子挂到地面（TS needsGroundShadow）：
// 只有 fall / lift 且不被揭开线裁、且有影几何的 parts 骨。
func needsGroundShadow(enter assets.BuildEnterRec, hasShadow bool) bool {
	if enter.Reveal != nil {
		return false
	}
	if enter.Kind != string(sim.BuildEnterFall) && enter.Kind != string(sim.BuildEnterLift) {
		return false
	}
	return hasShadow
}
