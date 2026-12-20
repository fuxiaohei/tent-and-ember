package start

import (
	"log"
	"time"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/home"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// Round 是一局的开局参数（TS StartView 的 game 信号）：点开始时定下；存档优先于种子。
type Round struct {
	Seed    uint32
	Name    string
	Terrain sim.TerrainKind
	Save    *sim.GameSave // 载入开局；nil = 新局
}

// Hooks 是启动页与应用壳的接缝。
type Hooks struct {
	// Build 定局后建游戏子树（driver + 场景宿主）；在 Dynamic 里被调一次。
	// gh 是启动页交给游戏的回接口（TS HomeViewProps 的 onRestart/paused）。
	Build func(cx *core.Scope, round Round, gh GameHooks) core.Node
	// Settled 场景就绪 / 建失败都算完事（root 侧盯 SceneReady/SceneFailed）。
	Settled func() bool
	// OnUnveiled 是揭幕完事回调（TS HomeView 的 loading 翻转 effect）：
	// 恢复倍率与音频起播挂这里（不能靠帧检测——揭幕期世界暂停、OnFrame 不跑）。
	OnUnveiled func()
}

// GameHooks 是启动页 ⇄ 游戏子树的回接口（TS HomeViewProps 的 onRestart/paused）。
type GameHooks struct {
	// OnRestart 回启动页（TS props.onRestart）：saveFailed = 重开时自动存档
	// 写失败，启动页顶部弹提示。
	OnRestart func(saveFailed bool)
	// Paused 是揭幕期的游戏暂停（TS paused={loading()}）：loading 中世界不走。
	// 用 GetUntracked 读——在 Build 期订阅 loading 会让揭幕完事时 Dynamic 重建
	// 重调 Build（双场景双渲染，fps 排查实证）。
	Paused func() bool
}

// loading 最小时长（TS LOADING_MIN_MS：加载快也凑满 1 秒）与进度条收尾时长。
const (
	loadingMinMS  = 1000
	loadingFillMS = 180
	// 启动页 logo 显示宽：左栏内容宽 380−32×2=316（TS .start_logo width:100% max-width:320）；
	// loading 覆盖层全宽居中，取 max-width 320（TS .start_loading 里同一枚）。
	startLogoWidth   = 316
	loadingLogoWidth = 320
)

// failedToast 是回启动页后的存档失败提示（TS .home_toast + strings.save.saveFailed；
// 常驻不自收，下次重开才换）。全屏宽行 + 胶囊流子：绝对定位显式盒（差异账本第 5 条）。
func failedToast(failed *core.Signal[bool]) core.Node {
	return core.Dynamic(func(*core.Scope) core.Node {
		if !failed.Get() {
			return core.View{}
		}
		return core.View{
			TestID: "start-save-failed",
			Style: core.Style{
				Position:       core.Absolute,
				Top:            core.Pt(16),
				Left:           core.Pt(0),
				Right:          core.Pt(0),
				Direction:      core.Row,
				JustifyContent: core.JustifyCenter,
				PointerEvents:  core.PointerEventsNone,
			},
			Children: []core.Node{core.View{
				Style: core.Style{
					Padding:      core.Symmetric(8, 16),
					BorderWidth:  1,
					BorderColor:  core.RGB(tokens.BorderSoft),
					CornerRadius: tokens.RadiusPill,
					Background:   core.RGBA(0xffffff, 0.96),
					Shadows:      tokens.ShadowModal,
				},
				Children: []core.Node{core.Text{
					ContentFunc: func() string { return i18n.T().Save.SaveFailed },
					Style:       tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextMuted)),
				}},
			}},
		}
	})
}

