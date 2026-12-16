// mixer.go 是音频总控（TS src/game/audio/engine.ts 两总线的最小对应）：
// 音乐（季节配乐流式循环）+ 音效（短音池）+ 环境音（四层）；开关两条独立
// （TS engine 同款：音乐开关只停配乐，音效开关管界面音效与环境音）。
//
// 资产是 v0.4.8 烘的 42 条 WAV（resources/audio/，manifest.json 记元数据）——
// 总线增益已烘进 WAV（TS MUSIC_GAIN/SFX_GAIN 复刻），播放 Volume 1.0 即 TS 同混音。
//
// 换季 / 节庆配乐切换按 TS SEASON_CROSSFADE 2.5s 双线淡入淡出；应用进入
// LifecycleBackground（页面隐藏 / 退后台）时暂停音乐与环境音，回前台恢复。
package audio

import (
	"fmt"
	"log"
	"time"

	"github.com/nsgo-dev/nsgo/audio"
	"github.com/nsgo-dev/nsgo/core"
)

// TS engine.ts 的淡入淡出常量（秒）。
const (
	musicCrossfadeSeconds = 2.5 // SEASON_CROSSFADE：换季 / 节庆版切换双线交叉淡化
	musicOnFadeSeconds    = 0.8 // MUSIC_ON_FADE
	musicOffFadeSeconds   = 0.4 // MUSIC_OFF_FADE
)

// Mixer 是音频总控：音乐 + 音效 + 环境音三条线。
type Mixer struct {
	cx       *core.Scope
	music    *audio.Player
	season   string
	festival bool
	musicOn  bool
	sfxOn    bool
	sounds   map[string]*audio.Sound // 短音池（预载）
	lastAt   map[string]time.Time    // 冷却表（key 分开：cue 名 / select:建筑）
	amb      *ambience               // 环境音四层（6.1-3）
	// background 是应用是否在后台（LifecycleBackground）：后台暂停音乐 / 环境音 / 短音。
	background bool
}

// NewMixer 建总控；音乐默认开（TS audioStore 缺省都开）。
// SFX 短音预载（LoadSound 异步，预载后首次点击才有声）。
func NewMixer(cx *core.Scope) *Mixer {
	m := &Mixer{cx: cx, musicOn: true, sfxOn: true,
		sounds: map[string]*audio.Sound{}, lastAt: map[string]time.Time{}}
	for _, cue := range []string{"notice-warn", "notice-bad", "toast"} {
		m.preload(cue, fmt.Sprintf("asset:audio/sfx.%s.wav", cue))
	}
	for _, b := range []string{"base-camp", "grand-camp", "great-camp", "festival-center",
		"lumber-camp", "timber-camp", "sawmill", "warehouse", "market", "caravan-post",
		"quarry", "fishery", "smokehouse", "plantation", "residence",
		"migrant-camp", "stone-yard", "clay-pit", "iron-mine", "brick-kiln", "workshop",
		"stone-residence", "tavern"} {
		m.preload("select:"+b, fmt.Sprintf("asset:audio/sfx.select.%s.wav", b))
	}
	for _, v := range []string{"1", "2", "3"} {
		m.preload("ambience:bird"+v, fmt.Sprintf("asset:audio/ambience.bird.%s.wav", v))
		m.preload("ambience:insect"+v, fmt.Sprintf("asset:audio/ambience.insect.%s.wav", v))
	}
	// 页面隐藏 / 退后台暂停，回前台恢复（TS visibilitychange → ctx.suspend/resume）。
	cx.Effect(func() {
		m.setBackground(cx.Env().Lifecycle() == core.LifecycleBackground)
	})
	return m
}

// setBackground 跟随应用生命周期：后台暂停输出，回前台恢复。
func (m *Mixer) setBackground(background bool) {
	if m.background == background {
		return
	}
	m.background = background
	if background {
		if m.music != nil {
			m.music.Pause()
		}
		if m.amb != nil {
			m.amb.pause()
		}
		return
	}
	if m.musicOn && m.season != "" {
		if m.music == nil {
			m.startMusic(musicOnFadeSeconds)
		} else {
			m.music.Play(nil)
		}
	}
	if m.amb != nil {
		m.amb.resume()
	}
}

func (m *Mixer) preload(key, uri string) {
	audio.LoadSound(m.cx, core.AudioSource{URI: uri}, func(s *audio.Sound, err error) {
		if err != nil {
			log.Printf("tiny-town/audio: 短音加载失败 %s：%v", uri, err)
			return
		}
		m.sounds[key] = s
	})
}

