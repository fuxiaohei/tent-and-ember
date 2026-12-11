package home

import (
	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/tokens"
)

// 页内样式（app.css .home_topleft/.home_time/.home_res/.home_pop/.home_debug/
// .home_toolbar 段提炼；共用令牌走 internal/ui/tokens）。
// 数值出处随注释——「屏幕样式表照抄进常量块 + 单测逐值钉」，见 style_test.go。
//
// 行高口径：TS 的 line-height:1 不裁字面，NSGo 文本盒会裁（CJK 削顶），
// 统一走 tokens.TextStyle 的 1.3，见 AGENTS.md UI 经验 1。

const (
	// hudInset 是两列贴边距（.home_topleft/.home_topright top/left/right 16）。
	hudInset = 16
	// columnGap 是同列两条栏的间距（gap 16）。
	columnGap = 16

	// barHeight 是通栏高度（.home_time/.home_pop/.home_debug height 40）。
	barHeight = 40
	// barPadX 是通栏左右内距（padding 0 14）。
	barPadX = 14

	// sepW/sepH 是间隔竖线（.home_sep width 1 / height 24）。
	sepW = 1
	sepH = 24
	// sepMarginX 是时间栏间隔线的左右外距（.home_sep margin 0 12）。
	sepMarginX = 12
	// toolSepMarginX 是工具栏间隔线的左右外距（.home_toolbar-sep margin 0 4）。
	toolSepMarginX = 4

	// timeBtnSize 是时间栏小按钮（.home_time-btn 26×26）。
	timeBtnSize = 26
	// toolSize 是工具栏按钮（.home_tool 34×34）。
	toolSize = 34
	// toolRadius 是工具栏按钮圆角（.home_tool border-radius 9；令牌表无 9）。
	toolRadius = 9
	// toolRateMinW/toolRatePadX 是倍率键（.home_tool-rate min-width 34 / padding 0 7）。
	toolRateMinW = 34
	toolRatePadX = 7
	// toolGap 是工具栏按钮间距（gap 2）。
	toolGap = 2
	// toolbarPad 是工具栏内距（.home_toolbar padding 4）。
	toolbarPad = 4

	// zoomMinW/zoomPadL/zoomPadR 是缩放读数格（.home_zoom min-width 52 / padding 0 10 0 12）。
	zoomMinW = 52
	zoomPadL = 12
	zoomPadR = 10

	// resGap 是资源段内部间距（.home_res-item gap 6）。
	resGap = 6
	// resRowGap 是资源栏两行的间距（.home_res gap 6）。
	resRowGap = 6
	// resPadY 是资源栏上下内距（.home_res padding 10 14）。
	resPadY = 10
	// resValueMinW 是资源数值定宽（.home_res-value min-width 5ch ≈ 42pt，ch 按 Baloo 2 数字宽折算）。
	resValueMinW = 42
	// popValueMinW/popValueWideMinW 是人口数值定宽（.home_pop-value min-width 3ch ≈ 25pt；-wide 5ch ≈ 42pt）。
	popValueMinW     = 25
	popValueWideMinW = 42

	// xpTrackW/xpTrackH/xpRadius 是经验条（.home_xp-track 64×8 / border-radius 4）。
	xpTrackW = 64
	xpTrackH = 8
	xpRadius = 4
	// xpCapW/xpCapMargin 是上限刻度（.home_xp-cap width 2 / margin-left -1 / top bottom -1）。
	xpCapW      = 2
	xpCapMargin = -1

	// debugGap 是调试栏段间距（.home_debug gap 14）。
	debugGap = 14
	// pickPadX 是调试栏下拉段的左分隔（.home_pick padding-left 14 + border-left 1）。
	pickPadX = 14
)

// 经验条配色（.home_xp-*，金色跟星标一套）。
const (
	xpTrackColor uint32 = 0xe9e5da // 条底
	xpCapColor   uint32 = 0xb9863f // 上限刻度
)

