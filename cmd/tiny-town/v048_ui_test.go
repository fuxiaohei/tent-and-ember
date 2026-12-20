package main

import (
	"strings"
	"testing"
	"time"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
)

type v048SceneSpy struct {
	game.NullScene
	dayNight []bool
	weather  []sim.Weather
}

func (s *v048SceneSpy) SetDayNight(on bool)      { s.dayNight = append(s.dayNight, on) }
func (s *v048SceneSpy) SetWeather(w sim.Weather) { s.weather = append(s.weather, w) }

func TestV048HudTimeBarControls(t *testing.T) {
	spy := &v048SceneSpy{}
	app := startGameApp(t, func(game.SceneOptions) (game.Scene, error) { return spy, nil })
	tr := i18n.T()

	// 折叠：收起载入/声音/语种/日夜/天气/菜单，保留保存与展开
	app.Press("id:hud-timecard-collapse")
	app.WaitForGone("id:hud-load", 3*time.Second)
	if !app.Exists("id:hud-save") || !app.Exists("id:hud-timecard-collapse") {
		t.Fatal("折叠态丢了保存/展开钮")
	}
	for _, id := range []string{"hud-music", "hud-sfx", "hud-lang", "hud-daynight", "hud-weatherflow", "hud-menu"} {
		if app.Exists("id:" + id) {
			t.Errorf("折叠态仍有 %s", id)
		}
	}
	app.Press("id:hud-timecard-collapse")
	app.WaitFor("id:hud-load", 3*time.Second)
	for _, id := range []string{"hud-daynight", "hud-weatherflow", "hud-menu"} {
		if !app.Exists("id:" + id) {
			t.Errorf("展开态缺 %s", id)
		}
	}

	// 日夜交替：关 → 场景收到 false；再开 → true
	app.Press("id:hud-daynight")
	app.Settle()
	if len(spy.dayNight) == 0 || spy.dayNight[len(spy.dayNight)-1] {
		t.Fatalf("日夜交替关没传给场景：%v", spy.dayNight)
	}
	app.Press("id:hud-daynight")
	app.Settle()
	if spy.dayNight[len(spy.dayNight)-1] != true {
		t.Fatalf("日夜交替开没传给场景：%v", spy.dayNight)
	}

	// 天气变化开关：关 = 暂停档（定格晴天），调试栏显示暂停；再开回自动
	app.Press("id:hud-weatherflow")
	advanceReal(app, 500*time.Millisecond)
	weatherText := strings.Join(app.Texts(), "|")
	if !strings.Contains(weatherText, tr.Weather.Paused) {
		t.Fatalf("天气变化关闭后调试栏天气 = %q，期望含 %q", weatherText, tr.Weather.Paused)
	}
	sawSunny := false
	for _, w := range spy.weather {
		if w == "sunny" {
			sawSunny = true
		}
	}
	if !sawSunny {
		t.Fatalf("暂停档没把场景定在晴天：%v", spy.weather)
	}
	app.Press("id:hud-weatherflow")
	advanceReal(app, 500*time.Millisecond)
	if got := strings.Join(app.Texts(), "|"); strings.Contains(got, tr.Weather.Paused) {
		t.Fatalf("天气变化恢复后仍显示暂停：%q", got)
	}
}
