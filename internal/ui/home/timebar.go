package home

import (
	"fmt"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
	"tiny-town-go/internal/ui/widgets"
)

// 时间栏（TS pages/home/TimeBar）：地图名 + 时钟 + 天气 + 日历 + 存/读/音乐/音效/语种/菜单。
// 只负责显示与收发；数据面是 view 快照 + 壳的展示状态（AGENTS 规则 2）。

// SaveFlash 是保存按钮的反馈态（TS SaveFlash）。
const (
	SaveFlashIdle   = "idle"
	SaveFlashSaved  = "saved"
	SaveFlashFailed = "failed"
)

// TimeBarData 是时间栏的数据面（TS TimeBarProps 的展示字段，时钟除外——
// 时钟是快读数，走 Volatiles）。
type TimeBarData struct {
	Name           string
	Calendar       sim.GameCalendar // 展示用：季节取场景季节（调试栏可临时切）
	Weather        sim.Weather
	SaveFlash      string
	MusicOn, SfxOn bool
	DayNightOn     bool // 日夜交替开关
	WeatherFlowOn  bool // 天气变化开关
	Collapsed      bool // 折叠态：只留名字/时钟/天气/季节年份/保存/展开
}

// TimeBarActions 是时间栏的回调（TS onSave/onLoad/onRestart/...）。
type TimeBarActions struct {
	Save              func()
	Load              func()
	Restart           func()
	ToggleMusic       func()
	ToggleSfx         func()
	ToggleDayNight    func()
	ToggleWeatherFlow func()
	ToggleCollapsed   func()
}

// timeBarStyle 是时间栏卡片（.home_time：40 高 + 0 14 内距 + 通栏底）。
func timeBarStyle() core.Style {
	s := barPanel()
	s.Direction = core.Row
	s.AlignItems = core.AlignCenter
	s.Height = core.Pt(barHeight)
	s.Padding = core.Symmetric(0, barPadX)
	return s
}

// langDropdown 是语种下拉（TS LangSelect compact：.dropdown-compact 图标态，
// 只放图标与箭头，提示靠读屏名）。open 建在长命 scope 上（HUD 重建不丢开合）。
func langDropdown(open *core.Signal[bool], mutex func()) core.Node {
	return widgets.LangSelect(widgets.DropdownData{
		TestID:   "hud-lang",
		Variant:  widgets.VariantCompact,
		Open:     open,
		OnToggle: mutex,
	})
}