// Page 是启动页（TS StartView）：未开局 = 左栏 + 配置区；定局后嵌游戏子树，
// loading 揭幕盖在上面（至少 1 秒、且等场景就绪）。
// first 非 nil = 启动直达（--auto/TINY_TOWN_AUTO）：开局即入局、不起揭幕；
// **重开照样回启动页**（选地图/种子/载入，回程与正常同路）。
//
// 有意偏差：TS 的 `?seed=` / `?load=` 直达是 web 分享链接的入口，桌面端无 URL
// query，不移植（需要时走载入面板）。
func Page(cx *core.Scope, first *Round, hooks Hooks) core.Node {
	panel := core.NewSignal[string](cx, "") // 右栏面板："" = 引导句 / "new" / "load"
	nameError := core.NewSignal[bool](cx, false)
	game := core.NewSignal[*Round](cx, first) // first = 直达开局；nil = 走启动页
	loading := core.NewSignal[bool](cx, false)
	progress := core.NewSignal[float32](cx, 0)
	tip := core.NewSignal[string](cx, "")
	// 重新开始回启动页时自动存档写失败的提示（TS saveFailed）
	saveFailed := core.NewSignal[bool](cx, false)
	// 设置弹窗（P9.4，TS StartView settingsOpen）：与右栏面板互斥
	settingsOpen := core.NewSignal[bool](cx, false)

	// New Game 配置状态（TS state 信号；种子只在第一次打开配置区时掷）
	newGame := core.NewSignal[NewGameState](cx, NewGameState{Terrain: sim.DefaultTerrain})
	pickedOnce := false
	openNew := func() {
		settingsOpen.Set(false)
		if panel.GetUntracked() == "new" {
			return
		}
		if !pickedOnce {
			pickedOnce = true
			seed := RandomSeed()
			newGame.Set(NewGameState{Seed: seed, Name: sim.MapNameOf(seed), Terrain: newGame.GetUntracked().Terrain})
			nameError.Set(false)
		}
		panel.Set("new")
	}

	// beginGame 进入 loading 并定局（TS beginGame）：时长 = max(最小 1 秒, 场景就绪)；
	// 进度条前段 0 → 90% 用满最小 1 秒，两件都齐补满、180ms 后揭幕。
	//
	// 计时走 cx.AfterFunc 链 + 图时钟（cx.Now()）：臂定时器必须 cx.Run 包住
	// （runWithOwner 语义——挂在 cx 这个长命 scope 上，按钮子树随 Dynamic 重建被拆
	// 也不掉；MEMORY 的 nsgo 资源生命周期坑同款）。Clock 是图定时器的时钟——
	// 生产是系统时钟，测试注入 ManualClock，app.Clock.Advance 即可控时。
	beginGame := func(round Round) {
		log.Printf("tiny-town/start: 定局 → loading round=%s", round.Name)
		game.Set(&round)
		loading.Set(true)
		progress.Set(0)
		tips := i18n.T().Start.Tips
		if len(tips) > 0 {
			tip.Set(tips[int(RandomSeed())%len(tips)])
		}
		startAt := cx.Now()
		finishAt := time.Time{} // 补满后的收尾时刻（非零 = 已在收尾）
		var check func()
		check = func() {
			now := cx.Now()
			elapsed := now.Sub(startAt)
			minDone := elapsed.Milliseconds() >= loadingMinMS
			switch {
			case !finishAt.IsZero():
				if !now.Before(finishAt) {
					log.Printf("tiny-town/start: 揭幕完事（最小 %dms + 收尾 %dms）", loadingMinMS, loadingFillMS)
					loading.Set(false)
					if hooks.OnUnveiled != nil {
						hooks.OnUnveiled()
					}
					return // 揭幕完事，链收摊
				}
			case minDone && hooks.Settled():
				log.Printf("tiny-town/start: 揭幕条件齐（elapsed=%dms，场景就绪）", elapsed.Milliseconds())
				progress.Set(1)
				finishAt = now.Add(loadingFillMS * time.Millisecond)
			case !minDone:
				frac := float32(elapsed.Milliseconds()) / loadingMinMS
				if frac > 0.9 {
					frac = 0.9
				}
				progress.Set(frac * 0.9)
			}
			cx.Run(func() { cx.AfterFunc(33*time.Millisecond, check) })
		}
		cx.Run(func() { cx.AfterFunc(33*time.Millisecond, check) })
	}

	handleStart := func() {
		state := newGame.GetUntracked()
		if !HasName(state) {
			log.Printf("tiny-town/start: 开始被拒——名字为空")
			nameError.Set(true)
			return
		}
		log.Printf("tiny-town/start: 开始新局 name=%q seed=%d terrain=%s", state.Name, state.Seed, state.Terrain)
		beginGame(Round{Seed: state.Seed, Name: state.Name, Terrain: state.Terrain})
	}

	startUI := func() core.Node {
		return core.View{
			TestID: "start-ui",
			Style:  core.Style{Position: core.Absolute, Top: core.Pt(0), Right: core.Pt(0), Bottom: core.Pt(0), Left: core.Pt(0), Direction: core.Row},
			Children: []core.Node{
				// —— 左栏（.start_side）——
				core.View{
					Style: core.Style{
						Direction:   core.Column,
						AlignItems:  core.AlignCenter,
						Gap:         tokens.Space16,
						Width:       core.Pt(380),
						Padding:     core.Edges{Top: 56, Right: 32, Bottom: 40, Left: 32},
						Borders:     core.Edges{Right: 1},
						BorderColor: brandWoodBorder(0.25),
						Gradients:   []core.Gradient{core.LinearGradient(180, core.RGB(tokens.BrandPaper), brandSideEnd)},
					},
					Children: []core.Node{
						// logo（.start_logo-title：logo 占满整行、内部居中；左栏内容宽 380-64=316）
						core.View{
							Style:    core.Style{Width: core.Pct(100), AlignItems: core.AlignCenter},
							Children: []core.Node{LogoNode(cx, startLogoWidth)},
						},
						// 中文副标题（品牌固定件，不随语种翻译；.start_subtitle）
						core.Text{
							TestID:      "start-subtitle",
							ContentFunc: func() string { return i18n.T().Start.Subtitle },
							Style:       startSubtitleStyle(),
						},
						// 宣传语（.start_tagline）
						core.Text{
							TestID:      "start-tagline",
							ContentFunc: func() string { return i18n.T().Start.Tagline },
							Style:       startTaglineStyle(),
						},
						// 新游戏卡（.start_card-primary）/ 载入游戏卡（.start_card）
						menuCard(cx, menuCardOptions{
							label:   func() string { return i18n.T().Start.NewGame },
							active:  func() bool { return panel.Get() == "new" },
							primary: true,
							testID:  "start-new-card",
							onPress: openNew,
						}),
						menuCard(cx, menuCardOptions{
							label:   func() string { return i18n.T().Start.LoadGame },
							active:  func() bool { return panel.Get() == "load" },
							testID:  "start-load-card",
							onPress: func() { panel.Set("load") },
						}),
						langSelect(cx),
						footer(cx),
					},
				},
				// —— 右栏（.start_main：实景背景 + 配置区）——
				core.View{
					Style: core.Style{
						FlexGrow:       1,
						Direction:      core.Column,
						AlignItems:     core.AlignCenter,
						JustifyContent: core.JustifyCenter,
						Padding:        core.All(tokens.Space24),
						Position:       core.Relative,
					},
					Children: []core.Node{
						core.Image{
							Source:     core.Src("asset:start-bg.webp"),
							ResizeMode: core.Cover,
							Style:      core.Style{Position: core.Absolute, Top: core.Pt(0), Right: core.Pt(0), Bottom: core.Pt(0), Left: core.Pt(0)},
						},
						core.Dynamic(func(cx *core.Scope) core.Node {
							switch panel.Get() {
							case "new":
								return newGamePanel(cx, newGamePanelHooks{
									state:     newGame,
									nameError: nameError,
									onRefresh: func() {
										newGame.Set(RefreshSeed(newGame.GetUntracked(), RandomSeed()))
									},
									onStart: handleStart,
								})
							case "load":
								return loadGamePanel(cx, beginGame)
							default:
								// 引导句（v0.4.8 .start_guide）：paper 90% + wood 低透边 + 木杆棕字。
								// 胶囊样式必须挂 **View 盒**——挂 core.Text 上背景/边框不成盒、实机不出画
								//（差异账本：Text 只画字）。
								return core.View{
									Style: startGuideStyle(),
									Children: []core.Node{core.Text{
										ContentFunc: func() string { return i18n.T().Start.Guide },
										Style:       startGuideTextStyle(),
									}},
								}
							}
						}),
					},
				},
			},
		}
	}

	return core.View{
		TestID: "start-page",
		Style:  core.Style{FlexGrow: 1, Position: core.Relative},
		Children: []core.Node{
			// 页面主体：启动页 ⇄ 游戏子树（定局后换出，TS <Show when={game()}> 同款）
			core.Dynamic(func(cx *core.Scope) core.Node {
				if round := game.Get(); round != nil {
					return hooks.Build(cx, *round, GameHooks{
						OnRestart: func(failed bool) {
							// TS StartView onRestart：回启动页 + 记下保存失败提示
							saveFailed.Set(failed)
							game.Set(nil) // 游戏子树随 Dynamic 拆（cleanup 停帧循环 + dispose）
						},
						Paused: func() bool { return loading.GetUntracked() },
					})
				}
				// TS <Show when={game() === null}>：回启动页后可带保存失败提示
				return core.View{
					Style:    core.Style{FlexGrow: 1, Position: core.Relative},
					Children: []core.Node{startUI(), failedToast(saveFailed)},
				}
			}),
			// 设置弹窗（P9.4）：与游戏内同一套 SettingsModal
			core.Dynamic(func(cx *core.Scope) core.Node {
				if !settingsOpen.Get() {
					return nil
				}
				return home.SettingsModal(cx, home.SettingsModalData{}, home.SettingsModalActions{
					Close: func() { settingsOpen.Set(false) },
				})
			}),
			// —— loading 揭幕（.start_loading：盖住底下已在建场景的游戏）——
			core.Dynamic(func(cx *core.Scope) core.Node {
				if !loading.Get() {
					return nil
				}
				return core.View{
					TestID: "start-loading",
					Style: core.Style{
						Position:       core.Absolute,
						Top:            core.Pt(0),
						Right:          core.Pt(0),
						Bottom:         core.Pt(0),
						Left:           core.Pt(0),
						ZIndex:         tokens.ZLoading,
						Direction:      core.Column,
						AlignItems:     core.AlignCenter,
						JustifyContent: core.JustifyCenter,
						Gap:            14,
						Background:     core.RGB(0xfafafa),
					},
					Children: []core.Node{
						LogoNode(cx, loadingLogoWidth),
						// 进度条（.start_loading-track / -fill）
						core.View{
							Style: core.Style{
								Width: core.Pt(280), Height: core.Pt(8),
								BorderWidth: 1, BorderColor: core.RGB(tokens.Border),
								CornerRadius: tokens.RadiusPill,
								Background:   core.RGB(0xffffff),
								Overflow:     core.Hidden,
							},
							Children: []core.Node{core.View{
								StyleFunc: func() core.Style {
									return core.Style{
										Width:        core.Pct(progress.Get() * 100),
										Height:       core.Pct(100),
										CornerRadius: tokens.RadiusPill,
										Background:   core.RGB(tokens.TextFaint),
									}
								},
							}},
						},
						core.Text{
							ContentFunc: func() string { return i18n.T().Start.Loading },
							Style:       smallText(tokens.TextMuted),
						},
						core.Text{
							ContentFunc: tip.Get,
							StyleFunc: func() core.Style {
								s := smallText(tokens.TextFaint)
								s.MaxWidth = core.Pt(520)
								s.Padding = core.Symmetric(0, tokens.Space24)
								s.LineHeightMultiple = tokens.LineLoose
								s.TextAlign = core.TextAlignCenter
								return s
							},
						},
					},
				}
			}),
		},
	}
}

