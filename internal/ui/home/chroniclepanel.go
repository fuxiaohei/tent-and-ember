package home

// chroniclepanel.go：镇志面板（TS ChroniclePanel v0.4.16）——
// 左栏是选中任务的介绍（默认当前任务；放下营地不是清单行，走 campIntro），右栏是当前纪元的
// 任务清单——上一 age 没达成的顺延排头，达成带日期、没达成带经验；标题计数与清单同源。
// 清单行可点选（selected 高亮）；下方大事记（离乡 / 迁入，时间正序）。挂在目标条正下方。

import (
	"fmt"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// chronicleWidth / chronicleMaxH 是面板尺寸（.home_chron：720px 宽、最高 400 滚动）。
const (
	chronicleWidth = 720
	chronicleMaxH  = 400
)

// ChroniclePanel 画镇志面板整块（左介绍右清单，v0.4.16）。
func ChroniclePanel(cx *core.Scope, age int, goal world.GoalView, c world.ChronicleView) core.Node {
	_ = i18n.T()
	t := i18n.T()
	selected := core.NewSignal[*string](cx, nil)
	// 清单：当前 age 全列 + 上一 age 漏网（顺延排头）
	list := sim.ChroncleListOf(c.Entries, age,
		func(e world.ChronicleEntryView) int { return e.Age },
		func(e world.ChronicleEntryView) *float64 { return e.At })
	done := 0
	for _, e := range list {
		if e.At != nil {
			done++
		}
	}
	// 目标条那条的清单 id：放下营地 / 收尾句 / 建城完成都没有
	goalID := ""
	if goal.Kind == "milestone" {
		goalID = goal.ID
	}
	activeID := func() string {
		if sel := selected.Get(); sel != nil {
			return *sel
		}
		if goalID != "" {
			for _, e := range list {
				if e.ID == goalID {
					return goalID
				}
			}
		}
		if goal.Kind == "camp" {
			return ""
		}
		if len(list) > 0 {
			return list[0].ID
		}
		return ""
	}
	// 左栏三段：名字、状态（日期或经验）、介绍行；放下营地单独走 campIntro
	detail := func() (name, value string, intro []string) {
		id := activeID()
		if id != "" {
			for _, e := range list {
				if e.ID == id {
					value = ""
					if e.At != nil {
						value = dateTextAt(*e.At)
					} else {
						value = signedDeltaText(e.XP)
					}
					return t.Goals.Name[id], value, t.Goals.Intro[id]
				}
			}
		}
		if goal.Kind == "camp" {
			return t.Goals.Camp, "", t.Goals.CampIntro
		}
		return "", "", nil
	}
	label := t.Chronicle.Age1
	if age >= 3 {
		label = t.Chronicle.Age3
	} else if age >= 2 {
		label = t.Chronicle.Age2
	}
	// 右栏清单行（可点选）
	rows := []core.Node{}
	for _, e := range list {
		entry := e
		var mark core.Node = core.View{Style: core.Style{Width: core.Pt(14), Height: core.Pt(14)}}
		if entry.At != nil {
			mark = core.Node(icons.Icon("Check", 14))
		}
		value := signedDeltaText(entry.XP)
		if entry.At != nil {
			value = dateTextAt(*entry.At)
		}
		rows = append(rows, core.View{
			Role:    core.RoleButton,
			OnPress: func(core.PressEvent) { id := entry.ID; selected.Set(&id) },
			Style:   chronicleRowStyle(entry.At != nil),
			Children: []core.Node{
				mark,
				core.Text{Content: t.Goals.Name[entry.ID], Style: cardValueStyle()},
				core.Text{Content: value, Style: cardMutedStyle()},
			},
		})
	}
	detailName, detailValue, detailIntro := detail()
	introKids := []core.Node{}
	for _, line := range detailIntro {
		introKids = append(introKids, core.Text{Content: line, Style: cardMutedStyle()})
	}
	left := core.View{
		Style: core.Style{Direction: core.Column, AlignItems: core.AlignStart, Gap: 6, Width: core.Pt(280)},
		Children: append([]core.Node{
			core.View{Style: bareRowStyle(), Children: []core.Node{ // TS .home_chron-detail-head：裸排 gap 8
				core.Text{Content: detailName, Style: chronicleDetailName()},
				core.Text{Content: detailValue, Style: cardMutedStyle()},
			}},
		}, introKids...),
	}
	right := core.View{
		Style:    core.Style{Direction: core.Column, Gap: 2},
		Children: append([]core.Node{core.Text{Content: label, Style: chronicleHeadStyle()}}, rows...),
	}
	kids := []core.Node{
		core.Text{Content: fmt.Sprintf("%s · %s", t.Chronicle.Title, fmt.Sprintf(t.Chronicle.CountFmt, done, len(list))), Style: cardValueStyle()},
		core.View{Style: cardRowStyle(), Children: []core.Node{left, cardSep(), right}},
	}
	if len(c.Events) > 0 {
		eventRows := []core.Node{core.Text{Content: t.Chronicle.Events, Style: sectionTitleStyle()}}
		for _, ev := range c.Events {
			text := fmt.Sprintf(t.Chronicle.ArrivalFmt, ev.Name)
			if ev.Type == "departure" {
				text = fmt.Sprintf(t.Chronicle.DepartureFmt, ev.Name)
			}
			eventRows = append(eventRows, core.View{Style: cardRowStyle(), Children: []core.Node{
				core.Text{Content: dateTextAt(ev.At), Style: cardMutedStyle()},
				core.Text{Content: text, Style: cardValueStyle()},
			}})
		}
		kids = append(kids, core.View{Style: core.Style{Direction: core.Column, Gap: 4}, Children: eventRows})
	}
	return core.View{
		TestID:   "hud-chronicle",
		Role:     core.RoleGroup,
		Style:    chroniclePanelStyle(),
		Children: kids,
	}
}

// chronicleRowStyle 清单行（TS .home_chron-row：裸行 padding 3×0/gap 8——未达成 #a1a1aa、达成 #3f3f46）。
func chronicleRowStyle(done bool) core.Style {
	s := core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 8, Padding: core.Edges{Top: 3, Bottom: 3}}
	s.Color = core.RGB(0xa1a1aa) // 未达成浅灰
	if done {
		s.Color = core.RGB(0x3f3f46) // 达成黑
		s.Padding = core.Edges{Top: 3, Bottom: 3, Left: 6, Right: 6}
	}
	return s
}

