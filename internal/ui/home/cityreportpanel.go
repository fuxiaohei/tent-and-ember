package home

// cityreportpanel.go：建城总结弹框（TS CityReportPanel 1:1）：自动拍下的镇子照片 +
// 镇况数字 + 已达成的里程碑与日期。建城达成那一拍弹一次；收起后目标条镇志按钮可再开。

import (
	"fmt"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/tokens"
)

// CityReportData 是建城总结弹框读数。
type CityReportData struct {
	Founded     world.FoundedView
	CompletedAt float64
	Chronicle   world.ChronicleView
	Name        string
	Image       []byte // 自动拍下的镇子照片；nil = 占位块
	Milestones  bool
}

// CityReportPanel 画建城总结弹框（TS <div class="home_modal home_report">）。
func CityReportPanel(cx *core.Scope, d CityReportData, toggleMilestones func(), onClose func()) core.Node {
	t := i18n.T()
	dateText := chronicleDateText(t, d.CompletedAt)
	achieved := []world.ChronicleEntryView{}
	for _, e := range d.Chronicle.Entries {
		if e.At != nil {
			achieved = append(achieved, e)
		}
	}

	stats := core.View{
		Style: core.Style{Direction: core.Row, AlignItems: core.AlignStart, Gap: 8},
		Children: []core.Node{
			reportStat(t.CityReport.Population, fmt.Sprintf(t.CityReport.PopulationValueFmt, d.Founded.Population)),
			reportStat(t.CityReport.Trade, fmt.Sprintf(t.CityReport.TradeValueFmt, i18n.ResourceValue(d.Founded.TradeValue))),
			reportStat(t.CityReport.Festivals, fmt.Sprintf(t.CityReport.FestivalsValueFmt, d.Founded.Festivals)),
			reportStat(t.CityReport.Departures, fmt.Sprintf(t.CityReport.DeparturesValueFmt, d.Founded.Departures)),
		},
	}

	chips := []core.Node{}
	for _, b := range d.Founded.Buildings {
		chips = append(chips, core.Text{
			Content: fmt.Sprintf(t.CityReport.BuildingCountFmt, t.Assets.Buildings[string(b.Building)], b.Count),
			Style:   tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextInk)),
		})
	}
	buildings := core.View{
		Style: core.Style{Direction: core.Row, AlignItems: core.AlignBaseline, Gap: 4, Wrap: core.WrapReverse},
		Children: append([]core.Node{
			core.Text{Content: t.CityReport.Buildings, Style: mutedIconText()},
		}, chips...),
	}

	milestoneKids := []core.Node{core.View{
		Style: core.Style{
			Direction:      core.Row,
			AlignItems:     core.AlignBaseline,
			JustifyContent: core.JustifySpaceBetween,
			PointerEvents:  core.PointerEventsOn,
		},
		OnPress: func(core.PressEvent) { toggleMilestones() },
		Children: []core.Node{
			core.Text{Content: t.CityReport.Milestones, Style: nameText()},
			core.Text{Content: fmt.Sprintf(t.Chronicle.CountFmt, len(achieved), len(d.Chronicle.Entries)),
				Style: mutedIconText()},
		},
	}}
	if d.Milestones {
		rows := []core.Node{}
		for _, e := range achieved {
			rows = append(rows, core.View{
				Style: core.Style{Direction: core.Row, AlignItems: core.AlignBaseline, JustifyContent: core.JustifySpaceBetween, Gap: 8},
				Children: []core.Node{
					core.Text{Content: t.Goals.Name[e.ID], Style: mutedIconText()},
					core.Text{Content: chronicleDateText(t, *e.At), Style: goalProgressStyle()},
				},
			})
		}
		milestoneKids = append(milestoneKids, core.View{
			Style: core.Style{
				Direction: core.Column,
				Gap:       4,
				MaxHeight: core.Pt(reportMilestonesMaxH),
				OverflowY: core.OverflowScroll,
				Margin:    core.Edges{Top: 6},
			},
			Children: rows,
		})
	}
	milestones := core.View{
		Style: core.Style{
			Direction:   core.Column,
			Margin:      core.Edges{Top: 8},
			Padding:     core.Edges{Top: 8},
			BorderWidth: 0,
			Borders:     core.Edges{Top: 1},
			BorderColor: core.RGB(tokens.SepLine),
		},
		Children: milestoneKids,
	}

	photo := core.Node(core.View{
		Style: core.Style{
			Width:        core.Pt(reportCardW - 2*reportPadX),
			Height:       core.Pt(reportPhotoH),
			CornerRadius: 10,
			Background:   core.RGB(tokens.BorderSoft),
			AlignItems:   core.AlignCenter, JustifyContent: core.JustifyCenter,
		},
		Children: []core.Node{core.Text{Content: t.CityReport.Placeholder, Style: mutedIconText()}},
	})
	if len(d.Image) > 0 {
		photo = core.Image{
			Source: core.ImageSource{Data: d.Image},
			Label:  t.CityReport.ImageAlt,
			Style: core.Style{
				Width:        core.Pt(reportCardW - 2*reportPadX),
				Height:       core.Pt(reportPhotoH),
				CornerRadius: 10,
			},
		}
	}

	content := []core.Node{
		core.Text{Content: d.Name, Style: nameText()},
		core.Text{Content: fmt.Sprintf(t.CityReport.CompletedFmt, dateText, int(d.CompletedAt/sim.DayGameSeconds)+1), Style: mutedIconText()},
		photo,
		stats,
		buildings,
		milestones,
		core.View{
			Style:    core.Style{Direction: core.Row, JustifyContent: core.JustifyEnd, Margin: core.Edges{Top: 8}},
			Children: []core.Node{reportGoButton(t.CityReport.Continue, onClose)},
		},
	}
	return reportShell(cx, t.CityReport.Title, onClose, content)
}
