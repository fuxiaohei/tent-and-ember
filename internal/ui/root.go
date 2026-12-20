// Package ui 是 tiny-town 的 NSGo 界面层（TS src/ui、src/pages 对应）。
//
// 硬规则（AGENTS.md 2）：只读 internal/game 的 view() 快照渲染，
// 不直接改模拟状态。P5 交付启动页/HUD/弹窗；调试层（F3，见 docs/日志与错误规范.md）保留。
package ui

import (
	"fmt"
	"log"
	"math"
	"os"
	"reflect"
	"sort"
	"strings"
	"time"

	"tiny-town-go/assets/fonts"
	"tiny-town-go/assets/foundtown"
	"tiny-town-go/internal/audio"
	"tiny-town-go/internal/game"
	"tiny-town-go/internal/render"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
	"tiny-town-go/internal/ui/home"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/start"
	"tiny-town-go/internal/ui/tokens"

	"github.com/nsgo-dev/game/pkg/tooling/gamedebug"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/desktop"
)

// Config 是应用壳的身份信息，由 cmd/tiny-town 从 game.yaml 传入。
type Config struct {
	Title   string
	Version string
	// Auto 是启动直达（跳过启动页）：--auto/--seed/--terrain/--name/--load
	// 或同名 TINY_TOWN_* 环境变量；nil = 走启动页。
	Auto *AutoStart
	// SceneFactory 是场景工厂覆盖（测试给 game.NullSceneFactory 换空桩）：
	// 行为测试不需要 3D 像素，headless 软件光栅化会把测试拖爆；nil = 真场景。
	SceneFactory game.CreateSceneFunc
}

// AutoStart 是启动直达的开局参数（开发捷径 + 快速开局）：
// 有档续档（--auto）、指名新局（--seed）、强制载入（--load）。
type AutoStart struct {
	Seed    *uint32         // 新局种子；不带 --seed 用随机
	Terrain sim.TerrainKind // 新局地形；空 = standard
	Name    string          // 新局地图名；空 = MapNameOf(seed)
	Load    game.SaveSlot   // 强制载入槽（manual/auto）；空 = 先续档、无档开新局
}

// round 把启动直达落到实开局参数：先定档，后定新局。
func (a AutoStart) round() start.Round {
	if a.Load != "" {
		if save, ok := game.ReadSave(a.Load); ok {
			log.Printf("tiny-town/ui: 启动直达——载入槽 %s（%s）", a.Load, save.Name)
			return start.Round{Name: save.Name, Save: &save}
		}
		log.Printf("tiny-town/ui: 启动直达——槽 %s 没有存档，改开新局", a.Load)
	} else {
		// 续档优先：自动槽是翻日滚动档，比手动槽新。
		for _, slot := range []game.SaveSlot{game.SlotAuto, game.SlotManual, game.SlotManual2} {
			if save, ok := game.ReadSave(slot); ok {
				log.Printf("tiny-town/ui: 启动直达——续档槽 %s（%s）", slot, save.Name)
				return start.Round{Name: save.Name, Save: &save}
			}
		}
		log.Printf("tiny-town/ui: 启动直达——没有存档，开新局")
	}
	seed := start.RandomSeed()
	if a.Seed != nil {
		seed = *a.Seed
	}
	name := a.Name
	if name == "" {
		name = sim.MapNameOf(seed)
	}
	terrain := a.Terrain
	if terrain == "" {
		terrain = "standard"
	}
	log.Printf("tiny-town/ui: 启动直达——新局 name=%q seed=%d terrain=%s", name, seed, terrain)
	return start.Round{Seed: seed, Name: name, Terrain: terrain}
}

// firstFrameBackground 与 nsgo.yaml 的 launch_screen 一致（同 TS --page-bg #eaeaea），
// 冷启动首帧不闪色；场景清屏透明，页面底色就从这里透出来。
const firstFrameBackground = tokens.PageBg

