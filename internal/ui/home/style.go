package home

import (
	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/widgets"

	"tiny-town-go/internal/ui/tokens"
)

// 页内样式（app.css .home_topleft/.home_time/.home_res/.home_pop/.home_debug/
// .home_toolbar 段提炼；共用令牌走 internal/ui/tokens）。
// 数值出处随注释——「屏幕样式表照抄进常量块 + 单测逐值钉」，见 style_test.go。
//
// 行高口径：TS 的 line-height:1 不裁字面，NSGo 文本盒会裁（CJK 削顶），
// 统一走 tokens.TextStyle 的 1.3，见 AGENTS.md UI 经验 1。

const (
	// hudInset 是两列贴边距（TS .home_topleft/.home_topright top/left/right 24，P9.6 对齐）。
	hudInset = 24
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
		Background:   core.RGBA(0xffffff, 0.92),
		BorderWidth:  1,
		BorderColor:  core.RGB(tokens.Border),
		CornerRadius: tokens.Radius12,
		UserSelect:   core.UserSelectNone,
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
	s.FocusVisible = tokens.FocusRing(tokens.Focus, 1) // :focus-visible #94a3b8 offset 1（.home_time-btn）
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
	s.FocusVisible = tokens.FocusRing(tokens.FocusMuted, 1) // :focus-visible #a1a1aa offset 1（.home_tool）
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

// —— 建造区（P5.4-1，app.css .home_build-* / .home_progress 段）——

const (
	// buildPopupGap 是弹层之间 / 弹层到建造行的间距（.home_build-popups gap 6；
	// 到行距 = absolute bottom: calc(100% + 6) 的 6）。
	buildPopupGap = 6
	// buildHintPadX 是放置提示左右内距（.home_build-hint padding 0 10）。
	// buildHintH 是定高（P5.4 实测：自适应高的文本盒会削字，定高锁死度量）。
	buildHintPadX = 10
	buildHintH    = 34
	// hintTextMinH 是提示文字的盒高托底（15pt × 1.5 行盒 ≈ 22.5，取 25 留余量）。
	hintTextMinH = 25

	// buildCardW 是建造卡宽（.home_build-card width 176）。
	buildCardW = 176
	// buildCardPadT/buildCardPadX/buildCardPadB 是建造卡内距（padding 14 28 12）。
	buildCardPadT = 14
	buildCardPadX = 28
	buildCardPadB = 12
	// buildCardGap 是建造卡内容间距（flex gap 8）。
	buildCardGap = 8

	// buildIconBox/buildIconPad/buildIconRadius 是图标框（.home_build-icon
	// 72×72 / padding 11 / border-radius 16；mark 48 + 11×2 + 1×2 = 72）。
	buildIconBox    = 72
	buildIconPad    = 11
	buildIconRadius = 16
	// buildMarkSize 是建筑小画（TS BUILDING_MARKS size 48）。
	buildMarkSize = 48

	// buildToolbarH/buildToolbarPadX 是 Build 钮（.home_build-toolbar height 44 / padding 0 16）。
	buildToolbarH    = 44
	buildToolbarPadX = 16
	// buildToolbarGap 是 Build 钮内图标与字的间距（gap 6）。
	buildToolbarGap = 6

	// buildMenuW/buildMenuPad 是建造选择框（.home_build-menu width 600 / padding 8）。
	buildMenuW   = 600
	buildMenuPad = 8
	// buildItemsGap 是一页小画的间距（.home_build-items gap 4）。
	buildItemsGap = 4
	// buildItemPadT/buildItemPadX/buildItemPadB 是小画内距（padding 16 16 18）。
	buildItemPadT = 16
	buildItemPadX = 16
	buildItemPadB = 18
	// buildItemGap 是小画内容间距（flex gap 6）。
	buildItemGap = 6
	// buildDividerW/buildDividerMarginY 是小画分隔线（width 1 / margin 14 0）。
	buildDividerW       = 1
	buildDividerMarginY = 14
	// buildDividerColor 是分隔线色（.home_build-divider background #ececef；
	// 令牌表无此色，页内自留）。
	buildDividerColor = 0xececef
	// buildBlurbMinH 是简介两行定高（.home_build-item-blurb min-height 38）。
	buildBlurbMinH = 38

	// buildWorkersRowGap/buildWorkersColGap 是读数网格的行列距（gap 8 10）。
	buildWorkersRowGap = 8
	buildWorkersColGap = 10
	// buildWorkersMinH 是读数网格定高（min-height 16）。
	buildWorkersMinH = 16
	// buildPeopleGap 是住房/工位图标与数字的间距（.home_build-people gap 6）。
	buildPeopleGap = 6
	// buildCostGap 是成本项图标与数字的间距（.home_build-cost gap 4）。
	buildCostGap = 4

	// buildTabsGap/buildTabsMarginT 是分页条（gap 4 / margin-top 6）。
	buildTabsGap     = 4
	buildTabsMarginT = 6
	// buildTabH/buildTabRadius 是分页键（height 34 / border-radius 8）。
	buildTabH      = 34
	buildTabRadius = 8

	// tradeNarrowBreakpoint/tradeNarrowReserved 是窄窗贸易坞限高：
	// @media (max-width: 900px) .home_trade-menu { max-height: calc(100vh - 442px); overflow-y: auto }
	tradeNarrowBreakpoint = 900
	tradeNarrowReserved   = 442
	// tileSupplyColumns 是工具架三格的列数（.home_tile-supply-row grid 3 列）。
	tileSupplyColumns = 3

	// progressSize 是工地头顶气泡（.home_progress 44×44）。
	progressSize = 44
	// progressRing 是进度环画框（.home_progress-ring 36×36；r15 描边 3 外沿正好落框内）。
	progressRing = 36
)

// buildPanel 是建造区面板底（.home_build-card/-menu/-toolbar 共用：白底 0.92~0.94
// + 毛玻璃 + 描边）。
func buildPanel(alpha float32) core.Style {
	return core.Style{
		Background:   core.RGBA(0xffffff, alpha),
		BorderWidth:  1,
		BorderColor:  core.RGB(tokens.Border),
		CornerRadius: tokens.Radius12,
	}
}

// buildHintStyle 是放置提示胶囊（.home_build-hint）：与按钮同一套面板视觉
// （半透明白 + 毛玻璃 + 同描边/圆角），只是形是胶囊、高定死 34。
//
// 定高（有意偏差，P5.4 实测）：TS 是 padding 撑高的自适应胶囊，但实机里
// 「高度交给内容」的文本盒会偶发削底/发灰（同屏定高按钮从不犯）——锁死盒高，
// 视觉与按钮保持一致。
func buildHintStyle() core.Style {
	s := buildPanel(0.92) // 与 .home_build-toolbar 同一个底
	s.Height = core.Pt(buildHintH)
	s.CornerRadius = tokens.RadiusPill
	s.Padding = core.Symmetric(0, buildHintPadX) // 竖向定高，交给居中对齐
	s.AlignItems = core.AlignCenter
	s.JustifyContent = core.JustifyCenter
	s.PointerEvents = core.PointerEventsNone
	return s
}

// buildCardStyle 是建造卡（.home_build-card + hover + active）。
func buildCardStyle(active bool) core.Style {
	s := buildPanel(0.92)
	s.Width = core.Pt(buildCardW)
	s.Padding = core.Edges{Top: buildCardPadT, Right: buildCardPadX, Bottom: buildCardPadB, Left: buildCardPadX}
	s.Direction = core.Column
	s.AlignItems = core.AlignCenter
	s.Gap = buildCardGap
	s.Color = core.RGB(tokens.TextMuted)
	s.Cursor = core.CursorPointer
	s.PointerEvents = core.PointerEventsOn
	s.Hover = &core.Style{BorderColor: core.RGB(tokens.TextFaint), Background: core.RGB(0xffffff)}
	if active {
		s.BorderColor = core.RGB(tokens.TextFaint)
		s.Background = core.RGB(tokens.HoverBg)
		s.Hover = &core.Style{BorderColor: core.RGB(tokens.TextFaint), Background: core.RGB(tokens.HoverBg)}
	}
	return s
}

// buildToolbarStyle 是 Build 钮（.home_build-toolbar + hover + aria-expanded）。
func buildToolbarStyle(open bool) core.Style {
	s := buildPanel(0.92)
	s.Height = core.Pt(buildToolbarH)
	s.Padding = core.Symmetric(0, buildToolbarPadX)
	s.Direction = core.Row
	s.AlignItems = core.AlignCenter
	s.Gap = buildToolbarGap
	s.Color = core.RGB(tokens.TextStrong)
	s.Cursor = core.CursorPointer
	s.PointerEvents = core.PointerEventsOn
	s.Hover = &core.Style{Background: core.RGB(0xffffff)}
	if open {
		// 展开态：深底白字（aria-expanded='true'）
		s.Background = core.RGB(tokens.TextStrong)
		s.BorderColor = core.RGB(tokens.TextStrong)
		s.Color = core.RGB(0xffffff)
		s.Hover = &core.Style{Background: core.RGB(tokens.TextStrong)}
	}
	return s
}

// buildMenuStyle 是建造选择框（.home_build-menu）。
func buildMenuStyle() core.Style {
	s := buildPanel(0.94)
	s.Width = core.Pt(buildMenuW)
	s.Padding = core.Symmetric(buildMenuPad, buildMenuPad)
	s.Direction = core.Column
	s.Gap = buildTabsMarginT
	s.Shadows = tokens.ShadowModal
	s.PointerEvents = core.PointerEventsOn
	return s
}

// buildItemStyle 是菜单小画（.home_build-item + hover/pressed/disabled）。
func buildItemStyle(pressed, disabled bool) core.Style {
	s := core.Style{
		// 边框恒 1px 但透明（CSS border: 1px solid transparent）——
		// BorderColor=0 是「用文字色」（P5.3 教训）。
		BorderWidth:   1,
		BorderColor:   core.RGBA(0xffffff, 0),
		CornerRadius:  tokens.Radius12,
		Padding:       core.Edges{Top: buildItemPadT, Right: buildItemPadX, Bottom: buildItemPadB, Left: buildItemPadX},
		Direction:     core.Column,
		AlignItems:    core.AlignCenter,
		Gap:           buildItemGap,
		PointerEvents: core.PointerEventsOn,
		// flex: 1 1 0（TS .home_build-item）：四张小画等宽平铺——不给 basis 0
		// 就按内容分宽，读数多的那座会更宽（P5.4 实测）。
		FlexGrow:   1,
		FlexShrink: core.Shrink(1), // TS flex: 1 1 0（NSGo 默认 FlexShrink=0，缺了会被简介长文撑宽）
		FlexBasis:  core.Pt(0),
	}
	if disabled {
		// 点不动，也不跟着亮（CSS :disabled 只换光标）
		s.Cursor = core.CursorDefault
		return s
	}
	s.Cursor = core.CursorPointer
	s.Hover = &core.Style{BorderColor: core.RGB(tokens.Border), Background: core.RGB(0xffffff)}
	if pressed {
		s.BorderColor = core.RGB(tokens.TextFaint)
		s.Background = core.RGB(tokens.HoverBg)
		s.Hover = &core.Style{BorderColor: core.RGB(tokens.TextFaint), Background: core.RGB(tokens.HoverBg)}
	}
	return s
}

// buildTabStyle 是分页键（.home_build-tab + aria-selected）。
func buildTabStyle(selected bool) core.Style {
	s := core.Style{
		Height:         core.Pt(buildTabH),
		CornerRadius:   buildTabRadius,
		Color:          core.RGB(tokens.TextMuted),
		Cursor:         core.CursorPointer,
		AlignItems:     core.AlignCenter,
		JustifyContent: core.JustifyCenter,
		PointerEvents:  core.PointerEventsOn,
	}
	s.Hover = &core.Style{Background: core.RGB(tokens.HoverBg)}
	if selected {
		s.Background = core.RGB(tokens.TextStrong)
		s.Color = core.RGB(0xffffff)
		s.Hover = &core.Style{Background: core.RGB(tokens.TextStrong)}
	}
	return s
}

// —— 气泡（P5.4，app.css .home_bubble 段）——

const (
	// bubbleMaxW/bubblePadY/bubblePadX/bubbleGap 是气泡胶囊（.home_bubble
	// max-width 260 / padding 7 12 / gap 6）。
	bubbleMaxW   = 260
	bubblePadY   = 7
	bubblePadX   = 12
	bubbleGap    = 6
	bubbleRadius = 10 // .home_bubble border-radius 10
	// bubbleMiniPadY/bubbleMiniPadX/bubbleMiniGap 是人口/采集小号变体（gap 5 / padding 6 11）。
	bubbleMiniPadY = 6
	bubbleMiniPadX = 11
	bubbleMiniGap  = 5
	// bubbleIconSize 是气泡图标（TS size 15）。
	bubbleIconSize = 15
	// bubbleAnchorW/bubbleAnchorH 是气泡的落点盒（宽 320 容得下英文长句换行；
	// 底对齐 y-6，多余的高度在胶囊上方不可见）。
	bubbleAnchorW = 320
	bubbleAnchorH = 120
)

// bubbleAnchorStyle 是气泡的落点盒：宽 320 居中对 x、高 120 底对 y-6——
// 胶囊流内落盒底中点，就是 translate(-50%,-100%)-6px 的效果。
// （TS .home_bubble 直接 absolute+transform 居中；NSGo 里「Absolute + 内容自适应
// + Transform」的组合实测不出画，故拆成显式盒 + 流内胶囊，见 bubbleNode。）
func bubbleAnchorStyle(x, y core.Points) core.Style {
	return core.Style{
		Position:       core.Absolute,
		Left:           core.Pt(x - bubbleAnchorW/2),
		Top:            core.Pt(y - 6 - bubbleAnchorH),
		Width:          core.Pt(bubbleAnchorW),
		Height:         core.Pt(bubbleAnchorH),
		Direction:      core.Row,
		AlignItems:     core.AlignEnd,
		JustifyContent: core.JustifyCenter,
		PointerEvents:  core.PointerEventsNone,
	}
}

// bubbleStyle 是气泡胶囊（.home_bubble + -people/-wood/-shortage 变体）。
func bubbleStyle(kind string) core.Style {
	mini := kind == BubblePeople || kind == BubbleGather
	padY, padX, gap := core.Points(bubblePadY), core.Points(bubblePadX), core.Points(bubbleGap)
	if mini {
		padY, padX, gap = bubbleMiniPadY, bubbleMiniPadX, bubbleMiniGap
	}
	s := core.Style{
		Direction:     core.Row,
		AlignItems:    core.AlignCenter,
		Gap:           gap,
		MaxWidth:      core.Pt(bubbleMaxW),
		Padding:       core.Symmetric(padY, padX),
		BorderWidth:   1,
		BorderColor:   core.RGB(tokens.Border),
		CornerRadius:  bubbleRadius,
		Background:    core.RGBA(0xffffff, 0.96),
		Shadows:       tokens.ShadowPanel,
		Cursor:        core.CursorPointer,
		PointerEvents: core.PointerEventsOn,
	}
	if kind == BubbleShortage {
		// 缺粮/缺柴：淡红底红字（.home_bubble-shortage）
		s.BorderColor = core.RGB(tokens.DangerSoft)
		s.Background = core.RGBA(0xfff7f7, 0.96)
	}
	return s
}

// bubbleTextStyle 是气泡文字（15px；人口/采集 600 表格数字不换行；其余允许换行——
// 英文长原因（"Needs a lumber camp next door"）超过 260 会裁，TS 是 max-width 换行）。
func bubbleTextStyle(kind string) core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextStrong))
	if kind == BubblePeople || kind == BubbleGather {
		s.FontWeight = tokens.WeightSemiBold
		s.FontVariant = core.FontTabularNums
		s.WhiteSpace = core.WhiteSpaceNoWrap
	}
	if kind == BubbleShortage {
		s.Color = core.RGB(tokens.Danger)
	}
	return s
}

// langDropdown 是语种下拉（从退役的 timebar.go 迁入，P9.4）。
func langDropdown(open *core.Signal[bool], mutex func()) core.Node {
	return widgets.LangSelect(widgets.DropdownData{
		TestID:   "hud-lang",
		Variant:  widgets.VariantCompact,
		Open:     open,
		OnToggle: mutex,
	})
}

func seasonIconName(season sim.SeasonKind) string {
	switch season {
	case "spring":
		return "Sprout"
	case "summer":
		return "Sun"
	case "autumn":
		return "Leaf"
	case "winter":
		return "Snow"
	}
	return "Hex"
}

// 保存反馈态与天气自动档（从退役的 timebar.go 迁入，P9.4）。
const (
	SaveFlashIdle   = "idle"
	SaveFlashSaved  = "saved"
	SaveFlashFailed = "failed"
	WeatherAuto     = "auto"
	WeatherPaused   = "paused"
)
