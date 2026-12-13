package home

// reportpanel.go：建镇总结弹框（TS ReportPanel 170 行 + .home_report 样式族）。
//
// 一张纪念图位 + 镇况数字 + 已达成的里程碑与日期。升级成功立即弹；「继续」
// 收起回原倍率，目标条的「镇志」可再开。纪念图在建镇那一拍随机抽定、重开沿用
// （TS FOUND_TOWN_IMAGES 10 张，assets/foundtown 包）。
//
// 弹窗壳是 .home_modal 族的 .home_report-card 变体（560 宽、pad 20/24、gap 10、
// 最高窗高-80 纵滚）——Esc / backdrop 收同款。里程碑折叠照 <details> 口径
// （storageOpen 同款信号，壳建在长命 scope）。

import (
	"fmt"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim/world"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// reportCardW/reportPadY/reportPadX/reportGap/reportPhotoH 是 .home_report-card
// 覆盖 .home_modal-card 的四个值与图高。
const (
	reportCardW  = 560
	reportPadY   = 20
	reportPadX   = 24
	reportGap    = 10
	reportPhotoH = 240
	// reportMilestonesMaxH 是折叠里里程碑清单的滚动高（.home_report-milestone-list）。
	reportMilestonesMaxH = 140
)

// ReportPanelData 是总结弹框读数（TS ReportPanelProps）。
type ReportPanelData struct {
	Founded    world.FoundedView
	Chronicle  world.ChronicleView
	Name       string
	Image      []byte // 纪念图 webp 字节；nil = 占位文案（TS imageFailed 同款）
	Milestones bool   // 里程碑折叠开合
}

// ReportPanel 画总结弹框（TS <div class="home_modal home_report">）。
func ReportPanel(cx *core.Scope, d ReportPanelData, toggleMilestones func(), onClose func()) core.Node {
	t := i18n.T()

	dateText := chronicleDateText(t, d.Founded.At)
	achieved := []world.ChronicleEntryView{}
	for _, e := range d.Chronicle.Entries {
		if e.At != nil {
			achieved = append(achieved, e)
		}
	}

	// —— 镇况四格（TS .home_report-stats grid 4 列）——
	stats := core.View{
		Style: core.Style{Direction: core.Row, AlignItems: core.AlignStart, Gap: 8},
		Children: []core.Node{
			reportStat(t.Report.Population, fmt.Sprintf(t.Report.PopulationValueFmt, d.Founded.Population)),
			reportStat(t.Report.Trade, fmt.Sprintf(t.Report.TradeValueFmt, i18n.ResourceValue(d.Founded.TradeValue))),
			reportStat(t.Report.Festivals, fmt.Sprintf(t.Report.FestivalsValueFmt, d.Founded.Festivals)),
			reportStat(t.Report.Departures, fmt.Sprintf(t.Report.DeparturesValueFmt, d.Founded.Departures)),
		},
	}

	// —— 建筑清单 chips（.home_report-buildings：标签行内 + chips 换行）——
	chips := []core.Node{}
	for _, b := range d.Founded.Buildings {
		chips = append(chips, core.Text{
			Content: fmt.Sprintf(t.Report.BuildingCountFmt, t.Assets.Buildings[string(b.Building)], b.Count),
			Style:   tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextInk)),
		})
	}
	buildings := core.View{
		Style: core.Style{Direction: core.Row, AlignItems: core.AlignBaseline, Gap: 4, Wrap: core.WrapReverse},
		Children: append([]core.Node{
			core.Text{Content: t.Report.Buildings, Style: mutedIconText()},
		}, chips...),
	}

	// —— 里程碑折叠（<details>：summary 行 + 清单 140 滚动）——
	milestoneKids := []core.Node{core.View{
		Style: core.Style{
			Direction:      core.Row,
			AlignItems:     core.AlignBaseline,
			JustifyContent: core.JustifySpaceBetween,
			PointerEvents:  core.PointerEventsOn,
		},
		OnPress: func(core.PressEvent) { toggleMilestones() },
		Children: []core.Node{
			core.Text{Content: t.Report.Milestones, Style: nameText()},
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
			BorderColor: core.RGB(tokens.SepLine), // .home_report-milestones border-top #e4e4e7
		},
		Children: milestoneKids,
	}

	// —— 纪念图（TS <img> object-fit: cover；字节图必载，失败位走占位）——
	photo := core.Node(core.View{
		Style: core.Style{
			Width:        core.Pt(reportCardW - 2*reportPadX),
			Height:       core.Pt(reportPhotoH),
			CornerRadius: 10,
			Background:   core.RGB(tokens.BorderSoft),
			AlignItems:   core.AlignCenter, JustifyContent: core.JustifyCenter,
		},
		Children: []core.Node{core.Text{Content: t.Report.Placeholder, Style: mutedIconText()}},
	})
	if len(d.Image) > 0 {
		photo = core.Image{
			Source: core.ImageSource{Data: d.Image}, // ResizeMode 零值即 Cover（TS object-fit: cover）
			Label:  t.Report.ImageAlt,
			Style: core.Style{
				Width:        core.Pt(reportCardW - 2*reportPadX),
				Height:       core.Pt(reportPhotoH),
				CornerRadius: 10,
			},
		}
	}

	content := []core.Node{
		core.Text{Content: d.Name, Style: nameText()}, // .home_report-subtitle 镇名
		core.Text{Content: fmt.Sprintf(t.Report.FoundedFmt, dateText, d.Founded.Days), Style: mutedIconText()},
		photo,
		stats,
		buildings,
		milestones,
		core.View{ // .home_modal-confirm：继续（收局回原倍率）
			Style:    core.Style{Direction: core.Row, JustifyContent: core.JustifyEnd, Margin: core.Edges{Top: 8}},
			Children: []core.Node{reportGoButton(t.Report.Continue, onClose)},
		},
	}
	return reportShell(cx, t.Report.Title, onClose, content)
}

