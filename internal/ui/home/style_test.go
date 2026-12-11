package home

import (
	"testing"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/tokens"
)

// TestStyleConstants 钉 app.css 的 HUD 样式数值（「无截图的样式常量是移植盲区」——
// 照抄进常量块 + 单测逐值钉，P4 review 教训）。对照文件：TS src/styles/app.css。
func TestStyleConstants(t *testing.T) {
	// .home_topleft/.home_topright：top/left/right 16，列内 gap 16
	if hudInset != 16 || columnGap != 16 {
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

// TestBarPanel 钉通栏卡片底（.home_time 等：白 0.92 + blur 6 + 描边 + 12 圆角）。
func TestBarPanel(t *testing.T) {
	s := barPanel()
	if uint32(s.Background) != 0xffffffeb { // rgba(255,255,255,0.92) ≈ eb
		t.Errorf("底色不对：%x", uint32(s.Background))
	}
	if len(s.BackdropFilters) != 1 {
		t.Fatalf("磨砂不对：%v", s.BackdropFilters)
	}
	if s.BorderWidth != 1 || s.BorderColor != core.RGB(tokens.Border) {
		t.Errorf("描边不对：w=%v color=%x", s.BorderWidth, s.BorderColor)
	}
	if s.CornerRadius != tokens.Radius12 {
		t.Errorf("圆角不对：%v", s.CornerRadius)
	}
}
