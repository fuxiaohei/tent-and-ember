package home

import (
	"testing"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/tokens"
)

// TestStyleConstants 钉 app.css 的 HUD 样式数值（「无截图的样式常量是移植盲区」——
// 照抄进常量块 + 单测逐值钉，P4 review 教训）。对照文件：TS src/styles/app.css。
func TestStyleConstants(t *testing.T) {
	// .home_topleft/.home_topright：top/left/right 24（P9.6 对齐 TS），列内 gap 16
	if hudInset != 24 || columnGap != 16 {
		t.Errorf("角距/列距不对：hudInset=%v columnGap=%v", hudInset, columnGap)
	}
	// .home_time/.home_pop/.home_debug：height 40 / padding 0 14
	if barHeight != 40 || barPadX != 14 {
		t.Errorf("通栏不对：height=%v padX=%v", barHeight, barPadX)
	}
	// .home_sep：width 1 / height 24 / margin 0 12；.home_toolbar-sep margin 0 4
	if sepW != 1 || sepH != 24 || sepMarginX != 12 || toolSepMarginX != 4 {
		t.Errorf("间隔线不对：w=%v h=%v mx=%v toolMx=%v", sepW, sepH, sepMarginX, toolSepMarginX)
	}
	// .home_time-btn 26×26（圆角 8 走 tokens.Radius8）
	if timeBtnSize != 26 {
		t.Errorf("时间栏按钮不对：%v", timeBtnSize)
	}
	// .home_tool 34×34 r9；.home_tool-rate min-width 34 padding 0 7
	if toolSize != 34 || toolRadius != 9 || toolRateMinW != 34 || toolRatePadX != 7 {
		t.Errorf("工具键不对：size=%v radius=%v rateMinW=%v ratePadX=%v", toolSize, toolRadius, toolRateMinW, toolRatePadX)
	}
	// .home_toolbar padding 4 / gap 2
	if toolbarPad != 4 || toolGap != 2 {
		t.Errorf("工具栏不对：pad=%v gap=%v", toolbarPad, toolGap)
	}
	// .home_zoom min-width 52 / padding 0 10 0 12
	if zoomMinW != 52 || zoomPadL != 12 || zoomPadR != 10 {
		t.Errorf("缩放读数不对：minW=%v padL=%v padR=%v", zoomMinW, zoomPadL, zoomPadR)
	}
	// .home_res：padding 10 14 / gap 6；.home_res-item gap 6；.home_res-value min-width 5ch≈42
	if resPadY != 10 || resRowGap != 6 || resGap != 6 || resValueMinW != 42 {
		t.Errorf("资源栏不对：padY=%v rowGap=%v gap=%v valueMinW=%v", resPadY, resRowGap, resGap, resValueMinW)
	}
	// .home_pop-value min-width 3ch≈25；-wide 5ch≈42
	if popValueMinW != 25 || popValueWideMinW != 42 {
		t.Errorf("人口数值不对：%v / %v", popValueMinW, popValueWideMinW)
	}
	// .home_xp-track 64×8 r4；.home_xp-cap width 2 margin-left -1
	if xpTrackW != 64 || xpTrackH != 8 || xpRadius != 4 || xpCapW != 2 || xpCapMargin != -1 {
		t.Errorf("经验条不对：w=%v h=%v r=%v capW=%v capMx=%v", xpTrackW, xpTrackH, xpRadius, xpCapW, xpCapMargin)
	}
	// 经验条配色：底 #e9e5da / 刻度 #b9863f / 填充 #efb64e（tokens.Gold）
	if xpTrackColor != 0xe9e5da || xpCapColor != 0xb9863f || tokens.Gold != 0xefb64e {
		t.Errorf("经验条配色不对：track=%x cap=%x", xpTrackColor, xpCapColor)
	}
	// .home_debug gap 14；.home_pick padding-left 14
	if debugGap != 14 || pickPadX != 14 {
		t.Errorf("调试栏不对：gap=%v pickPad=%v", debugGap, pickPadX)
	}
}

