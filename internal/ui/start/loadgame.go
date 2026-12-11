package start

import (
	"os"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/tokens"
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

// loadGamePanel 是载入面板（TS pages/start/LoadGamePanel）：两槽行 + 导出 / 载入，
// 底部载入本地 JSON（不经槽）。槽内容在面板打开时读好（每次进面板现读）。
func loadGamePanel(cx *core.Scope, begin func(Round)) core.Node {
	badFile := core.NewSignal[bool](cx, false)

	saves := map[game.SaveSlot]sim.GameSave{}
	for _, slot := range []game.SaveSlot{game.SlotManual, game.SlotAuto} {
		if save, ok := game.ReadSave(slot); ok {
			saves[slot] = save
		}
	}

	row := func(slot game.SaveSlot) core.Node {
		save, ok := saves[slot]
		title := i18n.T().Save.SlotManual
		if slot == game.SlotAuto {
			title = i18n.T().Save.SlotAuto
		}
		info := []core.Node{core.Text{Content: title, Style: fadeLabel()}}
		if ok {
			info = append(info,
				core.Text{Content: save.Name, Style: tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(tokens.TextStrong))},
				core.Text{Content: SaveSlotDate(save), Style: smallText(tokens.TextFaint)},
			)
		} else {
			info = append(info, core.Text{
				ContentFunc: func() string { return i18n.T().Save.Empty },
				Style:       smallText(tokens.TextFaint),
			})
		}
		return core.View{
			StyleFunc: func() core.Style {
				s := core.Style{
					Direction:      core.Row,
					AlignItems:     core.AlignCenter,
					JustifyContent: core.JustifySpaceBetween,
					Gap:            12,
					Padding:        core.Symmetric(12, 14),
					BorderWidth:    1,
					BorderColor:    core.RGB(tokens.BorderSoft),
					CornerRadius:   tokens.Radius12,
				}
				if !ok {
					s.Opacity = core.Alpha(0.55)
				}
				return s
			},
			Children: []core.Node{
				core.View{
					Style:    core.Style{Direction: core.Column, Gap: 2, MinWidth: core.Pt(0)},
					Children: info,
				},
				// 行尾动作（.save_slot-actions）：导出 + 载入
				core.View{
					Style: core.Style{Direction: core.Row, Gap: tokens.Space8},
					Children: []core.Node{
						slotButton(cx, func() string { return i18n.T().Save.Export }, ok, func() {
							save := saves[slot]
							cx.SaveFile(core.SaveOptions{
								Name: "tiny-town-" + string(slot) + ".json",
								MIME: "application/json",
								Data: []byte(sim.SerializeSave(save)),
							}, func(bool, string, error) {})
						}),
						slotButton(cx, func() string { return i18n.T().Save.LoadAction }, ok, func() {
							begin(Round{Seed: save.Seed, Name: save.Name, Terrain: terrainOf(save), Save: &save})
						}),
					},
				},
			},
		}
	}

	loadLocal := core.View{
		TestID: "start-loadlocal",
		StyleFunc: func() core.Style {
			s := core.Style{
				Padding:      core.Symmetric(6, 14),
				BorderWidth:  1,
				BorderColor:  core.RGB(tokens.Border),
				CornerRadius: tokens.Radius8,
				Background:   core.RGB(0xffffff),
				Cursor:       core.CursorPointer,
			}
			s.Hover = &core.Style{BorderColor: core.RGB(tokens.TextFaint)}
			return s
		},
		OnPress: func(core.PressEvent) {
			cx.PickFiles(core.PickFilesOptions{Types: []string{".json", "application/json"}}, func(files []core.File, err error) {
				if err != nil || len(files) == 0 {
					return
				}
				raw, readErr := os.ReadFile(files[0].Path)
				if readErr != nil {
					badFile.Set(true)
					return
				}
				save, ok := sim.ParseSave(string(raw))
				if !ok {
					badFile.Set(true) // 本地文件不是有效存档：红字提示（TS badFile）
					return
				}
				badFile.Set(false)
				begin(Round{Seed: save.Seed, Name: save.Name, Terrain: terrainOf(save), Save: &save})
			})
		},
		Children: []core.Node{
			core.Text{
				ContentFunc: func() string { return i18n.T().Save.LoadLocal },
				Style:       tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(tokens.TextStrong)),
			},
		},
	}

	return core.View{
		TestID: "start-panel-load",
		StyleFunc: func() core.Style {
			s := glassPanel()
			s.Direction = core.Column
			s.Gap = tokens.Space16
			s.Width = core.Pt(460)
			s.Padding = core.All(tokens.Space24)
			return s
		},
		Children: []core.Node{
			core.Text{
				ContentFunc: func() string { return i18n.T().Save.ModalTitle },
				Style:       tokens.TextStyle(tokens.SizeHead, tokens.WeightBold, core.RGB(tokens.TextStrong)),
			},
			row(game.SlotManual),
			row(game.SlotAuto),
			loadLocal,
			core.Dynamic(func(cx *core.Scope) core.Node {
				if !badFile.Get() {
					return nil
				}
				return core.Text{
					ContentFunc: func() string { return i18n.T().Save.BadFile },
					Style:       tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.Danger)),
				}
			}),
		},
	}
}

// slotButton 是槽行动作（.save_slot-btn：disabled = 空槽）。
func slotButton(cx *core.Scope, label func() string, enabled bool, onPress func()) core.Node {
	return core.View{
		StyleFunc: func() core.Style {
			s := core.Style{
				Direction:    core.Row,
				AlignItems:   core.AlignCenter,
				Gap:          tokens.Space6,
				Padding:      core.Symmetric(6, 14),
				BorderWidth:  1,
				CornerRadius: tokens.Radius8,
				WhiteSpace:   core.WhiteSpaceNoWrap,
			}
			if enabled {
				s.BorderColor = core.RGB(tokens.Border)
				s.Background = core.RGB(0xffffff)
				s.Color = core.RGB(tokens.TextStrong)
				s.Cursor = core.CursorPointer
				s.Hover = &core.Style{BorderColor: core.RGB(tokens.TextFaint)}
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
		Children: []core.Node{
			core.Text{
				ContentFunc: label,
				Style:       tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(0xffffff)),
				StyleFunc: func() core.Style {
					color := tokens.TextStrong
					if !enabled {
						color = tokens.TextFaint
					}
					return tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(color))
				},
			},
		},
	}
}

// terrainOf 是存档的地形档（旧档没有按标准读，TS terrainKindOf 同款）。
func terrainOf(save sim.GameSave) sim.TerrainKind {
	if save.Terrain != nil && sim.IsTerrainKind(*save.Terrain) {
		return *save.Terrain
	}
	return sim.DefaultTerrain
}
