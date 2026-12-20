package home

// goalbar.go：目标条（TS GoalBar 127 行 + .home_goal 样式族）。
//
// 人口栏下的一条按钮，恒写着下一个目标（camp / age / milestone / founded 四态）；
// 点开正下方的镇志面板（openDock="chronicle"，与底部坞互斥；Esc 收起走 root 的
// 梯子）；建镇后末尾多一颗镇志图标开总结弹框（5.9 ReportPanel 钩子，未接线前
// toast）。愿望还在等时第二行写「谁想要什么 · 还剩几天」。
//
// 重建口径：整条挂 HUD 慢树（goal / chronicle / petition 都是慢变读数）；开合
// 在自己的小 Dynamic 里读 openDock——慢树不因开合重建（快慢信号分家同款）。
//
// 有意偏差：TS .home_goal-popups 是 absolute（top calc(100% + 6px) right 0，
// 不占流；开发档右列含 DebugBar 时挂在整列底边下）；这里流内挂 pill 下方、右对齐
// ——生产（右列无 DebugBar）几何等价，开发档 DebugBar 被推下而非被盖。
// 抬栏照 TS：面板开着整条 z 从 20 抬到 31（.home_goal:has(.home_goal-popups)
// 同款，压住资源栏 / 调试栏；时间栏的语种下拉仍压得住目标条）。

