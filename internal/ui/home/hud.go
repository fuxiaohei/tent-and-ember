package home

import (
	"log"
	"math"
	"os"
	"time"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/tokens"
	"tiny-town-go/internal/ui/widgets"
)

// HUD 装配（TS .home_topleft / .home_topright / .home_toolbar 容器）：
// 场景之上浮三块——左上时间栏+资源栏、右上人口栏+调试栏、左下工具栏。
//
// 重建口径（P5.3 实测定型）：整棵 HUD 只在慢状态（天气/季节/倍率/资源/存档闪灯…）
// 变化时随 core.Dynamic 重建；时钟/缩放/调试统计是每秒级快读数，各包小 Dynamic
// 只重绘自己的文本——否则每秒整树重建，悬停态与毛玻璃闪边。三个下拉的开合信号
// 由 Hud 持有、挂长命 scope，重建不丢开合（nsgo 资源生命周期坑同款）。
//
// 有意偏差：TS 的 @media 1040/900 把右列下移（.home_topright 72/164px）已落
//（5.8-1，HudColumn 右列分支按窗宽改 Top）；.home_bottom 的 900 档已落 5.7-2。

const (
	// columnX/columnY 是两列贴角（.home_topleft top/left 16；.home_topright top/right 16）。
	columnX = hudInset
	columnY = hudInset
)

// HudData 是 HUD 的慢数据面（TS homeSnapshot 的 5.3 子集，不含快读数）：
// 纯展示值，来源 = 世界快照 + 壳的展示状态；组件只读不写（AGENTS 规则 2）。
type HudData struct {
	Name          string
	ShowFps       bool             // 性能卡开关（TS readShowFps 偏好，P9.4）
	Calendar      sim.GameCalendar // 展示用：季节 = 场景季节（调试栏可临时切）
	Weather       string           // 场景实际天气
	WeatherPick   string           // "auto" 或钉住档
	WeatherHint   string           // 自动档预告；空串不显示
	Season        sim.SeasonKind
	Speed         int // 0 = 暂停
	Stock         sim.ResourceStock
	Trends        sim.TrendStates
	Population    sim.PopulationCount
	Exp           sim.ExperienceView
	Founded       bool                // 已建镇（建城完成前也显示 AGE III 标题与镇志按钮）
	Goal          world.GoalView      // 目标条：camp / age / milestone / founded 四态（5.8-1）
	Chronicle     world.ChronicleView // 镇志面板：全部里程碑 + 大事记（5.8-1）
	Petition      *world.PetitionView // 愿望第二行：还在等的那条（5.8-1）
	SaveFlash     string              // SaveFlash*
	MusicOn       bool
	SfxOn         bool
	DayNightOn    bool   // 日夜交替开关（v0.4.8）
	WeatherFlowOn bool   // 天气变化开关（v0.4.8）：paused 时为假
	Collapsed     bool   // 时间栏折叠态（v0.4.8）
	CameraMode    string // "pan" | "rotate"
}

// NaNFields 列出慢表里是 NaN 的 float 字段（空 = 没问题）。
//
// 为什么要有这道检查：去抖比较用 DeepEqual / 手写 Equal，而 NaN != NaN——
// 只要一个字段算出 NaN，快照就**永远判为变化**，整棵 HUD 每帧重建（症状与
// 「字段每帧变」一模一样，但看日志看不出来）。只在「判不等」分支里调，成本为零。
func (d HudData) NaNFields() []string {
	var bad []string
	check := func(name string, v float64) {
		if math.IsNaN(v) || math.IsInf(v, 0) {
			bad = append(bad, name)
		}
	}
	check("stock.wood", d.Stock.Wood)
	check("stock.stone", d.Stock.Stone)
	check("stock.food", d.Stock.Food)
	check("stock.fish", d.Stock.Fish)
	check("stock.plank", d.Stock.Plank)
	check("stock.smokedFish", d.Stock.SmokedFish)
	check("stock.coin", d.Stock.Coin)
	check("exp.value", d.Exp.Value)
	check("exp.cap", d.Exp.Cap)
	check("exp.max", d.Exp.Max)
	check("goal.xp", d.Goal.XP)
	if p := d.Goal.Progress; p != nil {
		check("goal.progress.current", p.Current)
		check("goal.progress.target", p.Target)
	}
	if a := d.Goal.Age; a != nil {
		check("goal.age.current", a.Current)
		check("goal.age.target", a.Target)
	}
	if p := d.Petition; p != nil {
		check("petition.raisedAt", p.RaisedAt)
		check("petition.dueAt", p.DueAt)
		check("petition.left", p.Left)
	}
	return bad
}

