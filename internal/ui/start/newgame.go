package start

import (
	"strconv"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// newGamePanelHooks 是 NewGamePanel 与壳的接缝（TS NewGamePanelProps）。
type newGamePanelHooks struct {
	state     *core.Signal[NewGameState]
	nameError *core.Signal[bool]
	onRefresh func()
	onStart   func()
}

// minimapWidth 是缩略图显示宽度（点）：面板 460 − 内距 24×2 − 卡内距 12×2 = 388。
const minimapWidth = 388

// newGamePanel 是 New Game 配置区（TS pages/start/NewGamePanel）：种子行 +
// 地形四选 + minimap + 地图名 + 开始按钮。状态与转移都在壳，这里只收发。
func newGamePanel(cx *core.Scope, hooks newGamePanelHooks) core.Node {
	var nameRef core.Ref

	seedRow := core.View{
		Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 10},
		Children: []core.Node{
			core.Text{ContentFunc: func() string { return i18n.T().Start.Seed }, Style: fadeLabel()},
			core.Text{
				ContentFunc: func() string { return strconv.FormatUint(uint64(hooks.state.Get().Seed), 10) },
				StyleFunc: func() core.Style {
					s := tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(tokens.TextStrong))
					s.FlexGrow = 1
					s.FontVariant = core.FontTabularNums
					return s
				},
			},
			// 换一张图（.start_seed-refresh）
			core.View{
				StyleFunc: func() core.Style {
					s := core.Style{
						Padding:      core.Symmetric(6, 14),
						BorderWidth:  1,
						BorderColor:  core.RGB(tokens.Border),
						CornerRadius: tokens.RadiusPill,
						Background:   core.RGB(0xffffff),
						Cursor:       core.CursorPointer,
					}
					s.Hover = &core.Style{BorderColor: core.RGB(tokens.TextFaint)}
					return s
				},
				OnPress: func(core.PressEvent) { hooks.onRefresh() },
				Children: []core.Node{
					core.Text{
						ContentFunc: func() string { return i18n.T().Start.Refresh },
						Style:       tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(tokens.TextStrong)),
					},
				},
			},
		},
	}

	// 地形四选一（.start_terrain / -btn / -btn-on）
	terrainRow := core.View{
		Style: core.Style{Direction: core.Row, Gap: tokens.Space8},
	}
	for _, kind := range sim.TerrainKinds {
		kind := kind
		var icon string
		var label func() string
		switch kind {
		case "standard":
			icon, label = "Hex", func() string { return i18n.T().Start.TerrainStandard }
		case "forest":
			icon, label = "Woods", func() string { return i18n.T().Start.TerrainForest }
		case "lake":
			icon, label = "Lake", func() string { return i18n.T().Start.TerrainLake }
		default:
			icon, label = "Rocks", func() string { return i18n.T().Start.TerrainStone }
		}
		iconName := icon
		terrainRow.Children = append(terrainRow.Children, core.View{
			StyleFunc: func() core.Style {
				on := hooks.state.Get().Terrain == kind
				s := core.Style{
					Direction:    core.Row,
					AlignItems:   core.AlignCenter,
					Gap:          tokens.Space6,
					Padding:      core.Symmetric(6, 12),
					BorderWidth:  1,
					BorderColor:  core.RGB(tokens.Border),
					CornerRadius: tokens.Radius8,
					Background:   core.RGB(0xffffff),
					Color:        core.RGB(tokens.TextStrong),
					Cursor:       core.CursorPointer,
				}
				if on {
					s.BorderColor = core.RGB(tokens.AccentDeep)
					s.Background = core.RGB(tokens.AccentMid)
					s.Color = core.RGB(0xffffff)
				}
				return s
			},
			OnPress: func(core.PressEvent) {
				state := hooks.state.GetUntracked()
				hooks.state.Set(NewGameState{Seed: state.Seed, Name: state.Name, Terrain: kind})
			},
			Children: []core.Node{
				icons.Icon(iconName, 16),
				core.Text{
					ContentFunc: label,
					StyleFunc: func() core.Style {
						color := tokens.TextStrong
						if hooks.state.Get().Terrain == kind {
							color = 0xffffff
						}
						return tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(color))
					},
				},
			},
		})
	}

	// minimap 自己的一层 card 背景（.start_mapcard / .start_minimap）
	mapCard := core.View{
		Style: core.Style{
			Padding:      core.All(12),
			BorderWidth:  1,
			BorderColor:  core.RGB(tokens.BorderSoft),
			CornerRadius: tokens.Radius12,
			Background:   core.RGBA(0xffffff, 0.85),
		},
		Children: []core.Node{
			core.Dynamic(func(cx *core.Scope) core.Node {
				state := hooks.state.Get()
				svg := core.MustParseSVG([]byte(MinimapSVG(state.Seed, state.Terrain, minimapWidth)))
				w, h := svg.Size()
				return core.SVGView{
					SVG: svg,
					Style: core.Style{
						Width:    core.Pt(minimapWidth),
						MaxWidth: core.Pct(100),
						Height:   core.Pt(minimapWidth * h / w),
					},
				}
			}),
		},
	}

	// 地图名（.start_name-label / -input / -hint）
	nameLabel := core.Text{
		ContentFunc: func() string { return i18n.T().Start.MapName },
		Style:       fadeLabel(),
	}
	// 随机地名（TS StartView 的 randomMapName 按钮）
	nameDice := core.View{
		TestID:  "start-name-random",
		Role:    core.RoleButton,
		Tooltip: core.Text{ContentFunc: func() string { return i18n.T().Start.RandomName }},
		OnPress: func(core.PressEvent) {
			state := hooks.state.Get()
			hooks.state.Set(NewGameState{Seed: state.Seed, Name: sim.RandomMapName(state.Name), Terrain: state.Terrain})
		},
		Style:    core.Style{Width: core.Pt(36), Height: core.Pt(36), AlignItems: core.AlignCenter, JustifyContent: core.JustifyCenter},
		Children: []core.Node{icons.Icon("Dice", 16)},
	}
	nameInput := core.Input{
		TestID: "start-name-input",
		Ref:    &nameRef,
		Value:  func() string { return hooks.state.Get().Name },
		StyleFunc: func() core.Style {
			err := hooks.nameError.Get()
			s := core.Style{
				Padding:      core.Symmetric(10, 14),
				BorderWidth:  1,
				BorderColor:  core.RGB(tokens.Border),
				CornerRadius: tokens.Radius10,
				Background:   core.RGB(0xffffff),
				Color:        core.RGB(tokens.TextBody),
				FontSize:     16,
			}
			if err {
				s.BorderColor = core.RGB(tokens.Danger)
				s.FocusVisible = &core.Style{OutlineWidth: 2, OutlineColor: core.RGB(tokens.Danger)} // .start_name-input-error:focus-visible
			} else {
				s.FocusVisible = &core.Style{
					BorderColor:   core.RGB(tokens.Focus),
					OutlineWidth:  2,
					OutlineColor:  core.RGB(tokens.Focus),
					OutlineOffset: 1,
				}
			}
			return s
		},
		OnChange: func(text string) {
			state := hooks.state.GetUntracked()
			hooks.state.Set(Rename(state, text))
			hooks.nameError.Set(false)
		},
	}
	nameHint := core.Dynamic(func(cx *core.Scope) core.Node {
		if !hooks.nameError.Get() {
			return nil
		}
		// TS .start_name-hint role="alert"（错误提示读屏即报）
		return core.View{Role: core.RoleAlert, Children: []core.Node{core.Text{
			ContentFunc: func() string { return i18n.T().Start.NameError },
			StyleFunc: func() core.Style {
				s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.Danger))
				s.LineHeightMultiple = tokens.LineNormal
				s.Margin = core.Edges{Top: -tokens.Space8}
				return s
			},
		}}}
	})

	// 开始（.start_go）
	goButton := core.View{
		TestID: "start-go",
		StyleFunc: func() core.Style {
			s := core.Style{
				Padding:      core.Symmetric(12, 20),
				BorderWidth:  1,
				BorderColor:  core.RGB(tokens.AccentDeep),
				CornerRadius: tokens.Radius12,
				Gradients:    []core.Gradient{goGradient},
				Cursor:       core.CursorPointer,
				Shadows:      tokens.ShadowBtn3,
			}
			s.Hover = &core.Style{Gradients: []core.Gradient{goGradientHover}}
			s.Active = &core.Style{
				Transforms: mustTransform("translateY(2px)"),
				Shadows:    tokens.ShadowBtn1,
			}
			return s
		},
		OnPress: func(core.PressEvent) {
			hooks.onStart()
			if hooks.nameError.GetUntracked() {
				nameRef.Focus() // 名字为空：提示 + 焦点送回输入框（TS createEffect 同款）
			}
		},
		Children: []core.Node{
			core.Text{
				ContentFunc: func() string { return i18n.T().Start.Start },
				Style:       tokens.TextStyle(18, tokens.WeightSemiBold, core.RGB(0xffffff)),
			},
		},
	}

	return core.View{
		TestID: "start-panel-new",
		StyleFunc: func() core.Style {
			s := glassPanel()
			s.Direction = core.Column
			s.Gap = tokens.Space16
			s.Width = core.Pt(460)
			s.Padding = core.All(tokens.Space24)
			return s
		},
		Children: []core.Node{seedRow, terrainRow, mapCard, nameLabel, nameInput, nameDice, nameHint, goButton},
	}
}