// xpDimColor 是刻度右侧压暗区（.home_xp-dim rgba(140, 98, 57, 0.16)）。
var xpDimColor = core.RGBA(0x8c6239, 0.16)

// barPanel 是通栏卡片底（.home_time/.home_res/.home_pop/.home_debug/.home_toolbar：
// 白 0.92 + blur 6 + 描边 #d4d4d8 + 12 圆角 + 不选文字）。
func barPanel() core.Style {
	return core.Style{
		Background:      core.RGBA(0xffffff, 0.92),
		BackdropFilters: []core.Filter{core.Blur(6)},
		BorderWidth:     1,
		BorderColor:     core.RGB(tokens.Border),
		CornerRadius:    tokens.Radius12,
		UserSelect:      core.UserSelectNone,
	}
}

// sepNode 是段间竖线（.home_sep / .home_toolbar-sep）。
func sepNode(marginX core.Points) core.Node {
	return core.View{Style: core.Style{
		Width:      core.Pt(sepW),
		Height:     core.Pt(sepH),
		Margin:     core.Symmetric(0, marginX),
		Background: core.RGB(tokens.BorderSoft),
	}}
}

// nameText 是 15px/600 名字/数值标签（.home_time-name/.home_time-value/-date 一族）。
func nameText() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(tokens.TextStrong))
	s.WhiteSpace = core.WhiteSpaceNoWrap
	return s
}

// tabularText 是 15px/600 表格数字（font-variant-numeric: tabular-nums）。
func tabularText() core.Style {
	s := nameText()
	s.FontVariant = core.FontTabularNums
	return s
}

// mutedIconText 是 15px 弱化文字（.home_time-clock/.home_stat-weather）。
func mutedIconText() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextMuted))
	s.WhiteSpace = core.WhiteSpaceNoWrap
	return s
}

// timeBtnStyle 是时间栏 26px 小按钮（.home_time-btn + hover）。
func timeBtnStyle() core.Style {
	s := core.Style{
		Width:          core.Pt(timeBtnSize),
		Height:         core.Pt(timeBtnSize),
		CornerRadius:   tokens.Radius8,
		Color:          core.RGB(tokens.TextMuted),
		Cursor:         core.CursorPointer,
		AlignItems:     core.AlignCenter,
		JustifyContent: core.JustifyCenter,
	}
	s.Hover = &core.Style{Background: core.RGB(tokens.HoverBg), Color: core.RGB(tokens.TextStrong)}
	return s
}

// toolStyle 是工具栏 34px 按钮（.home_tool + hover/active）。
// 边框恒 1px 但透明（.home_tool border: 1px solid transparent）——引擎里
// BorderColor=0 是「用文字色」，不写就会给每个按钮画灰框（P5.3 实测）。
func toolStyle() core.Style {
	s := core.Style{
		Width:          core.Pt(toolSize),
		Height:         core.Pt(toolSize),
		BorderWidth:    1,
		BorderColor:    core.RGBA(0xffffff, 0), // transparent
		CornerRadius:   toolRadius,
		Color:          core.RGB(tokens.TextMuted),
		Cursor:         core.CursorPointer,
		AlignItems:     core.AlignCenter,
		JustifyContent: core.JustifyCenter,
	}
	s.Hover = &core.Style{Background: core.RGB(tokens.HoverBg), Color: core.RGB(tokens.TextStrong)}
	return s
}

// toolActive 是选中态（.home_tool-active：底 + 描边 + 深墨）。
func toolActive(s core.Style) core.Style {
	s.Background = core.RGB(tokens.HoverBg)
	s.BorderColor = core.RGB(tokens.TextFaint)
	s.Color = core.RGB(tokens.TextBody)
	s.Hover = &core.Style{
		Background:  core.RGB(tokens.HoverBg),
		BorderColor: core.RGB(tokens.TextFaint),
		Color:       core.RGB(tokens.TextBody),
	}
	return s
}
