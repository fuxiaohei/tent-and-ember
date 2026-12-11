package widgets

import (
	"log"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// 共享下拉（TS ui/Dropdown：按钮 + 下拉列表，5.3 最小实装）。
// 5.2 的启动页语种下拉与调试栏的季节/天气下拉共用这一支；5.5 弹窗控件阶段再统一润色。
//
// 样式出处 app.css .dropdown-toggle/.dropdown-caret/.dropdown-list/.dropdown-option，
// 常量钉在 TestDropdownStyles。

const (
	toggleH       = 30  // .dropdown-toggle height
	togglePadX    = 8   // .dropdown-toggle padding 0 8
	toggleGap     = 6   // .dropdown-toggle gap 6
	toggleRadius  = 8   // .dropdown-toggle border-radius 8
	listOffset    = 8   // .dropdown-list top calc(100% + 8px)
	listMinWidth  = 150 // .dropdown-list min-width 150
	listPad       = 4   // .dropdown-list padding 4
	listRadius    = 10  // .dropdown-list border-radius 10
	optionPadY    = 7   // .dropdown-option padding 7px 8px
	optionPadX    = 8
	optionGap     = 8 // .dropdown-option gap 8
	optionRadius  = 6 // .dropdown-option border-radius 6
	optionMinRows = 2 // 列表内最小选项行（防贴边）
)

// Option 是一个下拉项。
type Option struct {
	Key   string
	Icon  string        // 线性图标名（可空）；切季/天气这类带图标
	Title func() string // 文案（订阅语言信号）
}

// DropdownData 是下拉的数据面。
type DropdownData struct {
	TestID  string
	Options []Option
	Current func() string // 当前选项 key
	// Label 在按钮上显示的文案（可空 = 只显示图标/当前项标题）。
	Label func() string
	// Open 是开合状态：调用方建在长命 scope 上——HUD 每次重建子树都带着它，
	// 开着的列表不会因为时钟跳一格就收起来（nsgo 资源生命周期坑同款）。
	Open *core.Signal[bool]
	// OnToggle 是按下按钮时的旁路钩子（先于本次开合变化）：HUD 拿它做互斥——
	// 开一个先全关（TS document mousedown 先收全部同款）。
	OnToggle func()
}

// Dropdown 是按钮 + 弹出列表（TS Dropdown）：点按钮开合，点选项回调并收起。
func Dropdown(d DropdownData, onPick func(key string)) core.Node {
	open := d.Open

	optionNode := func(opt Option) core.Node {
		return core.View{
			StyleFunc: func() core.Style {
				s := core.Style{
					Direction:    core.Row,
					AlignItems:   core.AlignCenter,
					Gap:          optionGap,
					Padding:      core.Symmetric(optionPadY, optionPadX),
					CornerRadius: optionRadius,
					Color:        core.RGB(tokens.TextStrong),
					Cursor:       core.CursorPointer,
				}
				s.Hover = &core.Style{Background: core.RGB(tokens.HoverBg)}
				return s
			},
			OnPress: func(core.PressEvent) {
				log.Printf("tiny-town/ui: 下拉选 %s (dropdown=%s)", opt.Key, d.TestID)
				onPick(opt.Key)
				open.Set(false)
			},
			Children: optionChildren(opt),
		}
	}

	list := core.View{
		StyleFunc: func() core.Style {
			s := core.Style{
				Direction:       core.Column,
				MinWidth:        core.Pt(listMinWidth),
				Padding:         core.Symmetric(listPad, listPad),
				BorderWidth:     1,
				BorderColor:     core.RGB(tokens.Border),
				CornerRadius:    listRadius,
				Background:      core.RGBA(0xffffff, 0.98),
				BackdropFilters: []core.Filter{core.Blur(6)},
				Shadows:         tokens.ShadowFloat,
				Position:        core.Absolute,
				// 紧贴按钮下方右对齐（.dropdown-list top calc(100% + 8px); right 0）
				Top:    core.Pt(toggleH + listOffset),
				Right:  core.Pt(0),
				ZIndex: 2,
			}
			return s
		},
	}
	listChildren := []core.Node{}
	for _, opt := range d.Options {
		opt := opt
		listChildren = append(listChildren, optionNode(opt))
	}
	list.Children = listChildren

	toggle := core.View{
		StyleFunc: func() core.Style {
			s := core.Style{
				Direction:    core.Row,
				AlignItems:   core.AlignCenter,
				Gap:          toggleGap,
				Height:       core.Pt(toggleH),
				Padding:      core.Symmetric(0, togglePadX),
				BorderWidth:  1,
				CornerRadius: toggleRadius,
				Color:        core.RGB(tokens.TextMuted),
				Cursor:       core.CursorPointer,
			}
			if open.Get() {
				s.BorderColor = core.RGB(tokens.BorderSoft)
				s.Background = core.RGB(0xfafafa)
				s.Color = core.RGB(tokens.TextStrong)
			} else {
				// 边框恒 1px 透明（.dropdown-toggle border: 1px solid transparent）——
				// 不写 BorderColor 会落到实文字色上，按钮带框（P5.3 实测）。
				s.BorderColor = core.RGBA(0xffffff, 0)
				s.Hover = &core.Style{
					BorderColor: core.RGB(tokens.BorderSoft),
					Background:  core.RGB(0xfafafa),
					Color:       core.RGB(tokens.TextStrong),
				}
			}
			return s
		},
		OnPress: func(core.PressEvent) {
			was := open.Get() // 先记原状态：OnToggle 会全关（含自己），再取反就翻不对了
			log.Printf("tiny-town/ui: 下拉开合 %s → %v", d.TestID, !was)
			if d.OnToggle != nil {
				d.OnToggle() // 互斥：先全关，再定自己
			}
			open.Set(!was)
		},
	}
	toggleChildren := []core.Node{}
	for _, opt := range d.Options {
		opt := opt
		if opt.Key != d.Current() {
			continue
		}
		toggleChildren = append(toggleChildren, optionChildren(opt)...)
		break
	}
	if d.Label != nil {
		toggleChildren = append(toggleChildren, core.Text{
			ContentFunc: d.Label,
			Style:       tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextMuted)),
		})
	}
	toggleChildren = append(toggleChildren, core.View{
		StyleFunc: func() core.Style {
			s := core.Style{Color: core.RGB(tokens.TextFaint)}
			if open.Get() {
				s.Transforms = caretOpen
			}
			return s
		},
		Children: []core.Node{icons.Icon("Chevron", 14)},
	})
	toggle.Children = toggleChildren

	children := []core.Node{toggle, core.Dynamic(func(*core.Scope) core.Node {
		if open.Get() {
			return list
		}
		return core.View{}
	})}
	return core.View{
		TestID:   d.TestID,
		Style:    core.Style{Position: core.Relative, Direction: core.Row, AlignItems: core.AlignCenter},
		Children: children,
	}
}

// caretOpen 是下拉箭头翻开态（.dropdown-caret[aria-expanded] transform: rotate(180deg)）。
var caretOpen = mustTransform("rotate(180deg)")

func mustTransform(css string) []core.TransformStep {
	out, err := core.ParseTransform(css)
	if err != nil {
		panic("widgets: transform 解析失败：" + css + "：" + err.Error())
	}
	return out
}

func optionChildren(opt Option) []core.Node {
	out := []core.Node{}
	if opt.Icon != "" {
		out = append(out, icons.Icon(opt.Icon, 16))
	}
	out = append(out, core.Text{
		ContentFunc: opt.Title,
		Style:       tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(tokens.TextStrong)),
	})
	return out
}