// chronicleDot 未达成圆圈标记（TS .home_chron-dot：空心圈）。
func chronicleDot() core.Node {
	return core.View{Style: core.Style{Width: core.Pt(14), Height: core.Pt(14), BorderWidth: 1.5, BorderColor: core.RGB(0xa1a1aa), CornerRadius: 999}}
}

// chronicleDetailName 介绍名（TS .home_chron-detail-name：#3f3f46 15/600）。
func chronicleDetailName() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(0x3f3f46))
	return s
}

// chronicleHeadStyle 列标题（TS .home_chron-head：#71717a 15/600）。
func chronicleHeadStyle() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(tokens.TextMuted))
	return s
}

func chroniclePanelStyle() core.Style {
	s := cardHubStyle()
	s.Width = core.Pt(chronicleWidth)
	s.MaxHeight = core.Pt(chronicleMaxH)
	return s
}

// dateTextAt 达成日期（TS dateText：如 "Spring D2/5 · Y1"）。
// dateTextAt 达成日期（TS dateText：calendarAt → "Spring D2/5 · Y1"）。
func dateTextAt(at float64) string {
	cal := sim.CalendarAt(at)
	t := i18n.T()
	return fmt.Sprintf(t.Timeline.CalendarFmt, t.Season.Name[string(cal.Season)], cal.Day, sim.DaysPerSeason, cal.Year)
}

func signedDeltaText(xp float64) string {
	if xp >= 0 {
		return fmt.Sprintf("+%.0f", xp)
	}
	return fmt.Sprintf("%.0f", xp)
}

// chronicleDateText 是 cityreportpanel 的兼容包装（旧函数名）。
func chronicleDateText(t i18n.Strings, at float64) string { _ = t; return dateTextAt(at) }
