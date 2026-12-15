package home

import (
	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
	"tiny-town-go/internal/ui/widgets"
)

// 右上角调试栏（TS pages/home/DebugBar，DEV only）：FPS / triangles / drawcalls
// + 季节 / 天气下拉；每秒刷一次。天气自动档的预告（还要多久换、下一个是什么）
// 走 sim.WeatherAt 纯函数序列。

// WeatherAuto 是天气下拉的自动档（TS weather === 'auto'）。
const WeatherAuto = "auto"

// WeatherPaused 是天气下拉的暂停档：定格晴天、预告收起（v0.4.8）。
const WeatherPaused = "paused"

// DebugBarData 是调试栏的数据面（TS DebugBarProps）。
type DebugBarData struct {
	Season      sim.SeasonKind
	Weather     string // WeatherAuto 或 sim.Weather
	WeatherHint string // 自动档预告；空串不显示
}

// DebugBarActions 是调试栏的回调。
type DebugBarActions struct {
	PickSeason  func(season sim.SeasonKind)
	PickWeather func(weather string)
}

// debugBarStyle 是调试栏卡片（.home_debug：40 高 + 段间距 14）。
func debugBarStyle() core.Style {
	s := barPanel()
	s.Direction = core.Row
	s.AlignItems = core.AlignCenter
	s.Gap = debugGap
	s.Height = core.Pt(barHeight)
	s.Padding = core.Symmetric(0, barPadX)
	s.Color = core.RGB(tokens.TextMuted)
	return s
}

// stat 是图标 + 读数一段（.home_stat）。
// stat 是调试栏一格读数（图标 + 值）。label 是读屏名（TS aria-label）。
func stat(id, icon, label string, value func() string) core.Node {
	return core.View{
		TestID: id,
		Label:  label,
		Style:  core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: resGap},
		Children: []core.Node{
			icons.Icon(icon, 16),
			core.Text{
				ContentFunc: value,
				Style: func() core.Style {
					s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextStrong))
					s.FontVariant = core.FontTabularNums
					return s
				}(),
			},
		},
	}
}

// pick 是下拉段（.home_pick：自带一条竖线与读数分开）。
func pick(inner core.Node) core.Node {
	return core.View{
		Style: core.Style{
			Direction:    core.Row,
			AlignItems:   core.AlignCenter,
			Padding:      core.Edges{Left: pickPadX},
			Borders:      core.Edges{Left: sepW},
			BorderColors: core.EdgeColors{Left: core.RGB(tokens.BorderSoft)},
		},
		Children: []core.Node{inner},
	}
}

// DebugBar 是右上角调试栏（TS DebugBar）。seasonOpen/weatherOpen 建在长命 scope 上。
func DebugBar(d DebugBarData, v Volatiles, a DebugBarActions, seasonOpen, weatherOpen *core.Signal[bool], mutex func()) core.Node {
	// fps / 三角形 / 绘制调用是快读数（每秒一刷）：三段包一个小 Dynamic 只重绘文本。
	stats := core.Dynamic(func(*core.Scope) core.Node {
		_ = i18n.T()
		st := v.Stats()
		value := func(f func(*game.SceneStats) string) func() string {
			return func() string {
				if st == nil {
					return "--"
				}
				return f(st)
			}
		}
		return core.View{
			Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: debugGap},
			Children: []core.Node{
				stat("hud-fps", "Fps", i18n.T().Debug.FPS, value(func(s *game.SceneStats) string { return i18n.FpsValue(s.FPS) })),
				stat("hud-triangles", "Triangles", i18n.T().Debug.Triangles, value(func(s *game.SceneStats) string { return i18n.TriangleValue(int(s.Triangles)) })),
				stat("hud-drawcall", "Drawcall", i18n.T().Debug.Drawcall, value(func(s *game.SceneStats) string { return i18n.CountValue(int(s.DrawCalls)) })),
			},
		}
	})

	seasonOpts := []widgets.Option{}
	for _, s := range sim.SeasonOrder {
		s := s
		seasonOpts = append(seasonOpts, widgets.Option{
			Key:   s,
			Icon:  seasonIconName(s),
			Title: func() string { return i18n.T().Season.Name[s] },
		})
	}
	weatherOpts := []widgets.Option{
		{Key: WeatherAuto, Icon: "Rotate", Title: func() string { return i18n.T().Weather.Auto }},
		{Key: WeatherPaused, Icon: "Pause", Title: func() string { return i18n.T().Weather.Paused }},
	}
	for _, w := range sim.Weathers {
		w := w
		weatherOpts = append(weatherOpts, widgets.Option{
			Key:   w,
			Title: func() string { return i18n.T().Weather.Name[w] },
		})
	}

	children := []core.Node{
		stats,
		pick(widgets.Dropdown(widgets.DropdownData{
			TestID:   "hud-season",
			Label:    func() string { return i18n.T().Season.Label },
			Options:  seasonOpts,
			Current:  func() string { return d.Season },
			Open:     seasonOpen,
			OnToggle: mutex,
		}, func(key string) { a.PickSeason(key) })),
		pick(widgets.Dropdown(widgets.DropdownData{
			TestID:   "hud-weather",
			Label:    func() string { return i18n.T().Weather.Label },
			Options:  weatherOpts,
			Current:  func() string { return d.Weather },
			Open:     weatherOpen,
			OnToggle: mutex,
		}, func(key string) { a.PickWeather(key) })),
	}
	if d.Weather == WeatherAuto && d.WeatherHint != "" {
		children = append(children, core.Text{
			Content: d.WeatherHint,
			Style:   mutedIconText(),
		})
	}

	return core.View{
		TestID:   "hud-debug",
		Label:    i18n.T().Debug.Label, // TS aria-label={strings.debug.label}
		Style:    debugBarStyle(),
		Children: children,
	}
}

// seasonIconName 是季节 → 线性图标名（TS seasonOptions 的图标）。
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