// Volatiles 是高频读数的取值口（时钟 / 缩放 / 调试统计）：各包小 Dynamic 只重绘
// 文本，不进 HudData——进慢表会把整树重建拖到每秒一次。取值函数在小 Dynamic 的
// fn 里调用，信号读才算被订阅（引擎语义：fn 的读被跟踪、返回树的挂载不跟踪）。
type Volatiles struct {
	Clock func() sim.GameClock
	Zoom  func() float64
	Stats func() *game.SceneStats // nil = 统计未就绪
}

// HudActions 是 HUD 全部回调（TS HomeView 各 handler）。
type HudActions struct {
	Save        func()
	Load        func()
	Restart     func()
	ToggleMusic func()
	ToggleSfx   func()

	SetPaused   func(paused bool) // P9.4：设置弹窗开=暂停
	SaveRestart func()            // P9.4：保存并重开（SettingsModal 的 saveRestart）
	PickMode    func(mode string)
	Reset       func()
	TogglePause func()
	PickSpeed   func(speed int)
	Photo       func()

	PickSeason  func(season sim.SeasonKind)
	PickWeather func(weather string)

	ToggleDayNight    func() // 日夜交替开关
	ToggleWeatherFlow func() // 天气变化开关（auto ⇄ paused）
	ToggleCollapsed   func() // 时间栏折叠 / 展开

	ToggleBuild   func(pageX, pageY float64)            // 建造卡：进 / 出营地放置
	PickBuilding  func(id string, pageX, pageY float64) // 菜单里点了一座（进放置）
	BuildMenu     func(open bool)                       // 开 / 关建造菜单
	CancelPlacing func()                                // 退出放置

	Trade        func(lots map[string]float64) // 贸易坞：卖出整单（5.4-3）
	Buy          func(lots map[string]float64) // 买入整单
	DeliverOrder func(index int)               // 交割第几张订单
	BuyTech      func(id string)               // 买科技

	Center          func(coord sim.TileCoord) // 城镇坞：镜头飞到那一格（5.4-4）
	ToggleMeal      func(kind string)         // 开 / 关一种口粮
	ConfirmFestival func()                    // 确认今年的节

	OpenReport func() // 目标条镇志图标：建镇总结弹框（5.9 ReportPanel 钩子）
}

// Bar 是一栏（探针名字 + 节点）。
type Bar struct {
	Name string
	Node core.Node
}

// Hud 持有跨重建的 UI 状态（下拉开合 + 顶部 toast）；NewHud 建一次，View 随慢状态重建。
type Hud struct {
	cx           *core.Scope
	hammer       *core.Motion // 工地锤子抡动（5.7-2，建在 NewHud 长命作用域）
	langOpen     *core.Signal[bool]
	settingsOpen *core.Signal[bool]
	seasonOpen   *core.Signal[bool]
	weatherOpen  *core.Signal[bool]
	toast        *core.Signal[string]
	// OnSound 是音效钩子（6.1-2）：Toast/Bubble 里按 TS 音效触发面响。
	OnSound func(cue string, cooldownMs int)
	// openDock 是底部坞的开合状态（"build"/"town"/"trade"/"chronicle"/空串）：
	// 与 TS HomeView 的 openDock 同口径，同一时刻只开一个（5.4-3/4 的 Town/Trade 也用它）。
	openDock *core.Signal[string]
	// buildTab 是建造菜单的分页（gathering/home/business）。
	buildTab *core.Signal[string]
	// dock 是底部坞的展示状态（营地 / AGE / 放置）：**不进 HudData**——
	// 坞是独立子树，不能跟着资源等慢状态每帧重建（见 Dock）。
	dock *core.Signal[DockState]
	// trade 是贸易坞的读数（5.4-3；真变了才 Set）；tradeTab/tradeLots/tradeBuy/
	// tradeHint 是它的局部状态，挂长命 scope（重建不丢）。
	trade     *core.Signal[*TradeDockState]
	tradeTab  *core.Signal[string]
	tradeLots *core.Signal[*tradeLotsSet]
	tradeBuy  *core.Signal[*tradeLotsSet]
	tradeHint *core.Signal[string]
	// town 是城镇坞的读数（5.4-4；真变了才 Set）。
	town *core.Signal[*TownDockState]
	// bubble 是屏上那条格子气泡（同一时间只留一条，见 bubble.go）。
	bubble   *core.Signal[*hudBubble]
	bubbleID int
	// woodShown 是每座伐木场上次报到 UI 的「每 4 点」档位（采伐气泡去抖，
	// 见 sitemarkers.go）。
	woodShown map[string]int
	// heads 是场地头顶小图标（七种，见 headmarkers.go）。
	heads *core.Signal[*headMarkerSet]
	// sites 是工地头顶进度环（见 siteprogress.go）。
	sites *core.Signal[*siteProgressSet]
}