// —— 音乐（季节配乐 + 节庆版）——

// musicURI 是季节配乐的资源名（festival 是节庆版）。
func musicURI(season string, festival bool) string {
	if festival {
		return fmt.Sprintf("asset:audio/music.festival.%s.wav", season)
	}
	return fmt.Sprintf("asset:audio/music.%s.wav", season)
}

// SetSeason 换季配乐（TS engine setSeason）：首次起播 0.8s 渐入，已有配乐时
// 按 SEASON_CROSSFADE 2.5s 新旧双线交叉淡化。同季不重建（幂等）。
func (m *Mixer) SetSeason(season string) {
	if m.season == season {
		return
	}
	hadMusic := m.music != nil
	m.season = season
	if m.background {
		// 后台不留旧曲：回前台直接按新季起播。
		m.closeMusicNow()
		return
	}
	if !m.musicOn {
		return
	}
	if hadMusic {
		m.crossfadeMusic(musicCrossfadeSeconds)
	} else {
		m.startMusic(musicOnFadeSeconds)
	}
}

// SetFestival 切节庆版配乐（TS setFestival：更快、打击更密）。
func (m *Mixer) SetFestival(on bool) {
	if m.festival == on {
		return
	}
	hadMusic := m.music != nil
	m.festival = on
	if m.season == "" {
		return
	}
	if m.background {
		m.closeMusicNow()
		return
	}
	if !m.musicOn {
		return
	}
	if hadMusic {
		m.crossfadeMusic(musicCrossfadeSeconds)
	} else {
		m.startMusic(musicOnFadeSeconds)
	}
}

// SetMusicEnabled 音乐开关（TS audioStore：偏好落盘在 UI 层，这里只管响不响）。
func (m *Mixer) SetMusicEnabled(on bool) {
	if m.musicOn == on {
		return
	}
	m.musicOn = on
	if !on {
		m.stopMusic(musicOffFadeSeconds)
		return
	}
	if m.background || m.season == "" {
		return
	}
	if m.music == nil {
		m.startMusic(musicOnFadeSeconds)
	} else {
		m.music.Play(nil)
	}
}

// newMusicPlayer 建当前季 / 节庆版的循环播放器（静音起播，调用方负责淡入）。
func (m *Mixer) newMusicPlayer() *audio.Player {
	uri := musicURI(m.season, m.festival)
	log.Printf("tiny-town/audio: 音乐 %s（on=%v）", uri, m.musicOn)
	p := audio.NewPlayer(m.cx, core.AudioSource{URI: uri}, core.AudioPlayerOptions{
		OnError: func(err error) {
			log.Printf("tiny-town/audio: 音乐失败 %s：%v", uri, err)
		},
	})
	p.SetLoop(true)
	p.SetVolume(0)
	p.Play(func(err error) {
		if err != nil {
			log.Printf("tiny-town/audio: 音乐播放失败 %s：%v", uri, err)
		}
	})
	return p
}

// startMusic 起一轨新配乐并淡入（首次 / 音乐开关打开）。
func (m *Mixer) startMusic(fade float64) {
	if !m.musicOn || m.background || m.season == "" {
		return
	}
	if m.music != nil {
		m.closeMusicNow()
	}
	m.music = m.newMusicPlayer()
	m.fadeMusic(m.music, 0, 1, fade, nil)
}

// crossfadeMusic 新旧两轨同时淡入 / 淡出（TS startTrack(SEASON_CROSSFADE)）：
// 先建新轨，旧轨在 fade 秒内衰减到 0 后关闭；旧轨保持播放完成交叉淡化。
func (m *Mixer) crossfadeMusic(fade float64) {
	if !m.musicOn || m.background || m.season == "" {
		return
	}
	old := m.music
	m.music = m.newMusicPlayer()
	m.fadeMusic(m.music, 0, 1, fade, nil)
	if old != nil {
		m.fadeMusic(old, 1, 0, fade, func() {
			old.Pause()
			old.Close()
		})
	}
}

// stopMusic 淡出并关闭当前配乐（音乐开关关闭）。
func (m *Mixer) stopMusic(fade float64) {
	old := m.music
	m.music = nil
	if old == nil {
		return
	}
	if fade <= 0 {
		m.cx.Post(func() { old.Pause(); old.Close() })
		return
	}
	m.fadeMusic(old, 1, 0, fade, func() {
		old.Pause()
		old.Close()
	})
}

