package home

// chroniclepanel.go：镇志面板（TS ChroniclePanel 120 行 + .home_chron 样式族）。
//
// 列出还没走完的阶段——AGE I / II 的里程碑（达成带日期、没达成带经验差），两档
// 全达成归档进标题计数、换成 AGE III / IV 占位任务；下方大事记（离乡 / 迁入，时间
// 正序）。挂在目标条正下方，由目标条开合（goalbar.go）。
//
// 重建口径：挂 HUD 慢树（chronicle 是慢变读数），无自状态。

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

// ChroniclePanel 画镇志面板整块（TS <div class="home_chron" role="group">）。
func ChroniclePanel(age int, c world.ChronicleView) core.Node {
	t := i18n.T()
	archived := chronicleAgeDone(c, 1) && chronicleAgeDone(c, 2)
	visible := []world.ChronicleEntryView{}
	for _, entry := range c.Entries {
		if entry.Age <= min(age, 3) || (entry.Age == 3 && (age >= 3 || archived)) {
			visible = append(visible, entry)
		}
	}
	done := 0
	for _, e := range visible {
		if e.At != nil {
			done++
		}
	}

	cols := []core.Node{}
	if !chronicleAgeDone(c, 1) {
		cols = append(cols, chronicleColumn(t, c, 1, t.Chronicle.Age1))
	}
	if !chronicleAgeDone(c, 2) {
		cols = append(cols, chronicleColumn(t, c, 2, t.Chronicle.Age2))
	}
	if (age >= 3 || archived) && !chronicleAgeDone(c, 3) {
		cols = append(cols, chronicleColumn(t, c, 3, t.Chronicle.Age3))
	}

	children := []core.Node{
		core.Text{ // .home_chron-title
			Content: fmt.Sprintf("%s · %s", t.Chronicle.Title, fmt.Sprintf(t.Chronicle.CountFmt, done, len(visible))),
			Style:   chronicleTitleStyle(),
		},
	}
	if len(cols) > 0 {
		children = append(children, core.View{ // .home_chron-cols（grid 2 列 → Row + 两个 Flex:1）
			Style:    core.Style{Direction: core.Row, Gap: 14, AlignItems: core.AlignStart},
			Children: cols,
		})
	}
	if len(c.Events) > 0 {
		rows := make([]core.Node, 0, len(c.Events))
		for _, e := range c.Events {
			text := fmt.Sprintf(t.Chronicle.ArrivalFmt, e.Name)
			if e.Type == "departure" {
				text = fmt.Sprintf(t.Chronicle.DepartureFmt, e.Name)
			}
			rows = append(rows, core.View{
				Style: chronicleRowStyle(true), // .home_chron-row-done
				Children: []core.Node{
					core.Text{Content: chronicleDateText(t, e.At), Style: chronicleValueStyle(true)},
					core.Text{Content: text, Style: chronicleNameStyle(true)},
				},
			})
		}
		children = append(children, core.View{
			Children: []core.Node{
				core.Text{Content: t.Chronicle.Events, Style: chronicleHeadStyle()},
				core.View{Style: chronicleListStyle(), Children: rows},
			},
		})
	}

	return core.View{
		TestID: "hud-chronicle",
		Role:   core.RoleGroup,
		Label:  t.Chronicle.Title,
		Style: func() core.Style {
			return core.Style{
				Direction:    core.Column,
				Gap:          10,
				Width:        core.Pt(chronicleWidth),
				MaxHeight:    core.Pt(chronicleMaxH),
				OverflowY:    core.OverflowScroll,
				Padding:      core.Symmetric(12, 14),
				BorderWidth:  1,
				BorderColor:  core.RGB(tokens.Border),
				CornerRadius: 12,
				Background:   core.RGBA(0xffffff, 0.96), // TS 0.94+blur（账本：实底代磨砂）
				Shadows:      tokens.ShadowLift,         // TS .home_chron 0 10px 24px
			}
		}(),
		Children: children,
	}
}

// chronicleAgeDone 是这一纪元的里程碑全达成没（TS ageDone：空段 every 空真，恒 true）。
func chronicleAgeDone(c world.ChronicleView, age int) bool {
	for _, e := range c.Entries {
		if e.Age == age && e.At == nil {
			return false
		}
	}
	return true
}

// chronicleDateText 是达成日期，如 "Spring D2/5 · Y1"（TS dateText）。
func chronicleDateText(t i18n.Strings, at float64) string {
	cal := sim.CalendarAt(at)
	return t.CalendarValue(t.Season.Name[cal.Season], cal.Day, sim.DaysPerSeason, cal.Year)
}