import (
	"fmt"
	"math"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// goalZHUD / goalZRaised 是 .home_goal 的两档 z（--z-hud 20 / --z-dock+1 31）。
const (
	goalZHUD    = 20
	goalZRaised = 31
)

// GoalBarData 是目标条读数（TS GoalBarProps）。
type GoalBarData struct {
	Goal      world.GoalView
	Age       int
	Founded   bool // 已建镇：标题切 AGE III，末尾显示镇志 / 总结按钮
	Chronicle world.ChronicleView
	Petition  *world.PetitionView
}

// GoalBarActions 是目标条回调（TS onOpen / onOpenReport）。
type GoalBarActions struct {
	ToggleChronicle func(open bool) // 开 / 关镇志面板（开时让放置，root 接）
	OpenReport      func()          // 镇志图标：建镇总结弹框（5.9-2 已接 openReport）
}

// goalLabel 是主行标题：建镇后换成 AGE III 标题（TS label()）。
func goalLabel(t i18n.Strings, d GoalBarData) string {
	if d.Founded {
		return t.Goals.Age3Title
	}
	return t.Goals.Label
}

// goalText 是一句目标文字（TS text()）。
func goalText(t i18n.Strings, d GoalBarData) string {
	switch d.Goal.Kind {
	case "camp":
		return t.Goals.Camp
	case "founded":
		return t.Goals.Age3Done
	case "milestone":
		return t.Goals.Name[d.Goal.ID]
	default: // "age"
		if d.Age >= 3 {
			return t.Goals.Age3
		}
		if d.Age >= 2 {
			return t.Goals.Age2
		}
		return t.Goals.Age1
	}
}

// goalProgressText 是进度读数，如 "12 / 16"；没有进度、目标不超过 1 时是空串
// （TS progressText()，JS 数字直印 ⇔ %v）。
func goalProgressText(d GoalBarData) string {
	if d.Goal.Kind == "camp" || d.Goal.Kind == "founded" {
		return ""
	}
	p := d.Goal.Progress
	if p == nil || p.Target <= 1 {
		return ""
	}
	return fmt.Sprintf("%v / %v", p.Current, p.Target)
}

// goalXPText 是里程碑的经验读数（TS xpText()：signedDelta）。
func goalXPText(d GoalBarData) string {
	if d.Goal.Kind != "milestone" {
		return ""
	}
	return i18n.SignedDelta(d.Goal.XP)
}

// goalWishLine 是愿望第二行：只写还在等的那条（TS wishLine()）。
func goalWishLine(t i18n.Strings, d GoalBarData) string {
	info := d.Petition
	if info == nil || info.Result != nil {
		return ""
	}
	building := ""
	if info.Building != nil {
		building = t.Assets.Buildings[*info.Building]
	}
	left := t.PetitionLeft(int(math.Ceil(info.Left / sim.DayGameSeconds)))
	return fmt.Sprintf(t.Petition.WantFmt, info.Name, t.PetitionWishText(info.Kind, building), left)
}

// goalAria 是按钮读屏名：进度与经验各占一段、没有就不带，愿望再缀一段
// （TS aria-label：goals.aria(text, progress, xp) + ` · ${wishLine}`）。
// goals.aria 是分支模板，这里按 TS 分支手拼（AriaFmt 全带形态只作对照）。
func goalAria(t i18n.Strings, d GoalBarData) string {
	text := goalText(t, d)
	aria := t.Goals.AriaPrefix + text
	if p := goalProgressText(d); p != "" {
		aria += ", " + p
	}
	if xp := goalXPText(d); xp != "" {
		aria += ", " + xp + t.Goals.AriaXP
	}
	if wish := goalWishLine(t, d); wish != "" {
		aria += " · " + wish
	}
	return aria
}

// GoalBar 画目标条整条：pill 行 + 开着时的镇志面板（TS <div class="home_goal">）。
// open 读 openDock（"chronicle" 开着是 true）——在小 Dynamic 里读才算被订阅。
// cx 供窄窗档（TS @media 1040：pill 收窄 360 + 目标文字换行）。
func GoalBar(cx *core.Scope, d GoalBarData, open func() bool, a GoalBarActions) core.Node {
	return core.Dynamic(func(*core.Scope) core.Node {
		isOpen := open()
		t := i18n.T()
		narrow := cx.Env().Window().Width <= 1040
		children := []core.Node{goalPill(t, d, isOpen, a, narrow)}
		if isOpen {
			children = append(children, core.View{
				Style:    core.Style{Direction: core.Column, AlignItems: core.AlignEnd, Margin: core.Edges{Top: 6}},
				Children: []core.Node{ChroniclePanel(cx, d.Age, d.Goal, d.Chronicle)},
			})
		}
		z := goalZHUD
		if isOpen {
			z = goalZRaised
		}
		return core.View{
			TestID: "hud-goal",
			Style: core.Style{
				Direction:  core.Column,
				AlignItems: core.AlignEnd,
				ZIndex:     z,
			},
			Children: children,
		}
	})
}

// goalPill 是那条胶囊（TS .home_goal-pill：主钮 + 建镇后的镇志小钮）。
func goalPill(t i18n.Strings, d GoalBarData, open bool, a GoalBarActions, narrow bool) core.Node {
	progressText := goalProgressText(d)
	xpText := goalXPText(d)
	wishLine := goalWishLine(t, d)

	mainStyle := nameText() // .home_goal-text #3f3f46/600
	if narrow {
		mainStyle.WhiteSpace = 0 // TS @media 1040：white-space: normal（收窄后换行）
	}

	// 主钮里的目标行（TS .home_goal-row：标签/目标/进度/经验右对齐一排，按基线对齐）
	rowKids := []core.Node{
		core.Text{Content: goalLabel(t, d), Style: mutedIconText()}, // .home_goal-label #71717a
		core.Text{Content: goalText(t, d), Style: mainStyle},
	}
	if progressText != "" {
		rowKids = append(rowKids, core.Text{Content: progressText, Style: goalProgressStyle()})
	}
	if xpText != "" {
		rowKids = append(rowKids, core.Text{Content: xpText, Style: goalXPStyle()})
	}
	btnKids := []core.Node{core.View{
		Style:    core.Style{Direction: core.Row, AlignItems: core.AlignBaseline, JustifyContent: core.JustifyEnd, Gap: 10},
		Children: rowKids,
	}}
	if wishLine != "" {
		btnKids = append(btnKids, core.View{
			Style: core.Style{
				Direction:      core.Row,
				AlignItems:     core.AlignCenter,
				JustifyContent: core.JustifyEnd,
				Gap:            6,
				Borders:        core.Edges{Top: 1}, // 只上边线（.home_goal-petition border-top）
				BorderColor:    core.RGB(tokens.Border),
				Padding:        core.Edges{Top: 8},
			},
			Children: []core.Node{
				icons.Icon("Wish", 15),
				core.Text{Content: wishLine, Style: mutedIconText()},
			},
		})
	}

	btn := core.View{
		TestID: "hud-goal-btn",
		Style: func() core.Style {
			s := core.Style{
				Direction:      core.Column,
				AlignItems:     core.AlignStretch,
				JustifyContent: core.JustifyCenter,
				Gap:            8,
				FlexGrow:       1,
				PointerEvents:  core.PointerEventsOn,
			}
			s.FocusVisible = tokens.FocusRing(tokens.FocusMuted, 1) // :focus-visible #a1a1aa offset 1
			return s
		}(),
		Label:         goalAria(t, d),
		Expanded:      func() bool { return open },
		ShowsExpanded: true,
		OnPress:       func(core.PressEvent) { a.ToggleChronicle(!open) },
		Children:      btnKids,
	}

	kids := []core.Node{btn}
	if d.Founded {
		kids = append(kids, core.View{
			TestID: "hud-goal-report",
			Style: func() core.Style {
				s := core.Style{
					Direction:     core.Row,
					AlignItems:    core.AlignCenter,
					AlignSelf:     core.AlignCenter,
					Padding:       core.Symmetric(2, 2),
					CornerRadius:  8,
					PointerEvents: core.PointerEventsOn,
				}
				s.FocusVisible = tokens.FocusRing(tokens.FocusMuted, 1)
				s.Hover = &core.Style{Background: core.RGBA(0, 0.05), Color: core.RGB(tokens.TextStrong)}
				return s
			}(),
			Label:   t.Goals.Founded,
			Tooltip: core.Text{Content: t.Goals.Founded}, // TS title：原生气泡（dropdown 同款口径）
			OnPress: func(core.PressEvent) { a.OpenReport() },
			Children: []core.Node{
				icons.Icon("Chronicle", 16),
			},
		})
	}

	return core.View{
		TestID: "hud-goal-pill",
		Style: func() core.Style {
			s := core.Style{
				Direction:    core.Row,
				AlignItems:   core.AlignStretch,
				Gap:          8,
				MinHeight:    core.Pt(40),
				Padding:      core.Symmetric(8, 14),
				BorderWidth:  1,
				BorderColor:  core.RGB(tokens.Border),
				CornerRadius: 12,
				Background:   core.RGBA(0xffffff, 0.92), // TS 0.92+blur（账本：实底代磨砂）
			}
			if narrow {
				s.MaxWidth = core.Pt(360) // TS @media 1040 .home_goal{max-width:360}
			}
			s.Hover = &core.Style{Background: core.RGB(0xffffff)}
			return s
		}(),
		Children: kids,
	}
}

// goalProgressStyle 是进度读数（.home_goal-progress：#71717a 15px tabular）。
func goalProgressStyle() core.Style {
	s := mutedIconText()
	s.FontVariant = core.FontTabularNums
	return s
}

// goalXPStyle 是里程碑经验（.home_goal-xp：#efb64e 15px/600 tabular，与经验条同色）。
func goalXPStyle() core.Style {
	s := tabularText()
	s.Color = core.RGB(tokens.Gold)
	return s
}
