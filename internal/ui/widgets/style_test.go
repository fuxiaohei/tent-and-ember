package widgets

import (
	"testing"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/tokens"
)

// 样式常量钉值（TS app.css 实测）：下拉与槽行的尺寸 / 颜色盲区护栏。
// 无截图的样式常量是移植盲区（P5.4 教训）——改值必须对 CSS 复核。

func TestDropdownStyles(t *testing.T) {
	pins := map[string]struct{ got, want any }{
		"toggle 高":    {toggleH, core.Points(30)},
		"toggle 内距":   {togglePadX, core.Points(8)},
		"toggle gap":  {toggleGap, core.Points(6)},
		"toggle 圆角":   {toggleRadius, core.Points(8)},
		"compact 宽":   {compactW, core.Points(32)},
		"compact 高":   {compactH, core.Points(26)},
		"compact gap": {compactGap, core.Points(2)},
		"start 高":     {startH, core.Points(52)},
		"start 内距":    {startPadX, core.Points(18)},
		"start 圆角":    {startRadius, core.Points(14)},
		"列表偏移":        {listOffset, core.Points(8)},
		"列表最小宽":       {listMinWidth, core.Points(150)},
		"列表内距":        {listPad, core.Points(4)},
		"列表圆角":        {listRadius, core.Points(10)},
		"选项内距Y":       {optionPadY, core.Points(7)},
		"选项内距X":       {optionPadX, core.Points(8)},
		"选项 gap":      {optionGap, core.Points(8)},
		"选项圆角":        {optionRadius, core.Points(6)},
		"选中勾":         {checkSize, core.Points(14)},
	}
	for name, pin := range pins {
		if pin.got != pin.want {
			t.Errorf("%s = %v，想 %v（对 app.css 复核后再改）", name, pin.got, pin.want)
		}
	}
}

func TestSaveSlotStyles(t *testing.T) {
	pins := map[string]struct{ got, want any }{
		"行内距Y":  {slotPadY, core.Points(12)},
		"行内距X":  {slotPadX, core.Points(14)},
		"行圆角":   {slotRadius, core.Points(12)},
		"行 gap": {slotGap, core.Points(12)},
		"信息gap": {slotInfoGap, core.Points(2)},
		"钮内距Y":  {slotBtnPadY, core.Points(6)},
		"钮内距X":  {slotBtnPadX, core.Points(14)},
		"钮 gap": {slotBtnGap, core.Points(6)},
		"钮圆角":   {slotBtnRad, core.Points(8)},
		"空态透明度": {slotDisabled, 0.55},
		"主钮底":   {tokens.AccentMid, uint32(0x5c8f56)},
		"主钮边":   {tokens.AccentDeep, uint32(0x4a7043)},
		"主钮悬停边": {tokens.Accent, uint32(0x44663d)},
		"主钮悬停底": {tokens.AccentSoft, uint32(0x62965c)},
	}
	for name, pin := range pins {
		if pin.got != pin.want {
			t.Errorf("%s = %v，想 %v（对 app.css 复核后再改）", name, pin.got, pin.want)
		}
	}
}

// TestSaveSlotDate 行内时刻读值（TS saveSlotDate：日历 + " · " + 时钟）。
func TestSaveSlotDate(t *testing.T) {
	i18n.SetLang(i18n.LangZhCN)             // 钉语种：文案随语言，别吃环境
	save := sim.GameSave{Seconds: 8 * 3600} // 开局 08:00
	got := SaveSlotDate(save)
	want := "春 第1/5天 · 第1年 · 08:00"
	if got != want {
		t.Errorf("SaveSlotDate = %q，想 %q", got, want)
	}
}
