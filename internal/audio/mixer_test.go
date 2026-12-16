package audio

import (
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func audioEnv(lifecycle core.Lifecycle) nsgotest.Option {
	return nsgotest.Environment(core.Environment{Audio: true, Lifecycle: lifecycle})
}

func audioDurations() map[string]time.Duration {
	m := map[string]time.Duration{
		"asset:audio/music.spring.wav":          30 * time.Second,
		"asset:audio/music.summer.wav":          30 * time.Second,
		"asset:audio/music.festival.spring.wav": 30 * time.Second,
		"asset:audio/ambience.rain.wav":         10 * time.Second,
		"asset:audio/ambience.wind.wav":         10 * time.Second,
	}
	for _, v := range []string{"1", "2", "3"} {
		m["asset:audio/ambience.bird."+v+".wav"] = time.Second
		m["asset:audio/ambience.insect."+v+".wav"] = time.Second
	}
	for _, cue := range []string{"notice-warn", "notice-bad", "toast"} {
		m["asset:audio/sfx."+cue+".wav"] = time.Second
	}
	for _, b := range []string{"base-camp", "grand-camp", "great-camp", "festival-center",
		"lumber-camp", "timber-camp", "sawmill", "warehouse", "market", "caravan-post",
		"quarry", "fishery", "smokehouse", "plantation", "residence",
		"migrant-camp", "stone-yard", "clay-pit", "iron-mine", "brick-kiln", "workshop",
		"stone-residence", "tavern"} {
		m["asset:audio/sfx.select."+b+".wav"] = time.Second
	}
	return m
}

func hasCommand(commands []string, want string) bool {
	for _, command := range commands {
		if command == want {
			return true
		}
	}
	return false
}

// TestMixerBackgroundPausesAndResumes：应用进后台（页面隐藏）暂停配乐/环境音，
// 回前台恢复（TS visibilitychange → AudioContext suspend/resume）。
func TestMixerBackgroundPausesAndResumes(t *testing.T) {
	var m *Mixer
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		m = NewMixer(cx)
		m.SetSeason("spring")
		m.SetAmbience("day", "spring", "rain")
		return core.View{}
	}, audioEnv(core.LifecycleActive), func(a *nsgotest.App) {
		a.AudioDurations = audioDurations()
	})
	app.Settle()
	if len(app.Players) < 2 {
		t.Fatalf("应已开配乐 + 雨床两个播放器，实有 %d: %+v", len(app.Players), app.Players)
	}
	// 找配乐与雨床（源 URI 区分）
	musicIdx, rainIdx := -1, -1
	for i, p := range app.Players {
		switch p.Source.URI {
		case "asset:audio/music.spring.wav":
			musicIdx = i
		case "asset:audio/ambience.rain.wav":
			rainIdx = i
		}
	}
	if musicIdx < 0 || rainIdx < 0 {
		t.Fatalf("缺配乐/雨床播放器：%+v", app.Players)
	}

	app.SetEnvironment(core.Environment{Audio: true, Lifecycle: core.LifecycleBackground})
	app.Settle()
	if !hasCommand(app.Players[musicIdx].Commands, "pause") || !hasCommand(app.Players[rainIdx].Commands, "pause") {
		t.Fatalf("后台未暂停：music=%v rain=%v", app.Players[musicIdx].Commands, app.Players[rainIdx].Commands)
	}

	app.SetEnvironment(core.Environment{Audio: true, Lifecycle: core.LifecycleActive})
	app.Settle()
	if !hasCommand(app.Players[musicIdx].Commands, "resume") || !hasCommand(app.Players[rainIdx].Commands, "resume") {
		t.Fatalf("回前台未恢复：music=%v rain=%v", app.Players[musicIdx].Commands, app.Players[rainIdx].Commands)
	}
	_ = m
}

// TestMixerSeasonCrossfade：换季以 2.5s 双线交叉淡化（旧轨不立即关闭，新轨接入）。
func TestMixerSeasonCrossfade(t *testing.T) {
	var m *Mixer
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		m = NewMixer(cx)
		m.SetSeason("spring")
		return core.View{}
	}, audioEnv(core.LifecycleActive), func(a *nsgotest.App) {
		a.AudioDurations = audioDurations()
	})
	app.Settle()
	if len(app.Players) != 1 || app.Players[0].Source.URI != "asset:audio/music.spring.wav" {
		t.Fatalf("初始播放器 = %+v", app.Players)
	}
	oldPlayer := app.Players[0]
	app.Post(func() { m.SetSeason("summer") })
	app.Settle()
	if len(app.Players) != 2 || app.Players[1].Source.URI != "asset:audio/music.summer.wav" {
		t.Fatalf("换季后播放器 = %+v", app.Players)
	}
	if oldPlayer.Closed {
		t.Fatal("换季旧轨不该立刻关闭（应 2.5s 交叉淡化）")
	}
	// 2.5s 交叉淡化常量钉值（与 TS SEASON_CROSSFADE 一致）
	if musicCrossfadeSeconds != 2.5 || musicOnFadeSeconds != 0.8 || musicOffFadeSeconds != 0.4 {
		t.Fatalf("fade constants = %v/%v/%v", musicCrossfadeSeconds, musicOnFadeSeconds, musicOffFadeSeconds)
	}
}

// TestMixerSfxToggleRestoresAmbience：音效关闭静音四层、重开恢复同一目标（不是等下次换景）。
func TestMixerSfxToggleRestoresAmbience(t *testing.T) {
	var m *Mixer
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		m = NewMixer(cx)
		m.SetAmbience("day", "spring", "rain")
		return core.View{}
	}, audioEnv(core.LifecycleActive), func(a *nsgotest.App) {
		a.AudioDurations = audioDurations()
	})
	app.Settle()
	app.Post(func() { m.SetSfxEnabled(false) })
	app.Settle()
	if m.amb == nil || !m.amb.silenced {
		t.Fatal("关闭音效后环境音应静音")
	}
	app.Post(func() { m.SetSfxEnabled(true) })
	app.Settle()
	if m.amb == nil || m.amb.silenced {
		t.Fatal("重开音效后环境音应恢复")
	}
	if m.amb.rain == nil {
		t.Fatal("重开音效未按当前目标保留雨床")
	}
}
