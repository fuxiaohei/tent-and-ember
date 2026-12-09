package render

// 驮驴动作基准（P4.5-3c）：对位移植 TS test/render/donkeyMount.test.ts 的两个 it()。
// 纯 CPU：摆姿表读关节转角，不开 GPU。

import (
	"math"
	"testing"
)

// donkeyLegs 一头驴当下四条腿骨的转角（TS legAngles 的 read）。
func donkeyLegs(pose donkeyPose) []float64 {
	return []float64{
		pose.rot["legFL"][0],
		pose.rot["legFR"][0],
		pose.rot["legBL"][0],
		pose.rot["legBR"][0],
	}
}

// it«走动时四条腿在迈步、待机不迈腿（动作接错会坏）»
func TestDonkeyWalkAndIdle(t *testing.T) {
	pick := func(action string, grazing bool) [][]float64 {
		// TS legAngles：donkeyRecipe(1) 的驴（bodyY = 0.365 绑定高度）
		first := donkeyPoseOf(action, grazing, false, 0.5, 1.25, 0.75, 0.365)
		second := donkeyPoseOf(action, grazing, false, 1.2, 1.25, 0.75, 0.365)
		return [][]float64{donkeyLegs(first), donkeyLegs(second)}
	}
	walk := pick("walk", false)
	firstHalf, secondHalf := walk[0], walk[1]
	moved := false
	for i, angle := range firstHalf {
		if angle != secondHalf[i] {
			moved = true
		}
	}
	if !moved {
		t.Fatal("走路两帧腿没动")
	}
	big := false
	for _, angle := range firstHalf {
		if math.Abs(angle) > 0.1 {
			big = true
		}
	}
	if !big {
		t.Fatal("走路腿摆不出角度")
	}

	idle := pick("idle", false)[0]
	for _, angle := range idle {
		if math.Abs(angle) >= 0.1 {
			t.Fatalf("待机迈腿了：%v", idle)
		}
	}
	// 啃草也是待机：腿不迈
	grazing := pick("idle", true)[0]
	for _, angle := range grazing {
		if math.Abs(angle) >= 0.1 {
			t.Fatalf("啃草迈腿了：%v", grazing)
		}
	}
}

// it«趴着的驴身子贴地、四蹄折住且不迈步（趴姿接错会坏）»
func TestDonkeyLying(t *testing.T) {
	// TS lieState：lying: true 的挂载，两个时刻各摆一帧
	first := donkeyPoseOf("idle", false, true, 0.5, 1.25, 0.75, 0.365)
	second := donkeyPoseOf("idle", false, true, 1.2, 1.25, 0.75, 0.365)
	legs, legsLater := donkeyLegs(first), donkeyLegs(second)

	onGround := first.bodyY < 0.2 // 站着的身子是 0.365，趴下要贴到 0.2 以下
	folded := true
	for _, angle := range legs {
		if math.Abs(angle) <= 0.8 {
			folded = false
		}
	}
	still := true
	for i, angle := range legs {
		if angle != legsLater[i] {
			still = false
		}
	}
	if !onGround || !folded || !still {
		t.Fatalf("趴姿不对：onGround=%v folded=%v still=%v bodyY=%.3f legs=%v",
			onGround, folded, still, first.bodyY, legs)
	}
}
