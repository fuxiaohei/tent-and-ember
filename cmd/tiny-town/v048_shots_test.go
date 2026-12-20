package main

// v048_shots_test.go：P7B.7/P7B.9 新面板真窗口中文截图验收（CJK 削顶目检）。
// 跑法：TINY_TOWN_SHOTS=1 go tool nsgo test -target macos -run TestV048Shots ./cmd/tiny-town

import (
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"

	"tiny-town-go/assets/fonts"
	"tiny-town-go/internal/assets"
	"tiny-town-go/internal/game"
	"tiny-town-go/internal/render"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
	"tiny-town-go/internal/ui/home"
	"tiny-town-go/internal/ui/i18n"
)

func v048ChronicleFixture() world.ChronicleView {
	entries := make([]world.ChronicleEntryView, 0, len(sim.MilestoneSpecs))
	done := map[string]bool{
		"new-land": true, "brick-stock": true, "stone-residence": true,
	}
	for i, spec := range sim.MilestoneSpecs {
		entry := world.ChronicleEntryView{ID: spec.ID, Age: spec.Age, XP: float64(spec.XP)}
		if spec.Age <= 2 || done[spec.ID] {
			at := float64(i+1) * 86400
			entry.At = &at
		}
		entries = append(entries, entry)
	}
	return world.ChronicleView{
		Entries: entries,
		Events: []sim.ChronicleEvent{
			{Type: "arrival", At: 3 * 86400, Name: "Mira"},
			{Type: "departure", At: 9 * 86400, Name: "Otto"},
		},
	}
}

func TestV048NewPanelShots(t *testing.T) {
	if os.Getenv("TINY_TOWN_SHOTS") == "" {
		t.Skip("真窗口截图：TINY_TOWN_SHOTS=1 + -target 跑")
	}
	if err := nsgotest.RegisterFont(fonts.Baloo2); err != nil {
		t.Fatalf("注册字体：%v", err)
	}
	i18n.SetLang(i18n.LangZhCN)
	chronicle := v048ChronicleFixture()
	page := func(child core.Node) core.Node {
		return core.View{
			Style: core.Style{
				FlexGrow:       1,
				Background:     core.RGB(0xeaeaea),
				AlignItems:     core.AlignCenter,
				JustifyContent: core.JustifyCenter,
				Padding:        core.Symmetric(24, 24),
			},
			Children: []core.Node{child},
		}
	}

	// 建城总结（里程碑展开）
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return page(home.CityReportPanel(cx, home.CityReportData{
			Founded: world.FoundedView{
				At: 150 * 86400, Days: 151, Population: 48,
				Buildings: []sim.BuildingCount{
					{Building: "great-camp", Count: 1},
					{Building: "stone-residence", Count: 1},
					{Building: "brick-kiln", Count: 1},
				},
				TradeValue: 1580, Festivals: 8, Departures: 2,
			},
			CompletedAt: 160 * 86400,
			Chronicle:   chronicle,
			Name:        "山丘小镇",
			Milestones:  true,
		}, func() {}, func() {}))
	}, nsgotest.Size(1280, 900))
	app.Settle()
	shotPage(t, app, "v048-city-report-zh.png")

	// 镇志 AGE III 列
	app2 := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return page(home.ChroniclePanel(cx, 3, world.GoalView{}, chronicle))
	}, nsgotest.Size(1280, 900))
	app2.Settle()
	shotPage(t, app2, "v048-chronicle-age3-zh.png")

	// 资源栏 AGE III 三行
	app3 := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return page(home.ResCard(cx, home.ResCardData{
			Stock: sim.ResourceStock{
				Wood: 720, Stone: 340, Food: 1280, Fish: 120,
				Plank: 160, SmokedFish: 20, Coin: 480,
				Clay: 260, Brick: 80, Metal: 110, Tools: 30,
			},
			Trends: sim.TrendStates{
				Wood: "up", Stone: "down", Food: "flat", Fish: "up",
				Plank: "down", SmokedFish: "flat", Coin: "up",
				Clay: "up", Brick: "down", Metal: "flat", Tools: "up",
			},
			Age: 3,
		}))
	}, nsgotest.Size(1280, 900))
	app3.Settle()
	shotPage(t, app3, "v048-resource-age3-zh.png")
}

