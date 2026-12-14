package home

// photobar.go：照片模式浮条（TS PhotoBar 105 行 + photoName 20 行 + .home_photo-bar 样式族）。
//
// 季节 / 天气 / 时段三枚下拉 + 拍照 / 退出；只显示当前取景、把选择转成回调——
// 时钟覆盖与截图在壳（root.go）完成。存不下时浮条内提示 2 秒自收（照片模式不弹 toast）。
// 照片按世界日历命名（TS photoName：<镇名净化>-y<年>-<季>-d<日>.png）。
//
// 有意偏差：TS 拍照是浏览器 a[download] 直接下载；桌面走 cx.SaveFile 系统存盘
// 对话框（平台适配）——用户取消不算失败、不弹提示。

import (
	"fmt"
	"regexp"
	"strings"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
	"tiny-town-go/internal/ui/widgets"
)

// 时段四档（TS homePhotoMode 的 DayPhase）。
var photoPhases = []string{"dawn", "day", "dusk", "night"}

// photoPhaseIcon 是时段 → 线性图标名（TS PHASE_ICONS）。
var photoPhaseIcon = map[string]string{
	"dawn": "Sunrise", "day": "Sun", "dusk": "Sunset", "night": "Moon",
}

// photoWeatherIcon 是天气 → 图标名（TS photoWeatherOptions 的 WEATHER_ICONS）。
var photoWeatherIcon = map[string]string{
	"sunny": "Sun", "cloudy": "Cloud", "rain": "Rain", "snow": "Snow",
}

// PhotoBarData 是浮条读数（TS PhotoBarProps）。
type PhotoBarData struct {
	Phase     string // 取景时段档
	Season    string
	Weather   string
	Capturing bool
	Hint      string // 存不下时的浮条内提示；空串收起
}

// PhotoBarActions 是浮条回调。
type PhotoBarActions struct {
	PickPhase   func(phase string)
	PickSeason  func(season string)
	PickWeather func(weather string)
	Capture     func()
	Exit        func()
}