// NewHud 建 HUD 句柄：开合/提示信号挂长命 scope（cx.Run 语义由调用方保证）。
func NewHud(cx *core.Scope) *Hud {
	h := &Hud{
		cx:           cx,
		langOpen:     core.NewSignal[bool](cx, false),
		settingsOpen: core.NewSignal[bool](cx, false),
		seasonOpen:   core.NewSignal[bool](cx, false),
		weatherOpen:  core.NewSignal[bool](cx, false),
		toast:        core.NewSignal[string](cx, ""),
		openDock:     core.NewSignal[string](cx, ""),
		buildTab:     core.NewSignal[string](cx, "gathering"),
		dock:         core.NewSignal[DockState](cx, DockState{}),
		trade:        core.NewSignal[*TradeDockState](cx, nil),
		tradeTab:     core.NewSignal[string](cx, "sell"),
		tradeLots:    core.NewSignal[*tradeLotsSet](cx, tradeEmpty()),
		tradeBuy:     core.NewSignal[*tradeLotsSet](cx, tradeEmpty()),
		tradeHint:    core.NewSignal[string](cx, ""),
		town:         core.NewSignal[*TownDockState](cx, nil),
		bubble:       core.NewSignal[*hudBubble](cx, nil),
		woodShown:    map[string]int{},
		heads:        core.NewSignal[*headMarkerSet](cx, nil),
		sites:        core.NewSignal[*siteProgressSet](cx, nil),
	}
	// 锤子抡动（CSS .home_progress-hammer home-hammer-knock 0.62s ease-in-out
	// infinite alternate：rotate -22°→10°）——建在长命作用域：工地进度层每变就
	// 重建，循环若建在里面会每次从头播（相位跳变）。
	h.hammer = core.NewMotion(cx, nil)
	widgets.LoopMotion(cx, h.hammer, core.MotionSpec{
		Tracks: []core.MotionTrack{{Channel: core.MotionRotate, Stops: core.Stops(-22, 10)}},
		Timing: core.KeyframeTiming{Duration: 620 * time.Millisecond, Easing: core.BezierEasing(core.EaseInOut),
			Iterations: core.Forever, Direction: core.PlayAlternate},
	})
	return h
}

// toastKeep 是顶部提示的停留时长（.home_toast：一条 2 秒自收）。
const toastKeep = 2 * time.Second

// Toast 顶部弹一条提示（TS .home_toast：自动存档/经验变动同款）：
// 2 秒自收；期间又弹新条则旧条让位。定时器挂长命 scope（cx.Run 包臂，
// nsgo 资源生命周期坑）。
func (h *Hud) Toast(text string) {
	if h.OnSound != nil {
		h.OnSound("toast", 150) // TS pumpToast 上屏响 toast 音
	}
	h.toast.Set(text)
	h.cx.Run(func() {
		h.cx.AfterFunc(toastKeep, func() {
			if h.toast.GetUntracked() == text {
				h.toast.Set("")
			}
		})
	})
}

// ClearToasts 清顶部提示（TS toastQueue.length = 0）：换局时旧世界的弹幕
// 不带到新世界。未收的定时器自带文案比对，落空无害。
func (h *Hud) ClearToasts() {
	h.toast.Set("")
}

// SetDock 开 / 收底部坞（"build"/"town"/"trade"/"chronicle"/""；TS HomeView
// 的 setOpenDock）。开一个自动顶掉另一个——openDock 是单值信号，互斥天成。
// 离开贸易坞时清空整单选择（TS createEffect 同款）。
func (h *Hud) SetDock(name string) {
	if name != "trade" && h.openDock.Get() == "trade" {
		h.tradeLots.Set(tradeEmpty())
		h.tradeBuy.Set(tradeEmpty())
	}
	h.openDock.Set(name)
}

// SettingsOpen 设置弹窗开着吗（root 的 Esc 梯子用，P9.4）。
func (h *Hud) SettingsOpen() bool { return h.settingsOpen.Get() }