// TestBarPanel 钉通栏卡片底（.home_time 等：白 0.92 + 描边 + 12 圆角）。
// 磨砂（BackdropFilters）已按 P5.4 实机结论去掉：压在 GPU 场景层上时采样区
// 不被圆角裁切，深色底会出现内灰块与圆角外白边——这里反向钉住，防它偷偷回来。
func TestBarPanel(t *testing.T) {
	s := barPanel()
	if uint32(s.Background) != 0xffffffeb { // rgba(255,255,255,0.92) ≈ eb
		t.Errorf("底色不对：%x", uint32(s.Background))
	}
	if len(s.BackdropFilters) != 0 {
		t.Errorf("覆盖层面板不该挂磨砂（实机会在圆角外冒白边）：%v", s.BackdropFilters)
	}
	if s.BorderWidth != 1 || s.BorderColor != core.RGB(tokens.Border) {
		t.Errorf("描边不对：w=%v color=%x", s.BorderWidth, s.BorderColor)
	}
	if s.CornerRadius != tokens.Radius12 {
		t.Errorf("圆角不对：%v", s.CornerRadius)
	}
}

// TestStripEdgeStyles 钉坞钮联排的位置角（dockStrip 的 stripEdge/stripStyle）：
// 首钮圆左角、末钮圆右角、中间全方角；除首钮外 -1px 共边。中间段曾四角全圆
// （CornerRadii 全零回退 CornerRadius，实机抓包），这里钉死。
func TestStripEdgeStyles(t *testing.T) {
	must := func(name string, got, want core.Corners) {
		t.Helper()
		if got != want {
			t.Errorf("%s 角 %v ≠ %v", name, got, want)
		}
	}
	round := tokens.Radius12
	first := stripEdge(true, false)
	if first.Margin.Left != 0 {
		t.Errorf("首钮不该有共边 margin：%v", first.Margin)
	}
	must("首钮", first.CornerRadii, core.Corners{TopLeft: round, BottomLeft: round})
	mid := stripEdge(false, false)
	if mid.Margin.Left != -1 {
		t.Errorf("非首钮该 -1px 共边：%v", mid.Margin)
	}
	must("中段", mid.CornerRadii, core.Corners{})
	last := stripEdge(false, true)
	must("末钮", last.CornerRadii, core.Corners{TopRight: round, BottomRight: round})

	// stripStyle 必须清全角（buildPanel 默认 CornerRadius 12 会盖住分角）
	s := stripStyle(false, mid)
	if s.CornerRadius != 0 {
		t.Errorf("stripStyle 没清全角：%v", s.CornerRadius)
	}
	must("中段（stripStyle）", s.CornerRadii, core.Corners{})
}

// TestBuildDockStyleConstants 钉 .home_build-* / .home_progress 段（P5.4-1）。
func TestBuildDockStyleConstants(t *testing.T) {
	// .home_build-card width 176 / padding 14 28 12 / gap 8
	if buildCardW != 176 || buildCardPadT != 14 || buildCardPadX != 28 || buildCardPadB != 12 || buildCardGap != 8 {
		t.Errorf("建造卡不对：w=%v pad=%v/%v/%v gap=%v", buildCardW, buildCardPadT, buildCardPadX, buildCardPadB, buildCardGap)
	}
	// .home_build-icon 72×72 / padding 11 / border-radius 16（mark 48）
	if buildIconBox != 72 || buildIconPad != 11 || buildIconRadius != 16 || buildMarkSize != 48 {
		t.Errorf("图标框不对：box=%v pad=%v radius=%v mark=%v", buildIconBox, buildIconPad, buildIconRadius, buildMarkSize)
	}
	// .home_build-toolbar height 44 / padding 0 16 / gap 6
	if buildToolbarH != 44 || buildToolbarPadX != 16 || buildToolbarGap != 6 {
		t.Errorf("Build 钮不对：h=%v padX=%v gap=%v", buildToolbarH, buildToolbarPadX, buildToolbarGap)
	}
	// .home_build-menu width 600 / padding 8；.home_build-items gap 4
	if buildMenuW != 600 || buildMenuPad != 8 || buildItemsGap != 4 {
		t.Errorf("选择框不对：w=%v pad=%v itemsGap=%v", buildMenuW, buildMenuPad, buildItemsGap)
	}
	// .home_build-item padding 16 16 18 / gap 6；分隔线 1 宽 14 边距
	if buildItemPadT != 16 || buildItemPadX != 16 || buildItemPadB != 18 || buildItemGap != 6 {
		t.Errorf("小画不对：pad=%v/%v/%v gap=%v", buildItemPadT, buildItemPadX, buildItemPadB, buildItemGap)
	}
	if buildDividerW != 1 || buildDividerMarginY != 14 || buildDividerColor != 0xececef {
		t.Errorf("分隔线不对：w=%v my=%v color=%x", buildDividerW, buildDividerMarginY, buildDividerColor)
	}
	// .home_build-item-blurb min-height 38；读数网格 gap 8 10 / min-height 16
	if buildBlurbMinH != 38 || buildWorkersRowGap != 8 || buildWorkersColGap != 10 || buildWorkersMinH != 16 {
		t.Errorf("读数网格不对：blurbMinH=%v rowGap=%v colGap=%v minH=%v", buildBlurbMinH, buildWorkersRowGap, buildWorkersColGap, buildWorkersMinH)
	}
	// .home_build-tabs gap 4 / margin-top 6；tab 34 高 8 圆角
	if buildTabsGap != 4 || buildTabsMarginT != 6 || buildTabH != 34 || buildTabRadius != 8 {
		t.Errorf("分页条不对：gap=%v mt=%v h=%v radius=%v", buildTabsGap, buildTabsMarginT, buildTabH, buildTabRadius)
	}
	// .home_build-hint：左右内距 10、定高 34（自适应高的框实机会削字，P5.4）、弹层间距 6
	if buildHintPadX != 10 || buildHintH != 34 || buildPopupGap != 6 {
		t.Errorf("放置提示不对：padX=%v h=%v popupGap=%v", buildHintPadX, buildHintH, buildPopupGap)
	}
	// .home_progress 44×44 / 环 36（r15 描边 3 外沿落框内）
	if progressSize != 44 || progressRing != 36 {
		t.Errorf("进度环不对：size=%v ring=%v", progressSize, progressRing)
	}
	// 窄窗贸易坞限高 / 工具架三列（v0.4.8）
	if tradeNarrowBreakpoint != 900 || tradeNarrowReserved != 442 || tileSupplyColumns != 3 {
		t.Errorf("v0.4.8 面板断点不对：%v/%v/%v", tradeNarrowBreakpoint, tradeNarrowReserved, tileSupplyColumns)
	}
}

