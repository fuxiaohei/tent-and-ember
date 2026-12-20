package home

// settingsmodal.go（P9.4）：设置 modal（TS pages/home/SettingsModal）——
// 按保存游戏 / 声音 / 开发者模式分组；开着时游戏暂停。含贴边滚屏开关（持久化，缺省关）。

import (
	"fmt"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/tokens"
)

// SettingsModalData 是设置弹窗的数据面（TS SettingsModalProps 的展示字段）。
type SettingsModalData struct {
	SaveFlash      string // idle/saved/failed
	MusicOn, SfxOn bool
	MusicVolume    int // 0-100（TS v0.4.16 音量语义）
	SfxVolume      int
	DayNightOn     bool
	WeatherFlowOn  bool
	EdgeScrollOn   bool // 贴边滚屏：指针贴近画布四边时镜头自动平移（持久化，缺省关）
}

// SettingsModalActions 是设置弹窗的回调。
type SettingsModalActions struct {
	Save              func()
	Load              func()
	Export            func()
	Import            func()
	Restart           func()
	SaveRestart       func() // 保存并重开（TS saveRestart 行）
	ToggleMusic       func()
	ToggleSfx         func()
	SetMusicVolume    func(int)
	SetSfxVolume      func(int)
	ToggleDayNight    func()
	ToggleWeatherFlow func()
	ToggleEdgeScroll  func()
	Close             func()
}

// SettingsModal 三区设置弹窗（.home_settings-modal）。
func SettingsModal(cx *core.Scope, d SettingsModalData, a SettingsModalActions) core.Node {
	_ = i18n.T()
	t := i18n.T()
	section := func(title string, kids ...core.Node) core.Node {
		return core.View{
			Style:    core.Style{Direction: core.Column, Gap: 8},
			Children: append([]core.Node{core.Text{Content: title, Style: sectionTitleStyle()}}, kids...),
		}
	}
	switchRow := func(label string, on bool, toggle func()) core.Node {
		state := "关"
		if on {
			state = "开"
		}
		return core.View{
			Role:    core.RoleButton,
			Tooltip: core.Text{Content: label},
			OnPress: func(core.PressEvent) { toggle() },
			Style:   core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 8},
			Children: []core.Node{
				core.Text{Content: label, Style: cardValueStyle()},
				core.Text{Content: state, Style: cardMutedStyle()},
			},
		}
	}
	volumeRow := func(label string, value int, set func(int)) core.Node {
		return core.View{
			Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 8},
			Children: []core.Node{
				core.Text{Content: label, Style: cardValueStyle()},
				core.Text{Content: fmt.Sprintf(t.Settings.VolumeFmt, value), Style: cardMutedStyle()},
			},
		}
	}
	actionBtnID := func(id, label string, press func()) core.Node {
		return core.View{
			TestID:  id,
			Role:    core.RoleButton,
			OnPress: func(core.PressEvent) { press() },
			Style:   core.Style{Padding: core.Symmetric(6, 12)},
			Children: []core.Node{
				core.Text{Content: label, Style: cardValueStyle()},
			},
		}
	}
	actionBtn := func(label string, press func()) core.Node { return actionBtnID("", label, press) }
	saves := section(t.Settings.Saves,
		actionBtnID("hud-save", t.Settings.SaveGame, a.Save),
		actionBtnID("hud-load", t.Settings.LoadGame, a.Load),
		actionBtn(t.Settings.ExportGame, a.Export),
		actionBtn(t.Settings.ImportGame, a.Import),
		actionBtnID("hud-restart-save", t.Settings.RestartGame, a.SaveRestart),
	)
	audio := section(t.Settings.Music,
		switchRow(t.Settings.Music, d.MusicOn, a.ToggleMusic),
		volumeRow(t.Settings.Music, d.MusicVolume, a.SetMusicVolume),
		switchRow(t.Settings.Sfx, d.SfxOn, a.ToggleSfx),
		volumeRow(t.Settings.Sfx, d.SfxVolume, a.SetSfxVolume),
	)
	controls := section(t.Settings.Controls,
		langDropdown(core.NewSignal(cx, false), func() {}),
		switchRow(t.Settings.DayNight, d.DayNightOn, a.ToggleDayNight),
		switchRow(t.Settings.WeatherFlow, d.WeatherFlowOn, a.ToggleWeatherFlow),
		switchRow(t.Settings.EdgePan, d.EdgeScrollOn, a.ToggleEdgeScroll),
	)
	return modalShell(cx, "hud-settings-modal", func() string { return t.Settings.Label }, a.Close,
		saves, cardSep(), audio, cardSep(), controls, cardSep(), actionBtn(t.Settings.Close, a.Close))
}

func sectionTitleStyle() core.Style {
	s := cardValueStyle()
	s.FontWeight = tokens.WeightSemiBold
	return s
}
