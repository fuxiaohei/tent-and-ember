package main

import (
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

// TestV048FaviconAndBrandAssets 验证 v0.4.8 品牌静态资源：
// favicon.svg 16/32px 可渲染出图（写 out/favicon-16.png / -32.png 供目检），
// 分享卡与启动背景资源就位、nsgo.yaml 的展示名与 Web 元信息已换新。
func TestV048FaviconAndBrandAssets(t *testing.T) {
	root := repoPath(t)
	favicon, err := os.ReadFile(filepath.Join(root, "assets", "favicon.svg"))
	if err != nil {
		t.Fatalf("读 favicon.svg：%v", err)
	}
	faviconText := string(favicon)
	for _, need := range []string{"#f6f5f2", "#cad89f", "#dbd3bf", "#d1a547", "#9c704f", "#bf563c"} {
		if !strings.Contains(faviconText, need) {
			t.Errorf("favicon.svg 缺品牌色 %s", need)
		}
	}
	if strings.Contains(faviconText, "Tiny Town") {
		t.Error("favicon.svg 含旧名")
	}
	svg := core.MustParseSVG(favicon)
	outDir := filepath.Join(root, "cmd", "tiny-town", "out")
	if err := os.MkdirAll(outDir, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, size := range []int{16, 32} {
		d := core.NewDrawing(nsgotest.PlatformTextEngine())
		d.SetFillColor(core.RGB(0xffffff))
		d.BeginPath().Rect(0, 0, float32(size), float32(size)).Fill()
		d.Save()
		svg.Draw(d, core.Size{Width: core.Points(size), Height: core.Points(size)}, core.RGB(0x3f3f46))
		d.Restore()
		img, err := nsgotest.Render(d, core.Size{Width: core.Points(size), Height: core.Points(size)}, 1)
		if err != nil {
			t.Fatalf("favicon %dpx 渲染：%v", size, err)
		}
		if img.Bounds().Dx() != size || img.Bounds().Dy() != size {
			t.Errorf("favicon %dpx 尺寸 = %v", size, img.Bounds().Size())
		}
		// 不是纯白（有品牌图形画出）
		colored := false
		for y := 0; y < img.Bounds().Dy() && !colored; y++ {
			for x := 0; x < img.Bounds().Dx(); x++ {
				r, g, b, _ := img.At(img.Bounds().Min.X+x, img.Bounds().Min.Y+y).RGBA()
				if r>>8 != 255 || g>>8 != 255 || b>>8 != 255 {
					colored = true
					break
				}
			}
		}
		if !colored {
			t.Errorf("favicon %dpx 渲染全白（SVG 没画出来）", size)
		}
		f, err := os.Create(filepath.Join(outDir, "favicon-"+map[int]string{16: "16", 32: "32"}[size]+".png"))
		if err != nil {
			t.Fatal(err)
		}
		_ = png.Encode(f, img)
		_ = f.Close()
	}

	// 启动背景 / og 分享卡 / 应用图标就位
	for _, rel := range []string{
		"assets/start-bg.webp",
		"assets/og-card.webp",
		"assets/Icon.png",
		"cmd/tiny-town/resources/start-bg.webp",
	} {
		info, err := os.Stat(filepath.Join(root, rel))
		if err != nil || info.Size() == 0 {
			t.Errorf("品牌资源缺失 %s：%v", rel, err)
		}
	}
	// nsgo.yaml 展示名与 Web 分享卡配置；产品 Id dev.tent-and-ember.app（D1 P9.0 随上游 tent-and-ember）
	nsgoYAML, err := os.ReadFile(filepath.Join(root, "cmd", "tiny-town", "nsgo.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	for _, need := range []string{"name: Tent & Ember", "id: dev.tent-and-ember.app", "image: ../../assets/og-card.webp", "description:"} {
		if !strings.Contains(string(nsgoYAML), need) {
			t.Errorf("nsgo.yaml 缺 %q", need)
		}
	}
	gameYAML, err := os.ReadFile(filepath.Join(root, "cmd", "tiny-town", "game.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(gameYAML), "name: Tent & Ember") || !strings.Contains(string(gameYAML), "id: dev.tent-and-ember.app") {
		t.Error("game.yaml 展示名/Id 不同步")
	}
}
