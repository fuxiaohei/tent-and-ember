package sim

// buildmotion_test.go 镜像 TS test/core/buildMotion.test.ts（90 行，6 case）：
// 施工时间轴——窗前 / 退场后看不见，窗后落定，建完停一拍再倒序拆场。

import (
	"math"
	"testing"
)

func TestBuildMotionEnterPose(t *testing.T) {
	grow := BuildEnter{Kind: BuildEnterGrow, At: 0.2, Span: 0.2}
	// 窗前与退场后不可见，窗内渐进，窗后落定
	before := BonePoseAt(grow, 0.19)
	if before.Visible {
		t.Fatalf("窗前不该可见：%+v", before)
	}
	// 揭开线在地面起步：骨架先全须全尾地立着
	if before.Reveal != 0 {
		t.Fatalf("窗前揭开线 = %v want 0", before.Reveal)
	}
	until := 0.6
	withUntil := grow
	withUntil.Until = &until
	if !BonePoseAt(withUntil, 0.59).Visible {
		t.Fatal("until 前该可见")
	}
	if BonePoseAt(withUntil, 0.6).Visible {
		t.Fatal("until 处该不可见")
	}
	mid := BonePoseAt(grow, 0.3)
	if !mid.Visible {
		t.Fatal("窗内该可见")
	}
	if mid.ScaleY <= 0 || mid.ScaleY >= 1 {
		t.Fatalf("窗内 scaleY = %v 想在 (0,1)", mid.ScaleY)
	}
	if BonePoseAt(grow, 0.4) != BuildSettled {
		t.Fatal("窗后该落定")
	}
	if BonePoseAt(grow, 1) != BuildSettled {
		t.Fatal("进度 1 该落定")
	}

	// 零时长的窗一到就落定
	if BonePoseAt(BuildEnter{Kind: BuildEnterPop, At: 0.5, Span: 0}, 0.5) != BuildSettled {
		t.Fatal("零时长窗该落定")
	}
}

func TestBuildMotionFallLiftPop(t *testing.T) {
	drop, tilt := 0.2, 0.2
	enter := BuildEnter{Kind: BuildEnterFall, At: 0, Span: 1, Drop: &drop, Tilt: &tilt}
	// 落下是加速下落、落地压扁回弹、途中倾角摆正；升起是负抬升；弹出三向缩放
	dropping := BonePoseAt(enter, 0.3)
	if dropping.Lift <= 0 {
		t.Fatalf("下落中 lift = %v 想 >0", dropping.Lift)
	}
	if dropping.ScaleY != 1 {
		t.Fatalf("下落中 scaleY = %v want 1", dropping.ScaleY)
	}
	if dropping.Tilt <= 0 || dropping.Tilt >= 0.2 {
		t.Fatalf("下落中 tilt = %v 想在 (0,0.2)", dropping.Tilt)
	}
	landed := BonePoseAt(enter, 0.65)
	if landed.Lift != 0 {
		t.Fatalf("落地 lift = %v want 0", landed.Lift)
	}
	if landed.ScaleY >= 1 {
		t.Fatalf("回弹压扁 scaleY = %v 想 <1", landed.ScaleY)
	}
	if landed.Tilt != 0 {
		t.Fatalf("落地 tilt = %v want 0", landed.Tilt)
	}

	lift := BonePoseAt(BuildEnter{Kind: BuildEnterLift, At: 0.2, Span: 0.2}, 0.3)
	if lift.Lift >= 0 {
		t.Fatalf("升起 lift = %v 想 <0", lift.Lift)
	}
	pop := BonePoseAt(BuildEnter{Kind: BuildEnterPop, At: 0.2, Span: 0.2}, 0.3)
	if pop.Scale <= 0 {
		t.Fatalf("弹出 scale = %v 想 >0", pop.Scale)
	}
	if pop.ScaleY != pop.Scale {
		t.Fatalf("弹出 scaleY = %v 想 = scale %v", pop.ScaleY, pop.Scale)
	}
	if BonePoseAt(enter, 1) != BuildSettled {
		t.Fatal("落下窗后该落定")
	}
	if BonePoseAt(BuildEnter{Kind: BuildEnterLift, At: 0.2, Span: 0.2}, 0.4) != BuildSettled {
		t.Fatal("升起窗后该落定")
	}
	if BonePoseAt(BuildEnter{Kind: BuildEnterPop, At: 0.2, Span: 0.2}, 0.4) != BuildSettled {
		t.Fatal("弹出窗后该落定")
	}
}

func TestBuildMotionUnfurl(t *testing.T) {
	// 铺开再撑起：前半横向铺开、揭开线压在最低处，后半线往上扫，落定与建成态一致
	enter := BuildEnter{Kind: BuildEnterUnfurl, At: 0, Span: 1}
	spread := BonePoseAt(enter, 0.2)
	if spread.Scale <= 0 || spread.Scale >= 1 {
		t.Fatalf("铺开 scale = %v 想在 (0,1)", spread.Scale)
	}
	if spread.Reveal >= 0.2 {
		t.Fatalf("铺开期揭开线 = %v 想 <0.2", spread.Reveal)
	}
	hoist := BonePoseAt(enter, 0.7)
	if hoist.Scale != 1 {
		t.Fatalf("撑起期 scale = %v want 1", hoist.Scale)
	}
	if hoist.Reveal <= 0.2 || hoist.Reveal >= 1 {
		t.Fatalf("撑起期揭开线 = %v 想在 (0.2,1)", hoist.Reveal)
	}
	if BonePoseAt(enter, 1) != BuildSettled {
		t.Fatal("铺布窗后该落定")
	}

	// 揭开线只往前走：铺布骨退场后线留在顶上，骨架不再露出来
	until := 0.6
	gone := BonePoseAt(BuildEnter{Kind: BuildEnterUnfurl, At: 0.2, Span: 0.2, Until: &until}, 0.7)
	if gone.Visible {
		t.Fatal("退场后不该可见")
	}
	if gone.Reveal != 1 {
		t.Fatalf("退场后揭开线 = %v want 1（只往前走）", gone.Reveal)
	}
}

func TestBuildProgressCycle(t *testing.T) {
	// 建完停一拍、再倒序拆场，一轮之后从头再来
	if BuildProgressOf(0) != 0 {
		t.Fatalf("t=0 进度 = %v want 0", BuildProgressOf(0))
	}
	if BuildProgressOf(6) != 1 {
		t.Fatalf("t=6 进度 = %v want 1（停在 1）", BuildProgressOf(6))
	}
	// 拆场段：进度越过 1，但只走一小段
	tear := BuildProgressOf(5.5 + 2.5 + 0.3)
	if tear <= 1 || tear > 1+TearDown {
		t.Fatalf("拆场进度 = %v 想在 (1, %v]", tear, 1+TearDown)
	}
	// 一轮 8.75 秒之后回到起点
	if math.Abs(BuildProgressOf(8.75+1)-BuildProgressOf(1)) > 1e-12 {
		t.Fatalf("循环不闭合：%v vs %v", BuildProgressOf(8.75+1), BuildProgressOf(1))
	}
}
