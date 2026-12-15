package tokens

// tokens_test.go：样式常量逐值钉（P2 review 教训：屏幕样式表照抄进常量块 +
// 单测逐值钉，无截图的样式常量是移植盲区）。TS app.css 数值变了，这里会红。

import (
	"testing"

	"github.com/nsgo-dev/nsgo/core"
)

func TestColorValues(t *testing.T) {
	colors := []struct {
		name string
		got  core.Color
		want uint32 // 0xRRGGBBAA
	}{
		{"TextBody", core.RGB(TextBody), 0x333333ff},
		{"TextStrong", core.RGB(TextStrong), 0x3f3f46ff},
		{"TextMuted", core.RGB(TextMuted), 0x71717aff},
		{"TextFaint", core.RGB(TextFaint), 0xa1a1aaff},
		{"TextInk", core.RGB(TextInk), 0x18181bff},
		{"Border", core.RGB(Border), 0xd4d4d8ff},
		{"BorderSoft", core.RGB(BorderSoft), 0xe4e4e7ff},
		{"SepLine", core.RGB(SepLine), 0xecececff},
		{"HoverBg", core.RGB(HoverBg), 0xf4f4f5ff},
		{"PageBg", core.RGB(PageBg), 0xeaeaeaff},
		{"Accent", core.RGB(Accent), 0x44663dff},
		{"AccentDeep", core.RGB(AccentDeep), 0x4a7043ff},
		{"AccentMid", core.RGB(AccentMid), 0x5c8f56ff},
		{"AccentSoft", core.RGB(AccentSoft), 0x62965cff},
		{"AccentHover", core.RGB(AccentHover), 0x7caf74ff},
		{"Danger", core.RGB(Danger), 0xb91c1cff},
		{"DangerSoft", core.RGB(DangerSoft), 0xfecacaff},
		{"Warn", core.RGB(Warn), 0xb45309ff},
		{"WarnDeep", core.RGB(WarnDeep), 0xa16207ff},
		{"Gold", core.RGB(Gold), 0xefb64eff},
		{"Focus", core.RGB(Focus), 0x94a3b8ff},
		// v0.4.8 品牌色（只管启动页 / 品牌物料）
		{"BrandCanvas", core.RGB(BrandCanvas), 0xdbd3bfff},
		{"BrandPaper", core.RGB(BrandPaper), 0xf6f5f2ff},
		{"BrandGrass", core.RGB(BrandGrass), 0xcad89fff},
		{"BrandPine", core.RGB(BrandPine), 0x526f46ff},
		{"BrandWood", core.RGB(BrandWood), 0x9c704fff},
		{"BrandEmber", core.RGB(BrandEmber), 0xe0894cff},
		{"BrandFlag", core.RGB(BrandFlag), 0xbf563cff},
		{"BrandInk", core.RGB(BrandInk), 0x3f4a36ff},
		{"BrandGold", core.RGB(BrandGold), 0xd1a547ff},
	}
	for _, c := range colors {
		if uint32(c.got) != c.want {
			t.Errorf("%s = %#08x，want %#08x", c.name, uint32(c.got), c.want)
		}
	}
}

func TestTypeScale(t *testing.T) {
	sizes := []struct {
		name string
		got  core.Points
		want core.Points
	}{
		{"SizeBody", SizeBody, 15},
		{"SizeSm", SizeSm, 16},
		{"SizeName", SizeName, 17},
		{"SizeTitle", SizeTitle, 18},
		{"SizeCard", SizeCard, 19},
		{"SizeHead", SizeHead, 20},
		{"SizeLogo", SizeLogo, 46},
	}
	for _, s := range sizes {
		if s.got != s.want {
			t.Errorf("%s = %v，want %v", s.name, s.got, s.want)
		}
	}
	weights := []struct {
		name string
		got  core.FontWeight
		want core.FontWeight
	}{
		{"WeightRegular", WeightRegular, 400},
		{"WeightMedium", WeightMedium, 500},
		{"WeightSemiBold", WeightSemiBold, 600},
		{"WeightBold", WeightBold, 700},
		{"WeightExtraBold", WeightExtraBold, 800},
	}
	for _, w := range weights {
		if w.got != w.want {
			t.Errorf("%s = %v，want %v", w.name, w.got, w.want)
		}
	}
	lines := []struct {
		name string
		got  float64
		want float64
	}{
		{"LineTight", LineTight, 1},
		{"LineSnug", LineSnug, 1.2},
		{"LineEasy", LineEasy, 1.25},
		{"LineNormal", LineNormal, 1.3},
		{"LineRelaxed", LineRelaxed, 1.35},
		{"LineLoose", LineLoose, 1.5},
	}
	for _, l := range lines {
		if l.got != l.want {
			t.Errorf("%s = %v，want %v", l.name, l.got, l.want)
		}
	}
}

