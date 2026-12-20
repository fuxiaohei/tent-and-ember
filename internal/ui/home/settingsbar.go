package home

// settingsbar.go（P9.4）：右上角单独的设置入口（TS pages/home/SettingsBar）——一颗齿轮按钮，点开设置 modal。

import (
	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
)

// SettingsBar 齿轮按钮（.home_settings）。
func SettingsBar(onOpen func()) core.Node {
	_ = i18n.T()
	t := i18n.T()
	return core.View{
		TestID:  "hud-settings",
		Role:    core.RoleButton,
		Tooltip: core.Text{Content: t.Settings.Label},
		OnPress: func(core.PressEvent) { onOpen() },
		Style: core.Style{
			Width: core.Pt(40), Height: core.Pt(40),
			AlignItems: core.AlignCenter, JustifyContent: core.JustifyCenter,
			BorderWidth: 1, BorderColor: core.RGB(0xd4d4d8), CornerRadius: 12,
			Background: core.RGBA(0xffffff, 0.92), Color: core.RGB(0x71717a),
		},
		Children: []core.Node{
			icons.Icon("Settings", 18),
		},
	}
}