// CloseSettings 关设置弹窗（root 的 Esc 梯子用）。
func (h *Hud) CloseSettings() { h.settingsOpen.Set(false) }

// ChronicleOpen 镇志面板开着吗（root 的 Esc 梯子用，5.8-1）。
func (h *Hud) ChronicleOpen() bool {
	return h.openDock.Get() == "chronicle"
}

// SetTradeState 推贸易坞读数：真变了才写信号（避免每帧重建）。
// 商队走了 / 状态变了：收起 dock、清空选择与提示（TS createEffect 同款）；
// 库存变了：已选步数钳回新的整步上限（TS 另一条 createEffect）。
func (h *Hud) SetTradeState(next *TradeDockState) {
	if next.Equal(h.trade.GetUntracked()) {
		return
	}
	if next != nil && next.Reason != "" {
		if h.openDock.Get() == "trade" {
			h.SetDock("")
		}
		h.tradeLots.Set(tradeEmpty())
		h.tradeBuy.Set(tradeEmpty())
		h.tradeHint.Set("")
	}
	if next != nil {
		h.clampTradeLots(next.Offer)
	}
	h.trade.Set(next)
}

// clampTradeLots 已选步数不能超过新的整步上限；清单里没了的种类直接丢。
func (h *Hud) clampTradeLots(offer []world.TradeOfferView) {
	cur := h.tradeLots.GetUntracked()
	if cur == nil {
		return
	}
	maxOf := map[string]float64{}
	for _, row := range offer {
		maxOf[row.Kind] = row.Max
	}
	next := map[string]float64{}
	changed := false
	for kind, count := range cur.m {
		max, ok := maxOf[kind]
		if !ok {
			changed = true
			continue
		}
		if count > max {
			count = max
			changed = true
		}
		if count > 0 {
			next[kind] = count
		}
	}
	if changed {
		h.tradeLots.Set(&tradeLotsSet{m: next})
	}
}

// SetTownState 推城镇坞读数：真变了才写信号（避免每帧重建）。
func (h *Hud) SetTownState(next *TownDockState) {
	if next.Equal(h.town.GetUntracked()) {
		return
	}
	h.town.Set(next)
}

// DockState 是底部坞的展示状态（不随资源等慢状态变）。
type DockState struct {
	CampBuilt bool   // 有营地（任一阶段）：建造卡 ⇄ Build 钮
	Age       int    // AGE II 起多生产页，AGE III 解锁迁移者营地/矿场
	Placing   string // 正在放置的建筑 id；"" = 不在放置
	TechOwned string // 已买科技（逗号拼接的 key）：建造菜单按科技门控列建筑（v0.4.8）
}

// TechOwnedList 把逗号拼接的科技 key 还原成清单。
func (d DockState) TechOwnedList() []string {
	if d.TechOwned == "" {
		return nil
	}
	out := []string{}
	for _, id := range splitComma(d.TechOwned) {
		if id != "" {
			out = append(out, id)
		}
	}
	return out
}

func splitComma(s string) []string {
	out := []string{}
	start := 0
	for i := 0; i <= len(s); i++ {
		if i == len(s) || s[i] == ',' {
			out = append(out, s[start:i])
			start = i + 1
		}
	}
	return out
}

// SetDockState 推坞状态：只在真变了才写信号（避免无谓重建）。
func (h *Hud) SetDockState(next DockState) {
	if h.dock.GetUntracked() == next {
		return
	}
	log.Printf("tiny-town/ui: 坞状态 campBuilt=%v age=%d placing=%q tech=%s → 整坞重建", next.CampBuilt, next.Age, next.Placing, next.TechOwned)
	h.dock.Set(next)
}

