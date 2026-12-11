package start

import (
	_ "embed"
	"sync"

	"github.com/nsgo-dev/nsgo/core"
)

// LogoSVG 是启动页 logo（tools/bake-icons 烘 StartLogo.tsx 的产物，
// 含 app.css 的 .start_logo-text 标题字样式；浮动动画归 5.7）。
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

// LogoNode 画 logo：按宽度等比（画框 320×172）。
func LogoNode(width core.Points) core.Node {
	return core.SVGView{
		SVG: Logo(),
		Style: core.Style{
			Width:  core.Pt(width),
			Height: core.Pt(width * 172 / 320),
		},
	}
}
