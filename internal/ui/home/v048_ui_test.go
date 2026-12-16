package home

import (
	"strings"
	"testing"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
)

func TestV048BuildDockFourTabsAndTechGates(t *testing.T) {
	if got := strings.Join(buildTabs(1, nil), ","); got != "gathering,food,home" {
		t.Fatalf("AGE I 分页 = %s", got)
	}
	if got := strings.Join(buildTabs(2, nil), ","); got != "gathering,food,production,home" {
		t.Fatalf("AGE II 分页 = %s", got)
	}
	if got := sim.BuildMenuTabOf("production", 2, nil); len(got) != 2 || got[0] != "sawmill" || got[1] != "smokehouse" {
		t.Fatalf("AGE II 生产页建筑 = %v", got)
	}
	if got := sim.BuildMenuTabOf("production", 3, []string{"bricks", "tool-forge"}); len(got) != 4 {
		t.Fatalf("AGE III 科技解锁后生产页 = %v", got)
	}
	if got := sim.BuildMenuTabOf("gathering", 3, nil); len(got) != 4 {
		t.Fatalf("AGE III 采集页 = %v", got)
	}
	// 空页整页不显：AGE I 的生产页为空
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		tab := core.NewSignal[string](cx, "production")
		d := DockState{CampBuilt: true, Age: 3, TechOwned: "bricks,tool-forge"}
		return buildMenu(i18n.T(), d, "production", tab, BuildDockActions{})
	}, nsgotest.Size(800, 500))
	app.Settle()
	for _, tabID := range []string{"gathering", "food", "production", "home"} {
		if app.Find("id:hud-build-tab-"+tabID) == nil {
			t.Errorf("缺分页 %s", tabID)
		}
	}
	if app.Exists("id:hud-build-tab-business") {
		t.Error("旧 business 分页不该出现")
	}
	for _, id := range []string{"brick-kiln", "workshop"} {
		if app.Find("id:hud-build-item-"+id) == nil {
			t.Errorf("科技解锁后生产页缺 %s", id)
		}
	}
	// 未买科技时砖窑/工坊不列
	app2 := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		tab := core.NewSignal[string](cx, "production")
		return buildMenu(i18n.T(), DockState{CampBuilt: true, Age: 3}, "production", tab, BuildDockActions{})
	}, nsgotest.Size(800, 500))
	app2.Settle()
	for _, id := range []string{"brick-kiln", "workshop"} {
		if app2.Exists("id:hud-build-item-" + id) {
			t.Errorf("未买科技却列出 %s", id)
		}
	}
	if app2.Find("id:hud-build-item-sawmill") == nil || app2.Find("id:hud-build-item-smokehouse") == nil {
		t.Error("AGE III 生产页缺锯木厂/熏鱼坊")
	}
}

func TestV048CardFlexShrink(t *testing.T) {
	// 建造卡 / 科技卡都是 TS flex: 1 1 0；NSGo 默认 FlexShrink=0，不写 shrink
	// 会被长简介撑宽（P8.2 #27 真窗口截图：贸易坞科技说明横向叠字）。
	for name, st := range map[string]core.Style{
		"build": buildItemStyle(false, false),
		"trade": tradeTechItemStyle(),
	} {
		if st.FlexGrow != 1 || st.FlexShrink != core.Shrink(1) || st.FlexBasis != core.Pt(0) {
			t.Errorf("%s 卡 flex = %v/%v/%v（应 1/1/0）", name, st.FlexGrow, st.FlexShrink, st.FlexBasis)
		}
	}
}