func TestV048HudBuildDockShots(t *testing.T) {
	if os.Getenv("TINY_TOWN_SHOTS") == "" {
		t.Skip("真窗口截图：TINY_TOWN_SHOTS=1 + -target 跑")
	}
	var scene *placeScene
	app := startGameApp(t, func(opts game.SceneOptions) (game.Scene, error) {
		scene = &placeScene{onPlace: opts.OnPlace}
		return scene, nil
	})
	app.Post(func() { i18n.SetLang(i18n.LangZhCN) })
	app.Settle()
	app.Press("id:hud-build-card")
	app.Settle()
	var placed atomic.Bool
	app.Post(func() {
		for row := -12; row <= 12 && !placed.Load(); row++ {
			for col := -12; col <= 12 && !placed.Load(); col++ {
				if scene.onPlace(sim.TileCoord{Col: col, Row: row}) {
					placed.Store(true)
				}
			}
		}
	})
	app.Settle()
	if !placed.Load() {
		t.Fatal("没有能落营地的格子")
	}
	advanceReal(app, 1200*time.Millisecond)
	app.WaitFor("id:hud-build-menu-toggle", 3*time.Second)
	shotPage(t, app, "v048-hud-zh.png")
	app.Press("id:hud-build-menu-toggle")
	app.WaitFor("id:hud-build-menu", 3*time.Second)
	for _, tab := range []string{"gathering", "food", "home"} {
		if app.Find("id:hud-build-tab-"+tab) == nil {
			continue
		}
		app.Press("id:hud-build-tab-" + tab)
		app.Settle()
		shotPage(t, app, "v048-build-dock-"+tab+"-zh.png")
	}
}

// v048TradeFixture 是贸易坞 AGE III 全套读数（卖单 / 订单 / 买单 / 本期科技卡）。
func v048TradeFixture() *home.TradeDockState {
	return &home.TradeDockState{
		Stock: sim.ResourceStock{
			Wood: 720, Stone: 340, Food: 1280, Fish: 120,
			Plank: 160, SmokedFish: 20, Coin: 480,
			Clay: 260, Brick: 80, Metal: 110, Tools: 30,
		},
		FreeSpace: 220,
		MarketDay: true,
		Offer: []world.TradeOfferView{
			{Kind: "plank", Lot: 10, Price: 42, Max: 6},
			{Kind: "smoked-fish", Lot: 10, Price: 35, Max: 4},
			{Kind: "tools", Lot: 5, Price: 90, Max: 2},
		},
		Orders: []world.TradeOrderView{
			{Items: []sim.OrderItem{{Kind: "brick", Units: 20}}, Coins: 260},
			{Items: []sim.OrderItem{{Kind: "plank", Units: 30}, {Kind: "smoked-fish", Units: 10}}, Coins: 420},
		},
		Buy: []sim.BuyOffer{
			{Kind: "wood", Lot: 20, Price: 12},
			{Kind: "stone", Lot: 20, Price: 14},
			{Kind: "food", Lot: 20, Price: 9},
			{Kind: "fish", Lot: 20, Price: 13},
		},
		Tech: world.TechView{
			Owned: []string{"machinery"},
			Offers: []world.TechOfferView{
				{ID: "land1", Cost: []sim.ResourceCost{{Kind: "coin", Amount: 400}}},
				{ID: "stone-roads", Cost: []sim.ResourceCost{{Kind: "stone", Amount: 120}, {Kind: "coin", Amount: 150}}},
				{ID: "corn", Cost: []sim.ResourceCost{{Kind: "food", Amount: 100}, {Kind: "coin", Amount: 30}}},
			},
		},
	}
}

