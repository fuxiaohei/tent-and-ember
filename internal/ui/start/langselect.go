package start

import (
	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// langSelect 是语种下拉（TS ui/LangSelect + Dropdown；5.2 最小实装——
// 按钮 + 下拉两项，5.5 换成共享 Dropdown 控件）。
// 与 TS 同款语义：选项是语种自称（不翻译），切换即生效（持久化归 P6.3）。
func langSelect(cx *core.Scope) core.Node {
	open := core.NewSignal[bool](cx, false)

	// 下拉项（.dropdown-list 一族）
	item := func(lang i18n.Lang) core.Node {
		return core.View{
			StyleFunc: func() core.Style {
				s := core.Style{
					Direction:  core.Row,
					AlignItems: core.AlignCenter,
					Gap:        tokens.Space8,
					Padding:    core.Symmetric(8, 18),
					Background: core.RGB(0xffffff),
					Color:      core.RGB(tokens.TextStrong),
					Cursor:     core.CursorPointer,
				}
				s.Hover = &core.Style{Background: core.RGB(tokens.HoverBg)}
				return s
			},
			OnPress: func(core.PressEvent) {
				i18n.SetLang(lang)
				open.Set(false)
			},
			Children: []core.Node{
				icons.Icon("Globe", 16),
				core.Text{
					Content: i18n.LangNames[lang],
					Style:   tokens.TextStyle(tokens.SizeName, tokens.WeightSemiBold, core.RGB(tokens.TextStrong)),
				},
			},
		}
	}

	return core.View{
		TestID: "start-lang",
		Style:  core.Style{Width: core.Pct(100), Position: core.Relative},
		Children: []core.Node{
			// 与卡片同宽同圆角（.start_lang .dropdown-toggle）
			core.View{
				StyleFunc: func() core.Style {
					s := core.Style{
						Direction:    core.Row,
						AlignItems:   core.AlignCenter,
						Gap:          tokens.Space8,
						Width:        core.Pct(100),
						Height:       core.Pt(52),
						Padding:      core.Symmetric(0, 18),
						BorderWidth:  1,
						BorderColor:  core.RGB(tokens.Border),
						CornerRadius: tokens.Radius14,
						Background:   core.RGBA(0xffffff, 0.92),
						Color:        core.RGB(tokens.TextStrong),
						Cursor:       core.CursorPointer,
					}
					s.Hover = &core.Style{
						BorderColor: core.RGB(tokens.TextFaint),
						Background:  core.RGB(0xffffff),
					}
					return s
				},
				OnPress: func(core.PressEvent) { open.Set(!open.GetUntracked()) },
				Children: []core.Node{
					icons.Icon("Globe", 16),
					core.Text{
						ContentFunc: func() string { return i18n.LangNames[i18n.Current()] },
						Style:       tokens.TextStyle(tokens.SizeName, tokens.WeightSemiBold, core.RGB(tokens.TextStrong)),
					},
					core.View{
						Style:    core.Style{AutoMargin: core.SideLeft}, // 箭头靠右（margin-left: auto）
						Children: []core.Node{icons.Icon("Chevron", 16)},
					},
				},
			},
			// 下拉列表（绝对定位挂在按钮下；.start_lang .dropdown-list min-width 100%）
			core.Dynamic(func(cx *core.Scope) core.Node {
				if !open.Get() {
					return nil
				}
				return core.View{
					Style: core.Style{
						Position:     core.Absolute,
						Top:          core.Pt(56),
						Left:         core.Pt(0),
						Right:        core.Pt(0),
						ZIndex:       tokens.ZHUD + 1, // TS .home_time:has(.dropdown-list) 同款压层
						Direction:    core.Column,
						BorderWidth:  1,
						BorderColor:  core.RGB(tokens.Border),
						CornerRadius: tokens.Radius12,
						Overflow:     core.Hidden,
						Shadows:      shadowToast,
					},
					Children: []core.Node{item(i18n.LangEN), item(i18n.LangZhCN)},
				}
			}),
		},
	}
}
