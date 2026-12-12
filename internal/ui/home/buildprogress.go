package home

// buildprogress.go：工地头顶的建造进度（TS BuildProgress 57 行）。
//
// 挂点：Hud 的头顶标记层（siteprogress.go）——那里每帧拿世界读模型里的
// sites[].progress 与锚点，直接调 BuildProgress 画。
//
// 外圈一道圆环（浅灰底 + 苔绿弧），中间一把锤子；进度来自世界读模型
// （view().sites[].progress），这里只负责画。锤子抡动 = core.Motion 关键帧
//（5.7-2，Motion 建在 Hud 长命作用域防相位跳变）。
//
// 挂点是头顶标记层（siteMarkers，5.8）的活：本组件收 x/y 与 progress，
// 画一张 44×44 的圆气泡（TS .home_progress absolute 定位 + translate 抬头）。

import (
	"fmt"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// progressRingSVG 是进度环文档（TS BuildProgress 的 36×36 SVG 段）：
// 半径 15、描边 3，外沿正好落在框内；进度为 0 不画弧（round 线帽会在
// 12 点留一个点，TS <Show when={progress > 0.004}> 同款门控）。
//
// 按 1% 分档缓存：进度连续变、每次都要重解析 SVG 太贵；而位移（镜头动）
// 会让整组每帧重建，缓存后每顿只剩一次查表。
func progressRingSVG(progress float64) *core.SVG {
	bucket := int(progress*100 + 0.5)
	if bucket < 0 {
		bucket = 0
	}
	if bucket > 100 {
		bucket = 100
	}
	if ring, ok := progressRingCache[bucket]; ok {
		return ring
	}
	p := float64(bucket) / 100
	arc := ""
	if p > 0.004 {
		circumference := 2 * 3.141592653589793 * 15
		arc = fmt.Sprintf(
			`<circle cx="18" cy="18" r="15" fill="none" stroke="#7f9c74" stroke-width="3" stroke-linecap="round" stroke-dasharray="%g %g" transform="rotate(-90 18 18)"/>`,
			p*circumference, circumference)
	}
	ring := core.MustParseSVG([]byte(fmt.Sprintf(
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" fill="none" stroke="#e4e4e7" stroke-width="3"/>%s</svg>`,
		arc)))
	progressRingCache[bucket] = ring
	return ring
}

// progressRingCache 是 1% 分档的进度环文档（UI 全在 app goroutine，不加锁）。
var progressRingCache = map[int]*core.SVG{}

// BuildProgress 画工地头顶的进度气泡（TS .home_progress：44×44 白圆 +
// 36×36 环 + 锤子）。x/y 是屏幕点位（头顶标记层给），progress 0~1。
func BuildProgress(progress float64, x, y float64, hammer *core.Motion) core.Node {
	return core.View{
		TestID: "hud-build-progress",
		Label:  buildProgressAria(), // 读屏名（TS strings.build.building）
		Style: core.Style{
			Position:       core.Absolute,
			Left:           core.Pt(core.Points(x) - progressSize/2),
			Top:            core.Pt(core.Points(y) - progressSize - 6), // translate(-50%,-100%) translateY(-6)
			Width:          core.Pt(progressSize),
			Height:         core.Pt(progressSize),
			BorderWidth:    1,
			BorderColor:    core.RGB(tokens.Border),
			CornerRadius:   tokens.RadiusPill,
			Background:     core.RGBA(0xffffff, 0.96),
			Shadows:        tokens.ShadowPanel,
			AlignItems:     core.AlignCenter,
			JustifyContent: core.JustifyCenter,
			PointerEvents:  core.PointerEventsNone,
		},
		Children: []core.Node{
			core.SVGView{
				SVG:   progressRingSVG(progress),
				Style: core.Style{Width: core.Pt(progressRing), Height: core.Pt(progressRing)},
			},
			// 锤子压在环心（inset 0 居中；抡动动画 = core.Motion 关键帧，5.7-2）
			core.View{
				Style: core.Style{
					Position:       core.Absolute,
					Top:            core.Pt(0),
					Right:          core.Pt(0),
					Bottom:         core.Pt(0),
					Left:           core.Pt(0),
					AlignItems:     core.AlignCenter,
					JustifyContent: core.JustifyCenter,
					Animated:       hammer.Style(),
				},
				Children: []core.Node{icons.Icon("Hammer", 18)},
			},
		},
	}
}

// buildProgressAria 是进度环的读屏名（TS strings.build.building）。
func buildProgressAria() string { return i18n.T().Build.Building }