func v048HudData() home.HudData {
	chron := v048ChronicleFixture()
	return home.HudData{
		Name:     "山丘小镇",
		Season:   "autumn",
		Calendar: sim.GameCalendar{Season: "autumn", Day: 12, Year: 3},
		Weather:  "rain", WeatherPick: "auto", WeatherHint: "傍晚转晴",
		Speed: 2,
		Stock: sim.ResourceStock{
			Wood: 720, Stone: 340, Food: 1280, Fish: 120,
			Plank: 160, SmokedFish: 20, Coin: 480,
			Clay: 260, Brick: 80, Metal: 110, Tools: 30,
		},
		Trends: sim.TrendStates{
			Wood: "up", Stone: "down", Food: "flat", Fish: "up",
			Plank: "down", SmokedFish: "flat", Coin: "up",
			Clay: "up", Brick: "down", Metal: "flat", Tools: "up",
		},
		Population: sim.PopulationCount{People: 48, Working: 30, Jobs: 36},
		Exp:        sim.ExperienceView{Value: 360, Cap: 420, Max: 720, Age: 3},
		Founded:    true,
		Goal: world.GoalView{
			Kind: "milestone", ID: "brick-stock", XP: 120,
			Progress: &sim.MilestoneProgress{Current: 80, Target: 160},
		},
		Chronicle:     chron,
		MusicOn:       true,
		SfxOn:         true,
		DayNightOn:    true,
		WeatherFlowOn: true,
		CameraMode:    "pan",
	}
}

func v048HudActions() home.HudActions {
	noop := func() {}
	return home.HudActions{
		Save: noop, Load: noop, Restart: noop, ToggleMusic: noop, ToggleSfx: noop,
		PickMode: func(string) {}, Reset: noop, TogglePause: noop, PickSpeed: func(int) {}, Photo: noop,
		PickSeason: func(sim.SeasonKind) {}, PickWeather: func(string) {},
		ToggleDayNight: noop, ToggleWeatherFlow: noop, ToggleCollapsed: noop,
		ToggleBuild: func(float64, float64) {}, PickBuilding: func(string, float64, float64) {},
		BuildMenu: func(bool) {}, CancelPlacing: noop,
		Trade: func(map[string]float64) {}, Buy: func(map[string]float64) {},
		DeliverOrder: func(int) {}, BuyTech: func(string) {},
		Center: func(sim.TileCoord) {}, ToggleMeal: func(string) {}, ConfirmFestival: noop,
		OpenReport: noop,
	}
}

func v048FullHudPage(dock string) func(*core.Scope) core.Node {
	return func(cx *core.Scope) core.Node {
		h := home.NewHud(cx)
		h.SetDockState(home.DockState{CampBuilt: true, Age: 3, TechOwned: "bricks,tool-forge"})
		h.SetTradeState(v048TradeFixture())
		h.SetDock(dock)
		a := v048HudActions()
		data := v048HudData()
		vols := home.Volatiles{
			Clock: func() sim.GameClock { return sim.GameClock{Hours: 14, Minutes: 25} },
			Zoom:  func() float64 { return 0.8 },
			Stats: func() *game.SceneStats {
				return &game.SceneStats{FPS: 60, Triangles: 120000, DrawCalls: 96}
			},
		}
		return core.View{
			TestID: "v048-shot-root",
			Style: core.Style{
				FlexGrow:   1,
				Position:   core.Relative,
				Background: core.RGB(0xd9e6d2),
			},
			Children: []core.Node{
				h.View(cx, data, vols, a),
				h.Dock(a),
			},
		}
	}
}