// Root 返回应用根节点：启动页（P5.2）⇄ 游戏场景（P4）两态 + gamedebug 调试层。
//
// 调试开关是 `-tags release`：release 构建下 gamedebug 整包空操作，
// debug.View(cx) 返回 nil，不进二进制（docs/日志与错误规范.md §3）。
func Root(cfg Config) func(cx *core.Scope) core.Node {
	return func(cx *core.Scope) core.Node {
		desktop.SetTitle(cx, cfg.Title)
		_ = cx.RegisterFont(fonts.Baloo2)
		i18n.Bind(cx)
		// —— P6.3 设置持久化（core.Persisted 对应 TS localStorage 三键）——
		musicPref := core.NewPersisted[bool](cx, "tent-and-ember/music", true, core.PersistOptions{})
		sfxPref := core.NewPersisted[bool](cx, "tent-and-ember/sfx", true, core.PersistOptions{})
		// 自动保存开关（TS saveStore readAutoSaveEnabled，缺省开；UI 开关归 9.4 设置面板）。
		autoSavePref := core.NewPersisted[bool](cx, "tent-and-ember/autosave", true, core.PersistOptions{})
		windowSizePref := core.NewPersisted[core.Size](cx, "window.size", core.Size{}, core.PersistOptions{})
		if sz := windowSizePref.GetUntracked(); sz.Width > 0 && sz.Height > 0 {
			desktop.SetMainWindowFrame(cx, core.WindowFrame{Width: sz.Width, Height: sz.Height})
		}
		// 音频总控（P6.1）：季节配乐随季切；开关两线独立（TS engine.ts 同款）。
		mixer := audio.NewMixer(cx)
		// 窗口大小采样：30 秒一拍（位置不存——跨屏恢复易错乱，只记大小）。
		// 周期定时器挂长命 scope（cx.Run 包臂，nsgo 资源生命周期坑）。
		cx.Run(func() {
			var sample func()
			sample = func() {
				cur := cx.Env().Window()
				if cur.Width > 0 && cur.Height > 0 {
					windowSizePref.Set(cur)
				}
				cx.AfterFunc(30*time.Second, sample)
			}
			cx.AfterFunc(30*time.Second, sample)
		})
		start.SetVersion(cfg.Version)

		console := gamedebug.NewConsole()
		console.RegisterCommand("version", "打印应用版本", func([]string) (string, error) {
			return cfg.Version, nil
		})
		debug := gamedebug.New(gamedebug.Options{Console: console})

		// —— 场景就绪信号：loading 揭幕的条件之一（TS HomeView onSettled）——
		settled := core.NewSignal[bool](cx, false)
		// failure 是场景没起来的兜底文案（TS failure → .home_message 全屏居中）。
		failure := core.NewSignal[string](cx, "")

		// buildGame 定局后建游戏子树：驱动层管快照与命令，场景只读快照（AGENTS.md 2）。
		// 启动页 ⇄ 游戏两态双向（5.5-3）：onRestart 回启动页时本子树随 Dynamic 拆，
		// cleanup 停帧循环 + dispose；重建时全部重新构建（信号/宿主/驱动都是本 scope 的）。
		var drv *game.GameDriver
		buildGame := func(cx *core.Scope, round start.Round, gh start.GameHooks) core.Node {
			log.Printf("tiny-town/ui: buildGame 开始 name=%q seed=%d terrain=%s", round.Name, round.Seed, round.Terrain)
			// 场景：真主机或测试空桩（SceneFactory 覆盖）。空桩时不建渲染主机、
			// 不挂 3D 视图——帧成本只剩世界 tick + HUD 提交。
			var host *render.Host
			createScene := cfg.SceneFactory
			if createScene == nil {
				host = render.NewHost()
				createScene = host.CreateScene
				log.Printf("tiny-town/ui: buildGame host 就绪")
			}
			sceneNode := core.Node(core.View{})
			if host != nil {
				sceneNode = host.Node(cx)
			}
			seed := round.Seed
			var save *sim.GameSave
			if round.Save != nil {
				save = round.Save
			}
			// —— HUD 展示状态（TS homeSnapshot 的 5.3 子集）——
			// 世界侧字段逐帧从 view 快照对齐；壳侧字段（存档闪灯/音乐/视角/天气档）
			// 由按钮改。慢状态变了才推 hudSig（DeepEqual 对拍）整树重建；时钟/缩放/
			// 调试统计是每秒级快读数，各推自己的信号、只触发文本级小 Dynamic——
			// 否则每秒整树重建，悬停态与毛玻璃闪边（P5.3 实测）。
			hudHandle := home.NewHud(cx)
			hudHandle.OnSound = mixer.PlayCue // P6.1：toast/气泡提示音（TS audio.play）
			initial := home.HudData{
				Name:          round.Name,
				Weather:       sim.DefaultWeather,
				WeatherPick:   home.WeatherAuto,
				Season:        "spring",
				Speed:         sim.DefaultSpeed,
				DayNightOn:    true,
				WeatherFlowOn: true,
				CameraMode:    "pan",
				MusicOn:       musicPref.GetUntracked(),
				SfxOn:         sfxPref.GetUntracked(),
				SaveFlash:     home.SaveFlashIdle,
			}
			// 信号只收不可变快照指针（Signal 要 comparable）；cur 是工作副本。
			hudSig := core.NewSignal[*home.HudData](cx, &initial)
			clockSig := core.NewSignal[sim.GameClock](cx, sim.GameClock{})
			zoomSig := core.NewSignal[float64](cx, 1)
			statsSig := core.NewSignal[*game.SceneStats](cx, nil)
			vols := home.Volatiles{
				Clock: func() sim.GameClock { return clockSig.Get() },
				Zoom:  func() float64 { return zoomSig.Get() },
				Stats: func() *game.SceneStats { return statsSig.Get() },
			}
			cur := initial
			curClock := sim.GameClock{}
			curZoom := 1.0
			var curStats *game.SceneStats
			var lastHud home.HudData
			// 天气从暂停恢复：这轮过程到点后才从下一个变档起跟（v0.4.8）
			weatherResuming := false
			weatherHoldUntil := 0.0
			// 载入弹窗（5.5-2）：打开时读好槽内容，确认流在弹窗里，壳只给命令
			loadOpen := core.NewSignal[bool](cx, false)
			loadState := core.NewSignal[home.LoadModalState](cx, home.LoadModalState{})
			loadConfirm := core.NewSignal[string](cx, "")
			// 重开弹窗（5.5-3）：开着游戏暂停；speedBeforeModal 记弹窗前倍率
			restartOpen := core.NewSignal[bool](cx, false)
			speedBeforeModal := sim.DefaultSpeed
			// 照片模式（5.9-1，TS homePhotoMode）：藏 HUD、暂停世界、只留底部浮条。
			// 进入记下倍率 / 季节 / 天气档，退出原样还原；取景时段只换场景色调。
			photoSig := core.NewSignal[bool](cx, false)
			photoPhase := core.NewSignal[string](cx, "day")
			photoSeason := core.NewSignal[string](cx, "") // 浮条显示档（选中即走调试栏同款命令）
			photoWeather := core.NewSignal[string](cx, "")
			photoCapturing := core.NewSignal[bool](cx, false)
			photoHint := core.NewSignal[string](cx, "")
			photoHintGen := 0                                  // 提示代数：旧定时器不清新提示（2 秒内两次失败的竞态）
			photoSeasonOpen := core.NewSignal[bool](cx, false) // 三枚下拉开合（长命，重建不丢）
			photoWeatherOpen := core.NewSignal[bool](cx, false)
			photoPhaseOpen := core.NewSignal[bool](cx, false)
			photoMutex := func() { // 下拉互斥（OnToggle 全关，Dropdown 自己再取反）
				photoSeasonOpen.Set(false)
				photoWeatherOpen.Set(false)
				photoPhaseOpen.Set(false)
			}
			speedBeforePhoto := sim.DefaultSpeed
			seasonBeforePhoto := sim.SeasonKind("spring")
			weatherPickBeforePhoto := home.WeatherAuto
			// 建镇总结弹框（5.9-2，TS ReportPanel）：升级立即弹、「继续」收起回原
			// 倍率；纪念图建镇那拍随机抽定、重开沿用（载入清）。
			reportOpen := core.NewSignal[bool](cx, false)
			reportData := core.NewSignal[*world.FoundedView](cx, nil)
			reportImageIdx := core.NewSignal[int](cx, -1) // 纪念图序号（Signal 要 comparable；-1 = 未抽）
			reportMilestones := core.NewSignal[bool](cx, false)
			speedBeforeReport := sim.DefaultSpeed
			openReport := func() {
				view := drv.View()
				if view.Founded == nil {
					return // 没建镇不开（TS 同款）
				}
				if reportImageIdx.GetUntracked() < 0 {
					reportImageIdx.Set(foundtown.PickIndex())
				}
				reportData.Set(view.Founded)
				speedBeforeReport = drv.Speed()
				drv.SetSpeed(0)
				cur.Speed = drv.Speed()
				hudHandle.SetDock("")
				reportOpen.Set(true)
				log.Printf("tiny-town/ui: 建镇总结弹框开（第 %d 天）", view.Founded.Days)
			}
			closeReport := func() {
				reportOpen.Set(false)
				drv.SetSpeed(speedBeforeReport) // 「继续」回原倍率（TS closeReport）
				cur.Speed = drv.Speed()         // 下一帧 commit 把倍率带出去
				log.Printf("tiny-town/ui: 建镇总结收起（还原倍率 %d）", speedBeforeReport)
			}
			// 建城总结弹框（v0.4.8）：达成当拍自动拍一张镇子照片，读档清空、不写档。
			cityReportOpen := core.NewSignal[bool](cx, false)
			cityReportFounded := core.NewSignal[*world.FoundedView](cx, nil)
			cityReportAt := core.NewSignal[*float64](cx, nil)
			cityReportImage := core.NewSignal[*[]byte](cx, nil)
			cityReportMilestones := core.NewSignal[bool](cx, false)
			speedBeforeCityReport := sim.DefaultSpeed
			cityPhotoRequest := 0
			cityPhotoBusy := false
			disposeCityPhoto := func() {
				cityPhotoRequest++
				cityPhotoBusy = false
			}
			captureCityPhoto := func() {
				if drv == nil || cityPhotoBusy {
					return
				}
				cityPhotoRequest++
				request := cityPhotoRequest
				cityPhotoBusy = true
				drv.CapturePhoto(func(png []byte, err error) {
					cx.Post(func() {
						if request != cityPhotoRequest {
							return
						}
						cityPhotoBusy = false
						if err != nil || len(png) == 0 {
							log.Printf("tiny-town/ui: 建城照片失败：%v", err)
							return
						}
						data := append([]byte(nil), png...)
						cityReportImage.Set(&data)
					})
				})
			}
			openCityReport := func(capture bool) {
				if drv == nil {
					return
				}
				view := drv.View()
				if view.Founded == nil || view.CityGoal.CompletedAt == nil {
					return
				}
				cityReportFounded.Set(view.Founded)
				at := *view.CityGoal.CompletedAt
				cityReportAt.Set(&at)
				if capture && cityReportImage.GetUntracked() == nil {
					captureCityPhoto()
				}
				speedBeforeCityReport = drv.Speed()
				drv.SetSpeed(0)
				cur.Speed = drv.Speed()
				hudHandle.SetDock("")
				cityReportOpen.Set(true)
				log.Printf("tiny-town/ui: 建城总结弹框开（第 %d 天）", int(at/sim.DayGameSeconds)+1)
			}
			closeCityReport := func() {
				cityReportOpen.Set(false)
				drv.SetSpeed(speedBeforeCityReport)
				cur.Speed = drv.Speed()
				log.Printf("tiny-town/ui: 建城总结收起（还原倍率 %d）", speedBeforeCityReport)
			}
			openChronicleReport := func() {
				if drv == nil {
					return
				}
				if drv.View().CityGoal.CompletedAt != nil {
					openCityReport(false)
				} else {
					openReport()
				}
			}
			// dockState 是底部坞的展示状态（不进慢表：坞是独立子树，见 home.Hud.Dock）
			var dockState home.DockState
			// —— 地块卡（5.4-2）：独立信号，读数真变了才重建这一棵 ——
			// selectedTile/focusPerson 跟事件走（TileSelected/VillagerSelected）；
			// 名单 / 客人 / 冻结逐帧从快照派生，整份 DeepEqual 对拍去抖。
			tileCardSig := core.NewSignal[*home.TileCardData](cx, nil)
			cropOpenSig := core.NewSignal[bool](cx, false)
			storageOpenSig := core.NewSignal[bool](cx, false) // 仓储明细开合（TS <details> 默认收）
			var selectedTile *game.TileSelection
			var focusPerson *world.SelectedVillagerView
			var lastCard *home.TileCardData
			lastClock, lastZoom := curClock, curZoom
			lastSeason := cur.Season
			lastAmbKey := ""
			lastFestivalOn := false
			var lastStats *game.SceneStats
			hudDiff := &hudDiffMeter{} // 慢表差异探针（每秒汇总一条）
			commit := func() {
				hudDiff.maybeFlush() // 短爆发（<1s）在停止后补打汇总
				if curClock != lastClock {
					lastClock = curClock
					log.Printf("tiny-town/ui: 时钟 %02d:%02d", curClock.Hours, curClock.Minutes)
					clockSig.Set(curClock)
				}
				if cur.Season != lastSeason {
					lastSeason = cur.Season
					mixer.SetSeason(string(cur.Season)) // P6.1：换季配乐
				}

				if curZoom != lastZoom {
					lastZoom = curZoom
					zoomSig.Set(curZoom)
				}
				if !reflect.DeepEqual(lastStats, curStats) {
					lastStats = curStats
					statsSig.Set(curStats)
				}
				if !reflect.DeepEqual(lastHud, cur) {
					// NaN 防线：NaN != NaN 会让这里**永远判不等**（整树每帧重建）。
					if bad := cur.NaNFields(); len(bad) > 0 {
						log.Printf("tiny-town/ui: 慢表出现 NaN/Inf 字段 %v——去抖会永久失效（每帧重建），先修源头比率计算", bad)
					}
					hudDiff.add(hudDiffPaths(lastHud, cur))
					fps := 0.0
					if curStats != nil {
						fps = curStats.FPS
					}
					log.Printf("tiny-town/ui: HUD 同步 %s第%d天·第%d年 weather=%s(%s) speed=%d wood=%.0f food=%.0f people=%d fps=%.0f",
						cur.Calendar.Season, cur.Calendar.Day, cur.Calendar.Year,
						cur.Weather, cur.WeatherPick, cur.Speed,
						cur.Stock.Wood, cur.Stock.Food, cur.Population.People, fps)
					lastHud = cur
					p := cur
					hudSig.Set(&p)
				}
			}

			// primeFromView 是读档首帧对齐（TS snapshot.prime）：把换局后的快照直接写进
			// 展示状态，不等下一帧（避免旧局的日历/资源/目标闪一帧，也不触发首帧提示）。
			primeFromView := func(v *world.WorldView) {
				cal := sim.CalendarAt(v.Seconds)
				curClock = v.Clock
				cur.Season = cal.Season
				cur.Calendar = sim.GameCalendar{Season: cal.Season, Day: cal.Day, Year: cal.Year}
				cur.Speed = v.Speed
				cur.Stock = v.Storage
				cur.Trends = v.ResourceTrends
				cur.Population = v.Population
				cur.Exp = v.Experience
				cur.Exp.Value = math.Round(cur.Exp.Value)
				cur.Goal = v.Goal
				cur.Goal.XP = math.Round(cur.Goal.XP)
				if gp := cur.Goal.Progress; gp != nil {
					q := *gp
					q.Current = math.Round(q.Current)
					cur.Goal.Progress = &q
				}
				cur.Founded = v.Founded != nil
				cur.Chronicle = v.Chronicle
				if p := v.Petition; p != nil {
					q := *p
					q.Left = math.Ceil(q.Left/sim.DayGameSeconds) * sim.DayGameSeconds
					cur.Petition = &q
				} else {
					cur.Petition = nil
				}
				cur.WeatherPick = home.WeatherAuto
				cur.WeatherFlowOn = true
				cur.WeatherHint = ""
				spell := sim.WeatherAt(v.Grid.Seed, v.Seconds, sim.OmenOf(v.Grid.Seed, cal.Year))
				cur.Weather = spell.Weather
				drv.SetWeather(spell.Weather)
				drv.SetSeason(cal.Season)
				weatherResuming = false
				weatherHoldUntil = 0
				commit()
			}

			// 揭幕期游戏暂停（TS paused={loading()} + createEffect 同款）：边沿触发，
			// 只在 paused 翻转时动倍率，不跟用户后来的手动倍率打架。
			pausedLatch := gh.Paused()
			log.Printf("tiny-town/ui: loading 揭幕期开始（游戏暂停、音乐不起播）")
			drv = game.NewGameDriver(game.GameDriverOptions{
				Frame:   sim.GridFrame,
				Seed:    &seed,
				Terrain: round.Terrain,
				Name:    round.Name,
				Save:    save,
				// 开局 08:00（TS HomeView 传 START_GAME_SECONDS；读档走存档里的秒数）。
				// 缺省 0 是给对拍 harness 的合同，游戏壳必须显式传——漏了就从半夜开局。
				StartSeconds: sim.StartGameSeconds,
				CreateScene:  createScene,
				// 帧同步（TS homeSnapshot.handleFrame）：天/时/资源/人口/经验随世界走。
				OnFrame: func(view *world.WorldView, _ bool) {
					if gh.Paused() != pausedLatch {
						pausedLatch = gh.Paused()
						if pausedLatch {
							log.Printf("tiny-town/ui: loading 揭幕期开始（游戏暂停、音乐不起播）")
							drv.SetSpeed(0)
						} else {
							log.Printf("tiny-town/ui: loading 揭幕结束 → 起播音乐 season=%s", cur.Season)
							drv.SetSpeed(sim.DefaultSpeed)
							mixer.SetSeason(string(cur.Season)) // P6.1：揭幕结束才起播（loading 中不播）
						}
					}
					// 音频编排（P6.1，TS deps.setAmbience + gameEvents 节庆）：
					// 时段 × 季节 × 天气 → 环境音四层；节庆态 → 节庆版配乐。变化才调（日志不刷）。
					phase := string(sim.DayPhaseAt(view.Seconds).Phase)
					if !cur.DayNightOn {
						phase = "day"
					}
					ambKey := phase + "/" + string(cur.Season) + "/" + cur.Weather
					if ambKey != lastAmbKey {
						log.Printf("tiny-town/ui: 环境音输入变化 phase=%s season=%s weather=%q（原始串对照）", phase, cur.Season, cur.Weather)
						lastAmbKey = ambKey
						mixer.SetAmbience(phase, string(cur.Season), cur.Weather)
					}
					festivalOn := view.Festival.Holding
					if festivalOn != lastFestivalOn {
						lastFestivalOn = festivalOn
						mixer.SetFestival(festivalOn)
					}

					next := cur
					curClock = view.Clock // 快读数（时钟），不进慢表
					cal := sim.CalendarAt(view.Seconds)
					if cal.Season != cur.Calendar.Season {
						// 换季（含首帧）：展示季跟场景季（TS pickSeason(cal.season)）；
						// 调试栏手动切的覆盖保留到下次换季（TS 同款）。
						next.Season = cal.Season
						drv.SetSeason(cal.Season)
					}
					next.Calendar = sim.GameCalendar{Season: next.Season, Day: cal.Day, Year: cal.Year}
					if next.WeatherPick != home.WeatherAuto {
						// 暂停 / 钉住：不跟过程，预告收掉；暂停记下「恢复后这轮不立刻换天」
						weatherResuming = next.WeatherPick == home.WeatherPaused
						next.WeatherHint = ""
					}
					if next.WeatherPick == home.WeatherAuto {
						// 自动档：天气过程序列（TS syncWeather；seed+时间纯函数，不入档）。
						omen := sim.OmenOf(seed, cal.Year)
						spell := sim.WeatherAt(seed, view.Seconds, omen)
						if weatherResuming {
							weatherResuming = false
							weatherHoldUntil = spell.End
						}
						if view.Seconds >= weatherHoldUntil {
							if spell.Weather != cur.Weather {
								drv.SetWeather(spell.Weather)
							}
							next.Weather = spell.Weather
						}
						// 预告：还要多久换、下一个是什么
						nextCal := sim.CalendarAt(spell.End)
						nxt := sim.WeatherAt(seed, spell.End, sim.OmenOf(seed, nextCal.Year))
						left := spell.End - view.Seconds
						// 一律按小时显示、不足 1 小时也写 1 小时（用户 2026-12-13 拍板）：
						// 分钟倒计时在高倍速下每帧跨分钟 → 文本每帧变 → 慢表 DeepEqual
						// 每帧为假 → 整棵 HUD 每帧重建（实测 29-30 次/秒、fps 掉到 32）。
						// 按小时量化后只在跨小时时变（4x 下约 1.2 秒一次），可接受。
						hours := int(math.Ceil(left / 3600))
						if hours < 1 {
							hours = 1
						}
						leftText := fmt.Sprintf(i18n.T().Weather.HoursFmt, hours)
						next.WeatherHint = i18n.T().WeatherCountdown(leftText, i18n.T().Weather.Name[nxt.Weather])
					}
					next.WeatherFlowOn = next.WeatherPick != home.WeatherPaused
					next.Speed = view.Speed
					next.Stock = view.Storage
					next.Trends = view.ResourceTrends
					next.Population = view.Population
					next.Exp = view.Experience
					next.Goal = view.Goal // 目标条 / 镇志 / 愿望（5.8-1）
					// 浮点读数规整到显示精度：经验值是逐帧累加的浮点，原样进慢表
					// 会让 reflect.DeepEqual 每帧为假 → 整棵 HUD 重建（fps 30 /
					// CPU 125% 实测）。popbar 显示 int(Value)、目标条 SignedDelta(XP)、
					// 里程碑显示 Current/Target——按显示精度取整即可，视觉无差。
					next.Exp.Value = math.Round(next.Exp.Value)
					next.Goal.XP = math.Round(next.Goal.XP)
					if gp := next.Goal.Progress; gp != nil {
						q := *gp
						q.Current = math.Round(q.Current)
						next.Goal.Progress = &q
					}
					next.Founded = view.Founded != nil
					next.Chronicle = view.Chronicle
					// 请愿读数：Left 是「距到期还剩多少游戏秒」，每帧都变——
					// 直接进慢表会让 reflect.DeepEqual 每帧为假、整棵 HUD 重建
					// （fps 29 / CPU 130% 实测）。显示口径只到天（goalbar 除以
					// DayGameSeconds 取整），这里量化到天，跨天才换值。
					if p := view.Petition; p != nil {
						q := *p
						q.Left = math.Ceil(q.Left/sim.DayGameSeconds) * sim.DayGameSeconds
						next.Petition = &q
					} else {
						next.Petition = nil
					}
					// 营地建成 ⇄ 建造卡（TS syncSites 的 hasCamp；任一阶段都算）
					hasCamp := false
					for _, site := range view.Sites {
						if sim.IsCampBuilding(site.Building) {
							hasCamp = true
							break
						}
					}
					// 坞状态不进 HudData：坞是独立子树，不跟着本重建（P5.4-1 实测）
					dockState.CampBuilt = hasCamp
					dockState.Age = next.Exp.Age
					dockState.TechOwned = strings.Join(view.Trade.Tech.Owned, ",")
					hudHandle.SetDockState(dockState)
					// 头顶读数编排（TS siteMarkers.syncSites，5.8-3）：stalled/采伐气泡、
					// 七种头顶图标、工地进度环——每帧投影、去抖后才写信号。
					hudHandle.SyncSiteMarkers(view, drv.AnchorOf)
					// 贸易坞读数（TS homeSnapshot 的 trade/marketDay）：真变了才重建
					hudHandle.SetTradeState(&home.TradeDockState{
						Reason:    view.Trade.Reason,
						Offer:     view.Trade.Offer,
						Orders:    view.Trade.Orders,
						Buy:       view.Trade.Buy,
						FreeSpace: view.Trade.FreeSpace,
						MarketDay: sim.MarketRateAt(view.Seconds, view.Grid.Seed) > 1,
						Stock:     view.Storage,
						Tech:      view.Trade.Tech,
					})
					// 城镇坞读数（TS TownDockProps）：真变了才重建
					hudHandle.SetTownState(&home.TownDockState{
						Choices:  view.MealChoices,
						Stock:    view.Storage,
						Town:     view.Town,
						Festival: view.Festival,
						Omen:     view.Omen,
						People:   len(view.Villagers),
						Homes:    view.Homes,
						Stores:   view.Stores,
					})
					// 地块卡读数（TS homeSnapshot 的 residents/workers/guests/frozen）
					if selectedTile != nil {
						coord := selectedTile.Coord
						residents := []home.PersonBrief{}
						workers := []home.PersonBrief{}
						for _, v := range view.Villagers {
							p := home.PersonBrief{ID: v.ID, Name: v.Name, Seed: v.Seed}
							if sim.SameCoord(&v.Home, &coord) {
								residents = append(residents, p)
							}
							if v.Workplace != nil && sim.SameCoord(v.Workplace, &coord) {
								workers = append(workers, p)
							}
						}
						var homeCapacity *int
						for i := range view.Homes {
							if sim.SameCoord(&view.Homes[i].Coord, &coord) {
								capacity := view.Homes[i].Capacity
								homeCapacity = &capacity
								break
							}
						}
						var guests *home.GuestsBrief
						if g := view.Guests; g != nil && g.Phase == "waiting" && sim.SameCoord(&g.Center, &coord) {
							hours := int(math.Max(1, math.Ceil((g.Deadline-view.Seconds)/3600)))
							guests = &home.GuestsBrief{People: g.People, Note: fmt.Sprintf(i18n.T().Guests.WaitingFmt, hours)}
						}
						frozen := sim.IsFrozenSeason(sim.CalendarAt(view.Seconds).Season) && sim.IsWaterTerrain(selectedTile.Terrain)
						card := &home.TileCardData{
							Sel:          *selectedTile,
							Frozen:       frozen,
							Workers:      workers,
							HomeCapacity: homeCapacity,
							Residents:    residents,
							Guests:       guests,
							Focus:        focusPerson,
						}
						if !reflect.DeepEqual(card, lastCard) {
							lastCard = card
							tileCardSig.Set(card)
						}
					} else if focusPerson != nil {
						// 没选格但选了人：独立人物卡（TS <Show when={tile()===null?villager():null}>）
						card := &home.TileCardData{Focus: focusPerson, Standalone: true}
						if !reflect.DeepEqual(card, lastCard) {
							lastCard = card
							tileCardSig.Set(card)
						}
					}
					cur = next
					commit()
				},
				OnEvent: func(ev game.GameEvent) {
					// 事件流天然低频（用户动作 / 世界翻页），全量落日志方便对齐；
					// 每帧数据走 OnFrame 的快照，不在此列。
					switch e := ev.(type) {
					case game.SceneFailedEvent:
						log.Printf("tiny-town/ui: 场景未起来：%s", e.Message)
						settled.Set(true) // 建失败也算 loading 完事（TS 同款）
						// TS setFailure(render.unsupported)：全屏兜底文案盖在空白页面上
						failure.Set(i18n.T().Render.Unsupported)
					case game.SceneReadyEvent:
						log.Printf("tiny-town/ui: 场景就绪（揭幕未完，音乐等揭幕结束）")
						settled.Set(true)
					case game.ZoomChangedEvent:
						log.Printf("tiny-town/ui: 缩放事件 zoom=%.2f", e.Zoom)
						curZoom = e.Zoom // 快读数（缩放）
						commit()
					case game.TileSelectedEvent:
						if e.Changed && e.Tile != nil && e.Tile.Building != "" {
							mixer.PlayBuilding(e.Tile.Building) // TS gameEvents：选中建筑音（冷却 120ms 按建筑）
						}
						if e.Tile == nil {
							log.Printf("tiny-town/ui: 选中格收起")
						} else {
							log.Printf("tiny-town/ui: 选中格 (%d,%d) changed=%v", e.Tile.Coord.Col, e.Tile.Coord.Row, e.Changed)
						}
						selectedTile = e.Tile
						if e.Tile == nil {
							lastCard = nil
							tileCardSig.Set(nil)
						}
					case game.VillagerSelectedEvent:
						if e.Villager == nil {
							log.Printf("tiny-town/ui: 选中人收起")
						} else {
							log.Printf("tiny-town/ui: 选中人 %s mood=%.0f changed=%v", e.Villager.Name, e.Villager.Mood, e.Changed)
						}
						focusPerson = e.Villager
						if e.Villager == nil {
							lastCard = nil
							tileCardSig.Set(nil)
						}
					case game.DayStartedEvent:
						if !autoSavePref.GetUntracked() {
							log.Printf("tiny-town/ui: 游戏日翻页（自动存档已关，跳过）")
							break
						}
						log.Printf("tiny-town/ui: 游戏日翻页（自动存档点）")
						if game.WriteSave(game.SlotAuto, drv.SaveGame()) {
							// TS gameEvents：存盘成功顶部弹一条（失败只记日志）
							hudHandle.Toast(i18n.T().Save.AutoSaved)
						} else {
							log.Printf("tiny-town/ui: 自动存档失败（存储不可用）")
						}
					case game.BuildingPlacedEvent:
						log.Printf("tiny-town/ui: 建筑落位 %s", e.Building)
						// TS gameEvents：落位成功退出放置态（campBuilt 下一帧从快照对齐）
						if dockState.Placing != "" {
							dockState.Placing = ""
							hudHandle.SetDockState(dockState)
							drv.SetPlacing("")
						}
					case game.BuildBlockedEvent:
						log.Printf("tiny-town/ui: 落位被拒 (%d,%d): %s", e.Coord.Col, e.Coord.Row, e.Reason)
						// TS showBubble('blocked', …)：事发格头顶气泡（1.8s 自收、点掉提前收）
						if reason := i18n.T().Build.Blocked[e.Reason]; reason != "" {
							if anchor, ok := drv.AnchorOf(e.Coord); ok {
								hudHandle.Bubble(home.BubbleBlocked, reason, reason, "wood", e.Coord, anchor.X, anchor.Y, false)
							} else {
								log.Printf("tiny-town/ui: 气泡锚点没拿到（场景未就绪？）coord=(%d,%d)", e.Coord.Col, e.Coord.Row)
							}
						} else {
							log.Printf("tiny-town/ui: 落位原因缺文案：%q", e.Reason)
						}
					case game.ExperienceChangedEvent:
						log.Printf("tiny-town/ui: 经验 %+.0f（%s）", e.Delta, e.Reason)
						// TS gameEvents：toast 三分支（milestone→目标达成 / order→订单成交 /
						// 其余→经验八种；milestone 无 goal / order 无单在 driver 层就不发）
						t := i18n.T()
						text := ""
						switch {
						case e.Reason == "milestone" && e.Goal != "":
							text = fmt.Sprintf(t.Goals.ToastFmt, t.Goals.Name[e.Goal], i18n.SignedDelta(e.Delta))
						case e.Reason == "order" && len(e.Order) > 0:
							parts := make([]string, 0, len(e.Order))
							for _, kind := range e.Order {
								parts = append(parts, t.Resources.Name[kind])
							}
							text = fmt.Sprintf(t.Trade.OrderToastFmt, strings.Join(parts, " + "), i18n.SignedDelta(e.Delta))
						default:
							text = experienceToast(t, e.Reason, e.Delta)
						}
						if text != "" {
							hudHandle.Toast(text)
						}
					case game.ChronicleEntryEvent:
						log.Printf("tiny-town/ui: 大事记 +%s（%s）", e.Entry.Name, e.Entry.Type)
						t := i18n.T()
						if e.Entry.Type == "departure" {
							hudHandle.Toast(fmt.Sprintf(t.Mood.DepartToastFmt, e.Entry.Name))
						} else {
							hudHandle.Toast(fmt.Sprintf(t.Guests.JoinedFmt, e.Entry.Name))
						}
					case game.GuestsArrivedEvent:
						log.Printf("tiny-town/ui: 门外来了 %d 人", e.Count)
						hudHandle.Toast(fmt.Sprintf(i18n.T().Guests.ArrivedFmt, e.Count))
					case game.GuestsExpiredEvent:
						log.Printf("tiny-town/ui: 门外新人超时离开")
						hudHandle.Toast(i18n.T().Guests.Gone)
					case game.TownFoundedEvent:
						log.Printf("tiny-town/ui: 建镇成功 at=%.0f", e.At)
						// TS onTownFounded：抽纪念图 + 弹总结（toast 占位退役）
						reportImageIdx.Set(foundtown.PickIndex())
						openReport()
					case game.CityCompletedEvent:
						log.Printf("tiny-town/ui: 建城完成 at=%.0f", e.At)
						openCityReport(true)
					case game.StatsChangedEvent:
						// 每秒一次，量大不记（调试栏直接读）
						curStats = &e.Stats // 快读数（调试统计）
						commit()
					default:
						log.Printf("tiny-town/ui: 事件 %T", ev)
					}
				},
			})
			if pausedLatch {
				drv.SetSpeed(0)
			}
			if err := drv.Mount(); err != nil {
				log.Printf("tiny-town/ui: 场景挂载失败：%v", err)
			}
			log.Printf("tiny-town/ui: buildGame 完成")
			// HUD 回调（TS HomeView 各 handler）：命令只进驱动层（AGENTS.md 2）。
			// 建造区三件（TS HomeView 的 startPlacing/cancelPlacing/toggleBuild）。
			startPlacing := func(id string, pageX, pageY float64) {
				log.Printf("tiny-town/ui: 进放置 %s（点击点 %.0f,%.0f）", id, pageX, pageY)
				dockState.Placing = id
				hudHandle.SetDockState(dockState)
				// 先把「点菜单那一下的根窗口坐标」记成指针位置：坞收起后那个位置就是
				// 地图上的格子，进放置时拿它立刻算悬停格——否则虚影要等再动一下鼠标
				// （P5.4 实机：在菜单上点选时画布收不到 move）。
				drv.NotePointer(pageX, pageY)
				drv.SetPlacing(id)
			}
			cancelPlacing := func() {
				if dockState.Placing == "" {
					return
				}

				log.Printf("tiny-town/ui: 退出放置")
				dockState.Placing = ""
				hudHandle.SetDockState(dockState)
				drv.SetPlacing("")
			}
			// —— 输入枢纽（5.6，TS HomeView window keydown）——
			// OnKey 的原生语义覆盖 TS 手写的两道 guard：连按 repeat 不重发
			// （Repeat 缺省 false）、焦点在按钮/输入框上不抢（KeyAuto：按钮吃
			// Space/Return、输入框吃编辑键）；修饰键组合不匹配裸键名（"space" ≠
			// ctrl+space，键名精确拼接，实测验证）。TS 的 preventDefault 拦页面滚动
			// = 绑定消费按键，NSGo 无滚动默认行为。
			// **弹窗让位必须手写**（与 TS 同款）：TS 的弹窗与全局键都是 window 监听、
			// 会一起触发，靠 !modalOpen() guard 让位；NSGo OnKey 靠「新绑定赢」也能
			// 让位（弹窗的 Esc 后注册先匹配），但我们的弹窗是覆盖层不是 core.Modal，
			// keymap 不休眠——空格没弹窗绑定可让。5.9 总结弹窗开窗时并进 modalOpen。
			modalOpen := func() bool {
				if hudHandle != nil && hudHandle.SettingsOpen() {
					return true // P9.4 设置弹窗也占 modal 层（空格/Esc 让位）
				}
				return loadOpen.Get() || restartOpen.Get() || reportOpen.Get() || cityReportOpen.Get()
			}
			// Esc 分层让位（TS 同序）：photo → placing → chronicle 坞 → 人物卡（全部已接）
			// （收人不动格，TS focusVillager(null) 同款）。
			var photoActive func() bool // photo() 判定（Esc photo 层与空格闸口共用）
			var photoExit func()        // exitPhoto()（Esc photo 层的动作）
			var escChronicle func() bool
			cx.OnKey("escape", func() {
				// P9.4 设置弹窗层最先（modalOpen 含 settings，先关它再让位别的弹层）
				if hudHandle != nil && hudHandle.SettingsOpen() {
					hudHandle.CloseSettings()
					if drv.Speed() == 0 {
						drv.TogglePause() // 恢复（modal 关=游戏继续）
					}
					return
				}
				if modalOpen() {
					return // Esc 归弹窗（它的 escape 绑定后注册先匹配；guard 兼容将来没绑 Esc 的弹层）
				}
				if photoActive != nil && photoActive() {
					if photoExit != nil {
						photoExit()
					}
					return
				}
				if dockState.Placing != "" {
					log.Printf("tiny-town/ui: Esc 退出放置 %s", dockState.Placing)
					cancelPlacing()
					return
				}
				if escChronicle != nil && escChronicle() {
					return
				}
				if focusPerson != nil {
					log.Printf("tiny-town/ui: Esc 收人物卡 %s", focusPerson.Name)
					drv.FocusVillager(nil)
				}
			})
			// 空格暂停/恢复（TS togglePause 同款：resumeSpeed 记恢复前倍率）。
			togglePause := func() {
				drv.TogglePause()
				cur.Speed = drv.Speed()
				log.Printf("tiny-town/ui: 暂停切换 → speed=%d", cur.Speed)
				commit()
			}
			cx.OnKey("space", func() {
				if modalOpen() || (photoActive != nil && photoActive()) {
					return
				}
				log.Printf("tiny-town/ui: 空格暂停/恢复")
				togglePause()
			})
			// 季节 / 天气切换：调试栏与照片浮条共用（TS deps.pickSeason/pickWeather）。
			pickSeason := func(season sim.SeasonKind) {
				log.Printf("tiny-town/ui: 季节切 %s", season)
				drv.SetSeason(season)
				cur.Season = season
				cur.Calendar.Season = season
				commit()
			}
			pickWeather := func(pick string) {
				log.Printf("tiny-town/ui: 天气切 %s", pick)
				cur.WeatherPick = pick
				cur.WeatherFlowOn = pick != home.WeatherPaused
				switch pick {
				case home.WeatherAuto:
					drv.SetWeatherPin(nil) // 回自动档：雪量跟天气过程
					cur.WeatherHint = ""
					commit() // 下一帧跟上过程序列
				case home.WeatherPaused:
					sunny := sim.Weather("sunny")
					drv.SetWeatherPin(&sunny)
					drv.SetWeather("sunny")
					cur.Weather = "sunny"
					cur.WeatherHint = "" // 暂停收起预告
					commit()
				default:
					pin := sim.Weather(pick)
					drv.SetWeatherPin(&pin)
					drv.SetWeather(pick)
					cur.Weather = pick
					cur.WeatherHint = "" // 钉住时收起预告（TS 同款）
					commit()
				}
			}
			// 照片模式四动作（TS homePhotoMode）：进 / 退 / 取景时段 / 拍照。
			enterPhoto := func() {
				if photoSig.GetUntracked() {
					return
				}
				speedBeforePhoto = drv.Speed()
				seasonBeforePhoto = cur.Season
				weatherPickBeforePhoto = cur.WeatherPick
				drv.SetSpeed(0)
				cur.Speed = drv.Speed()
				drv.Select(nil)
				drv.FocusVillager(nil)
				cancelPlacing()
				hudHandle.SetDock("")
				phase := sim.DayPhaseAt(drv.View().Seconds).Phase
				photoPhase.Set(phase)
				photoSeason.Set(string(cur.Season))
				photoWeather.Set(cur.Weather)
				photoSig.Set(true)
				log.Printf("tiny-town/ui: 进照片模式（世界暂停，起手时段 %s）", phase)
			}
			exitPhoto := func() {
				if !photoSig.GetUntracked() {
					return
				}
				photoSig.Set(false)
				var noOverride *float64
				drv.SetClockOverride(noOverride) // 清时钟覆盖（TS setClockOverride(null)）
				pickSeason(seasonBeforePhoto)    // 季节 / 天气档原样还原（自动档当场重算）
				pickWeather(weatherPickBeforePhoto)
				drv.SetSpeed(speedBeforePhoto)
				cur.Speed = drv.Speed()
				photoMutex()
				commit()
				log.Printf("tiny-town/ui: 退照片模式（还原倍率 %d）", speedBeforePhoto)
			}
			pickPhotoPhase := func(phase string) {
				photoPhase.Set(phase)
				v := sim.ClockSecondsOfPhase(phase) // 取景代表时刻：只换场景色调，世界时钟不动
				drv.SetClockOverride(&v)
				log.Printf("tiny-town/ui: 取景时段 %s → 覆盖 %.0f 秒", phase, v)
			}
			takePhoto := func() {
				if photoCapturing.GetUntracked() {
					return
				}
				photoCapturing.Set(true)
				log.Printf("tiny-town/ui: 拍照…")
				drv.CapturePhoto(func(png []byte, err error) {
					cx.Post(func() { // 回调在引擎 goroutine（cx.Capture 语义），回 UI 线程
						photoCapturing.Set(false)
						if err != nil || len(png) == 0 {
							log.Printf("tiny-town/ui: 截图失败：%v", err)
							photoHintGen++
							gen := photoHintGen
							photoHint.Set(i18n.T().Photo.Failed)
							cx.Run(func() {
								cx.AfterFunc(2*time.Second, func() {
									if gen == photoHintGen { // 旧代不清新提示
										photoHint.Set("")
									}
								})
							})
							return
						}
						cal := cur.Calendar
						name := home.PhotoFileName(cur.Name, cal.Year, string(cal.Season), cal.Day)
						log.Printf("tiny-town/ui: 照片 %d 字节 → %s", len(png), name)
						// TS a[download] 直接下载；桌面走系统存盘框（有意偏差，用户取消不算失败）
						cx.SaveFile(core.SaveOptions{Name: name, MIME: "image/png", Data: png},
							func(saved bool, path string, err error) {
								log.Printf("tiny-town/ui: 照片保存 saved=%v path=%s err=%v", saved, path, err)
							})
					})
				})
			}
			// Esc 梯子的 photo 层与空格闸口共用（5.6 预留钩子，5.9-1 接上）。
			photoActive = func() bool { return photoSig.GetUntracked() }
			photoExit = exitPhoto
			hudActions := home.HudActions{
				Save: func() {
					// 6.2 三槽归槽（TS writeManualSave）：同 seed 覆盖同槽、无同 seed 补空槽、
					// 都占着覆盖游戏时刻更早的。
					slot, ok := game.WriteManualSave(drv.SaveGame())
					log.Printf("tiny-town/ui: 手动存档归槽 %s ok=%v", slot, ok)
					if ok {
						cur.SaveFlash = home.SaveFlashSaved
						hudHandle.Toast(i18n.T().Save.Saved)
					} else {
						cur.SaveFlash = home.SaveFlashFailed
						hudHandle.Toast(i18n.T().Save.SaveFailed)
					}
					commit()
					// 两秒后回平（TS flashTimer）。定时器挂长命 scope：
					// cx.Run 包臂（nsgo 资源生命周期坑，见 MEMORY）。
					cx.Run(func() {
						cx.AfterFunc(2*time.Second, func() {
							cur.SaveFlash = home.SaveFlashIdle
							commit()
						})
					})
				},
				Load: func() {
					// TS onLoad={() => setLoadOpen(true)}：槽内容打开时读好传弹窗
					log.Printf("tiny-town/ui: 载入弹窗开")
					st := home.LoadModalState{}
					if save, ok := game.ReadSave(game.SlotManual); ok {
						st.Manual = &save
					}
					if save, ok := game.ReadSave(game.SlotManual2); ok {
						st.Manual2 = &save
					}
					if save, ok := game.ReadSave(game.SlotAuto); ok {
						st.Auto = &save
					}
					loadState.Set(st)
					loadConfirm.Set("")
					loadOpen.Set(true)
				},
				Restart: func() {
					// TS openRestart：记倍率 → 暂停 → 开弹窗（弹窗开着游戏暂停）
					log.Printf("tiny-town/ui: 重开弹窗开（游戏暂停）")
					speedBeforeModal = drv.Speed()
					drv.SetSpeed(0)
					restartOpen.Set(true)
				},
				SaveRestart: func() {
					// P9.4 SettingsModal 的「保存并重开」（TS settings 的 saveRestart 行）：
					// 先写自动存档，失败照样走、提示归启动页
					ok := game.WriteSave(game.SlotAuto, drv.SaveGame())
					hudHandle.CloseSettings()
					gh.OnRestart(!ok)
				},
				Photo: enterPhoto, // 工具栏拍照钮：进照片模式（TS HomeToolbar photo 钮）
				ToggleMusic: func() {
					cur.MusicOn = !cur.MusicOn
					musicPref.Set(cur.MusicOn) // P6.3 偏好落盘（TS audioStore writeAudioFlag）
					mixer.SetMusicEnabled(cur.MusicOn)
					commit()
					log.Printf("tiny-town/ui: 音乐 %v", cur.MusicOn)
				},
				ToggleSfx: func() {
					cur.SfxOn = !cur.SfxOn
					sfxPref.Set(cur.SfxOn) // P6.3 偏好落盘
					mixer.SetSfxEnabled(cur.SfxOn)
					commit()
					log.Printf("tiny-town/ui: 音效 %v", cur.SfxOn)
				},
				PickMode: func(mode string) {
					log.Printf("tiny-town/ui: 视角模式 %s", mode)
					drv.SetCameraMode(mode)
					cur.CameraMode = mode
					commit()
				},
				Reset: func() {
					log.Printf("tiny-town/ui: 复位视角")
					drv.ResetView()
				},
				TogglePause: togglePause,
				SetPaused: func(paused bool) {
					// P9.4：设置弹窗开=暂停、关=恢复（speed=0 判当前态，幂等）
					if paused != (drv.Speed() == 0) {
						drv.TogglePause()
						cur.Speed = drv.Speed()
						commit()
					}
				},
				PickSpeed: func(speed int) {
					if speed == 0 {
						return // 暂停键单独一颗（TS pickSpeed）
					}
					log.Printf("tiny-town/ui: 倍率 %d×", speed)
					drv.SetSpeed(speed)
					cur.Speed = drv.Speed() // 买地显形期间 SetSpeed 不收（TS 读回实际倍率）
					commit()
				},
				PickSeason:  pickSeason,
				PickWeather: pickWeather,
				ToggleDayNight: func() {
					cur.DayNightOn = !cur.DayNightOn
					drv.SetDayNight(cur.DayNightOn)
					log.Printf("tiny-town/ui: 日夜交替 %v", cur.DayNightOn)
					commit()
				},
				ToggleWeatherFlow: func() {
					if cur.WeatherPick == home.WeatherPaused {
						pickWeather(home.WeatherAuto)
					} else {
						pickWeather(home.WeatherPaused)
					}
				},
				ToggleCollapsed: func() {
					cur.Collapsed = !cur.Collapsed
					commit()
				},
				// —— 建造区（TS HomeView 的 toggleBuild/startPlacing/cancelPlacing）——
				ToggleBuild: func(pageX, pageY float64) {
					if dockState.CampBuilt {
						return // 有营地时这颗钮是菜单钮，卡片 toggle 不适用（TS 同款）
					}
					if dockState.Placing == "base-camp" {
						cancelPlacing()
					} else {
						startPlacing("base-camp", pageX, pageY)
					}
				},
				PickBuilding: func(id string, pageX, pageY float64) {
					startPlacing(id, pageX, pageY)
				},
				CancelPlacing: cancelPlacing,
				BuildMenu: func(open bool) {
					if open {
						hudHandle.SetDock("build")
					} else {
						hudHandle.SetDock("")
					}
				},
				// —— 贸易坞（TS TradeDock 的 on*）——
				Trade: func(lots map[string]float64) {
					log.Printf("tiny-town/ui: 卖出整单 %v", lots)
					drv.Trade(sim.TradeRequest{Lots: lots})
				},
				Buy: func(lots map[string]float64) {
					log.Printf("tiny-town/ui: 买入整单 %v", lots)
					drv.Buy(sim.TradeRequest{Lots: lots})
				},
				DeliverOrder: func(index int) {
					log.Printf("tiny-town/ui: 交割订单 #%d", index)
					drv.DeliverOrder(index)
				},
				BuyTech: func(id string) {
					log.Printf("tiny-town/ui: 买科技 %s", id)
					if id == "land1" {
						// 拓土科技买下就飞地图：先把交易坞收了，别挡住镜头（TS HomeView）
						hudHandle.SetDock("")
					}
					drv.BuyTech(id)
				},
				// —— 城镇坞（TS TownDock 的 on*）——
				Center: func(coord sim.TileCoord) {
					// TS focusStore：选中它把地块卡带出来、镜头飞过去、收面板
					if selectedTile == nil || !sim.SameCoord(&selectedTile.Coord, &coord) {
						drv.Select(&coord)
					}
					drv.CenterOn(coord)
					hudHandle.SetDock("")
				},
				ToggleMeal: func(kind string) {
					// TS toggleMealChoice：开 / 关一种；关最后一种原样交回，
					// 结果过 normalizeMealChoices（顺序 = 进食优先级）
					next := sim.ToggleMealChoice(drv.View().MealChoices, kind)
					log.Printf("tiny-town/ui: 口粮 %s → %v", kind, next)
					drv.SetMealChoices(next)
				},
				ConfirmFestival: func() {
					log.Printf("tiny-town/ui: 确认节庆")
					drv.ConfirmFestival()
				},
				// 镇志图标：建城完成开建城总结，否则开建镇总结（TS openChronicleReport）
				OpenReport: openChronicleReport,
			}

			// 排障钩子：TINY_TOWN_PLACING=<建筑 id> 启动即进放置态（实机抓屏用）。
			if id := os.Getenv("TINY_TOWN_PLACING"); id != "" {
				startPlacing(id, -1, -1) // 没有点击点：悬停格留给鼠标 move
			}

			// 地块卡回调（TS TileInfoCardProps 的 on*）：命令只进驱动层。
			tileActions := home.TileCardActions{
				TogglePause: func() {
					if selectedTile == nil || selectedTile.Pause == nil {
						return
					}
					log.Printf("tiny-town/ui: 暂停/恢复 (%d,%d) → %v", selectedTile.Coord.Col, selectedTile.Coord.Row, !selectedTile.Pause.Paused)
					drv.SetSitePaused(selectedTile.Coord, !selectedTile.Pause.Paused)
				},
				Upgrade: func() {
					if selectedTile == nil {
						return
					}
					log.Printf("tiny-town/ui: 升级 %s (%d,%d)", selectedTile.Building, selectedTile.Coord.Col, selectedTile.Coord.Row)
					// TS HomeView onUpgrade：伐木场点名格、大营建镇、其余升营
					switch selectedTile.Building {
					case "lumber-camp":
						drv.UpgradeLumberCamp(selectedTile.Coord)
					case "quarry":
						drv.UpgradeQuarry(selectedTile.Coord)
					case "residence":
						drv.UpgradeResidence(selectedTile.Coord)
					case "grand-camp":
						drv.UpgradeGreatCamp()
					default:
						drv.UpgradeCamp()
					}
				},
				CropChange: func(crop string) {
					if selectedTile == nil {
						return
					}
					log.Printf("tiny-town/ui: 种植园换作物 (%d,%d) → %s", selectedTile.Coord.Col, selectedTile.Coord.Row, crop)
					drv.SetPlantationCrop(selectedTile.Coord, crop)
				},
				PickVillager: func(id int) {
					log.Printf("tiny-town/ui: 名单选人 %d", id)
					drv.FocusVillager(&id)
				},
				ShowTile: func(coord sim.TileCoord) {
					// TS select 同款：同格再点收起
					drv.Select(&coord)
				},
				SettleGuests: func(decision string) {
					log.Printf("tiny-town/ui: 客人答复 %s", decision)
					drv.SettleGuests(decision)
				},
			}

			// 游戏子树占满整窗（TS HomeView 的 canvas 铺底）+ HUD 浮层。
			// 照片模式显隐闸（TS <Show when={!photo()}>）：photo 时收起游戏 UI，只留浮条。
			photoGate := func(node core.Node) core.Node {
				return core.Dynamic(func(*core.Scope) core.Node {
					if photoSig.Get() {
						return core.View{}
					}
					return node
				})
			}
			photoBar := home.PhotoBar(
				func() bool { return photoSig.Get() },
				func() home.PhotoBarData {
					return home.PhotoBarData{
						Phase:     photoPhase.Get(),
						Season:    photoSeason.Get(),
						Weather:   photoWeather.Get(),
						Capturing: photoCapturing.Get(),
						Hint:      photoHint.Get(),
					}
				},
				home.PhotoBarActions{
					PickPhase: pickPhotoPhase,
					PickSeason: func(season string) {
						photoSeason.Set(season)
						pickSeason(sim.SeasonKind(season))
					},
					PickWeather: func(weather string) {
						photoWeather.Set(weather)
						pickWeather(weather)
					},
					Capture: takePhoto,
					Exit:    exitPhoto,
				}, photoSeasonOpen, photoWeatherOpen, photoPhaseOpen, photoMutex)
			return core.View{
				Style: core.Style{Position: core.Absolute, Top: core.Pt(0), Right: core.Pt(0), Bottom: core.Pt(0), Left: core.Pt(0)},
				Children: []core.Node{
					sceneNode,
					photoGate(core.Dynamic(func(*core.Scope) core.Node {
						_ = i18n.T() // 订阅语言：切语种整树重建（fn 的读才被跟踪）
						return hudHandle.View(cx, *hudSig.Get(), vols, hudActions)
					})),
					// 底部坞独立挂：不随慢状态重建（坞自己读信号，见 home.Hud.Dock）
					photoGate(hudHandle.Dock(hudActions)),
					// 场景没起来的兜底文案（TS .home_message：全屏居中）
					core.Dynamic(func(*core.Scope) core.Node {
						msg := failure.Get()
						if msg == "" {
							return core.View{}
						}
						return core.View{
							TestID: "hud-scene-failure",
							Style: core.Style{Position: core.Absolute, Left: core.Pt(0), Right: core.Pt(0),
								Top: core.Pt(0), Bottom: core.Pt(0),
								AlignItems: core.AlignCenter, JustifyContent: core.JustifyCenter,
								PointerEvents: core.PointerEventsNone},
							Children: []core.Node{core.Text{Content: msg,
								Style: tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(0x8a8a8a))}},
						}
					}),
					// 地块卡独立挂：只跟自己的信号重建（选中格读数）
					photoGate(home.TileCard(cx, tileCardSig, cropOpenSig, storageOpenSig, tileActions)),
					// 照片模式浮条（photo 时显示；三下拉 + 拍照 / 退出）
					photoBar,
					// 建镇总结弹框（5.9-2）：开时暂停、继续回原倍率
					core.Dynamic(func(*core.Scope) core.Node {
						d := reportData.Get()
						if !reportOpen.Get() || d == nil {
							return core.View{}
						}
						return home.ReportPanel(cx, home.ReportPanelData{
							Founded:    *d,
							Chronicle:  cur.Chronicle,
							Name:       cur.Name,
							Image:      foundtown.Bytes(reportImageIdx.Get()),
							Milestones: reportMilestones.Get(),
						}, func() { reportMilestones.Set(!reportMilestones.Get()) }, closeReport)
					}),
					// 建城总结弹框（v0.4.8）：自动照片 + 镇况 + 里程碑
					core.Dynamic(func(*core.Scope) core.Node {
						founded := cityReportFounded.Get()
						at := cityReportAt.Get()
						if !cityReportOpen.Get() || founded == nil || at == nil {
							return core.View{}
						}
						var image []byte
						if data := cityReportImage.Get(); data != nil {
							image = *data
						}
						return home.CityReportPanel(cx, home.CityReportData{
							Founded:     *founded,
							CompletedAt: *at,
							Chronicle:   cur.Chronicle,
							Name:        cur.Name,
							Image:       image,
							Milestones:  cityReportMilestones.Get(),
						}, func() { cityReportMilestones.Set(!cityReportMilestones.Get()) }, closeCityReport)
					}),
					// 载入弹窗独立挂：只跟自己的信号重建（5.5-2）
					home.LoadModal(loadOpen, loadState, loadConfirm, home.LoadModalActions{
						Load: func(slot string) {
							save, ok := game.ReadSave(game.SaveSlot(slot))
							if !ok {
								log.Printf("tiny-town/ui: 载入失败：槽 %s 是空的", slot)
								loadOpen.Set(false)
								return
							}
							// TS handleLoad：清旧世界弹幕 → 换局（不拆场景）→ 换地图名。
							// TS 另有 audio.setSeed（P6 音频）。
							hudHandle.ClearToasts()
							reportOpen.Set(false)
							reportData.Set(nil)
							reportMilestones.Set(false)
							reportImageIdx.Set(-1) // 纪念图是上一局的（TS setReportImage(null)）
							cityReportOpen.Set(false)
							cityReportFounded.Set(nil)
							cityReportAt.Set(nil)
							disposeCityPhoto()
							cityReportImage.Set(nil)
							cityReportMilestones.Set(false)
							drv.LoadGame(save)
							cur.Name = save.Name
							primeFromView(drv.View())
							loadOpen.Set(false)
							log.Printf("tiny-town/ui: 换局完成 name=%q seconds=%.0f", save.Name, save.Seconds)
						},
						Export: func(slot string) {
							save, ok := game.ReadSave(game.SaveSlot(slot))
							if !ok {
								return
							}
							cx.SaveFile(core.SaveOptions{
								Name: game.ExportFileName(game.SaveSlot(slot), save.Name),
								MIME: "application/json",
								Data: game.ExportJSON(save),
							}, func(bool, string, error) {})
						},
						Close: func() {
							// TS unmount 即丢确认态；我们信号长命，收起时清
							loadOpen.Set(false)
							loadConfirm.Set("")
						},
					}),
					// 重开弹窗独立挂（5.5-3）：确认后回启动页（子树随 Dynamic 拆）
					home.RestartModal(restartOpen, home.RestartModalActions{
						SaveRestart: func() {
							// TS confirmRestart(true)：先写自动存档，失败照样走、提示归启动页
							ok := game.WriteSave(game.SlotAuto, drv.SaveGame())
							restartOpen.Set(false)
							gh.OnRestart(!ok)
						},
						Restart: func() {
							restartOpen.Set(false)
							gh.OnRestart(false)
						},
						Close: func() {
							// TS closeRestart：放弃 = 恢复弹窗前的倍率
							restartOpen.Set(false)
							drv.SetSpeed(speedBeforeModal)
						},
					}),
				},
			}
		}

		// 帧循环归宿主（driver 偏差②）：逐帧推世界；场景绘制走 gpu.View 自己的 OnFrame。
		// 循环挂长命 scope（cx.Run 包住臂）：buildGame 的 cx 是启动页 ⇄ 游戏那个
		// Dynamic 的子 scope，直接臂会被重建拆掉、循环无声死（nsgo 资源生命周期坑
		// 第三季：RAF 与定时器同款）。
		var last time.Time
		var stop func()
		var tick func(at time.Time)
		tick = func(at time.Time) {
			if !last.IsZero() && drv != nil {
				drv.StepFrame(float64(at.Sub(last)) / float64(time.Millisecond))
			}
			last = at
			stop = cx.RequestAnimationFrame(tick)
		}
		cx.Run(func() {
			stop = cx.RequestAnimationFrame(tick)
		})
		cx.Cleanup(func() {
			if stop != nil {
				stop()
			}
			if drv != nil {
				drv.Dispose()
			}
		})

		// 启动直达（--auto 等）= first 开局：开局即入局、无揭幕（loading 不起）；
		// **重开照样回启动页**（TS 无直达，这是我们给 dev 的捷径，回程与正常同路）。
		// 旧直达分支的「同种子重局」已删：续档的 Round.Seed 为 0（种子在存档里），
		// 丢存档重开会开出全新地图——重开的语义就是回启动页选地图/种子。
		var first *start.Round
		if cfg.Auto != nil {
			r := cfg.Auto.round()
			first = &r
		}

		return core.View{
			TestID: "app-root",
			Style: core.Style{
				FlexGrow:   1,
				Position:   core.Relative,
				Background: core.RGB(firstFrameBackground),
			},
			Children: []core.Node{
				// 启动页 ⇄ 游戏两态（P5.2）；调试层常驻
				start.Page(cx, first, start.Hooks{
					Build:   buildGame,
					Settled: func() bool { return settled.GetUntracked() },
					// 揭幕完事才恢复倍率与起播音乐（OnFrame 帧检测在揭幕期暂停时不会跑，会死锁）。
					OnUnveiled: func() {
						season := "spring"
						if drv != nil {
							drv.SetSpeed(sim.DefaultSpeed)
							season = string(sim.CalendarAt(drv.View().Seconds).Season)
						}
						log.Printf("tiny-town/ui: loading 揭幕结束 → 恢复倍率 + 起播音乐 season=%s", season)
						mixer.SetSeason(season)
					},
				}),
				debug.View(cx), // release 构建下为 nil
			},
		}
	}
}

