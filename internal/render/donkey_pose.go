package render

// 驮驴摆姿（P4.5-3c，ADR-003）：donkeyMount.ts 的三姿（walk / 趴着 / 待机±啿草）逐关节 1:1。
//
// 与村民摆姿同款套路：每帧直接写关节旋转，不用动画剪辑；body 关节的 Y 可挪
// （站着 0.365、趴着贴地、走 / 呼吸时起伏）。啿草的颈 / 头转角与资产侧
// Halter.GrazeNeckX/GrazeHeadX 同源（牵绳驴端才对得上）。

import "math"

// lieDrop 趴着：身子从站着的 0.365 贴到 0.14（TS LIE_DROP）。
const lieDrop = 0.225

// donkeyPose 一头驴的当下姿态：逐关节欧拉转角 + body 关节绝对高度。
type donkeyPose struct {
	rot   map[string][3]float64
	bodyY float64
}

// donkeyPoseOf 当下姿态（TS mountDonkey 的 pose()，1:1）。
// action: walk / 其余（idle）；grazing = 待机低头啿草；lying = 趴着歇（驻扎）。
func donkeyPoseOf(action string, grazing, lying bool, seconds float64, grazeNeckX, grazeHeadX, bodyY float64) donkeyPose {
	pose := donkeyPose{rot: map[string][3]float64{}, bodyY: bodyY}

	if action == "walk" {
		// 对角步态：左前 + 右后一拍，右前 + 左后反一拍；后摆的腿把膝折起来
		stride := math.Sin(seconds * 4.2)
		pose.rot["legFL"] = [3]float64{-stride * 0.42, 0, 0}
		pose.rot["legBR"] = [3]float64{-stride * 0.42, 0, 0}
		pose.rot["legFR"] = [3]float64{stride * 0.42, 0, 0}
		pose.rot["legBL"] = [3]float64{stride * 0.42, 0, 0}
		pose.rot["shinFL"] = [3]float64{math.Max(0, stride) * 0.5, 0, 0}
		pose.rot["shinBR"] = [3]float64{math.Max(0, stride) * 0.5, 0, 0}
		pose.rot["shinFR"] = [3]float64{math.Max(0, -stride) * 0.5, 0, 0}
		pose.rot["shinBL"] = [3]float64{math.Max(0, -stride) * 0.5, 0, 0}
		// 一步一起一伏，头颈跟着点
		pose.bodyY = bodyY + math.Abs(math.Cos(seconds*4.2))*0.012
		pose.rot["body"] = [3]float64{0.02, 0, 0}
		pose.rot["neck"] = [3]float64{-0.06 + stride*0.05, 0, 0}
		pose.rot["head"] = [3]float64{0.05 + stride*0.05, 0, 0}
		pose.rot["tail"] = [3]float64{-0.3 + math.Sin(seconds*2.1)*0.12, 0, math.Sin(seconds*2.1+1) * 0.1}
		pose.rot["earL"] = [3]float64{-0.12 + stride*0.05, 0, 0}
		pose.rot["earR"] = [3]float64{-0.12 + stride*0.05, 0, 0}
		return pose
	}

	if lying {
		// 趴着歇：身子贴地、四蹄折在身下，呼吸慢，耳尾半天才动一下
		pose.bodyY = bodyY - lieDrop + math.Sin(seconds*1.1)*0.003
		pose.rot["body"] = [3]float64{-0.04, 0, 0}
		// 前腿膝盖撑地、蹄子折回腹下；后腿折到腹下、蹄子朝后
		pose.rot["legFL"] = [3]float64{-1.35, 0, 0}
		pose.rot["legFR"] = [3]float64{-1.3, 0, 0}
		pose.rot["shinFL"] = [3]float64{2.85, 0, 0}
		pose.rot["shinFR"] = [3]float64{2.8, 0, 0}
		pose.rot["legBL"] = [3]float64{1.35, 0, 0}
		pose.rot["legBR"] = [3]float64{1.4, 0, 0}
		pose.rot["shinBL"] = [3]float64{-2.85, 0, 0}
		pose.rot["shinBR"] = [3]float64{-2.9, 0, 0}
		pose.rot["neck"] = [3]float64{0.06 + math.Sin(seconds*0.32)*0.035, 0, 0}
		pose.rot["head"] = [3]float64{0.15 + math.Sin(seconds*0.4)*0.04, math.Sin(seconds*0.26+1.1) * 0.2, 0}
		pose.rot["tail"] = [3]float64{math.Sin(seconds*0.5) * 0.12, 0, math.Sin(seconds*0.4+2) * 0.1}
		pose.rot["earL"] = [3]float64{-0.3 + math.Sin(seconds*0.42)*0.08, 0, 0.3}
		pose.rot["earR"] = [3]float64{-0.3 + math.Sin(seconds*0.42+1.7)*0.08, 0, -0.3}
		return pose
	}

	// 待机：呼吸起伏 + 耳尾微动
	pose.bodyY = bodyY + math.Sin(seconds*1.8)*0.004
	pose.rot["tail"] = [3]float64{math.Sin(seconds*0.9) * 0.18, 0, math.Sin(seconds*0.7+2) * 0.12}
	pose.rot["earL"] = [3]float64{math.Sin(seconds*0.7) * 0.1, 0, 0}
	pose.rot["earR"] = [3]float64{math.Sin(seconds*0.7+1.7) * 0.1, 0, 0}

	if grazing {
		// 啿草：头转到底，嚼动带一点点头；转角与 halterPoint 同源
		pose.rot["neck"] = [3]float64{grazeNeckX + math.Sin(seconds*2.6)*0.03, 0, 0}
		pose.rot["head"] = [3]float64{grazeHeadX + math.Sin(seconds*2.6)*0.05, 0, 0}
		earL := pose.rot["earL"]
		earL[0] += 0.22
		pose.rot["earL"] = earL
		earR := pose.rot["earR"]
		earR[0] += 0.22
		pose.rot["earR"] = earR
		return pose
	}

	// 站着的驴东张西望，四蹄交替承重
	pose.rot["head"] = [3]float64{math.Sin(seconds*0.55) * 0.06, math.Sin(seconds*0.42+1.1) * 0.28, 0}
	pose.rot["legFL"] = [3]float64{math.Sin(seconds*0.9) * 0.02, 0, 0}
	pose.rot["legBR"] = [3]float64{-math.Sin(seconds*0.9) * 0.02, 0, 0}
	pose.rot["legFR"] = [3]float64{-math.Sin(seconds*0.9) * 0.02, 0, 0}
	pose.rot["legBL"] = [3]float64{math.Sin(seconds*0.9) * 0.02, 0, 0}
	return pose
}

