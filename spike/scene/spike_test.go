package main

// P0.3 spike 的无头验证（nsgotest）：
//
//  1. 透明清屏：gpu.View 未画到的角落像素 alpha ≈ 0（判据 1 的 GPU 侧证据）；
//     截图存档供人工核对窗口底色（品红）是否透出（判据 1 的合成侧证据）。
//  2. 场景真实绘制：中心区域有足够多的非空像素与颜色数（顶点色 unlit 管线工作）。
//  3. 500 mesh 压测帧能推进且无 GPU 错误（判据 2 的正确性部分；帧率以实机 dev 运行为准）。

import (
	"image/color"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

// transparentPixel 判定像素「未画到」：headless 读到 alpha≈0 的清屏；
// 实机目标读到的是合成后的窗口底色（品红 magenta）。两者都是判据 1 的通过证据。
func transparentPixel(c color.RGBA) bool {
	if c.A <= 16 {
		return true
	}
	abs := func(v int) int { return max(v, -v) }
	return abs(int(c.R)-255) < 32 && int(c.G) < 32 && abs(int(c.B)-255) < 32
}

type spikeRun struct {
	app *nsgotest.App
	r   *renderer
}

// TestMain 把测试接到平台主线程（-target 实机运行必需；headless 无害）。
func TestMain(m *testing.M) {
	nsgotest.Main(m)
}

func startSpike(t *testing.T, opts ...nsgotest.Option) spikeRun {
	t.Helper()
	var r *renderer
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		node := Root(cx)
		// Root 内部构造 renderer；测试里通过包级钩子取回它。
		r = lastRenderer
		return node
	}, append([]nsgotest.Option{nsgotest.Size(480, 300), nsgotest.ManualFrames()}, opts...)...)
	app.Advance(time.Millisecond)
	if r == nil || !r.ready() || r.frames == 0 {
		t.Fatalf("renderer 未在画：ready=%v frames=%d", r != nil && r.ready(), r.frames)
	}
	return spikeRun{app: app, r: r}
}

func TestSpikeTransparentClearAndVertexColorScene(t *testing.T) {
	s := startSpike(t)
	img, err := s.app.GPUReadPixels("id:spike-gpu")
	if err != nil {
		t.Fatalf("GPUReadPixels: %v", err)
	}
	b := img.Bounds()
	total := b.Dx() * b.Dy()

	// 判据 1（GPU 侧/合成侧）：左上角落（无几何）应透明或透出窗口底色（品红）。
	corner := img.RGBAAt(b.Min.X+4, b.Min.Y+4)
	if !transparentPixel(corner) {
		t.Errorf("左上角落像素不透明且非底色（RGBA=%v）：清屏 alpha 0 未生效，透明判据不过", corner)
	}

	// 顶点色 unlit 管线工作：画面中心有大量着色像素与多种颜色。
	colors := map[[3]uint8]bool{}
	lit := 0
	for y := b.Min.Y + b.Dy()/4; y < b.Max.Y-b.Dy()/4; y++ {
		for x := b.Min.X + b.Dx()/4; x < b.Max.X-b.Dx()/4; x++ {
			c := img.RGBAAt(x, y)
			if c.A > 32 {
				lit++
				colors[[3]uint8{c.R, c.G, c.B}] = true
			}
		}
	}
	if lit < total/16 {
		t.Errorf("中心区域着色像素过少：%d/%d", lit, total)
	}
	if len(colors) < 24 {
		t.Errorf("中心区域颜色数过少：%d（顶点色/面明暗未生效？）", len(colors))
	}

	// 合成侧证据：整窗截图存档，人工核对品红底色透出（判据 1）。
	s.app.Screenshot("spike-transparent")

	if s.r.meshes != 502 {
		t.Errorf("mesh 数 = %d，期望 502（地面+森林+500 建筑）", s.r.meshes)
	}
	t.Logf("scene: %d meshes · %d tris · %d frames drawn", s.r.meshes, s.r.tris, s.r.frames)
}

func TestSpikeFiveHundredMeshesKeepDrawing(t *testing.T) {
	s := startSpike(t)
	before := s.r.frames
	for i := 0; i < 30; i++ {
		s.app.Advance(16 * time.Millisecond)
	}
	if s.r.frames <= before {
		t.Fatalf("500 mesh 场景停帧：%d → %d", before, s.r.frames)
	}
	img, err := s.app.GPUReadPixels("id:spike-gpu")
	if err != nil {
		t.Fatalf("GPUReadPixels: %v", err)
	}
	// 深度测试在工作：画面不应是纯色清屏。
	b := img.Bounds()
	distinct := map[[3]uint8]bool{}
	for y := b.Min.Y; y < b.Max.Y; y += 2 {
		for x := b.Min.X; x < b.Max.X; x += 2 {
			c := img.RGBAAt(x, y)
			distinct[[3]uint8{c.R, c.G, c.B}] = true
		}
	}
	if len(distinct) < 16 {
		t.Errorf("帧内容颜色过少：%d", len(distinct))
	}
}

// TestSpikeCompositeScreenshotAndTransparency 在实机目标（-target macos 等）上
// 用真实显示帧跑，抓整窗合成截图：人工核对品红底色从 gpu.View 未画区域透出（判据 1）。
// 不用 ManualFrames（那是 headless 专属），两种目标都能跑。
func TestSpikeCompositeScreenshotAndTransparency(t *testing.T) {
	var r *renderer
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		node := Root(cx)
		r = lastRenderer
		return node
	}, nsgotest.Size(640, 400))
	for i := 0; i < 100 && (r == nil || r.frames < 10); i++ {
		app.Advance(50 * time.Millisecond)
	}
	if r == nil || r.frames < 10 {
		t.Fatalf("真实显示帧未推进：%d frames", r.frames)
	}
	img, err := app.GPUReadPixels("id:spike-gpu")
	if err != nil {
		t.Fatalf("GPUReadPixels: %v", err)
	}
	b := img.Bounds()
	corner := img.RGBAAt(b.Min.X+4, b.Min.Y+4)
	if !transparentPixel(corner) {
		t.Errorf("合成视角左上角不透明且非底色（RGBA=%v）：透明判据不过", corner)
	}
	app.Screenshot("spike-transparent")
	t.Logf("frames=%d meshes=%d tris=%d", r.frames, r.meshes, r.tris)
}