// Dock 是底部居中的坞层（建造区；5.4-3/4 的 Town/Trade 也进这里）。
//
// **独立于 HUD 的慢 Dynamic**：坞只跟自己的信号走，不随资源等慢状态每帧重建——
// 否则提示胶囊 / 按钮每帧重新挂载光栅化，实机偶发削字、整块发灰（P5.4 实测；
// 气泡与 toast 各带小信号所以从不犯）。口子是 HUD 根里的独立子树，由壳并排挂。
//
// 坞层用显式撑满全屏的盒 + 内容流式底对齐：绝对定位节点的尺寸必须有确定来源，
// 否则子节点拿到错的盒高预算（同气泡不出画的内因）。
func (h *Hud) Dock(a HudActions) core.Node {
	buildActions := BuildDockActions{
		Toggle: a.ToggleBuild,
		Pick:   a.PickBuilding,
		Menu:   a.BuildMenu,
		Cancel: a.CancelPlacing,
	}
	tradeActions := TradeDockActions{
		Open: func(open bool) {
			if open {
				h.SetDock("trade")
			} else {
				h.SetDock("")
			}
		},
		Trade:        a.Trade,
		Buy:          a.Buy,
		DeliverOrder: a.DeliverOrder,
		BuyTech:      a.BuyTech,
	}
	townActions := TownDockActions{
		Open: func(open bool) {
			if open {
				h.SetDock("town")
			} else {
				h.SetDock("")
			}
		},
		Center:          a.Center,
		ToggleMeal:      a.ToggleMeal,
		ConfirmFestival: a.ConfirmFestival,
	}
	// 整条坞钮一组重画（dockStrip：AGE×建造态定序 [小镇][建造][取消?][交易?]，
	// 首尾圆角中间方、共边 -1px）——增量拼接会文字重影，见 dockStrip 头注。
	dockRow := []core.Node{
		dockStrip(h.dock, h.openDock, townActions, buildActions, h.trade, h.tradeHint, tradeActions),
	}
	return core.View{
		TestID: "hud-bottom",
		StyleFunc: func() core.Style {
			s := core.Style{
				Position:       core.Absolute,
				Top:            core.Pt(0),
				Right:          core.Pt(0),
				Bottom:         core.Pt(0),
				Left:           core.Pt(0),
				Direction:      core.Column,
				JustifyContent: core.JustifyEnd,  // .home_bottom bottom: 16（行贴底）
				AlignItems:     core.AlignCenter, // .home_bottom 居中
				Gap:            buildPopupGap,    // 弹层底到行顶 6（TS bottom: calc(100% + 6px)）
				Padding:        core.Edges{Bottom: hudInset},
				PointerEvents:  core.PointerEventsNone,
			}
			// 窄窗断点（TS @media (max-width: 900px) .home_bottom{bottom:72px}）：
			// 窗口 ≤900 抬高坞行避让系统栏。
			if h.cx.Env().Window().Width <= 900 {
				s.Padding = core.Edges{Bottom: 72}
			}
			return s
		},
		Children: []core.Node{
			h.dockPopups(buildActions, tradeActions, townActions),
			core.View{
				// .home_bottom：列底对齐的坞行（Town/Build/Trade 并排）
				Style:    core.Style{Direction: core.Row, AlignItems: core.AlignEnd},
				Children: dockRow,
			},
		},
	}
}

// dockPopups 是坞弹层（建造/贸易/城镇菜单 + 两类提示胶囊）。
//
// **弹层锚整行，不进各坞列**（TS .home_build-popups 的 containing block 是
// .home_bottom 整行，left:50% = 行心 = 屏心）：早先把弹层放各坞列里，弹层宽度
// 会把列撑宽、邻坞按钮被挤走（P5.4-4 实机：展开小镇面板后「建造」飞到右边）。
// 现结构 = 全屏盒内 [弹层列, 按钮行]，行宽只由按钮决定，弹层在上方独立流。
func (h *Hud) dockPopups(ba BuildDockActions, ta TradeDockActions, wa TownDockActions) core.Node {
	return core.Dynamic(func(*core.Scope) core.Node {
		t := i18n.T()
		d := h.dock.Get()
		open := h.openDock.Get()
		popups := []core.Node{}
		if d.Placing != "" {
			popups = append(popups, buildHint(t))
		}
		if d.CampBuilt && open == "build" {
			popups = append(popups, buildMenu(t, d, h.buildTab.Get(), h.buildTab, ba))
		}
		if d.Age >= 2 {
			if th := h.tradeHint.Get(); th != "" {
				popups = append(popups, tradeHintNode(tradeHintText(t, th)))
			}
			if open == "trade" {
				if s := h.trade.Get(); s != nil {
					win := h.cx.Env().Window()
					popups = append(popups, tradeMenu(t, s, true, h.tradeTab.Get(), h.tradeTab,
						h.tradeLots.Get(), h.tradeBuy.Get(), h.tradeLots, h.tradeBuy, h.tradeHint, ta,
						win.Width <= tradeNarrowBreakpoint, core.Points(win.Height-tradeNarrowReserved)))
				}
			}
		}
		if d.CampBuilt && open == "town" {
			if s := h.town.Get(); s != nil {
				popups = append(popups, townMenu(t, s, d.Age, wa))
			}
		}
		if len(popups) == 0 {
			return core.View{}
		}
		return core.View{
			Style: core.Style{
				Direction:     core.Column,
				AlignItems:    core.AlignCenter,
				Gap:           buildPopupGap,
				PointerEvents: core.PointerEventsNone,
			},
			Children: popups,
		}
	})
}