// experienceToast 是经验变动的 toast 文案（TS strings.experience.toast[reason]）：
// camp / daily / starve / upkeep / market / tech / festival / petition 八种；
// milestone / order 在调用处另有分支，未知 reason 不弹。
func experienceToast(t i18n.Strings, reason string, delta float64) string {
	d := i18n.SignedDelta(delta)
	switch reason {
	case "camp":
		return fmt.Sprintf(t.Experience.ToastCampFmt, d)
	case "daily":
		return fmt.Sprintf(t.Experience.ToastDailyFmt, d)
	case "starve":
		return fmt.Sprintf(t.Experience.ToastStarveFmt, d)
	case "upkeep":
		return fmt.Sprintf(t.Experience.ToastUpkeepFmt, d)
	case "market":
		return fmt.Sprintf(t.Experience.ToastMarketFmt, d)
	case "tech":
		return fmt.Sprintf(t.Experience.ToastTechFmt, d)
	case "festival":
		return fmt.Sprintf(t.Experience.ToastFestivalFmt, d)
	case "petition":
		return fmt.Sprintf(t.Experience.ToastPetitionFmt, d)
	}
	return ""
}

// hudDiffPaths 返回两份慢表在「叶子」上的差异路径（HUD 重建诊断用）。
// 结构体/指针递归展开，切片与映射只报整体（元素路径没有诊断价值）。
func hudDiffPaths(a, b home.HudData) []string {
	var out []string
	var walk func(path string, va, vb reflect.Value)
	walk = func(path string, va, vb reflect.Value) {
		if va.Kind() == reflect.Pointer {
			if va.IsNil() != vb.IsNil() {
				out = append(out, path)
				return
			}
			if va.IsNil() {
				return
			}
			walk(path, va.Elem(), vb.Elem())
			return
		}
		if va.Kind() == reflect.Struct && va.NumField() > 0 {
			for i := 0; i < va.NumField(); i++ {
				p := va.Type().Field(i).Name
				if path != "" {
					p = path + "." + p
				}
				walk(p, va.Field(i), vb.Field(i))
			}
			return
		}
		if !reflect.DeepEqual(va.Interface(), vb.Interface()) {
			out = append(out, path)
		}
	}
	walk("", reflect.ValueOf(a), reflect.ValueOf(b))
	return out
}