// closeMusicNow 立即关闭当前配乐（后台切季 / 切节庆时才用）。
func (m *Mixer) closeMusicNow() {
	old := m.music
	m.music = nil
	if old != nil {
		m.cx.Post(func() { old.Pause(); old.Close() })
	}
}

// fadeMusic 线性音量渐变（小步 SetVolume，20 步/秒），结束回调也在引擎线程。
func (m *Mixer) fadeMusic(p *audio.Player, from, to float32, seconds float64, done func()) {
	if p == nil {
		return
	}
	if seconds <= 0 {
		m.cx.Post(func() {
			p.SetVolume(to)
			if done != nil {
				done()
			}
		})
		return
	}
	steps := int(seconds*20 + 0.5)
	if steps < 1 {
		steps = 1
	}
	stepDelay := time.Duration(seconds * float64(time.Second) / float64(steps))
	go func() {
		for i := 1; i <= steps; i++ {
			t := float32(i) / float32(steps)
			v := from + (to-from)*t
			m.cx.Post(func() { p.SetVolume(v) })
			if i < steps {
				time.Sleep(stepDelay)
			}
		}
		if done != nil {
			m.cx.Post(done)
		}
	}()
}

// SetSfxEnabled 音效开关（界面音效 + 环境音；环境音层一起静，重开恢复当前层目标）。
func (m *Mixer) SetSfxEnabled(on bool) {
	if m.sfxOn == on {
		return
	}
	m.sfxOn = on
	if m.amb == nil {
		return
	}
	if !on {
		m.amb.silence() // 关音效=环境音四层一起静（TS 同 sfxBus）
		return
	}
	m.amb.restore()
}

// SfxOn 是音效开关状态（SFX 播放前查）。
func (m *Mixer) SfxOn() bool { return m.sfxOn }

// —— SFX（6.1-2，TS sfx.ts）——
//
// cue 表：notice-warn/notice-bad/toast 三条 UI cue + sfx.select.{building} 建筑音。
// 冷却按 key 分开（TS SELECT_COOLDOWN_MS=120 按建筑、UI_COOLDOWN_MS=150 按 cue）。

// playShort 是短音播放（带冷却，TS shouldPlayCue 同款；sfx 关时不响）。
func (m *Mixer) playShort(key string, cooldownMs int) {
	if !m.sfxOn || m.background {
		return
	}
	sound, ok := m.sounds[key]
	if !ok || sound == nil {
		return // 还没加载完（预载早期），静默跳过
	}
	now := time.Now()
	if last, ok := m.lastAt[key]; ok && now.Sub(last) < time.Duration(cooldownMs)*time.Millisecond {
		return
	}
	m.lastAt[key] = now
	sound.Play(audio.Voice{})
}

// playShortNoCooldown 是无冷却短音（环境音排期用；sfx 关时不响）。
func (m *Mixer) playShortNoCooldown(key string, gain float64) {
	if !m.sfxOn || m.background {
		return
	}
	sound, ok := m.sounds[key]
	if !ok || sound == nil {
		return
	}
	sound.Play(audio.Voice{Volume: float32(gain)})
}

// PlayCue 是界面提示音（TS engine.play）：notice-warn/notice-bad/toast 三条，
// 默认冷却 UI_COOLDOWN_MS=150。
func (m *Mixer) PlayCue(cue string, cooldownMs int) {
	log.Printf("tiny-town/audio: cue %s（冷却不走日志）", cue)
	m.playShort(cue, cooldownMs)
}

// PlayBuilding 是选中建筑音（TS engine.playBuilding）：每种建筑一条，
// 冷却按建筑分开 SELECT_COOLDOWN_MS=120。
func (m *Mixer) PlayBuilding(building string) {
	log.Printf("tiny-town/audio: 选中建筑音 %s", building)
	m.playShort("select:"+building, 120)
}

// CueForNotice 是气泡提示音映射（TS sfx.cueForNotice）：正常 + 气泡
// （人口 / 采集）静音，异常气泡才给 cue。空串=不响。
func CueForNotice(kind string) (cue string, cooldownMs int) {
	switch kind {
	case "blocked", "stalled":
		return "notice-warn", 150
	case "shortage":
		return "notice-bad", 150
	default:
		return "", 0
	}
}

// —— 环境音（6.1-3）——

// SetAmbience 喂环境音（TS engine.setAmbience）：时段 × 季节 × 天气 → 四层。
func (m *Mixer) SetAmbience(phase, season, weather string) {
	if m.amb == nil {
		m.amb = newAmbience(m)
	}
	m.amb.setLevels(AmbienceLevelsOf(phase, season, weather))
}