// menuCardOptions 是左栏卡片（.start_card 一族）。
type menuCardOptions struct {
	label   func() string
	active  func() bool
	primary bool
	testID  string
	onPress func()
}

// menuCard 左栏卡片：主卡绿果冻底，选中一道绿圈（.start_card / -primary / -active）。
func menuCard(cx *core.Scope, opt menuCardOptions) core.Node {
	base := slideCard()
	base.Direction = core.Row
	base.AlignItems = core.AlignCenter
	base.JustifyContent = core.JustifySpaceBetween
	base.Gap = 10
	base.Width = core.Pct(100)
	base.Padding = core.Symmetric(18, 22)
	base.FontSize = 20
	base.FontWeight = tokens.WeightSemiBold
	base.Color = core.RGB(tokens.BrandInk)
	base.Cursor = core.CursorPointer
	if opt.primary {
		// v0.4.8 .start_card-primary：松针绿实底 + 墨色压边 + 纸面白字
		base.BorderColor = core.RGB(tokens.BrandInk)
		base.Background = core.RGB(tokens.BrandPine)
		base.Color = core.RGB(tokens.BrandPaper)
		base.Shadows = shadowCardPrimary
	}
	return core.View{
		TestID: opt.testID,
		StyleFunc: func() core.Style {
			s := base
			active := opt.active()
			if opt.primary {
				s.Hover = &core.Style{Background: brandPineHover}
				s.Active = &core.Style{
					Transforms: mustTransform("translateY(3px)"),
					Shadows:    shadowCardPrimaryDown,
				}
				if active {
					s.BorderColor = core.RGB(tokens.BrandInk)
					s.Shadows = shadowCardActive
					s.Active = &core.Style{
						Transforms: mustTransform("translateY(3px)"),
						Shadows:    shadowCardActiveDown,
					}
				}
			} else {
				s.Hover = &core.Style{
					BorderColor: brandWoodBorder(0.55),
					Background:  core.RGB(tokens.BrandPaper),
				}
				if active {
					s.BorderColor = core.RGB(tokens.BrandInk)
					s.Shadows = shadowCardActive
				}
			}
			return s
		},
		OnPress: func(core.PressEvent) { opt.onPress() },
		Children: []core.Node{
			core.Text{ContentFunc: opt.label, Style: func() core.Style {
				color := tokens.BrandInk
				if opt.primary {
					color = tokens.BrandPaper
				}
				return tokens.TextStyle(20, tokens.WeightSemiBold, core.RGB(color))
			}()},
		},
	}
}