// TestV048MissingPanelShots 补齐 P8.1 #27 漏掉的 v0.4.8 新面板真窗口中文截图：
// 贸易坞卖/买页与本期科技卡、AGE III 生产分页、地块卡新字段/升级/工具架、
// 人物卡工具加成、三槽载入弹窗、AGE III HUD + 800×720 窄窗。
func TestV048MissingPanelShots(t *testing.T) {
	if os.Getenv("TINY_TOWN_SHOTS") == "" {
		t.Skip("真窗口截图：TINY_TOWN_SHOTS=1 + -target 跑")
	}
	if err := nsgotest.RegisterFont(fonts.Baloo2); err != nil {
		t.Fatalf("注册字体：%v", err)
	}
	i18n.SetLang(i18n.LangZhCN)
	page := func(child core.Node) core.Node {
		return core.View{
			Style: core.Style{
				FlexGrow:       1,
				Background:     core.RGB(0xeaeaea),
				AlignItems:     core.AlignCenter,
				JustifyContent: core.JustifyCenter,
				Padding:        core.Symmetric(24, 24),
			},
			Children: []core.Node{child},
		}
	}

	// ① HUD AGE III 全景（目标条 · 资源三行 · 工具条）
	app := nsgotest.Start(t, v048FullHudPage(""), nsgotest.Size(1280, 900))
	app.Settle()
	shotPage(t, app, "v048-hud-age3-zh.png")

	// ② 狭窗 800×720（目标条换行 / 顶部栏避让 / 底部坞抬高）
	narrow := nsgotest.Start(t, v048FullHudPage("build"), nsgotest.Size(800, 720))
	narrow.Settle()
	if narrow.Exists("id:hud-build-tab-production") {
		narrow.Press("id:hud-build-tab-production")
	}
	shotPage(t, narrow, "v048-hud-narrow-800x720-zh.png")

	// ③ 贸易坞卖页（清单 + 订单 + 科技卡）
	trade := nsgotest.Start(t, v048FullHudPage("trade"), nsgotest.Size(1280, 900))
	trade.Settle()
	shotPage(t, trade, "v048-trade-dock-offers-zh.png")
	// ④ 贸易坞买页
	trade.Press("id:hud-trade-tab-buy")
	shotPage(t, trade, "v048-trade-dock-buy-zh.png")

	// ⑤ AGE III 生产分页（砖窑 / 工坊）
	build := nsgotest.Start(t, v048FullHudPage("build"), nsgotest.Size(1280, 900))
	build.Settle()
	build.Press("id:hud-build-tab-production")
	shotPage(t, build, "v048-build-dock-production-zh.png")

	// ⑥ 地块卡：地块号前缀 / 矿点余量 / 被动产速 / 工具架 / 升级（可升级 + 缺项）
	// TileCard 自身是 absolute 右下卡片（游戏里挂在全屏 HUD 层）；直接截图时
	// 每张放进一个相对定位定盒里，避免两张 absolute 卡片叠在同一角。
	tileFrame := func(child core.Node, w, h core.Points) core.Node {
		return core.View{
			Style: core.Style{
				Position:     core.Relative,
				Width:        core.Pt(w),
				Height:       core.Pt(h),
				Background:   core.RGB(0xd9e6d2),
				CornerRadius: 12,
			},
			Children: []core.Node{child},
		}
	}
	perHour := 0.17
	supply := sim.SupplySummary{Plank: 2, Brick: 2, Tools: 1, Bonus: 1.15}
	quarrySel := game.TileSelection{
		Coord:    sim.TileCoord{Col: 3, Row: 5},
		Parcel:   2,
		Terrain:  sim.TerrainRocky,
		Building: "quarry",
		Inventory: &game.InventoryView{
			Resource: "stone", Stored: 10, Capacity: 100, PerHour: &perHour,
		},
		Resources: sim.TileResources{Clay: 120, Iron: 340, Fish: struct{ Current, Cap int }{Current: 3, Cap: 9}},
		Upgrade:   &game.UpgradeView{Block: ""},
	}
	residenceSel := game.TileSelection{
		Coord:    sim.TileCoord{Col: 1, Row: 2},
		Parcel:   1,
		Terrain:  sim.TerrainMeadow,
		Building: "residence",
		Supply:   &supply,
		Upgrade:  &game.UpgradeView{Block: "no-annex"},
	}
	tileApp := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		qSig := core.NewSignal[*home.TileCardData](cx, &home.TileCardData{Sel: quarrySel})
		rSig := core.NewSignal[*home.TileCardData](cx, &home.TileCardData{Sel: residenceSel})
		cropOpen := core.NewSignal[bool](cx, false)
		storageOpen := core.NewSignal[bool](cx, false)
		return page(core.View{
			Style: core.Style{Direction: core.Row, Gap: 16, AlignItems: core.AlignStart},
			Children: []core.Node{
				tileFrame(home.TileCard(cx, qSig, cropOpen, storageOpen, home.TileCardActions{}), 360, 520),
				tileFrame(home.TileCard(cx, rSig, cropOpen, storageOpen, home.TileCardActions{}), 340, 520),
			},
		})
	}, nsgotest.Size(1000, 760))
	tileApp.Settle()
	shotPage(t, tileApp, "v048-tilecard-new-fields-zh.png")

	// ⑦ 人物卡：住址工具架加成行（头像色板读 render 的 villager 套件，
	// 游戏里由场景装载；这里直注真清单）
	villagerRaw, err := os.ReadFile(filepath.Join(filepath.Dir(shotsDir()), "resources", "models", "villager.json"))
	if err != nil {
		t.Fatalf("读 villager.json：%v", err)
	}
	var villagerIndex assets.VillagerIndex
	if err := assets.DecodeJSON("villager.json", villagerRaw, &villagerIndex); err != nil {
		t.Fatalf("解析 villager.json：%v", err)
	}
	render.SetVillagerKit(&villagerIndex)
	focus := world.SelectedVillagerView{
		ID: 7, Name: "Cora", Seed: 7, Mood: 86,
		Home:   world.BuildingRef{Coord: sim.TileCoord{Col: 1, Row: 2}, Building: "residence"},
		Supply: &supply,
	}
	villagerApp := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		sig := core.NewSignal[*home.TileCardData](cx, &home.TileCardData{Standalone: true, Focus: &focus})
		cropOpen := core.NewSignal[bool](cx, false)
		storageOpen := core.NewSignal[bool](cx, false)
		return page(tileFrame(home.TileCard(cx, sig, cropOpen, storageOpen, home.TileCardActions{}), 340, 520))
	}, nsgotest.Size(760, 560))
	villagerApp.Settle()
	if villagerApp.Find("id:hud-tile-card") == nil {
		t.Fatalf("人物卡截图未渲染卡片（texts=%v）", villagerApp.Texts())
	}
	shotPage(t, villagerApp, "v048-villagercard-supply-zh.png")

	// ⑧ 三槽载入弹窗（手动 1 / 手动 2 / 自动）
	save := func(seed uint32, name string, days int) *sim.GameSave {
		return &sim.GameSave{
			Version: sim.SaveVersion, Seed: seed, Name: name,
			Seconds: float64(days) * sim.DayGameSeconds,
		}
	}
	loadApp := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		open := core.NewSignal[bool](cx, true)
		state := core.NewSignal[home.LoadModalState](cx, home.LoadModalState{
			Manual:  save(42, "山丘小镇", 24),
			Manual2: save(999, "河湾营地", 9),
			Auto:    save(7, "霜林小筑", 31),
		})
		confirming := core.NewSignal[string](cx, "")
		return core.View{
			TestID: "load-shot-root",
			Style:  core.Style{FlexGrow: 1, Position: core.Relative, Background: core.RGB(0xeaeaea)},
			Children: []core.Node{home.LoadModal(open, state, confirming, home.LoadModalActions{
				Load: func(string) {}, Export: func(string) {}, Close: func() {},
			})},
		}
	}, nsgotest.Size(900, 700))
	loadApp.Settle()
	shotPage(t, loadApp, "v048-load-modal-zh.png")
}

