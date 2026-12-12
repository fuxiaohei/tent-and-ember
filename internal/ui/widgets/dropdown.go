package widgets

import (
	"log"
	"time"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// 共享下拉（TS ui/Dropdown 145 行）：按钮 + 选项列表。
// 5.5-1 对差补齐（5.3 是最小实装）：compact 图标态（.dropdown-compact，时间栏）、
// 选中勾（.dropdown-check）、键盘导航（Esc 收起还焦点、↑↓ 走选项、回车 / 空格
// 由焦点自动按下）、dropdown-up 上开变体（.dropdown-up，贴屏下沿的下拉别掉出
// 画面）、.start_lang 启动页变体。
//
// 样式出处 app.css .dropdown-toggle/.dropdown-caret/.dropdown-list/.dropdown-option
// /.dropdown-check/.dropdown-compact/.dropdown-up/.start_lang，常量钉在
// TestDropdownStyles。TS 用 CSS class 覆盖变体，Go 枚举在 Variant 里定死。
//
// 键盘（TS 开着才挂全局 keydown 同款）：OnKey 绑在列表 Dynamic 的子 scope 上——
// 一收起子树重建、绑定跟着走，不开不占键（Esc 与 5.6 全局分层让位的口径）。
// ↑↓ 在选项间移动焦点（Ref.Focus），回车 / 空格按到焦点所在的选项上（NSGo
// 焦点系统自带）；焦点环用 box-shadow 环近似 TS 的 outline。

const (
	toggleH      core.Points = 30  // .dropdown-toggle height
	togglePadX   core.Points = 8   // .dropdown-toggle padding 0 8
	toggleGap    core.Points = 6   // .dropdown-toggle gap 6
	toggleRadius core.Points = 8   // .dropdown-toggle border-radius 8
	compactW     core.Points = 32  // .dropdown-compact .dropdown-toggle width
	compactH     core.Points = 26  // .dropdown-compact .dropdown-toggle height
	compactGap   core.Points = 2   // .dropdown-compact .dropdown-toggle gap 2
	startH       core.Points = 52  // .start_lang .dropdown-toggle height
	startPadX    core.Points = 18  // .start_lang .dropdown-toggle padding 0 18
	startRadius  core.Points = 14  // .start_lang .dropdown-toggle border-radius 14
	listOffset   core.Points = 8   // .dropdown-list top calc(100% + 8px)
	listMinWidth core.Points = 150 // .dropdown-list min-width 150
	listPad      core.Points = 4   // .dropdown-list padding 4
	listRadius   core.Points = 10  // .dropdown-list border-radius 10
	optionPadY   core.Points = 7   // .dropdown-option padding 7px 8px
	optionPadX   core.Points = 8
	optionGap    core.Points = 8  // .dropdown-option gap 8
	optionRadius core.Points = 6  // .dropdown-option border-radius 6
	checkSize    core.Points = 14 // .dropdown-check icon size（IconCheck 14）
)

// Variant 是按钮变体（TS 用 CSS class 覆盖，Go 枚举定死）。
type Variant int

const (
	// VariantDefault 是基础按钮（.dropdown-toggle）。
	VariantDefault Variant = iota
	// VariantCompact 是图标态（.dropdown-compact）：只放图标与箭头，时间栏用。
	VariantCompact
	// VariantStart 是启动页加宽态（.start_lang）：按钮撑卡片同宽、列表撑满。
	VariantStart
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
	// Label 是整条的读屏名（TS label：aria-label；compact 态兼 title 提示）。
	// 按钮上显示的文字是当前项自己的 Title——TS 只显示 current().label，不显示它。
	Label func() string
	// TextColor 是按钮标题色（TS .home_tile .dropdown-toggle { color: #333333 }
	// 这类局部覆盖）；0 = 按变体（default/compact 灰 #71717a、start 深 #3f3f46）。
	TextColor uint32
	// Open 是开合状态：调用方建在长命 scope 上——HUD 每次重建子树都带着它，
	// 开着的列表不会因为时钟跳一格就收起来（nsgo 资源生命周期坑同款）。
	Open *core.Signal[bool]
	// OnToggle 是按下按钮时的旁路钩子（先于本次开合变化）：HUD 拿它做互斥——
	// 开一个先全关（TS document mousedown 先收全部同款）。
	OnToggle func()
	// Variant 是按钮变体（默认 VariantDefault）。
	Variant Variant
	// Up 是列表往上开（.dropdown-up，地块卡这类贴屏下沿的下拉）。
	Up bool
}

// Dropdown 是按钮 + 弹出列表（TS Dropdown）：点按钮开合，点选项回调并收起。
func Dropdown(d DropdownData, onPick func(key string)) core.Node {
	open := d.Open

	// 焦点环（TS :focus-visible outline 2px #94a3b8）：NSGo 原生 outline 直描，
	// toggle offset 1、选项 offset -2（内环）+ 焦点底 #f4f4f5。
	toggleRef := new(core.Ref)
	optionRefs := make([]*core.Ref, len(d.Options))
	for i := range optionRefs {
		optionRefs[i] = new(core.Ref)
	}
	focusIdx := -1 // 键盘行位（TS 的 document.activeElement 序号）；-1 = 无

	// currentOption 是按钮显示项：查不到兜底第一项（TS `?? props.options[0]!`）。
	currentOption := func() (Option, bool) {
		for _, opt := range d.Options {
			if opt.Key == d.Current() {
				return opt, true
			}
		}
		if len(d.Options) > 0 {
			return d.Options[0], true
		}
		return Option{}, false
	}

	closeUp := func() {
		focusIdx = -1
		open.Set(false)
		// TS close() 把焦点还给按钮（选中与 Esc 同路），键盘用不会掉到 body 上。
		toggleRef.Focus()
	}

	// toggleHeight 是按钮高：列表 top/bottom 的 100% 基准（root 高 = 按钮高）。
	toggleHeight := toggleH
	textSize := tokens.SizeBody
	caretRight := false
	switch d.Variant {
	case VariantCompact:
		toggleHeight = compactH
	case VariantStart:
		toggleHeight = startH
		textSize = tokens.SizeName
		caretRight = true // .start_lang .dropdown-caret { margin-left: auto }
	}

	// 键盘（TS 开着才挂全局监听）：绑定挂列表 Dynamic 的子 scope，收起即拆。
	bindKeys := func(s *core.Scope) {
		s.OnKey("escape", func() {
			log.Printf("tiny-town/ui: 下拉 Esc 收起 (dropdown=%s)", d.TestID)
			closeUp()
		})
		step := func(delta int) {
			n := len(d.Options)
			if n == 0 {
				return
			}
			// 当前行位以真实焦点为准（TS 每次读 document.activeElement）：
			// Tab 进列表后按箭头，从落点走而不是从头走。
			at := focusIdx
			for i, ref := range optionRefs {
				if ref.HoldsFocus() {
					at = i
					break
				}
			}
			// TS：无焦点先落第一项；上下键绕回。
			if at < 0 {
				focusIdx = 0
			} else {
				focusIdx = (at + delta + n) % n
			}
			optionRefs[focusIdx].Focus()
		}
		s.OnKey("down", func() { step(+1) })
		s.OnKey("up", func() { step(-1) })
	}

	optionNode := func(i int, opt Option) core.Node {
		return core.View{
			Ref:      optionRefs[i],
			Role:     core.RoleOption, // listbox aria：选项（TS role="option"）
			Selected: func() bool { return opt.Key == d.Current() },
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
				s.FocusVisible = &core.Style{OutlineWidth: 2, OutlineOffset: -2, OutlineColor: core.RGB(tokens.Focus),
					Background: core.RGB(0xf4f4f5)} // :focus-visible（.dropdown-option：内环 + 焦点底）
				return s
			},
			OnPress: func(core.PressEvent) {
				log.Printf("tiny-town/ui: 下拉选 %s (dropdown=%s)", opt.Key, d.TestID)
				onPick(opt.Key)
				closeUp()
			},
			Children: []core.Node{
				optionChildren(opt),
				// 选中勾（.dropdown-check：margin-left auto、#94a3b8 的 Check 14）
				// **只给当前项**（TS Show when=option.value === props.value）；
				// 未选中返 nil——空 View 也吃 gap（差异账本第 2 条）。
				core.Dynamic(func(*core.Scope) core.Node {
					if opt.Key != d.Current() {
						return nil
					}
					return core.View{
						Style:    core.Style{AutoMargin: core.SideLeft, Color: core.RGB(tokens.Focus)},
						Children: []core.Node{icons.Icon("Check", checkSize)},
					}
				}),
			},
		}
	}

	// 列表只在开着时挂（Dynamic 子 scope 管键盘绑定的生命周期）。
	listNode := func(s *core.Scope) core.Node {
		bindKeys(s)
		ls := core.Style{
			Direction:    core.Column,
			MinWidth:     core.Pt(listMinWidth),
			Padding:      core.Symmetric(listPad, listPad),
			BorderWidth:  1,
			BorderColor:  core.RGB(tokens.Border),
			CornerRadius: listRadius,
			Background:   core.RGBA(0xffffff, 0.98),
			Shadows:      tokens.ShadowFloat,
			Position:     core.Absolute,
			Right:        core.Pt(0),
			ZIndex:       2,
		}
		if d.Up {
			// .dropdown-up：bottom calc(100% + 8px)（贴屏下沿的下拉别掉出画面）
			ls.Bottom = core.Pt(toggleHeight + listOffset)
		} else {
			ls.Top = core.Pt(toggleHeight + listOffset)
		}
		if d.Variant == VariantStart {
			ls.MinWidth = core.Pct(100) // .start_lang .dropdown-list { min-width: 100% }
		}
		children := []core.Node{}
		for i, opt := range d.Options {
			children = append(children, optionNode(i, opt))
		}
		return core.View{
			Role:     core.RoleListbox, // listbox aria（TS role="listbox"）
			Style:    ls,
			Children: children,
		}
	}

	toggle := core.View{
		Ref: toggleRef,
		// listbox aria（TS aria-haspopup="listbox"/aria-expanded）：按钮 + 展开态
		Role:          core.RoleButton,
		Expanded:      open.Get,
		ShowsExpanded: true,
		StyleFunc: func() core.Style {
			s := core.Style{
				Direction:    core.Row,
				AlignItems:   core.AlignCenter,
				Transition:   tokens.TransHover(),
				Gap:          toggleGap,
				Height:       core.Pt(toggleHeight),
				Padding:      core.Symmetric(0, togglePadX),
				BorderWidth:  1,
				CornerRadius: toggleRadius,
				Color:        core.RGB(tokens.TextMuted),
				Cursor:       core.CursorPointer,
			}
			switch d.Variant {
			case VariantCompact: // .dropdown-compact：观感同保存/读取小钮
				s.Width = core.Pt(compactW)
				s.Gap = compactGap
				s.Padding = core.Edges{}
				s.JustifyContent = core.JustifyCenter
			case VariantStart: // .start_lang：撑卡片同宽
				s.Width = core.Pct(100)
				s.Padding = core.Symmetric(0, startPadX)
				s.BorderColor = core.RGB(tokens.Border)
				s.CornerRadius = startRadius
				s.Background = core.RGBA(0xffffff, 0.92)
				s.Color = core.RGB(tokens.TextStrong)
			}
			if open.Get() {
				s.BorderColor = core.RGB(tokens.BorderSoft)
				s.Background = core.RGB(0xfafafa)
				s.Color = core.RGB(tokens.TextStrong)
				if d.Variant == VariantStart {
					// .start_lang:hover / [aria-expanded='true']：#a1a1aa / #fff
					s.BorderColor = core.RGB(tokens.TextFaint)
					s.Background = core.RGB(0xffffff)
				}
			} else {
				// 边框恒 1px 透明（.dropdown-toggle border: 1px solid transparent）——
				// 不写 BorderColor 会落到实文字色上，按钮带框（P5.3 实测）。
				if d.Variant != VariantStart {
					s.BorderColor = core.RGBA(0xffffff, 0)
				}
				s.Hover = &core.Style{
					BorderColor: core.RGB(tokens.BorderSoft),
					Background:  core.RGB(0xfafafa),
					Color:       core.RGB(tokens.TextStrong),
				}
				switch d.Variant {
				case VariantCompact: // .dropdown-compact:hover 边框保持透明、底 #f4f4f5
					s.Hover = &core.Style{
						BorderColor: core.RGBA(0xffffff, 0),
						Background:  core.RGB(tokens.HoverBg),
						Color:       core.RGB(tokens.TextStrong),
					}
				case VariantStart: // .start_lang:hover：#a1a1aa / #fff
					s.Hover = &core.Style{
						BorderColor: core.RGB(tokens.TextFaint),
						Background:  core.RGB(0xffffff),
						Color:       core.RGB(tokens.TextStrong),
					}
				}
			}
			s.FocusVisible = tokens.FocusRing(tokens.Focus, 1) // :focus-visible offset 1（.dropdown-toggle）
			return s
		},
		OnPress: func(core.PressEvent) {
			was := open.Get() // 先记原状态：OnToggle 会全关（含自己），再取反就翻不对了
			log.Printf("tiny-town/ui: 下拉开合 %s → %v", d.TestID, !was)
			if d.OnToggle != nil {
				d.OnToggle() // 互斥：先全关，再定自己
			}
			focusIdx = -1
			open.Set(!was)
		},
		Children: []core.Node{
			// 按钮内容 = 当前项自己的图标 + 标题（TS 只显示 current().label；
			// 标题订阅语言信号，随语种重建）。
			core.Dynamic(func(*core.Scope) core.Node {
				opt, ok := currentOption()
				if !ok {
					return core.View{}
				}
				kids := []core.Node{}
				if opt.Icon != "" {
					kids = append(kids, icons.Icon(opt.Icon, 16))
				}
				if d.Variant != VariantCompact {
					// compact 态只放图标。字重 / 颜色按 CSS 摆正：.dropdown-toggle
					// 只写 font-size 15、color #71717a（regular 灰）；start 变体
					// 显式 17px/600 深色。
					color := tokens.TextMuted
					weight := tokens.WeightRegular
					if d.Variant == VariantStart {
						color = tokens.TextStrong
						weight = tokens.WeightSemiBold
					}
					if d.TextColor != 0 {
						color = d.TextColor
					}
					kids = append(kids, core.Text{
						ContentFunc: opt.Title,
						Style:       tokens.TextStyle(textSize, weight, core.RGB(color)),
					})
				}
				return core.View{Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: toggleGap}, Children: kids}
			}),
			core.View{
				StyleFunc: func() core.Style {
					s := core.Style{Color: core.RGB(tokens.TextFaint),
						// 箭头开合旋转过渡（TS .dropdown-caret transition: transform .15s ease）
						Transition: core.Transition{Duration: 150 * time.Millisecond, Easing: core.Ease, Properties: core.TransitionTransform}}
					if caretRight {
						s.AutoMargin = core.SideLeft // .start_lang .dropdown-caret
					}
					if open.Get() {
						s.Transforms = caretOpen
					}
					return s
				},
				Children: []core.Node{icons.Icon("Chevron", 14)},
			},
		},
	}
	// 读屏名整条一个（TS aria-label={props.label}）
	if d.Label != nil {
		toggle.LabelFunc = d.Label
		if d.Variant == VariantCompact {
			// TS title（compact 态按钮没文字，提示靠 title）
			toggle.Tooltip = core.Text{ContentFunc: d.Label}
		}
	}

	children := []core.Node{toggle, core.Dynamic(func(s *core.Scope) core.Node {
		if open.Get() {
			return listNode(s)
		}
		return core.View{}
	})}
	root := core.Style{Position: core.Relative, Direction: core.Row, AlignItems: core.AlignCenter}
	if d.Variant == VariantStart {
		// .start_lang { width: 100% }——类打在根上（<Dropdown class="start_lang">），
		// 不给根宽，toggle 的 100% 没有基准、整条收成内容宽。
		root.Width = core.Pct(100)
	}
	return core.View{
		TestID:   d.TestID,
		Style:    root,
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

func mustBoxShadows(css string) []core.BoxShadow {
	out, err := core.ParseBoxShadows(css)
	if err != nil {
		panic("widgets: box-shadow 解析失败：" + css + "：" + err.Error())
	}
	return out
}

func optionChildren(opt Option) core.Node {
	kids := []core.Node{}
	if opt.Icon != "" {
		kids = append(kids, icons.Icon(opt.Icon, 16))
	}
	// .dropdown-option 只写 font-size 15 / color #3f3f46——字重 regular。
	kids = append(kids, core.Text{
		ContentFunc: opt.Title,
		Style:       tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextStrong)),
	})
	return core.View{Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: optionGap}, Children: kids}
}