// donkeyJointWorld 逐骨世界矩阵：与村民 jointWorld 同一棵树的走法，
// 唯一差别是 **body 关节的 Y 是姿态的一部分**（趴下 / 起伏动的是关节位置）。
func (f *villagerFigure) donkeyJointWorld(pose donkeyPose, at [2]float64, yaw float64, scale float64) []boneXform {
	rootRot := eulerXYZ(0, yaw, 0)
	xforms := make([]boneXform, len(f.bones))
	for i, bone := range f.bones {
		rot := eulerXYZ(pose.rot[bone.name][0], pose.rot[bone.name][1], pose.rot[bone.name][2])
		pivot := [3]float64{
			float64(bone.pivot[0]) * scale,
			float64(bone.pivot[1]) * scale,
			float64(bone.pivot[2]) * scale,
		}
		if bone.name == "body" {
			pivot[1] = pose.bodyY // body 关节高度是姿态的一部分（趴下 / 起伏；已含 scale）
		}
		if bone.parent < 0 {
			xforms[i] = boneXform{rot: mat3Mul(rootRot, rot), t: [3]float64{
				at[0] + rootRot[0][0]*pivot[0] + rootRot[0][1]*pivot[1] + rootRot[0][2]*pivot[2],
				rootRot[1][0]*pivot[0] + rootRot[1][1]*pivot[1] + rootRot[1][2]*pivot[2],
				at[1] + rootRot[2][0]*pivot[0] + rootRot[2][1]*pivot[1] + rootRot[2][2]*pivot[2],
			}}
			continue
		}
		parent := xforms[bone.parent]
		xforms[i] = boneXform{
			rot: mat3Mul(parent.rot, rot),
			t: [3]float64{
				parent.t[0] + parent.rot[0][0]*pivot[0] + parent.rot[0][1]*pivot[1] + parent.rot[0][2]*pivot[2],
				parent.t[1] + parent.rot[1][0]*pivot[0] + parent.rot[1][1]*pivot[1] + parent.rot[1][2]*pivot[2],
				parent.t[2] + parent.rot[2][0]*pivot[0] + parent.rot[2][1]*pivot[1] + parent.rot[2][2]*pivot[2],
			},
		}
	}
	return xforms
}
