package home

// cropselect.go：作物下拉（TS CropSelect 39 行）。
//
// 挂点是地块卡（tilecard.go 的 tileInventoryRows）：种植园选中且能选两种以上
// 时给作物切换；底座复用 widgets.Dropdown（5.5-1 会补 compact/键盘/上开变体）。
// TS 给它挂 `dropdown-up` 上开——地块卡在右下角，往下开会出屏。

import (
	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/tokens"
	"tiny-town-go/internal/ui/widgets"
)

// cropIcons 每种作物一个图标（TS CROP_ICONS；加作物时这里也要补）。
var cropIcons = map[string]string{
	"berry":   "Berry",
	"corn":    "Corn",
	"cabbage": "Cabbage",
	"wheat":   "Wheat",
}

// CropSelect 作物下拉：choices 是这座种植园能选的作物，value 是当前。
func CropSelect(choices []string, value string, open *core.Signal[bool], onToggle func(), onChange func(crop string)) core.Node {
	options := make([]widgets.Option, 0, len(choices))
	for _, crop := range choices {
		crop := crop
		options = append(options, widgets.Option{
			Key:   crop,
			Icon:  cropIcons[crop],
			Title: func() string { return i18n.T().Tile.CropType[crop] },
		})
	}
	current := func() string { return value }
	return widgets.Dropdown(widgets.DropdownData{
		TestID:    "hud-crop-select",
		Label:     func() string { return i18n.T().Tile.Crop },
		Options:   options,
		Current:   current,
		Open:      open,
		OnToggle:  onToggle,
		Up:        true,            // TS class="dropdown-up"：地块卡在右下角，往下开会出屏
		TextColor: tokens.TextBody, // .home_tile .dropdown-toggle { color: #333333 }
	}, onChange)
}