func TestV048TradeDockOffers(t *testing.T) {
	offers := []world.TechOfferView{
		{ID: "land1", Cost: []sim.ResourceCost{{Kind: "coin", Amount: 400}}},
		{ID: "machinery", Cost: []sim.ResourceCost{{Kind: "coin", Amount: 600}}},
		{ID: "corn", Cost: []sim.ResourceCost{{Kind: "food", Amount: 100}, {Kind: "coin", Amount: 30}}},
	}
	state := &TradeDockState{
		Stock: sim.ResourceStock{Food: 1000, Coin: 1000},
		Tech:  world.TechView{Offers: offers},
	}
	if got := tradeShownTechs(state); len(got) != 3 || got[0].ID != "land1" || got[2].ID != "corn" {
		t.Fatalf("本期科技卡 = %v", got)
	}
	// 已买下的卡不再列，空位不补
	state.Tech.Owned = []string{"machinery"}
	if got := tradeShownTechs(state); len(got) != 2 || got[0].ID != "land1" || got[1].ID != "corn" {
		t.Fatalf("买走后的科技卡 = %v", got)
	}
	state.Tech.Offers = []world.TechOfferView{}
	if got := tradeShownTechs(state); len(got) != 0 {
		t.Fatalf("无 offer 应空，得到 %v", got)
	}
	// 新科技图标必须能取到；数字说明按倍率算
	tr := i18n.T()
	if got := tradeTechBlurb(tr, "machinery"); !strings.Contains(got, "10%") {
		t.Errorf("机械卡说明缺 10%%：%q", got)
	}
	if got := tradeTechBlurb(tr, "stone-roads"); !strings.Contains(got, "20%") {
		t.Errorf("石板路卡说明缺 20%%：%q", got)
	}
	for _, id := range []string{"cabbage-head", "wheat-ear", "stone-residence", "bricks", "dig-stone", "tool-forge", "machinery", "stone-roads", "land1"} {
		if icons.SVG(techIconOf(id)) == nil {
			t.Errorf("科技 %s 图标 %s 缺失", id, techIconOf(id))
		}
	}

	// 面板只画 offer 卡：不出现未在 offer 里的 tree-planting；先放回两项 offer 并保留 owned=machinery
	state.Tech.Offers = []world.TechOfferView{
		{ID: "land1", Cost: []sim.ResourceCost{{Kind: "coin", Amount: 400}}},
		{ID: "machinery", Cost: []sim.ResourceCost{{Kind: "coin", Amount: 600}}},
		{ID: "corn", Cost: []sim.ResourceCost{{Kind: "food", Amount: 100}, {Kind: "coin", Amount: 30}}},
	}
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		tab := core.NewSignal[string](cx, "sell")
		lots := core.NewSignal[*tradeLotsSet](cx, tradeEmpty())
		buy := core.NewSignal[*tradeLotsSet](cx, tradeEmpty())
		hint := core.NewSignal[string](cx, "")
		return tradeMenu(i18n.T(), state, true, "sell", tab, tradeEmpty(), tradeEmpty(), lots, buy, hint, TradeDockActions{}, false, 0)
	}, nsgotest.Size(800, 700))
	app.Settle()
	if !app.Exists("id:hud-trade-tech-land1") || !app.Exists("id:hud-trade-tech-corn") {
		t.Error("面板没画出本期 offer 科技卡")
	}
	if app.Exists("id:hud-trade-tech-machinery") || app.Exists("id:hud-trade-tech-tree-planting") {
		t.Error("面板画出了已买或不在 offer 里的科技卡")
	}
}

