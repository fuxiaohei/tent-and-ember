package start

import (
	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/tokens"
)

// 页内样式（app.css .start_* / .save_slot_* 段提炼；共用令牌走 internal/ui/tokens）。
// 数值出处随注释——「屏幕样式表照抄进常量块 + 单测逐值钉」，见 start_test.go。

// 果冻底两态（.start_go 仍沿用旧绿渐变；.start_card-primary 已换 brand-pine 实色）。
var (
	goGradient      = core.LinearGradient(180, core.RGB(0x74a76c), core.RGB(tokens.AccentMid))            // #74a76c→#5c8f56
	goGradientHover = core.LinearGradient(180, core.RGB(tokens.AccentHover), core.RGB(tokens.AccentSoft)) // #7caf74→#62965c
)

// v0.4.8 品牌色在启动页里的混色字面量（TS color-mix 结果）：
// side 渐变尾 = grass 22% + paper 78%；主卡 hover = pine 86% + paper 14%。
var (
	brandSideEnd   = core.RGB(0xecefe0)
	brandPineHover = core.RGB(0x69825e)
)

// brandWoodBorder 是 color-mix(in srgb, var(--brand-wood) N%, transparent)。
func brandWoodBorder(alpha float32) core.Color { return core.RGBA(tokens.BrandWood, alpha) }

// 阴影（app.css 整句照抄）。
var (
	// .start_card-primary：底边厚度 + 浮起（v0.4.8 brand-ink/pine）
	shadowCardPrimary = mustShadow("0 4px 0 #3f4a36, 0 10px 18px rgba(82, 111, 70, 0.22)")
	// .start_card-primary:active：按下去陷一下（TS 仍留旧绿色底缘）
	shadowCardPrimaryDown = mustShadow("0 1px 0 #44663d, 0 4px 10px rgba(74, 112, 67, 0.2)")
	// .start_card-active：一道 pine 圈
	shadowCardActive = mustShadow("0 4px 0 #3f4a36, 0 0 0 3px rgba(82, 111, 70, 0.3)")
	// .start_card-primary:active.start_card-active
	shadowCardActiveDown = mustShadow("0 1px 0 #3f4a36, 0 0 0 3px rgba(82, 111, 70, 0.3)")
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

// glassPanel 是半透明磨砂面板（v0.4.8 .start_panel：paper 82% + wood 30% 描边 + blur 8）。
func glassPanel() core.Style {
	return core.Style{
		Background: core.RGBA(tokens.BrandPaper, 0.82),
		// 磨砂：backdrop-filter: blur(8px)
		BackdropFilters: []core.Filter{core.Blur(8)},
		BorderWidth:     1,
		BorderColor:     brandWoodBorder(0.30),
		CornerRadius:    tokens.Radius16,
		MaxWidth:        core.Pct(100),
	}
}

// slideCard 是左栏卡片底（v0.4.8 .start_card：paper 92% + wood 30% 边 + 14 圆角）。
func slideCard() core.Style {
	return core.Style{
		Background:   core.RGBA(tokens.BrandPaper, 0.92),
		BorderWidth:  1,
		BorderColor:  brandWoodBorder(0.30),
		CornerRadius: tokens.Radius14,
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

// startSubtitleStyle 是中文副标题（.start_subtitle：15px/600 · 木杆棕 · 字距 6px）。
func startSubtitleStyle() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(tokens.BrandWood))
	s.TextAlign = core.TextAlignCenter
	s.LetterSpacingEm = 6.0 / float32(tokens.SizeBody)
	s.Margin = core.Edges{Bottom: 6}
	return s
}

// startTaglineStyle 是宣传语（.start_tagline：17px · 木杆棕 · 居中）。
func startTaglineStyle() core.Style {
	s := tokens.TextStyle(tokens.SizeName, tokens.WeightRegular, core.RGB(tokens.BrandWood))
	s.TextAlign = core.TextAlignCenter
	s.Margin = core.Edges{Bottom: tokens.Space8}
	return s
}

// startGuideStyle 是右栏引导胶囊（v0.4.8 .start_guide：paper 90% + wood 25% 边 + 木杆棕字）。
func startGuideStyle() core.Style {
	return core.Style{
		Direction:    core.Row,
		Padding:      core.Symmetric(tokens.Space8, tokens.Space16),
		BorderWidth:  1,
		BorderColor:  brandWoodBorder(0.25),
		CornerRadius: tokens.RadiusPill,
		Background:   core.RGBA(tokens.BrandPaper, 0.90),
	}
}

// startGuideTextStyle 是引导句文字（18px 常规 · brand-wood）。
func startGuideTextStyle() core.Style {
	return tokens.TextStyle(tokens.SizeTitle, tokens.WeightRegular, core.RGB(tokens.BrandWood))
}
