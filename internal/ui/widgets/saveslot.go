package widgets

import (
	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// 槽行（TS ui/SaveSlotRow 48 行）：槽名 + 地图名 + 存档时刻，行尾动作区由调用方给。
// 游戏内载入 modal（5.5-2）与启动页载入面板共用（TS 两处同用一支的口径）。
//
// 样式出处 app.css .save_slot-row/.save_slot-info/.save_slot-label/.save_slot-name
// /.save_slot-date/.save_slot-empty/.save_slot-btn（弹窗一族 .home_modal-btn-go 主
// 按钮变体也在 SaveSlotBtn 里），常量钉在 TestSaveSlotStyles。

const (
	slotPadY     core.Points = 12 // .save_slot-row padding 12px 14px
	slotPadX     core.Points = 14
	slotRadius   core.Points = 12 // .save_slot-row border-radius 12
	slotGap      core.Points = 12 // .save_slot-row gap 12
	slotInfoGap  core.Points = 2  // .save_slot-info gap 2
	slotBtnPadY  core.Points = 6  // .save_slot-btn padding 6px 14px
	slotBtnPadX  core.Points = 14
	slotBtnGap   core.Points = 6    // .save_slot-btn gap 6
	slotBtnRad   core.Points = 8    // .save_slot-btn border-radius 8
	slotDisabled             = 0.55 // .save_slot-row-empty opacity
)

// SaveSlotDate 是存档时刻的读值，如 "冬 第2/5天 · 第20年 · 08:20"（TS saveSlotDate）。
func SaveSlotDate(save sim.GameSave) string {
	t := i18n.T()
	calendar := sim.CalendarAt(save.Seconds)
	clock := sim.ClockAt(save.Seconds)
	seasonName := t.Season.Name[calendar.Season]
	return t.CalendarValue(seasonName, calendar.Day, sim.DaysPerSeason, calendar.Year) +
		" · " + i18n.ClockValue(clock.Hours, clock.Minutes)
}

// SaveSlotRow 是一个存档槽行：slot 是 "manual"/"auto"；save 为空显示空态。
// children 是行尾动作区（TS children：Load 按钮或确认条）。
func SaveSlotRow(slot string, save *sim.GameSave, children ...core.Node) core.Node {
	empty := save == nil
	info := []core.Node{core.Text{
		ContentFunc: func() string {
			if slot == "auto" {
				return i18n.T().Save.SlotAuto
			}
			if slot == "manual2" {
				return i18n.T().Save.SlotManual2
			}
			return i18n.T().Save.SlotManual1
		},
		Style: tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(tokens.TextMuted)),
	}}
	if empty {
		info = append(info, core.Text{
			ContentFunc: func() string { return i18n.T().Save.Empty },
			Style:       tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextFaint)),
		})
	} else {
		info = append(info,
			core.Text{Content: save.Name, Style: tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(tokens.TextStrong))},
			core.Text{Content: SaveSlotDate(*save), Style: tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextFaint))},
		)
	}
	return core.View{
		StyleFunc: func() core.Style {
			s := core.Style{
				Direction:      core.Row,
				AlignItems:     core.AlignCenter,
				JustifyContent: core.JustifySpaceBetween,
				Gap:            slotGap,
				Padding:        core.Symmetric(slotPadY, slotPadX),
				BorderWidth:    1,
				BorderColor:    core.RGB(tokens.BorderSoft),
				CornerRadius:   slotRadius,
			}
			if empty {
				s.Opacity = core.Alpha(slotDisabled)
			}
			return s
		},
		Children: append([]core.Node{core.View{
			Style:    core.Style{Direction: core.Column, Gap: slotInfoGap, MinWidth: core.Pt(0), FlexShrink: core.Shrink(1)},
			Children: info,
		}}, children...),
	}
}

// SaveSlotBtn 是槽行动作（.save_slot-btn；primary 是 .home_modal-btn-go 绿主钮，
// TS 弹窗的「确认 / 保存并重新开始」）。icon 是线性图标名（可空）；disabled = 空槽。
// id 是测试锚点（可空）。
func SaveSlotBtn(id string, label func() string, icon string, enabled, primary bool, onPress func()) core.Node {
	return core.View{
		TestID: id,
		StyleFunc: func() core.Style {
			padY := slotBtnPadY
			s := core.Style{
				Direction:    core.Row,
				AlignItems:   core.AlignCenter,
				Gap:          slotBtnGap,
				Padding:      core.Symmetric(padY, slotBtnPadX),
				BorderWidth:  1,
				CornerRadius: slotBtnRad,
				WhiteSpace:   core.WhiteSpaceNoWrap,
			}
			if i18n.Current() == i18n.LangZhCN {
				// :lang(zh) .save_slot-btn：CJK 字面在 Baloo 2 行盒里偏上，上多下少 2px 才视觉居中
				s.Padding = core.Edges{Top: 8, Right: slotBtnPadX, Bottom: 4, Left: slotBtnPadX}
			}
			if enabled {
				s.BorderColor = core.RGB(tokens.Border)
				s.Background = core.RGB(0xffffff)
				s.Color = core.RGB(tokens.TextStrong)
				s.Cursor = core.CursorPointer
				s.Hover = &core.Style{BorderColor: core.RGB(tokens.TextFaint)}
				if primary {
					// .home_modal-btn-go：绿主钮
					s.BorderColor = core.RGB(tokens.AccentDeep)
					s.Background = core.RGB(tokens.AccentMid)
					s.Color = core.RGB(0xffffff)
					s.Hover = &core.Style{BorderColor: core.RGB(tokens.Accent), Background: core.RGB(tokens.AccentSoft)}
				}
			} else {
				s.BorderColor = core.RGB(tokens.BorderSoft)
				s.Color = core.RGB(tokens.TextFaint)
			}
			return s
		},
		OnPress: func(core.PressEvent) {
			if enabled {
				onPress()
			}
		},
		Children: buttonChildren(icon, label, enabled, primary),
	}
}

// buttonChildren 按钮内容：可选图标 + 文案。图标空时**不挂空 View**——
// 0×0 节点也吃 gap，把文案推离中心（5.5-2 实机对不齐的根因）。
func buttonChildren(icon string, label func() string, enabled, primary bool) []core.Node {
	children := []core.Node{}
	if icon != "" {
		children = append(children, core.View{
			StyleFunc: func() core.Style {
				if enabled {
					return core.Style{}
				}
				return core.Style{Color: core.RGB(tokens.TextFaint)}
			},
			Children: []core.Node{icons.Icon(icon, 16)},
		})
	}
	children = append(children, core.Text{
		ContentFunc: label,
		StyleFunc: func() core.Style {
			color := tokens.TextStrong
			if !enabled {
				color = tokens.TextFaint
			}
			if enabled && primary {
				return tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(0xffffff))
			}
			return tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(color))
		},
	})
	return children
}