func TestV048TileCardNewFields(t *testing.T) {
	perHour := 0.17
	supply := sim.SupplySummary{Plank: 1, Brick: 2, Tools: 1, Bonus: 1.15}
	sel := game.TileSelection{
		Coord:    sim.TileCoord{Col: 3, Row: 5},
		Parcel:   2,
		Terrain:  sim.TerrainMeadow,
		Building: "quarry",
		Inventory: &game.InventoryView{
			Resource: "stone", Stored: 10, Capacity: 100, PerHour: &perHour,
		},
		Resources: sim.TileResources{Clay: 120, Iron: 340, Fish: struct{ Current, Cap int }{Current: 3, Cap: 9}},
		Supply:    &supply,
		Upgrade:   &game.UpgradeView{Block: ""},
	}
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		sig := core.NewSignal[*TileCardData](cx, &TileCardData{Sel: sel})
		cropOpen := core.NewSignal[bool](cx, false)
		storageOpen := core.NewSignal[bool](cx, false)
		return TileCard(cx, sig, cropOpen, storageOpen, TileCardActions{})
	}, nsgotest.Size(1280, 900))
	app.Settle()
	all := strings.Join(app.Texts(), "|")
	tr := i18n.T()
	for _, need := range []string{
		"2", sim.FormatResource(120), sim.FormatResource(340),
		tr.Tile.Supplies, "+15%", "1", "2",
		tr.Tile.Rate, i18n.RateValue(tr.Resources.Name["stone"], perHour),
		tr.Build.UpgradeQuarry,
	} {
		if !strings.Contains(all, need) {
			t.Errorf("地块卡缺 %q：%s", need, all)
		}
	}
	// 黏土 / 铁矿石两个资源项的读屏名（可见面只有图标 + 数值）
	if tr.Tile.ElementName["clay"] != "Clay" || tr.Tile.ElementName["iron-ore"] != "Iron ore" {
		t.Errorf("矿点地表名 = %q / %q", tr.Tile.ElementName["clay"], tr.Tile.ElementName["iron-ore"])
	}
	// 五套升级标签/缺项文案
	if upgradeKind("quarry") != "quarry" || upgradeKind("residence") != "residence" ||
		upgradeKind("lumber-camp") != "lumber" || upgradeKind("grand-camp") != "great" {
		t.Error("升级分类不对")
	}
	if got := upgradeNeedText(tr, "no-annex", "quarry"); got != tr.Build.UpgradeNeed.QuarryNoAnnex {
		t.Errorf("采石场附属缺项 = %q", got)
	}
	if got := upgradeNeedText(tr, "not-finished", "residence"); got != tr.Build.UpgradeNeed.ResidenceNotFinished {
		t.Errorf("住宅未完成缺项 = %q", got)
	}
	if got := upgradeNeedText(tr, "no-annex", "residence"); got != tr.Build.UpgradeNeed.ResidenceNoAnnex {
		t.Errorf("住宅附属缺项 = %q", got)
	}
	if !strings.Contains(tr.Build.UpgradeGreatHintFmt, "%v") {
		t.Error("建镇提示模板缺失")
	}

	// 人物卡工具加成来源行（头像依赖渲染村民套件，这里直接验文案助手）
	v := world.SelectedVillagerView{
		ID: 1, Name: "Cora", Seed: 7, Mood: 80,
		Home:   world.BuildingRef{Coord: sim.TileCoord{Col: 1, Row: 1}, Building: "stone-residence"},
		Supply: &supply,
	}
	if got := villagerSupplyText(tr, v); got != "+15%" || tr.Villager.Supply == "" {
		t.Errorf("人物卡工具加成 = %q / label %q", got, tr.Villager.Supply)
	}
	if got := villagerSupplyText(tr, world.SelectedVillagerView{}); got != "" {
		t.Errorf("无工具架不该有加成行：%q", got)
	}
}

