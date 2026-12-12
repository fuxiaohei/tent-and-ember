package main

// icon_bake_test.go：应用图标烘焙（资产工具，非行为测试）。
//
// 把 assets/Icon.svg（源）渲染成 assets/Icon.png（1024²，nsgo.yaml `icon.png` 用它，
// macOS .icns / Windows .ico 由构建从 PNG 生成）。默认 skip；
// `TINY_TOWN_BAKE_ICON=1 go tool nsgo test -target macos -run TestBakeAppIcon ./cmd/tiny-town` 才跑。
//
// 为什么要圆角遮罩：Capture 是不透明窗口内容，SVG 的圆角外透明角落在截图里是窗口底色；
// 按 7/32 圆角率（224/1024，与 assets/Icon.svg / TS favicon.svg 同值）几何抠回透明。

import (
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"os"
	"path/filepath"
	"runtime"
	"testing"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

const (
	iconSize   = 1024 // 交付尺寸（macOS 图标主档）
	iconRadius = 224  // 圆角率 7/32 × 1024（favicon.svg 同款）
)

// TestBakeAppIcon 渲染 Icon.svg → Icon.png（角上抠透明 + 2:1 缩到 1024²）。
func TestBakeAppIcon(t *testing.T) {
	if os.Getenv("TINY_TOWN_BAKE_ICON") == "" {
		t.Skip("图标烘焙：TINY_TOWN_BAKE_ICON=1 才跑（产物 assets/Icon.png）")
	}
	svgPath := repoPath(t, "assets", "Icon.svg")
	svgData, err := os.ReadFile(svgPath)
	if err != nil {
		t.Fatalf("读图标源 %s：%v", svgPath, err)
	}
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return core.SVGView{
			SVG: core.MustParseSVG(svgData),
			Style: core.Style{
				Width:  core.Pt(iconSize),
				Height: core.Pt(iconSize),
			},
		}
	}, nsgotest.Size(iconSize, iconSize))
	app.Settle()
	img := app.Capture()
	if img == nil {
		t.Fatal("Capture 返回 nil")
	}

	// 拷进 RGBA，把圆角方框外的像素抠成全透明（预乘 alpha：A=0 则 RGB=0）
	b := img.Bounds()
	live := image.NewRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	draw.Draw(live, live.Bounds(), img, b.Min, draw.Src)
	scale := float64(b.Dx()) / iconSize
	maskRoundCorners(live, scale)

	// 2:1 盒式缩到交付尺寸（Retina 截图是 2048²）
	out := live
	if scale != 1 {
		out = boxDownscale(live, int(scale))
	}

	outPath := repoPath(t, "assets", "Icon.png")
	file, err := os.Create(outPath)
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	if err := png.Encode(file, out); err != nil {
		t.Fatal(err)
	}
	t.Logf("图标烘焙完成：%s（%d²）", outPath, out.Bounds().Dx())
}

// repoPath 按测试文件位置定仓库根（nsgo test 的 CWD 不是包目录，不能用相对路径）。
func repoPath(t *testing.T, parts ...string) string {
	t.Helper()
	_, file, _, _ := runtime.Caller(0)
	elems := append([]string{filepath.Dir(file), "..", ".."}, parts...)
	return filepath.Clean(filepath.Join(elems...))
}

// maskRoundCorners 按 7/32 圆角率把方框四角抠透明（scale 是设备像素/图标像素比）。
func maskRoundCorners(img *image.RGBA, scale float64) {
	size := float64(iconSize) * scale
	r := float64(iconRadius) * scale
	for y := 0; y < img.Bounds().Dy(); y++ {
		for x := 0; x < img.Bounds().Dx(); x++ {
			if insideRoundRect(float64(x)+0.5, float64(y)+0.5, size, r) {
				continue
			}
			img.SetRGBA(x, y, color.RGBA{})
		}
	}
}

// insideRoundRect 圆角方框命中：中带直进，四角看与角心距离。
func insideRoundRect(x, y, size, r float64) bool {
	if x >= r && x <= size-r || y >= r && y <= size-r {
		return true
	}
	cx, cy := r, r
	if x > size-r {
		cx = size - r
	}
	if y > size-r {
		cy = size - r
	}
	dx, dy := x-cx, y-cy
	return dx*dx+dy*dy <= r*r
}

// boxDownscale 整数倍盒式降采样（2:1 时每 2×2 取均值）。
func boxDownscale(src *image.RGBA, factor int) *image.RGBA {
	w, h := src.Bounds().Dx()/factor, src.Bounds().Dy()/factor
	dst := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			var r, g, b, a int
			for oy := 0; oy < factor; oy++ {
				for ox := 0; ox < factor; ox++ {
					c := src.RGBAAt(x*factor+ox, y*factor+oy)
					r += int(c.R)
					g += int(c.G)
					b += int(c.B)
					a += int(c.A)
				}
			}
			n := factor * factor
			dst.SetRGBA(x, y, color.RGBA{uint8(r / n), uint8(g / n), uint8(b / n), uint8(a / n)})
		}
	}
	return dst
}