// PhotoBar 画浮条（TS <div class="home_photo-bar" role="group">）。
// 三枚下拉的开合信号由壳建在长命 scope（重建不丢）；mutex 是「开一个关其它」。
//
// 静态壳 + Dynamic 内容（同 Hud.toastNode，差异账本第 27 条）：满宽层的
// PointerEvents 必须在非 Dynamic 节点上——Dynamic 重建出的子树里指针继承
// 不会重算、props 停在 Auto，照片模式时整条底部会吃掉画布点击。壳建一次、
// StyleFunc 读 visible 切 Display；按钮组才是 Dynamic 子节点。
func PhotoBar(visible func() bool, data func() PhotoBarData, a PhotoBarActions, seasonOpen, weatherOpen, phaseOpen *core.Signal[bool], mutex func()) core.Node {
	return core.View{
		TestID:    "hud-photo-bar",
		Role:      core.RoleGroup,
		LabelFunc: func() string { return i18n.T().Photo.Label },
		StyleFunc: func() core.Style {
			s := core.Style{
				Position:       core.Absolute,
				Left:           core.Pt(0),
				Right:          core.Pt(0),
				Bottom:         core.Pt(16),
				Direction:      core.Row,
				AlignItems:     core.AlignCenter,
				JustifyContent: core.JustifyCenter,
				Padding:        core.Symmetric(6, 8),
				BorderWidth:    1,
				BorderColor:    core.RGB(tokens.Border),
				CornerRadius:   12,
				Background:     core.RGBA(0xffffff, 0.96), // TS 0.92+blur（账本：实底代磨砂）
				PointerEvents:  core.PointerEventsNone,
			}
			if !visible() {
				s.Display = core.DisplayNone
			}
			return s
		},
		Children: []core.Node{core.Dynamic(func(*core.Scope) core.Node {
			if !visible() {
				return core.View{}
			}
			d := data()
			t := i18n.T()

			seasonOpts := []widgets.Option{}
			for _, s := range sim.SeasonOrder {
				s := s
				seasonOpts = append(seasonOpts, widgets.Option{
					Key:   s,
					Icon:  seasonIconName(s),
					Title: func() string { return i18n.T().Season.Name[s] },
				})
			}
			weatherOpts := make([]widgets.Option, 0, 4)
			for _, w := range sim.Weathers {
				w := w
				weatherOpts = append(weatherOpts, widgets.Option{
					Key:   w,
					Icon:  photoWeatherIcon[w],
					Title: func() string { return i18n.T().Weather.Name[w] },
				})
			}
			phaseOpts := make([]widgets.Option, 0, 4)
			for _, p := range photoPhases {
				p := p
				phaseOpts = append(phaseOpts, widgets.Option{
					Key:   p,
					Icon:  photoPhaseIcon[p],
					Title: func() string { return i18n.T().Photo.PhaseName[p] },
				})
			}

			kids := []core.Node{
				widgets.Dropdown(widgets.DropdownData{
					TestID:   "photo-season",
					Label:    func() string { return i18n.T().Season.Label },
					Options:  seasonOpts,
					Current:  func() string { return d.Season },
					Open:     seasonOpen,
					OnToggle: mutex,
				}, a.PickSeason),
				widgets.Dropdown(widgets.DropdownData{
					TestID:   "photo-weather",
					Label:    func() string { return i18n.T().Weather.Label },
					Options:  weatherOpts,
					Current:  func() string { return d.Weather },
					Open:     weatherOpen,
					OnToggle: mutex,
				}, a.PickWeather),
				widgets.Dropdown(widgets.DropdownData{
					TestID:   "photo-phase",
					Label:    func() string { return i18n.T().Photo.Phase },
					Options:  phaseOpts,
					Current:  func() string { return d.Phase },
					Open:     phaseOpen,
					OnToggle: mutex,
				}, a.PickPhase),
				photoBarButton("photo-capture", t.Photo.Capture, "Camera", d.Capturing, a.Capture),
				photoBarButton("photo-exit", t.Photo.Exit, "X", false, a.Exit),
			}
			if d.Hint != "" {
				kids = append(kids, core.Text{ // .home_photo-hint：#b45309 15px（存不下 2 秒自收）
					Content: d.Hint,
					Style:   tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(0xb45309)),
				})
			}
			return core.View{
				Style: core.Style{
					Direction:      core.Row,
					AlignItems:     core.AlignCenter,
					JustifyContent: core.JustifyCenter,
					Gap:            8,
				},
				Children: kids,
			}
		})},
	}
}

// photoBarButton 是浮条上的按钮（.home_photo-capture / .home_photo-exit 同款）。
// TS title 原生气泡 → Tooltip；capturing 禁用（TS disabled 0.5 透明）。
func photoBarButton(testID, label, iconName string, disabled bool, onPress func()) core.Node {
	return core.View{
		TestID: testID,
		Style: func() core.Style {
			s := core.Style{
				Direction:     core.Row,
				AlignItems:    core.AlignCenter,
				Gap:           6,
				Padding:       core.Symmetric(6, 12),
				BorderWidth:   1,
				BorderColor:   core.RGB(tokens.Border),
				CornerRadius:  8,
				Background:    core.RGB(0xffffff),
				PointerEvents: core.PointerEventsOn,
			}
			if disabled {
				s.Opacity = core.Alpha(0.5)
			}
			return s
		}(),
		Label:   label,
		Tooltip: core.Text{Content: label},
		OnPress: func(core.PressEvent) {
			if !disabled {
				onPress()
			}
		},
		Children: []core.Node{
			icons.Icon(iconName, 16),
			core.Text{Content: label, Style: nameText()},
		},
	}
}

// photoNameChars 是镇名净化的禁用字符（TS photoName：[\\/:*?"<>|\s]+ → '-'）。
var photoNameChars = regexp.MustCompile(`[\\/:*?"<>|\s]+`)

// PhotoFileName 是照片文件名（TS photoName）：`<镇名净化>-y<年>-<季>-d<日>.png`。
// 先 trim 后净化（TS 同序，原始连字符不误伤）；年 / 日不补零，季用 id 不随语种变；
// 空名回 "town"。
func PhotoFileName(name string, year int, season string, day int) string {
	clean := photoNameChars.ReplaceAllString(strings.TrimSpace(name), "-")
	if clean == "" {
		clean = "town"
	}
	return fmt.Sprintf("%s-y%d-%s-d%d.png", clean, year, season, day)
}