// footer 是左栏底部版权 + 仓库链接（.start_foot / .start_foot-link）。
func footer(cx *core.Scope) core.Node {
	return core.View{
		Style: core.Style{
			Direction:  core.Column,
			AlignItems: core.AlignCenter,
			Gap:        tokens.Space8,
			AutoMargin: core.SideTop, // margin-top: auto 贴底
			Padding:    core.Edges{Top: tokens.Space24},
		},
		Children: []core.Node{
			core.Text{
				ContentFunc: func() string {
					return i18n.T().Start.Copyright + " · v" + appVersion
				},
				Style: smallText(tokens.TextFaint),
			},
			core.View{
				Style: core.Style{
					Direction:  core.Row,
					AlignItems: core.AlignCenter,
					Gap:        tokens.Space6,
				},
				OnPress: func(core.PressEvent) {
					cx.OpenURL(i18n.T().Start.GithubURL, func(bool) {})
				},
				Children: []core.Node{
					icons.Icon("Github", 16),
					core.Text{
						ContentFunc: func() string { return i18n.T().Start.Github },
						StyleFunc: func() core.Style {
							s := smallText(tokens.TextMuted)
							s.Hover = &core.Style{
								Color:          core.RGB(tokens.TextStrong),
								TextDecoration: core.TextDecorationUnderline,
							}
							return s
						},
					},
				},
			},
		},
	}
}

// appVersion 是页脚版本号（root 在启动时给）。
var appVersion = "0.0.0"

// SetVersion 注入应用版本（TS 从 package.json 读；Go 侧 cmd 传）。
func SetVersion(v string) { appVersion = v }

// mustTransform 解析 CSS transform（.start_card-primary:active 的 translateY）。
func mustTransform(css string) []core.TransformStep {
	steps, err := core.ParseTransform(css)
	if err != nil {
		panic("start: transform 解析失败：" + css + "：" + err.Error())
	}
	return steps
}
