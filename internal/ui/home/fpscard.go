package home

// fpscard.go（P9.4）：顶部居中 HUD 的性能 card（TS pages/home/FpsCard）——
// 第一行 FPS + drawcall，分隔线下面第二行三角形数。

import (
	"fmt"
	"math"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
)

// FpsCardData 是性能卡的数据面（TS SceneStats 的展示字段）。
type FpsCardData struct {
	FPS       float64
	DrawCalls int
	Triangles int
}

// FpsCard 两行性能卡（.home_hub-card .home_fpscard）。
func FpsCard(data FpsCardData) core.Node {
	_ = i18n.T()
	stat := func(icon, value string) core.Node {
		return core.View{Style: cardRowStyle(), Children: []core.Node{
			icons.Icon(icon, 16),
			core.Text{Content: value, Style: cardValueStyle()},
		}}
	}
	return core.View{
		Style:  cardHubStyle(),
		TestID: "hud-fpscard",
		Children: []core.Node{
			core.View{Style: cardRowStyle(), Children: []core.Node{
				stat("Fps", fpsValueText(data.FPS)),
				stat("Drawcall", countValueText(data.DrawCalls)),
			}},
			cardSep(),
			core.View{Style: cardRowStyle(), Children: []core.Node{
				stat("Triangles", triangleValueText(data.Triangles)),
			}},
		},
	}
}

// fpsValueText/countValueText/triangleValueText 是 TS strings/format 的读数口径：
// fps=四舍五入无后缀、count=千分位、triangle=K/M/B 一位小数。
func fpsValueText(v float64) string { return fmt.Sprintf("%.0f", v) }

func countValueText(v int) string {
	s := fmt.Sprintf("%d", v)
	out := []byte{}
	for i, c := range []byte(s) {
		if i > 0 && (len(s)-i)%3 == 0 {
			out = append(out, ',')
		}
		out = append(out, c)
	}
	return string(out)
}

func triangleValueText(v int) string {
	f := float64(v)
	switch {
	case f >= 1e9:
		return fmt.Sprintf("%.1fB", f/1e9)
	case f >= 1e6:
		return fmt.Sprintf("%.1fM", f/1e6)
	case f >= 1e3:
		return fmt.Sprintf("%.1fK", f/1e3)
	}
	return fmt.Sprintf("%.0f", math.Round(f))
}