// reportStat 是镇况一格（.home_report-stat：键一行、值一行 17/600）。
func reportStat(key, value string) core.Node {
	return core.View{
		Style: core.Style{Direction: core.Column, Gap: 2, FlexGrow: 1},
		Children: []core.Node{
			core.Text{Content: key, Style: mutedIconText()},
			core.Text{Content: value, Style: tokens.TextStyle(17, tokens.WeightSemiBold, core.RGB(tokens.TextStrong))},
		},
	}
}

// reportGoButton 是绿钮（.save_slot-btn.home_modal-btn-go + 勾图标）。
func reportGoButton(label string, onPress func()) core.Node {
	return core.View{
		TestID: "report-continue",
		Style: core.Style{
			Direction:     core.Row,
			AlignItems:    core.AlignCenter,
			Gap:           6,
			Padding:       core.Symmetric(8, 16),
			BorderWidth:   1,
			BorderColor:   core.RGB(tokens.Accent),
			CornerRadius:  8,
			Background:    core.RGB(tokens.AccentSoft),
			PointerEvents: core.PointerEventsOn,
		},
		OnPress:  func(core.PressEvent) { onPress() },
		Children: []core.Node{icons.Icon("Check", 16), core.Text{Content: label, Style: nameText()}},
	}
}

// reportShell 是总结弹框的壳（.home_modal 族 + .home_report-card 覆盖值）：
// 全屏压暗 backdrop（点外面收）+ 居中卡片 + Esc 收（modalShell 同款语义）。
func reportShell(cx *core.Scope, title string, onClose func(), content []core.Node) core.Node {
	cx.OnKey("escape", func() { onClose() })
	return core.View{
		TestID: "hud-report",
		Role:   core.RoleDialog,
		Label:  title,
		Style: core.Style{
			Position: core.Absolute, Top: core.Pt(0), Right: core.Pt(0), Bottom: core.Pt(0), Left: core.Pt(0),
			ZIndex: modalZ, Direction: core.Row, AlignItems: core.AlignCenter, JustifyContent: core.JustifyCenter,
		},
		Children: []core.Node{
			core.View{ // .home_modal-backdrop
				TestID: "hud-report-backdrop",
				Style: core.Style{
					Position: core.Absolute, Top: core.Pt(0), Right: core.Pt(0), Bottom: core.Pt(0), Left: core.Pt(0),
					Background: core.RGBA(0xeaeaea, 0.6), BackdropFilters: []core.Filter{core.Blur(2)},
					PointerEvents: core.PointerEventsOn, Cursor: core.CursorPointer,
				},
				OnPress: func(core.PressEvent) { onClose() },
			},
			core.View{
				TestID:  "hud-report-card",
				OnPress: func(core.PressEvent) {},
				Style: core.Style{
					Position: core.Relative, Direction: core.Column, Gap: reportGap,
					Width:       core.Pt(reportCardW),
					MaxHeight:   core.Pt(720), // TS calc(100vh - 80px)：按常见窗高钉 640+2×pad
					OverflowY:   core.OverflowScroll,
					Padding:     core.Symmetric(reportPadY, reportPadX),
					BorderWidth: 1, BorderColor: core.RGB(tokens.Border),
					CornerRadius: 16, Background: core.RGBA(0xffffff, 0.95),
				},
				Children: append([]core.Node{core.Text{
					Content: title,
					Style:   tokens.TextStyle(tokens.SizeHead, tokens.WeightBold, core.RGB(tokens.TextStrong)),
				}}, content...),
			},
		},
	}
}
