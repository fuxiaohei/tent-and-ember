package start

import (
	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/tokens"
)

// 页内样式（app.css .start_* / .save_slot_* 段提炼；共用令牌走 internal/ui/tokens）。
// 数值出处随注释——「屏幕样式表照抄进常量块 + 单测逐值钉」，见 start_test.go。

// 果冻底两态（.start_card-primary / .start_go：linear-gradient(180deg, …)）。
var (
	goGradient      = core.LinearGradient(180, core.RGB(0x74a76c), core.RGB(tokens.AccentMid))            // #74a76c→#5c8f56
	goGradientHover = core.LinearGradient(180, core.RGB(tokens.AccentHover), core.RGB(tokens.AccentSoft)) // #7caf74→#62965c
)

// 阴影（app.css 整句照抄）。
var (
	// .start_card-primary：底边厚度 + 浮起
	shadowCardPrimary = mustShadow("0 4px 0 #44663d, 0 10px 18px rgba(74, 112, 67, 0.22)")
	// .start_card-primary:active：按下去陷一下
	shadowCardPrimaryDown = mustShadow("0 1px 0 #44663d, 0 4px 10px rgba(74, 112, 67, 0.2)")
	// .start_card-active：一道绿圈
	shadowCardActive = mustShadow("0 4px 0 #44663d, 0 0 0 3px rgba(74, 112, 67, 0.3)")
	// .start_card-primary:active.start_card-active
	shadowCardActiveDown = mustShadow("0 1px 0 #44663d, 0 0 0 3px rgba(74, 112, 67, 0.3)")
	// .home_toast / 浮层
	shadowToast = mustShadow("0 10px 24px rgba(0, 0, 0, 0.08)")
)

func mustShadow(css string) []core.BoxShadow {
	out, err := core.ParseBoxShadows(css)
	if err != nil {
		panic("start: 阴影 CSS 解析失败：" + css + "：" + err.Error())
	}
	return out
}

// glassPanel 是半透明磨砂面板（.start_panel：rgba(255,255,255,0.8) + blur 8）。
func glassPanel() core.Style {
	return core.Style{
		Background: core.RGBA(0xffffff, 0.8),
		// 磨砂：backdrop-filter: blur(8px)
		BackdropFilters: []core.Filter{core.Blur(8)},
		BorderWidth:     1,
		BorderColor:     core.RGBA(tokens.Border, 0.8), // rgba(212,212,216,0.8)
		CornerRadius:    tokens.Radius16,
	}
}

// slideCard 是左栏卡片底（.start_card：白 0.92 + 描边 + 14 圆角）。
// 过渡取 0.15s 主速（TS 混合时长：background/border/shadow .15s + transform .12s，
// 单 Transition 只能一个 Duration，账本 23）。
func slideCard() core.Style {
	return core.Style{
		Background:   core.RGBA(0xffffff, 0.92),
		BorderWidth:  1,
		BorderColor:  core.RGB(tokens.Border),
		CornerRadius: tokens.Radius14,
		Transition:   tokens.TransHover(),
	}
}

// fadeLabel 是 15px/600 灰标签（.start_seed-label / .start_name-label / .save_slot-label 一族）。
func fadeLabel() core.Style {
	return tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(tokens.TextMuted))
}

// smallText 是 15px 常规弱化文字（.save_slot-date / .start_loading-text 一族）。
func smallText(color uint32) core.Style {
	return tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(color))
}