// TestV048HudNarrowAge3NoOverlap 钉 800×720 AGE III 顶栏避让：左列三行资源栏
// （底 178）与右列人口/目标条不能相叠（TS 固定 top:164 会压 14pt，Go 按三行下移到 190）。
func TestV048HudNarrowAge3NoOverlap(t *testing.T) {
	prev := i18n.Current()
	defer i18n.SetLang(prev)
	i18n.SetLang(i18n.LangZhCN)
	app := nsgotest.Start(t, v048FullHudPage(""), nsgotest.Size(800, 720))
	app.Settle()
	res := app.Find("id:hud-rescard").WindowFrame()
	for _, id := range []string{"hud-pop", "hud-goal"} {
		f := app.Find("id:" + id).WindowFrame()
		overlapX := res.Origin.X < f.Origin.X+f.Size.Width && f.Origin.X < res.Origin.X+res.Size.Width
		overlapY := res.Origin.Y < f.Origin.Y+f.Size.Height && f.Origin.Y < res.Origin.Y+res.Size.Height
		if overlapX && overlapY {
			t.Errorf("%s 与资源栏重叠：res=%+v right=%+v", id, res, f)
		}
		// P9.4 hub 区卡横排（Time/Res/Pop/Fps 同排）：顶边与 rescard 相近=合法并排，不再要求其下
		if f.Origin.Y < res.Origin.Y-8 && id != "hud-pop" {
			t.Errorf("%s 顶边 %v 过高于资源栏 %v", id, f.Origin.Y, res.Origin.Y)
		}
	}
}