// hudDiffMeter 汇总慢表差异：每秒打一条「哪些字段变了多少次」——
// 慢表一有字段每帧变，HUD 就整树重建（fps 掉、文本重复 shaping），
// 这条日志是找那个字段的唯一手段（逐次打印会刷屏，信息量更低）。
type hudDiffMeter struct {
	counts   map[string]int
	rebuilds int
	last     time.Time
}

func (m *hudDiffMeter) add(paths []string) {
	if m.counts == nil {
		m.counts = map[string]int{}
		m.last = time.Now()
	}
	for _, p := range paths {
		m.counts[p]++
	}
	m.rebuilds++
	m.maybeFlush()
}

// maybeFlush 距上次打印满 1 秒且有累计就打印。放在每帧的 commit 里调，
// 爆发不足 1 秒时也能补打（只在 add 里判时间会丢掉短爆发——实测踩过）。
func (m *hudDiffMeter) maybeFlush() {
	if len(m.counts) == 0 {
		return
	}
	now := time.Now()
	if now.Sub(m.last) < time.Second {
		return
	}
	parts := make([]string, 0, len(m.counts))
	for p, n := range m.counts {
		parts = append(parts, fmt.Sprintf("%s×%d", p, n))
	}
	sort.Strings(parts)
	log.Printf("tiny-town/ui: HUD 慢表差异（%.1fs 内重建 %d 次）：%s",
		now.Sub(m.last).Seconds(), m.rebuilds, strings.Join(parts, " "))
	m.counts = map[string]int{}
	m.rebuilds = 0
	m.last = now
}
