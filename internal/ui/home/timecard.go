package home

// timecard.go（P9.4）：顶部居中 HUD 的时间 card（TS pages/home/TimeCard）——
// 第一行地图名字 + 时钟，第二行日历 + 天气。

import (
	"fmt"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// TimeCardData 是时间卡的数据面（TS TimeCardProps）。
type TimeCardData struct {
	Name     string
	Clock    sim.GameClock
	Calendar sim.GameCalendar
	Weather  sim.Weather
}

// TimeCard 两行时间卡（.home_hub-card .home_timecard）。
func TimeCard(data TimeCardData) core.Node {
	_ = i18n.T() // 订阅语言
	t := i18n.T()
	clockText := i18n.ClockValue(data.Clock.Hours, data.Clock.Minutes)
	dateText := fmt.Sprintf(t.Timeline.CalendarFmt, t.Season.Name[string(data.Calendar.Season)],
		data.Calendar.Day, sim.DaysPerSeason, data.Calendar.Year)
	// TS .home_timecard 两行紧凑：名字 + 时钟 pill / 日历 pill + 天气 pill（行内 pill 自适应）
	pill := func(kids ...core.Node) core.Node {
		return core.View{
			Style:    core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 6, Padding: core.Symmetric(3, 8), BorderWidth: 1, BorderColor: core.RGB(0xd4d4d8), CornerRadius: 999},
			Children: kids,
		}
	}
	return core.View{
		Style:  cardHubStyle(),
		TestID: "hud-timecard",
		Children: []core.Node{
			core.View{Style: cardRowStyle(), Children: []core.Node{
				core.View{Tooltip: core.Text{Content: t.Timeline.MapName}, Children: []core.Node{core.Text{Content: data.Name, Style: nameBoldStyle()}}},
				pill(icons.Icon("Clock", 16), core.Text{TestID: "hud-clock", Content: clockText, Style: cardValueStyle()}),
			}},
			core.View{Style: cardRowStyle(), Children: []core.Node{
				pill(core.Text{Content: dateText, Style: cardMutedStyle()}),
				pill(icons.Icon(weatherIconName(data.Weather), 16)),
			}},
		},
	}
}

// nameBoldStyle 地图名（TS .home_time-name 粗体）。
func nameBoldStyle() core.Style {
	s := cardValueStyle()
	s.FontWeight = tokens.WeightSemiBold
	return s
}

// cardHubStyle 是 .home_hub-card 的共用样式（圆角卡 + 内距 + 纵排）。
func cardHubStyle() core.Style {
	s := barPanel()
	s.Direction = core.Column
	s.JustifyContent = core.JustifyCenter
	s.Padding = core.Edges{Top: 9, Bottom: 9, Left: 14, Right: 14}
	s.Gap = 8
	s.Color = core.RGB(0x71717a) // TS .home_hub-card color
	return s
}

func cardRowStyle() core.Style {
	s := barPanel()
	s.Direction = core.Row
	s.AlignItems = core.AlignCenter
	s.Gap = 8
	return s
}

// popCardStyle 人口卡（.home_popcard：min-width 180 给足宽度，经验/岗位不折行）。
func popCardStyle() core.Style {
	s := cardHubStyle()
	s.MinWidth = core.Pt(180)
	return s
}

func cardValueStyle() core.Style {
	return tabularText()
}

func cardMutedStyle() core.Style {
	s := tabularText()
	s.Color = core.RGB(tokens.TextMuted)
	return s
}

// cardSep 是卡内分隔线（.home_timecard-sep）。
func cardSep() core.Node {
	s := core.Style{Height: core.Pt(1), Background: core.RGB(tokens.SepLine)}
	return core.View{Style: s}
}

// weatherIconName 天气 → 图标名（TS WeatherIcon 的映射）。
func weatherIconName(w sim.Weather) string {
	switch w {
	case "cloudy":
		return "Cloud"
	case "rain":
		return "Rain"
	case "snow":
		return "Snow"
	}
	return "Sun"
}
