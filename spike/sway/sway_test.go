package main

// P0.4 spike 无头验证：两条管线都在画、盒子在动、对比截图落盘。
// 截图是 ADR-001 的视觉证据（左右两片树 + 中间行走盒）。

import (
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

// TestMain 把测试接到平台主线程（-target 实机必需）。
func TestMain(m *testing.M) {
	nsgotest.Main(m)
}

func startSway(t *testing.T, opts ...nsgotest.Option) (*nsgotest.App, *swayRenderer) {
	t.Helper()
	var r *swayRenderer
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		node := Root(cx)
		r = lastSwayRenderer
		return node
	}, append([]nsgotest.Option{nsgotest.Size(640, 400), nsgotest.ManualFrames()}, opts...)...)
	app.Advance(time.Millisecond)
	if r == nil || !r.ready() || r.frames == 0 {
		t.Fatalf("渲染器未在画：ready=%v frames=%d", r != nil && r.ready(), r.frames)
	}
	return app, r
}

func TestSwayBothPipelinesDrawAndVillagerWalks(t *testing.T) {
	app, r := startSway(t)
	img, err := app.GPUReadPixels("id:sway-gpu")
	if err != nil {
		t.Fatalf("GPUReadPixels: %v", err)
	}
	b := img.Bounds()
	lit := func(x0, x1 int) int {
		n := 0
		for y := b.Min.Y + b.Dy()/5; y < b.Max.Y-b.Dy()/5; y++ {
			for x := b.Min.X + x0; x < b.Min.X+x1; x++ {
				if img.RGBAAt(x, y).A > 32 {
					n++
				}
			}
		}
		return n
	}
	w := b.Dx()
	if left := lit(0, w/3); left < 50 {
		t.Errorf("左片（方案 A）着色像素过少：%d", left)
	}
	if right := lit(2*w/3, w); right < 50 {
		t.Errorf("右片（方案 B）着色像素过少：%d", right)
	}
	// 盒子行走 = 模型矩阵在动：帧推进
	before := r.frames
	for i := 0; i < 20; i++ {
		app.Advance(16 * time.Millisecond)
	}
	if r.frames <= before {
		t.Fatal("帧未推进")
	}
	t.Logf("frames=%d patchA_tris=%d patchB_tris=%d box_tris=%d", r.frames, r.patchA.Triangles(), r.patchB.triangles, r.box.triangles)
}

// TestSwayComparisonScreenshot 在实机目标落盘对比截图（人工核对两方案视觉差异）。
func TestSwayComparisonScreenshot(t *testing.T) {
	var r *swayRenderer
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		node := Root(cx)
		r = lastSwayRenderer
		return node
	}, nsgotest.Size(960, 600))
	for i := 0; i < 100 && (r == nil || r.frames < 10); i++ {
		app.Advance(50 * time.Millisecond)
	}
	if r == nil || r.frames < 10 {
		t.Fatalf("真实显示帧未推进：%d frames", r.frames)
	}
	app.Screenshot("spike-sway")
	t.Logf("frames=%d", r.frames)
}
