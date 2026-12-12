package start

import (
	"os"
	"time"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/tokens"
	"tiny-town-go/internal/ui/widgets"
)

// loadGamePanel 是载入面板（TS pages/start/LoadGamePanel）：两槽行 + 导出 / 载入，
// 底部载入本地 JSON（不经槽）。槽内容在面板打开时读好（每次进面板现读）。
// 槽行 / 槽钮是 widgets 共享件（TS 与游戏内 LoadModal 同用一支 SaveSlotRow）。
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
		var savePtr *sim.GameSave
		if ok {
			savePtr = &save
		}
		// 行尾动作（TS .save_slot-actions）：导出 + 载入（空槽禁用）
		return widgets.SaveSlotRow(string(slot), savePtr,
			widgets.SaveSlotBtn("", func() string { return i18n.T().Save.Export }, "", ok, false, func() {
				s := saves[slot]
				cx.SaveFile(core.SaveOptions{
					Name: "tiny-town-" + string(slot) + ".json",
					MIME: "application/json",
					Data: []byte(sim.SerializeSave(s)),
				}, func(bool, string, error) {})
			}),
			widgets.SaveSlotBtn("", func() string { return i18n.T().Save.LoadAction }, "", ok, false, func() {
				begin(Round{Seed: save.Seed, Name: save.Name, Terrain: terrainOf(save), Save: &save})
			}),
		)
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
				Transition:   core.Transition{Duration: 150 * time.Millisecond, Easing: core.Ease, Properties: core.TransitionBorder},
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

// terrainOf 是存档的地形档（旧档没有按标准读，TS terrainKindOf 同款）。
func terrainOf(save sim.GameSave) sim.TerrainKind {
	if save.Terrain != nil && sim.IsTerrainKind(*save.Terrain) {
		return *save.Terrain
	}
	return sim.DefaultTerrain
}
