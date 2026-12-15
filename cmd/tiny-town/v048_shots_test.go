package main

// v048_shots_test.go：P7B.7/P7B.9 新面板真窗口中文截图验收（CJK 削顶目检）。
// 跑法：TINY_TOWN_SHOTS=1 go tool nsgo test -target macos -run TestV048Shots ./cmd/tiny-town

import (
	"os"
	"sync/atomic"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"

	"tiny-town-go/assets/fonts"
	"tiny-town-go/internal/game"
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
		return page(home.ChroniclePanel(3, chronicle))
	}, nsgotest.Size(1280, 900))
	app2.Settle()
	shotPage(t, app2, "v048-chronicle-age3-zh.png")

	// 资源栏 AGE III 三行
	app3 := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return page(home.ResourceBar(home.ResBarData{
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