func TestV048TimeBarCollapseAndToggles(t *testing.T) {
	var toggled []string
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		langOpen := core.NewSignal[bool](cx, false)
		v := Volatiles{Clock: func() sim.GameClock { return sim.GameClock{Hours: 8, Minutes: 20} }}
		return TimeBar(TimeBarData{
			Name: "Test Town", Calendar: sim.GameCalendar{Season: "spring", Day: 2, Year: 1},
			Weather: "sunny", DayNightOn: false, WeatherFlowOn: false, Collapsed: true,
		}, v, TimeBarActions{
			Save: func() {}, Load: func() {}, Restart: func() {}, ToggleMusic: func() {}, ToggleSfx: func() {},
			ToggleDayNight:    func() { toggled = append(toggled, "day") },
			ToggleWeatherFlow: func() { toggled = append(toggled, "weather") },
			ToggleCollapsed:   func() { toggled = append(toggled, "collapse") },
		}, langOpen, func() { langOpen.Set(false) })
	}, nsgotest.Size(900, 300))
	app.Settle()
	for _, id := range []string{"hud-save", "hud-time-collapse", "hud-clock", "hud-date"} {
		if !app.Exists("id:" + id) {
			t.Errorf("折叠态缺 %s", id)
		}
	}
	for _, id := range []string{"hud-load", "hud-music", "hud-sfx", "hud-lang", "hud-daynight", "hud-weatherflow", "hud-menu"} {
		if app.Exists("id:" + id) {
			t.Errorf("折叠态不该有 %s", id)
		}
	}
	all := strings.Join(app.Texts(), "|")
	tr := i18n.T()
	if !strings.Contains(all, "Spring · Y1") {
		t.Errorf("折叠态日历缺短格式：%s", all)
	}
	app.Press("id:hud-time-collapse")
	if len(toggled) == 0 || toggled[0] != "collapse" {
		t.Fatalf("折叠按钮回调没响：%v", toggled)
	}

	// 展开态：日夜 / 天气 / 载入 / 菜单都在
	app2 := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		langOpen := core.NewSignal[bool](cx, false)
		v := Volatiles{Clock: func() sim.GameClock { return sim.GameClock{Hours: 8, Minutes: 20} }}
		return TimeBar(TimeBarData{
			Name: "Test Town", Calendar: sim.GameCalendar{Season: "spring", Day: 2, Year: 1},
			Weather: "sunny", DayNightOn: true, WeatherFlowOn: true,
		}, v, TimeBarActions{
			Save: func() {}, Load: func() {}, Restart: func() {}, ToggleMusic: func() {}, ToggleSfx: func() {},
			ToggleDayNight:    func() { toggled = append(toggled, "day") },
			ToggleWeatherFlow: func() { toggled = append(toggled, "weather") },
			ToggleCollapsed:   func() { toggled = append(toggled, "collapse") },
		}, langOpen, func() { langOpen.Set(false) })
	}, nsgotest.Size(900, 300))
	app2.Settle()
	for _, id := range []string{"hud-load", "hud-music", "hud-sfx", "hud-lang", "hud-daynight", "hud-weatherflow", "hud-menu"} {
		if !app2.Exists("id:" + id) {
			t.Errorf("展开态缺 %s", id)
		}
	}
	app2.Press("id:hud-daynight")
	app2.Press("id:hud-weatherflow")
	if strings.Join(toggled, ",") != "collapse,day,weather" {
		t.Errorf("开关回调 = %v", toggled)
	}
	_ = tr
}

func TestV048ResourceBarAge3AndWeatherPaused(t *testing.T) {
	stock := sim.ResourceStock{Wood: 10, Stone: 20, Food: 30, Fish: 40, Plank: 50, SmokedFish: 60, Coin: 70, Clay: 80, Brick: 90, Metal: 100, Tools: 110}
	trends := sim.FlatTrends
	trends.Clay = "up"
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return ResourceBar(ResBarData{Stock: stock, Trends: trends, Age: 3})
	}, nsgotest.Size(800, 300))
	app.Settle()
	tr := i18n.T()
	all := strings.Join(app.Texts(), "|")
	want := "10|20|30|40|50|60|80|90|100|110|70"
	if all != want {
		t.Errorf("AGE III 资源栏顺序/值 = %s，期望 %s", all, want)
	}
	// 三行
	if got := sim.ResourceRowsOf(3); len(got) != 3 || len(got[0]) != 4 || len(got[1]) != 4 || len(got[2]) != 3 {
		t.Errorf("AGE III 资源行形状 = %v", got)
	}
	// 调试栏天气选项包含暂停档
	app2 := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		seasonOpen := core.NewSignal[bool](cx, false)
		weatherOpen := core.NewSignal[bool](cx, false)
		v := Volatiles{Stats: func() *game.SceneStats { return nil }}
		return DebugBar(DebugBarData{Season: "spring", Weather: WeatherAuto}, v, DebugBarActions{
			PickSeason: func(sim.SeasonKind) {}, PickWeather: func(string) {},
		}, seasonOpen, weatherOpen, func() {})
	}, nsgotest.Size(1000, 300))
	app2.Settle()
	app2.Press("id:hud-weather >> role:button")
	app2.Settle()
	if !strings.Contains(strings.Join(app2.Texts(), "|"), tr.Weather.Paused) {
		t.Errorf("调试栏天气下拉缺暂停档：%v", app2.Texts())
	}
}