// TimeBar 是左上角时间栏（TS TimeBar）。
func TimeBar(d TimeBarData, v Volatiles, a TimeBarActions, langOpen *core.Signal[bool], mutex func()) core.Node {
	// 时钟是快读数（1× 下每秒一格）：包小 Dynamic 只重绘文本，不随慢状态重建。
	clockText := core.Dynamic(func(*core.Scope) core.Node {
		_ = i18n.T() // 订阅语言（读数格式随语种）
		c := v.Clock()
		return core.Text{TestID: "hud-clock", Content: i18n.ClockValue(c.Hours, c.Minutes), Style: tabularText()}
	})
	dateText := func() string {
		t := i18n.T()
		seasonName := t.Season.Name[d.Calendar.Season]
		if d.Collapsed {
			return fmt.Sprintf(t.Timeline.CalendarShortFmt, seasonName, d.Calendar.Year)
		}
		return t.CalendarValue(seasonName, d.Calendar.Day, sim.DaysPerSeason, d.Calendar.Year)
	}

	timeBtn := func(id, icon, label string, press func()) core.Node {
		return core.View{
			TestID:   id,
			Label:    label,
			Tooltip:  core.Text{Content: label},
			Style:    timeBtnStyle(),
			OnPress:  func(core.PressEvent) { press() },
			Children: []core.Node{icons.Icon(icon, 16)},
		}
	}
	// 音乐 / 音效关掉时压暗一档（.home_time-btn-off）
	toggleBtn := func(id, iconOn, iconOff, label string, on bool, press func()) core.Node {
		return core.View{
			TestID:  id,
			Label:   label,
			Tooltip: core.Text{Content: label},
			StyleFunc: func() core.Style {
				s := timeBtnStyle()
				if !on {
					s.Color = core.RGB(tokens.TextFaint)
					s.Hover = &core.Style{Background: core.RGB(tokens.HoverBg), Color: core.RGB(tokens.TextMuted)}
				}
				return s
			},
			OnPress: func(core.PressEvent) { press() },
			Children: []core.Node{func() core.Node {
				if on {
					return icons.Icon(iconOn, 16)
				}
				return icons.Icon(iconOff, 16)
			}()},
		}
	}

	// 保存按钮：闪一下对勾 / 警告色（.home_time-btn-ok/-bad）
	saveBtn := core.View{
		TestID: "hud-save",
		StyleFunc: func() core.Style {
			s := timeBtnStyle()
			switch d.SaveFlash {
			case SaveFlashSaved:
				s.Color = core.RGB(tokens.AccentDeep) // #4a7043
			case SaveFlashFailed:
				s.Color = core.RGB(tokens.Danger) // #b91c1c
			}
			return s
		},
		OnPress: func(core.PressEvent) { a.Save() },
		Children: []core.Node{func() core.Node {
			switch d.SaveFlash {
			case SaveFlashSaved:
				return icons.Icon("Check", 16)
			case SaveFlashFailed:
				return icons.Icon("Alert", 16)
			}
			return icons.Icon("Save", 16)
		}()},
	}

	children := []core.Node{
		core.Text{Content: d.Name, Label: d.Name, Style: nameText()},
		sepNode(sepMarginX),
		// 时钟（图标 + 读数）
		core.View{
			Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: tokens.Space8, Color: core.RGB(tokens.TextMuted)},
			Children: []core.Node{
				icons.Icon("Clock", 16),
				clockText,
			},
		},
		sepNode(sepMarginX),
		core.View{
			Style:    core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Color: core.RGB(tokens.TextMuted)},
			Children: []core.Node{core.Icon{SVG: icons.WeatherSVG(d.Weather), Style: core.Style{Width: core.Pt(16), Height: core.Pt(16)}}},
		},
		sepNode(sepMarginX),
		core.Text{TestID: "hud-date", ContentFunc: dateText, Style: tabularText()},
		sepNode(sepMarginX),
		saveBtn,
	}
	if !d.Collapsed {
		tt := i18n.T()
		musicLabel := tt.Timeline.MusicOn
		if !d.MusicOn {
			musicLabel = tt.Timeline.MusicOff
		}
		sfxLabel := tt.Timeline.SoundOn
		if !d.SfxOn {
			sfxLabel = tt.Timeline.SoundOff
		}
		dayLabel := tt.Timeline.DayNightOn
		if !d.DayNightOn {
			dayLabel = tt.Timeline.DayNightOff
		}
		flowLabel := tt.Timeline.WeatherFlowOn
		if !d.WeatherFlowOn {
			flowLabel = tt.Timeline.WeatherFlowOff
		}
		children = append(children,
			timeBtn("hud-load", "Load", tt.Save.Load, a.Load),
			sepNode(sepMarginX),
			toggleBtn("hud-music", "Music", "MusicOff", musicLabel, d.MusicOn, a.ToggleMusic),
			toggleBtn("hud-sfx", "Sound", "SoundOff", sfxLabel, d.SfxOn, a.ToggleSfx),
			sepNode(sepMarginX),
			langDropdown(langOpen, mutex),
			sepNode(sepMarginX),
			toggleBtn("hud-daynight", "Sunrise", "SunriseOff", dayLabel, d.DayNightOn, a.ToggleDayNight),
			toggleBtn("hud-weatherflow", "Cloud", "CloudOff", flowLabel, d.WeatherFlowOn, a.ToggleWeatherFlow),
			sepNode(sepMarginX),
			timeBtn("hud-menu", "Menu", tt.Restart.Menu, a.Restart),
		)
	}
	tt := i18n.T()
	toggleLabel := tt.Timeline.Collapse
	toggleIcon := "Shrink"
	if d.Collapsed {
		toggleLabel = tt.Timeline.Expand
		toggleIcon = "Expand"
	}
	children = append(children,
		sepNode(sepMarginX),
		timeBtn("hud-time-collapse", toggleIcon, toggleLabel, a.ToggleCollapsed),
	)

	return core.View{
		TestID: "hud-time",
		StyleFunc: func() core.Style {
			s := timeBarStyle()
			// TS .home_time:has(.dropdown-list)：语种列表往下开，**抬整条栏**
			// （z-hud+1）压过紧挨的资源栏——抬列表没用（困在栏的层叠上下文里）。
			if langOpen.Get() {
				s.ZIndex = tokens.ZHUD + 1
			}
			return s
		},
		Children: children,
	}
}