func TestSpaceRadiusZ(t *testing.T) {
	spaces := map[string][2]core.Points{
		"Space2":  {Space2, 2},
		"Space4":  {Space4, 4},
		"Space5":  {Space5, 5},
		"Space6":  {Space6, 6},
		"Space7":  {Space7, 7},
		"Space8":  {Space8, 8},
		"Space10": {Space10, 10},
		"Space12": {Space12, 12},
		"Space14": {Space14, 14},
		"Space16": {Space16, 16},
		"Space24": {Space24, 24},
	}
	for name, v := range spaces {
		if v[0] != v[1] {
			t.Errorf("%s = %v，want %v", name, v[0], v[1])
		}
	}
	radii := map[string][2]core.Points{
		"Radius3":    {Radius3, 3},
		"Radius4":    {Radius4, 4},
		"Radius6":    {Radius6, 6},
		"Radius8":    {Radius8, 8},
		"Radius10":   {Radius10, 10},
		"Radius12":   {Radius12, 12},
		"Radius14":   {Radius14, 14},
		"Radius16":   {Radius16, 16},
		"RadiusPill": {RadiusPill, 999},
	}
	for name, v := range radii {
		if v[0] != v[1] {
			t.Errorf("%s = %v，want %v", name, v[0], v[1])
		}
	}
	zs := map[string][2]int{
		"ZWorld":   {ZWorld, 10},
		"ZHUD":     {ZHUD, 20},
		"ZDock":    {ZDock, 30},
		"ZModal":   {ZModal, 100},
		"ZToast":   {ZToast, 110},
		"ZLoading": {ZLoading, 1000},
	}
	for name, v := range zs {
		if v[0] != v[1] {
			t.Errorf("%s = %v，want %v", name, v[0], v[1])
		}
	}
}

// TestShadows：五句阴影 CSS 整句钉 + 解析产物层数对。
func TestShadows(t *testing.T) {
	if ShadowPanelCSS != "0 3px 10px rgba(0, 0, 0, 0.08)" {
		t.Errorf("ShadowPanelCSS = %q", ShadowPanelCSS)
	}
	if ShadowModalCSS != "0 10px 24px rgba(0, 0, 0, 0.08)" {
		t.Errorf("ShadowModalCSS = %q", ShadowModalCSS)
	}
	if ShadowFloatCSS != "0 8px 20px rgba(24, 24, 27, 0.1)" {
		t.Errorf("ShadowFloatCSS = %q", ShadowFloatCSS)
	}
	if ShadowBtn3CSS != "0 3px 0 #44663d" {
		t.Errorf("ShadowBtn3CSS = %q", ShadowBtn3CSS)
	}
	if ShadowBtn1CSS != "0 1px 0 #44663d" {
		t.Errorf("ShadowBtn1CSS = %q", ShadowBtn1CSS)
	}
	for name, s := range map[string][]core.BoxShadow{
		"ShadowPanel": ShadowPanel,
		"ShadowModal": ShadowModal,
		"ShadowFloat": ShadowFloat,
		"ShadowBtn3":  ShadowBtn3,
		"ShadowBtn1":  ShadowBtn1,
	} {
		if len(s) != 1 {
			t.Errorf("%s 解析出 %d 层，want 1", name, len(s))
		}
	}
}

// TestTextStyle：文本样式助手的公共部分（Baloo 2 + 行高 1）。
func TestTextStyle(t *testing.T) {
	s := TextStyle(SizeBody, WeightSemiBold, core.RGB(TextStrong))
	if s.FontFamily != "Baloo 2" || s.FontSize != 15 || s.FontWeight != 600 ||
		s.LineHeightMultiple != 1.5 || uint32(s.Color) != 0x3f3f46ff {
		t.Errorf("TextStyle 形状不对：%+v", s)
	}
}
