package render

// host_test.go：宿主页冒烟（nsgotest 无头）——
// ①gpu.View 透明清屏真的透（P0.3 判据 1 的生产路径复验）；
// ②CreateScene 收尾报一次初始缩放（TS createHexGridScene 的 notifyZoom 同款）。

import (
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
)

// TestMain 把测试接到平台主线程（-target 实机必需，同 spike/season）。
func TestMain(m *testing.M) {
	nsgotest.Main(m)
}

// TestHostTransparentClear：画布清屏 alpha = 0，页面底色透出（TS setClearColor(0, 0)）。
func TestHostTransparentClear(t *testing.T) {
	host := NewHost()
	shape := sim.ShapeMap(sim.GridFrame, 42)
	zooms := make(chan float64, 4)
	scene, err := host.CreateScene(game.SceneOptions{
		Grid:         &shape,
		OnZoomChange: func(zoom float64) { zooms <- zoom },
	})
	if err != nil {
		t.Fatalf("CreateScene：%v", err)
	}
	defer scene.Dispose()
	// 驱动层 CapturePhoto 按匿名接口断言场景具备 Capture（照片快门）。
	if _, ok := scene.(interface{ Capture(func([]byte, error)) }); !ok {
		t.Fatal("CreateScene 返回场景未实现 Capture：照片快门会报「scene 不支持截图」")
	}
	select {
	case zoom := <-zooms:
		if zoom != 1 {
			t.Errorf("初始缩放 %v ≠ 1", zoom)
		}
	default:
		t.Error("CreateScene 没报初始缩放（TS notifyZoom 同款）")
	}

	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return host.Node(cx)
	}, nsgotest.Size(800, 500))
	for i := 0; i < 5; i++ {
		app.Advance(16 * time.Millisecond)
	}
	img, err := app.GPUReadPixels("id:scene-gpu")
	if err != nil {
		t.Fatalf("GPUReadPixels：%v", err)
	}
	bounds := img.Bounds()
	for y := bounds.Min.Y; y < bounds.Max.Y; y++ {
		for x := bounds.Min.X; x < bounds.Max.X; x++ {
			if a := img.RGBAAt(x, y).A; a != 0 {
				t.Fatalf("(%d,%d) alpha = %d ≠ 0：清屏不透明", x, y, a)
			}
		}
	}
	t.Logf("透明清屏 ✓（%dx%d 全部 alpha=0）", bounds.Dx(), bounds.Dy())
}
