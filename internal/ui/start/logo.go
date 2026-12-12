package start

import (
	_ "embed"
	"sync"
	"time"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/widgets"
)

// LogoSVG 是启动页 logo（tools/bake-icons 烘 StartLogo.tsx 的产物，
// 含 app.css 的 .start_logo-text 标题字样式；浮动动画见 LogoNode）。
//
//go:embed logo.svg
var logoData []byte

var (
	logoOnce sync.Once
	logoSVG  *core.SVG
)

// Logo 取 logo 文档（320×172 画框）。
func Logo() *core.SVG {
	logoOnce.Do(func() {
		logoSVG = core.MustParseSVG(logoData)
	})
	return logoSVG
}

// LogoNode 画 logo：按宽度等比（画框 320×172）。悬浮动画（CSS .start_logo-float
// start-logo-float 4s ease-in-out infinite alternate：translateY 0→-3px）。
func LogoNode(cx *core.Scope, width core.Points) core.Node {
	float := core.NewMotion(cx, nil)
	widgets.LoopMotion(cx, float, core.MotionSpec{
		Tracks: []core.MotionTrack{{Channel: core.MotionTranslateY, Stops: core.Stops(0, -3)}},
		Timing: core.KeyframeTiming{Duration: 4 * time.Second, Easing: core.BezierEasing(core.EaseInOut),
			Iterations: core.Forever, Direction: core.PlayAlternate},
	})
	return core.SVGView{
		SVG: Logo(),
		Style: core.Style{
			Width:    core.Pt(width),
			Height:   core.Pt(width * 172 / 320),
			Animated: float.Style(),
		},
	}
}
