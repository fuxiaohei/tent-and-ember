package home

import (
	"fmt"
	"strconv"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// 人口栏（TS pages/home/PopulationBar）：经验 / 人口 / 工作三段，纯展示。
// 人口与工作是整数计数，不走 FormatResource 的档位格式。

// PopBarData 是人口栏的数据面（TS PopulationBarProps）。
type PopBarData struct {
	Population sim.PopulationCount
	Exp        sim.ExperienceView
}

// popBarStyle 是人口栏卡片（.home_pop：40 高 + 0 14 内距）。
func popBarStyle() core.Style {
	s := barPanel()
	s.Direction = core.Row
	s.AlignItems = core.AlignCenter
	s.Height = core.Pt(barHeight)
	s.Padding = core.Symmetric(0, barPadX)
	return s
}

// xpTrack 是经验条（.home_xp-track：满宽 = 总最大值，填充 = 当前值，
// 刻度 = 当前上限，刻度右侧压暗）。
func xpTrack(exp sim.ExperienceView) core.Node {
	pct := func(v float64) float64 {
		if exp.Max <= 0 {
			return 0
		}
		return v / exp.Max
	}
	fillW := pct(exp.Value) * xpTrackW
	dimLeft := pct(exp.Cap) * xpTrackW
	capLeft := pct(exp.Cap)*xpTrackW + xpCapMargin

	return core.View{
		Style: core.Style{
			Width:        core.Pt(xpTrackW),
			Height:       core.Pt(xpTrackH),
			CornerRadius: xpRadius,
			Background:   core.RGB(xpTrackColor),
			Position:     core.Relative,
		},
		Children: []core.Node{
			// 填充
			core.View{Style: core.Style{
				Position:     core.Absolute,
				Top:          core.Pt(0),
				Left:         core.Pt(0),
				Height:       core.Pt(xpTrackH),
				Width:        core.Pt(core.Points(fillW)),
				CornerRadius: xpRadius,
				Background:   core.RGB(tokens.Gold),
			}},
			// 刻度右侧压暗
			core.View{Style: core.Style{
				Position:   core.Absolute,
				Top:        core.Pt(0),
				Right:      core.Pt(0),
				Height:     core.Pt(xpTrackH),
				Width:      core.Pt(core.Points(xpTrackW - dimLeft)),
				Background: xpDimColor,
			}},
			// 上限刻度
			core.View{Style: core.Style{
				Position:   core.Absolute,
				Top:        core.Pt(-1),
				Left:       core.Pt(core.Points(capLeft)),
				Height:     core.Pt(xpTrackH + 2),
				Width:      core.Pt(xpCapW),
				Background: core.RGB(xpCapColor),
			}},
		},
	}
}

// popItem 是一段（图标 + 读数）。
// popItem 是人口栏一项：图标 + 读数。label 是整块读屏名（TS aria-label）。
func popItem(icon string, label func() string, value func() core.Node) core.Node {
	return core.View{
		Label: label(),
		Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: resGap},
		Children: []core.Node{
			icons.Icon(icon, 20),
			value(),
		},
	}
}

// PopulationBar 是右上角人口栏（TS PopulationBar）。
func PopulationBar(d PopBarData) core.Node {
	xpText := func() core.Node {
		return core.Text{
			ContentFunc: func() string {
				return strconv.Itoa(int(d.Exp.Value)) + " / " + strconv.Itoa(int(d.Exp.Cap))
			},
			Style: func() core.Style {
				s := tabularText()
				s.TextAlign = core.TextAlignLeft // .home_pop-value-xp：不给定宽
				return s
			}(),
		}
	}
	ageBadge := core.Text{
		ContentFunc: func() string {
			if d.Exp.Age >= 3 {
				return i18n.T().Experience.Age3
			}
			return i18n.T().Experience.Age2
		},
		StyleFunc: func() core.Style {
			s := tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(tokens.TextMuted))
			s.LetterSpacingEm = 0.02
			return s
		},
	}

	children := []core.Node{popItem("Experience", func() string { return i18n.T().Experience.Label }, func() core.Node {
		parts := []core.Node{}
		if d.Exp.Age >= 2 {
			parts = append(parts, ageBadge)
		}
		parts = append(parts, xpTrack(d.Exp), xpText())
		return core.View{Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: resGap}, Children: parts}
	})}

	children = append(children, sepNode(sepMarginX))
	children = append(children, popItem("People", func() string {
		return fmt.Sprintf(i18n.T().Population.PeopleAria, strconv.Itoa(d.Population.People))
	}, func() core.Node {
		return core.Text{
			ContentFunc: func() string {
				return strconv.Itoa(d.Population.People) + "/" + strconv.Itoa(d.Population.Jobs) // TS 0/0 口径
			},
			StyleFunc: func() core.Style {
				s := tabularText()
				s.FontWeight = tokens.WeightSemiBold
				s.MinWidth = core.Pt(popValueWideMinW)
				s.TextAlign = core.TextAlignRight
				return s
			},
		}
	}))

	children = append(children, sepNode(sepMarginX))
	children = append(children, popItem("Work", func() string {
		return fmt.Sprintf(i18n.T().Population.JobsAriaFmt, strconv.Itoa(d.Population.Working), strconv.Itoa(d.Population.Jobs))
	}, func() core.Node {
		return core.Text{
			ContentFunc: func() string {
				return strconv.Itoa(d.Population.Working) + "/" + strconv.Itoa(d.Population.Jobs)
			},
			StyleFunc: func() core.Style {
				s := tabularText()
				s.MinWidth = core.Pt(popValueWideMinW) // .home_pop-value-wide："x/y"
				s.TextAlign = core.TextAlignRight
				return s
			},
		}
	}))

	// TS .home_popcard 两行：第一行星标 + 经验条、第二行人 + 工作（children 已是横排段，分两 Row）
	rowStyle := core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: resGap}
	return core.View{
		TestID: "hud-pop",
		Label:  i18n.T().Population.Group, // TS aria-label={strings.population.group}
		Style:  cardHubStyle(),
		Children: []core.Node{
			core.View{Style: rowStyle, Children: children[:1]},                          // 星 + 经验段（popItem 一项）
			core.View{Style: rowStyle, Children: []core.Node{children[2], children[4]}}, // 人 + 工作（TS 两项并排无竖线）
		},
	}
}