// uiTraceOn 是 UI 高频重建日志开关（TINY_TOWN_UI_TRACE=1）：
// 整树重建时子 Dynamic 一律重估，这些"重挂/铺开"日志会与重建次数同阶
// 刷屏（实测 700 次重建 → 近 400 条）。默认静默，诊断时开。
var uiTraceOn = os.Getenv("TINY_TOWN_UI_TRACE") != ""

// anyOpen 是不是有下拉 / 坞开着。
func (h *Hud) anyOpen() bool {
	return h.langOpen.Get() || h.seasonOpen.Get() || h.weatherOpen.Get() || h.openDock.Get() != ""
}

// closeAll 全收（TS document mousedown 同款）。
func (h *Hud) closeAll() {
	h.langOpen.Set(false)
	h.seasonOpen.Set(false)
	h.weatherOpen.Set(false)
	h.SetDock("")
	h.tradeHint.Set("") // 提示挂着时点别处也收（TS document click 同款）
}

// View 建整棵 HUD 子树（三块定位 + 外点捕获层）：壳在 core.Dynamic 里调它，
// fn 里要读 i18n.T() 之类的信号订阅语言切换。
func (h *Hud) View(cx *core.Scope, d HudData, v Volatiles, a HudActions) core.Node {

	popBar := PopulationBar(PopBarData{
		Population: d.Population,
		Exp:        d.Exp,
	})

	// 目标条（5.8-1）：开合走 openDock="chronicle"（与底部坞互斥；开时让放置）。
	goalBar := GoalBar(h.cx, GoalBarData{
		Goal:      d.Goal,
		Age:       d.Exp.Age,
		Founded:   d.Founded,
		Chronicle: d.Chronicle,
		Petition:  d.Petition,
	}, func() bool { return h.openDock.Get() == "chronicle" }, GoalBarActions{
		ToggleChronicle: func(open bool) {
			if open {
				a.CancelPlacing() // TS onOpen：开面板先收放置
				h.SetDock("chronicle")
				return
			}
			h.SetDock("")
		},
		OpenReport: a.OpenReport,
	})

	// 调试栏只在 DEV 展示（TS HomeView 的 import.meta.env.DEV 门控）：
	// release 构建下 gamedebug.Enabled() 恒 false，整栏不进 HUD。
	// TS SettingsBar 的齿轮只开（关走 modal 的 Close/Esc）；press 双触发时幂等
	settingsBtn := SettingsBar(func() {
		if h.settingsOpen.Get() {
			return
		}
		h.settingsOpen.Set(true)
		// TS SettingsModal 开着时游戏暂停（SetPaused 幂等；关=Close/Esc 里恢复）
		if a.SetPaused != nil {
			a.SetPaused(true)
		}
	})
	rightBars := []Bar{{"settings", settingsBtn}}
	_ = popBar // 人口卡在 hub
	// DebugBar 退役（TS v0.4.16 删）：调试切季/天气进 SettingsModal 开发者区（gamedebug.Enabled() 条件段）。

	toolbar := Toolbar(ToolbarData{
		Mode:  d.CameraMode,
		Speed: d.Speed,
	}, v, ToolbarActions{
		PickMode:    a.PickMode,
		Reset:       a.Reset,
		TogglePause: a.TogglePause,
		PickSpeed:   a.PickSpeed,
		Photo:       a.Photo,
	})

	// 底部坞不在这里：它走 Dock()，挂在 HUD 慢 Dynamic 之外（见 Dock 注释）。

	// P9.4 v0.4.16 布局：目标条左上、齿轮右上、hub 居中卡区（TimeCard/ResCard/PopCard/FpsCard）
	// P9.4 目标条让位：≤1920 窗口 hub 与目标条同排会撞——让位到 hub 下方（TS .home_topleft top:117）
	// NSGo 布局：不嵌套 Absolute（相对参考系会偏移）——直接调 hudColumn 的 top（TS @media 语义）
	topleftTop := core.Points(columnY)
	if h.cx.Env().Window().Width <= 1920 {
		topleftTop = core.Points(24 + 110 + 6) // hub 底（卡高 ~110）+ 间距（P9.6 对照 TS 贴紧）
	}
	topleft := hudColumnTop(h.cx, core.AlignStart, topleftTop, 0, Bar{"goalbar", goalBar})
	// TimeBar/ResBar 退役（P9.4）：功能在 SettingsModal 与 hub 卡（TimeCard/ResCard）
	stats := v.Stats()
	fps := FpsCardData{}
	if stats != nil {
		fps = FpsCardData{FPS: stats.FPS, DrawCalls: int(stats.DrawCalls), Triangles: int(stats.Triangles)}
	}
	hub := HubNode(h.cx, HubData{
		Time:    TimeCardData{Name: d.Name, Clock: v.Clock(), Calendar: d.Calendar, Weather: d.Weather},
		Res:     ResCardData{Stock: d.Stock, Trends: d.Trends, Age: d.Exp.Age},
		Pop:     PopBarData{Population: d.Population, Exp: d.Exp},
		FPS:     fps,
		ShowFps: d.ShowFps,
	})
	settingsModal := core.Dynamic(func(*core.Scope) core.Node {
		if !h.settingsOpen.Get() {
			return nil
		}
		return SettingsModal(h.cx, SettingsModalData{
			SaveFlash: d.SaveFlash, MusicOn: d.MusicOn, SfxOn: d.SfxOn,
			DayNightOn: d.DayNightOn, WeatherFlowOn: d.WeatherFlowOn,
		}, SettingsModalActions{
			Save: a.Save, Load: a.Load, Restart: a.Restart, SaveRestart: a.SaveRestart,
			ToggleMusic: a.ToggleMusic, ToggleSfx: a.ToggleSfx,
			ToggleDayNight: a.ToggleDayNight, ToggleWeatherFlow: a.ToggleWeatherFlow,
			Close: func() {
				h.settingsOpen.Set(false)
				if a.SetPaused != nil {
					a.SetPaused(false)
				}
			},
		})
	})
	// ≤900 窄窗右列顶：TS 固定 164 适配两行资源栏；AGE III 三行栏底 178，
	// 固定 164 会压住资源栏左下角 14pt（v0.4.8 新增三行档）——AGE III 取 190 留 12pt。
	narrowRightTop := core.Points(164)
	if d.Exp.Age >= 3 {
		narrowRightTop = core.Points(190)
	}
	topright := hudColumn(h.cx, core.AlignEnd, narrowRightTop, rightBars...)

	// 外点捕获层：任一下拉开着时铺满窗口吃点击（TS document mousedown 同款收起）；
	// 铺在三栏底下，按钮自己仍拿得到点击。有意偏差：TS 的外点点击会下钻到地图，
	// 这里被层吃掉（桌面手感差异可忽略）。
	catcher := core.Dynamic(func(*core.Scope) core.Node {
		if !h.anyOpen() {
			return core.View{}
		}
		if uiTraceOn {
			log.Printf("tiny-town/ui: 下拉外点捕获层铺开（点任意处收起）")
		}
		return core.View{
			TestID: "hud-dismiss",
			Style: core.Style{
				Position:      core.Absolute,
				Top:           core.Pt(0),
				Right:         core.Pt(0),
				Bottom:        core.Pt(0),
				Left:          core.Pt(0),
				PointerEvents: core.PointerEventsOn,
			},
			OnPress: func(core.PressEvent) {
				log.Printf("tiny-town/ui: 下拉外点 → 全收")
				h.closeAll()
			},
		}
	})

	return core.View{
		TestID: "hud",
		Style:  core.Style{Position: core.Absolute, Top: core.Pt(0), Right: core.Pt(0), Bottom: core.Pt(0), Left: core.Pt(0), PointerEvents: core.PointerEventsNone},
		Children: []core.Node{
			catcher,
			hub,
			settingsModal,
			topleft,
			topright,
			HudToolbar(toolbar),
			h.siteProgressNode(),
			h.headMarkersNode(),
			h.bubbleNode(),
			h.toastNode(),
		},
	}
}