// TestBubbleStyleConstants 钉 .home_bubble 段（P5.4）。
func TestBubbleStyleConstants(t *testing.T) {
	// .home_bubble max-width 260 / padding 7 12 / gap 6 / radius 10 / 图标 15
	if bubbleMaxW != 260 || bubblePadY != 7 || bubblePadX != 12 || bubbleGap != 6 || bubbleRadius != 10 || bubbleIconSize != 15 {
		t.Errorf("气泡不对：maxW=%v pad=%v/%v gap=%v radius=%v icon=%v", bubbleMaxW, bubblePadY, bubblePadX, bubbleGap, bubbleRadius, bubbleIconSize)
	}
	// .home_bubble-people/-wood 变体：gap 5 / padding 6 11
	if bubbleMiniGap != 5 || bubbleMiniPadY != 6 || bubbleMiniPadX != 11 {
		t.Errorf("气泡小号变体不对：gap=%v pad=%v/%v", bubbleMiniGap, bubbleMiniPadY, bubbleMiniPadX)
	}
	// 落点盒：宽 260 居中对 x、高 80 底对 y-6（translate(-50%,-100%)-6px 的显式化）
	anchor := bubbleAnchorStyle(833, 670)
	if anchor.Width != core.Pt(bubbleAnchorW) || anchor.Height != core.Pt(bubbleAnchorH) {
		t.Errorf("气泡落点盒不对：w=%v h=%v", anchor.Width, anchor.Height)
	}
	if anchor.Left != core.Pt(833-bubbleAnchorW/2) || anchor.Top != core.Pt(670-6-bubbleAnchorH) {
		t.Errorf("气泡落点不对：left=%v top=%v", anchor.Left, anchor.Top)
	}
	// BUBBLE_MS 1800
	if bubbleKeep.Milliseconds() != 1800 {
		t.Errorf("气泡停留时长不对：%v", bubbleKeep)
	}
}

// TestLoadModalStyles 钉载入弹窗常量（app.css .home_modal 一族 + .save_slot-title）。
func TestLoadModalStyles(t *testing.T) {
	// .home_modal z-index --z-modal 100；.home_modal-card 420 / padding 24 / gap 14 / r16
	if modalZ != 100 || modalCardW != 420 || modalPad != 24 || modalGap != 14 || modalCardRadius != 16 {
		t.Errorf("弹窗壳不对：z=%v w=%v pad=%v gap=%v r=%v", modalZ, modalCardW, modalPad, modalGap, modalCardRadius)
	}
	// .home_modal-confirm gap 8
	if modalHintGap != 8 {
		t.Errorf("确认行间距不对：%v", modalHintGap)
	}
	// .save_slot-title：20px/700（tokens.SizeHead 20 / WeightBold）
	if tokens.SizeHead != 20 {
		t.Errorf("弹窗标题字号不对：%v", tokens.SizeHead)
	}
}