// chronicleColumn 是一档纪元的里程碑列（TS column）：达成带日期、没达成带经验差。
func chronicleColumn(t i18n.Strings, c world.ChronicleView, age int, label string) core.Node {
	rows := []core.Node{}
	for _, e := range c.Entries {
		if e.Age != age {
			continue
		}
		done := e.At != nil
		marker := core.Node(core.View{ // 未达成的圆点（.home_chron-dot：14×14 描边圈）
			Style: core.Style{
				Width: core.Pt(14), Height: core.Pt(14),
				CornerRadius: 7, BorderWidth: 2,
				BorderColor: core.RGB(tokens.Border),
			},
		})
		value := i18n.SignedDelta(e.XP)
		state := t.Chronicle.Pending
		if done {
			marker = icons.Icon("Check", 14)
			value = chronicleDateText(t, *e.At)
			state = t.Chronicle.Done
		}
		rows = append(rows, core.View{
			Style: chronicleRowStyle(done),
			Label: t.Goals.Name[e.ID] + " " + state, // TS aria-label
			Children: []core.Node{
				marker,
				core.Text{Content: t.Goals.Name[e.ID], Style: chronicleNameStyle(done)},
				core.Text{Content: value, Style: chronicleValueStyle(done)},
			},
		})
	}
	return core.View{
		Style:    core.Style{Direction: core.Column, FlexGrow: 1, FlexBasis: core.Pt(0)}, // minmax(0,1fr)
		Children: chronicleColumnKids(t, label, rows),
	}
}

// chronicleFutureColumn 是 AGE III / IV 的占位栏（TS futureColumn）：纯文本、不计数。
func chronicleFutureColumn(label string, tasks []string) core.Node {
	rows := make([]core.Node, 0, len(tasks))
	for _, task := range tasks {
		rows = append(rows, core.View{
			Style: chronicleRowStyle(false),
			Children: []core.Node{
				core.View{Style: core.Style{Width: core.Pt(14), Height: core.Pt(14), CornerRadius: 7,
					BorderWidth: 2, BorderColor: core.RGB(tokens.Border)}},
				core.Text{Content: task, Style: chronicleNameStyle(false)},
			},
		})
	}
	return core.View{
		Style:    core.Style{Direction: core.Column, FlexGrow: 1, FlexBasis: core.Pt(0)},
		Children: chronicleColumnKids(i18n.T(), label, rows),
	}
}

// chronicleColumnKids 是列头 + 清单（.home_chron-head + .home_chron-list）。
func chronicleColumnKids(t i18n.Strings, label string, rows []core.Node) []core.Node {
	return []core.Node{
		core.Text{Content: label, Style: chronicleHeadStyle()},
		core.View{Style: chronicleListStyle(), Children: rows},
	}
}

// chronicleTitleStyle 是面板标题（.home_chron-title：#3f3f46 15px/600）。
func chronicleTitleStyle() core.Style {
	return nameText()
}

// chronicleHeadStyle 是列头（.home_chron-head：#71717a 15px/600 + 下留 4）。
func chronicleHeadStyle() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(tokens.TextMuted))
	s.Margin = core.Edges{Bottom: 4}
	return s
}

// chronicleListStyle 是清单（.home_chron-list：column gap 2）。
func chronicleListStyle() core.Style {
	return core.Style{Direction: core.Column, Gap: 2}
}

// chronicleRowStyle 是一行（.home_chron-row：row 居中 gap 8、上下 3）。
// 字色不跟容器（账本 11b）——name / value 各自带色。
func chronicleRowStyle(done bool) core.Style {
	return core.Style{
		Direction:  core.Row,
		AlignItems: core.AlignCenter,
		Gap:        8,
		Padding:    core.Symmetric(3, 0),
	}
}

// chronicleNameStyle 是目标名（.home_chron-name：吃满剩余宽）。done 决定字色
// （.home_chron-row-done #3f3f46 / 未达成 #a1a1aa）。
func chronicleNameStyle(done bool) core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(chronicleRowColor(done)))
	s.FlexGrow = 1
	return s
}

// chronicleValueStyle 是日期或经验差（.home_chron-value：tabular）。
func chronicleValueStyle(done bool) core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(chronicleRowColor(done)))
	s.FontVariant = core.FontTabularNums
	s.WhiteSpace = core.WhiteSpaceNoWrap
	return s
}

func chronicleRowColor(done bool) uint32 {
	if done {
		return tokens.TextStrong
	}
	return tokens.TextFaint
}