// toastNode 是顶部提示（.home_toast：顶部居中胶囊，2 秒自收）。
func (h *Hud) toastNode() core.Node {
	// 静态壳 + Dynamic 内容：满宽层的 PointerEvents 必须在**非 Dynamic** 节点上
	// （差异账本第 27 条：Dynamic 重建出的子树里指针继承不会重算，props 停在
	// Auto，native 视图会把整条顶部吞掉）。壳建一次、props 正确 apply；内容
	// 才是每帧重建的部分。
	return core.View{
		TestID: "hud-toast",
		Role:   core.RoleStatus, // TS .home_toast role="status"
		Style: core.Style{
			Position:       core.Absolute,
			Top:            core.Pt(hudInset),
			Left:           core.Pt(0),
			Right:          core.Pt(0),
			Direction:      core.Row,
			JustifyContent: core.JustifyCenter,
			PointerEvents:  core.PointerEventsNone,
		},
		Children: []core.Node{core.Dynamic(func(*core.Scope) core.Node {
			msg := h.toast.Get()
			if msg == "" {
				return core.View{}
			}
			return core.View{
				Style: core.Style{
					Padding:      core.Symmetric(8, 16),
					BorderWidth:  1,
					BorderColor:  core.RGB(0x3f3f46),
					CornerRadius: tokens.RadiusPill,
					Background:   core.RGBA(0x3f3f46, 0.94),
					Shadows:      tokens.ShadowModal,
				},
				Children: []core.Node{core.Text{
					Content: msg,
					Style:   tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(0xffffff)),
				}},
			}
		})},
	}
}

