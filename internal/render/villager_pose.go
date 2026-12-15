// 村民动作摆姿（P4.5）：TS render/villagerMount.ts 的八个动作逐项移植——
// 每帧直接写在关节旋转上的程序化姿态（不用动画剪辑）：同一秒数 → 同一姿态。
// 骨头旋转是欧拉角 XYZ（three 默认序，R = Rx·Ry·Rz）；hips 另有 y 位移（呼吸 / 起伏）。
package render

import "math"

// villagerPose 一刻的全身姿态：骨名 → 欧拉角（弧度）+ 髋部 y 偏移。
type villagerPose struct {
	hipsY float64
	rot   map[string][3]float64
}

// beat 0 → 1 的来回节拍：举起再落下，一个周期一次。
func beat(seconds, speed float64) float64 {
	return 0.5 - 0.5*math.Cos(seconds*speed)
}

// villagerPoseOf 某动作在某现实秒的姿态（先归零再摆，无残留）。
func villagerPoseOf(action string, seconds float64) villagerPose {
	pose := villagerPose{rot: map[string][3]float64{}}

	switch action {
	case "idle":
		// 重心左右换脚 + 呼吸起伏
		pose.rot["hips"] = [3]float64{0, 0, math.Sin(seconds*0.9) * 0.025}
		pose.hipsY = math.Sin(seconds*1.8) * 0.004
		// 胸口呼吸、肩随重心微转
		pose.rot["chest"] = [3]float64{math.Sin(seconds*1.8) * 0.022, math.Sin(seconds*0.6) * 0.05, 0}
		// 东张西望
		pose.rot["head"] = [3]float64{math.Sin(seconds*0.55) * 0.07, math.Sin(seconds*0.42+1.1) * 0.3, 0}
		// 双臂交替轻摆，肘微屈
		pose.rot["armL"] = [3]float64{math.Sin(seconds*1.1+0.5) * 0.12, 0, 0.07 + math.Sin(seconds*1.1)*0.03}
		pose.rot["armR"] = [3]float64{math.Sin(seconds*1.1+0.5+math.Pi) * 0.12, 0, -0.07 - math.Sin(seconds*1.1)*0.03}
		pose.rot["foreArmL"] = [3]float64{-0.12 + math.Sin(seconds*1.1+1)*0.06, 0, 0}
		pose.rot["foreArmR"] = [3]float64{-0.12 + math.Sin(seconds*1.1+1+math.Pi)*0.06, 0, 0}
		// 站姿：双腿交替承重
		pose.rot["legL"] = [3]float64{math.Sin(seconds*0.9) * 0.02, 0, 0}
		pose.rot["legR"] = [3]float64{-math.Sin(seconds*0.9) * 0.02, 0, 0}

	case "cheer":
		// 双手举过头顶左右挥、跟着节奏踊，头仰着（TS villagerMount 'cheer'，v0.4.0 节庆舞姿）
		bounce := math.Abs(math.Sin(seconds * 3.2))
		pose.hipsY = bounce * 0.018
		pose.rot["armL"] = [3]float64{-2.5 + math.Sin(seconds*3.2)*0.18, 0, 0.42}
		pose.rot["armR"] = [3]float64{-2.5 - math.Sin(seconds*3.2)*0.18, 0, -0.42}
		pose.rot["foreArmL"] = [3]float64{-0.35 + math.Sin(seconds*3.2+1)*0.12, 0, 0}
		pose.rot["foreArmR"] = [3]float64{-0.35 + math.Sin(seconds*3.2+1+math.Pi)*0.12, 0, 0}
		pose.rot["chest"] = [3]float64{-0.08, 0, 0}
		pose.rot["head"] = [3]float64{-0.16, math.Sin(seconds*1.2) * 0.16, 0}
		pose.rot["legL"] = [3]float64{0.03 * bounce, 0, 0}
		pose.rot["legR"] = [3]float64{-0.03 * bounce, 0, 0}

	case "walk":
		// 摆到前面的大腿往前送，后摆的那条腿把膝盖折起来
		stride := math.Sin(seconds * 5.4)
		pose.rot["legL"] = [3]float64{-stride * 0.52, 0, 0}
		pose.rot["legR"] = [3]float64{stride * 0.52, 0, 0}
		pose.rot["shinL"] = [3]float64{math.Max(0, stride) * 0.75, 0, 0}
		pose.rot["shinR"] = [3]float64{math.Max(0, -stride) * 0.75, 0, 0}
		// 手臂反着摆，肘始终留着一点弯
		pose.rot["armL"] = [3]float64{stride * 0.42, 0, 0.06}
		pose.rot["armR"] = [3]float64{-stride * 0.42, 0, -0.06}
		pose.rot["foreArmL"] = [3]float64{-0.28 - math.Max(0, -stride)*0.2, 0, 0}
		pose.rot["foreArmR"] = [3]float64{-0.28 - math.Max(0, stride)*0.2, 0, 0}
		// 一步一起一伏，上身微微前倾
		pose.hipsY = math.Abs(math.Cos(seconds*5.4)) * 0.012
		pose.rot["chest"] = [3]float64{0.08, stride * 0.05, 0}
		pose.rot["head"] = [3]float64{0, stride * 0.06, 0}

	case "cart":
		// 双手搭在把手上推着走：身子前倾、步子放缓，头抬起来看路
		stride := math.Sin(seconds * 3.6)
		pose.rot["armL"] = [3]float64{-1.16, 0, 0.28}
		pose.rot["armR"] = [3]float64{-1.16, 0, -0.28}
		pose.rot["foreArmL"] = [3]float64{-0.3, 0, 0}
		pose.rot["foreArmR"] = [3]float64{-0.3, 0, 0}
		pose.rot["chest"] = [3]float64{0.2 + stride*0.012, 0, 0}
		pose.rot["head"] = [3]float64{-0.14, stride * 0.06, 0}
		pose.rot["legL"] = [3]float64{-stride * 0.42, 0, 0}
		pose.rot["legR"] = [3]float64{stride * 0.42, 0, 0}
		pose.rot["shinL"] = [3]float64{math.Max(0, stride) * 0.6, 0, 0}
		pose.rot["shinR"] = [3]float64{math.Max(0, -stride) * 0.6, 0, 0}
		pose.hipsY = math.Abs(math.Cos(seconds*3.6)) * 0.008

	case "chop":
		// 斧头从脑后抡到木桩上：举起慢、落下快，靠 beat 的余弦曲线
		strike := beat(seconds, 2.4)
		pose.rot["armR"] = [3]float64{-2.35 + strike*2.7, 0, -0.12}
		pose.rot["foreArmR"] = [3]float64{-0.32 - strike*0.18, 0, 0}
		// 左手扶着木头
		pose.rot["armL"] = [3]float64{-0.55 + strike*0.15, 0, 0.18}
		pose.rot["foreArmL"] = [3]float64{-0.85, 0, 0}
		pose.rot["chest"] = [3]float64{0.1 + strike*0.26, 0.08, 0}
		pose.rot["head"] = [3]float64{0.18 + strike*0.12, 0, 0}
		pose.hipsY = -strike * 0.012
		pose.rot["legL"] = [3]float64{-0.14, 0, 0}
		pose.rot["legR"] = [3]float64{0.14, 0, 0}

	case "quarry":
		// 双手抡镐：举得更高、砸得更沉，上身跟着带一点扭腰
		strike := beat(seconds, 2)
		pose.rot["armR"] = [3]float64{-2.6 + strike*2.95, 0, -0.26}
		pose.rot["foreArmR"] = [3]float64{-0.4 - strike*0.15, 0, 0}
		pose.rot["armL"] = [3]float64{-2.45 + strike*2.75, 0, 0.26}
		pose.rot["foreArmL"] = [3]float64{-0.4 - strike*0.15, 0, 0}
		pose.rot["chest"] = [3]float64{0.08 + strike*0.3, -0.1 + strike*0.06, 0}
		pose.rot["head"] = [3]float64{0.24 + strike*0.14, 0, 0}
		pose.hipsY = -strike * 0.016
		pose.rot["legL"] = [3]float64{-0.2, 0, 0}
		pose.rot["legR"] = [3]float64{0.2, 0, 0}

	case "fish":
		// 竿子往前伸着，人跟着水面轻轻起伏；左手搭在竿上
		breathe := math.Sin(seconds * 0.9)
		pose.rot["armR"] = [3]float64{-1.18 + breathe*0.05, 0, -0.16}
		pose.rot["foreArmR"] = [3]float64{-0.3, 0, 0}
		pose.rot["armL"] = [3]float64{-1.02 + breathe*0.04, 0, 0.22}
		pose.rot["foreArmL"] = [3]float64{-0.55, 0, 0}
		pose.rot["chest"] = [3]float64{0.05 + breathe*0.015, 0.04, 0}
		pose.rot["head"] = [3]float64{0.22, breathe * 0.12, 0}
		pose.rot["legL"] = [3]float64{-0.07, 0, 0}
		pose.rot["legR"] = [3]float64{0.07, 0, 0}

	case "harvest", "clay":
		// 右手拎着莓篓 / 铲子垂在身前，左手探进叶丛 / 土丘里一摘一放；头跟着看、上身微微前探
		pick := beat(seconds, 1.9)
		pose.rot["armR"] = [3]float64{-0.3, 0, -0.12}
		pose.rot["foreArmR"] = [3]float64{-0.2, 0, 0}
		pose.rot["armL"] = [3]float64{-0.72 - pick*0.32, 0, 0.2}
		pose.rot["foreArmL"] = [3]float64{-0.4 - pick*0.28, 0, 0}
		pose.rot["chest"] = [3]float64{0.17 + pick*0.05, -0.07 + pick*0.1, 0}
		pose.rot["head"] = [3]float64{0.28, -0.1 + pick*0.05, 0}
		pose.hipsY = -pick * 0.008
		pose.rot["legL"] = [3]float64{-0.09, 0, 0}
		pose.rot["legR"] = [3]float64{0.09, 0, 0}

	default: // build：锤子一下一下敲，左手按着要钉的东西
		strike := beat(seconds, 3.4)
		pose.rot["armR"] = [3]float64{-1.3 + strike*0.95, 0, -0.2}
		pose.rot["foreArmR"] = [3]float64{-0.5 + strike*0.25, 0, 0}
		pose.rot["armL"] = [3]float64{-0.72, 0, 0.24}
		pose.rot["foreArmL"] = [3]float64{-0.72, 0, 0}
		pose.rot["chest"] = [3]float64{0.12 + strike*0.06, 0, 0}
		pose.rot["head"] = [3]float64{0.2 + strike*0.06, 0, 0}
		pose.hipsY = -strike * 0.006
		pose.rot["legL"] = [3]float64{-0.1, 0, 0}
		pose.rot["legR"] = [3]float64{0.1, 0, 0}
	}
	return pose
}