// HudColumn 是角上的一列（.home_topleft / .home_topright：不接鼠标，孩子自己接）。
func HudColumn(cx *core.Scope, side core.Align, bars ...Bar) core.Node {
	return hudColumn(cx, side, 164, bars...)
}

// hudColumn 带窄窗右列顶偏移（AGE III 三行资源栏需比 TS 固定 164 再下移）。
func hudColumn(cx *core.Scope, side core.Align, narrowRightTop core.Points, bars ...Bar) core.Node {
	return hudColumnTop(cx, side, columnY, narrowRightTop, bars...)
}

func hudColumnTop(cx *core.Scope, side core.Align, top core.Points, narrowRightTop core.Points, bars ...Bar) core.Node {
	wrapped := make([]core.Node, 0, len(bars))
	for _, b := range bars {
		wrapped = append(wrapped, hudChild(b.Name, b.Node))
	}
	return core.View{
		StyleFunc: func() core.Style {
			s := core.Style{
				Position:      core.Fixed, // NSGo Fixed=root view 定位（TS absolute 贴窗口语义）
				Top:           core.Pt(top),
				Direction:     core.Column,
				AlignItems:    side,
				Gap:           columnGap,
				PointerEvents: core.PointerEventsNone,
			}
			if side == core.AlignEnd {
				s.Right = core.Pt(columnX)
				// 窄窗断点（TS @media 1040/900 .home_topright{top:72/164px}，5.8-1）：
				// 右列（人口/目标/调试）随窗宽下移避让左列内容；900 档按 AGE III 三行栏修正。
				if w := cx.Env().Window().Width; w <= 900 {
					s.Top = core.Pt(narrowRightTop)
				} else if w <= 1040 {
					s.Top = core.Pt(72)
				}
			} else {
				s.Left = core.Pt(columnX)
			}
			return s
		},
		Children: wrapped,
	}
}

// HudToolbar 是左下角工具栏位（.home_toolbar 自己就是卡片，外层只管定位）。
func HudToolbar(toolbar core.Node) core.Node {
	return core.View{
		Style: core.Style{
			Position:      core.Absolute,
			Bottom:        core.Pt(columnY),
			Left:          core.Pt(columnX),
			PointerEvents: core.PointerEventsNone,
		},
		Children: []core.Node{hudChild("toolbar", toolbar)},
	}
}

// hudChild 是 HUD 栏自身：容器不接鼠标、孩子接（.home_topleft > *）。
// 探针：OnPressDown/OnPress 记日志——排「按钮全聋」用（点击进没进 HUD 层）。
//
// 坑（P5.3 实测）：Style 里 PointerEventsAuto(0) 是「未设置」（继续继承 none）；
// 要在 none 子树里显式重新接点击得用 PointerEventsOn——用 Auto 会让整条链继承
// none，Reach 直接判整棵子树不可点，按钮全聋还不报错。
func hudChild(name string, node core.Node) core.Node {
	return core.View{
		Style: core.Style{Position: core.Relative, PointerEvents: core.PointerEventsOn},
		OnPressDown: func(core.PressEvent) {
			log.Printf("tiny-town/ui: [探针] hudChild %s PressDown", name)
		},
		OnPress: func(core.PressEvent) {
			log.Printf("tiny-town/ui: [探针] hudChild %s Press", name)
		},
		Children: []core.Node{node},
	}
}
