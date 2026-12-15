// mixer.go 是音频总控（TS src/game/audio/engine.ts 两总线的最小对应）：
// 音乐（季节配乐流式循环）+ 音效（短音池）+ 环境音（四层）；开关两条独立
// （TS engine 同款：音乐开关只停配乐，音效开关管界面音效与环境音）。
//
// 资产是 v0.4.8 烘的 42 条 WAV（resources/audio/，manifest.json 记元数据）——
// 总线增益已烘进 WAV（TS MUSIC_GAIN/SFX_GAIN 复刻），播放 Volume 1.0 即 TS 同混音。
//
// 待补：切季 crossfade 2.5s（现硬切）、页面隐藏暂停（TS visibilitychange）。
package audio

import (
	"fmt"
	"log"
	"time"

	"github.com/nsgo-dev/nsgo/audio"
	"github.com/nsgo-dev/nsgo/core"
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
	return m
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

// SetSeason 换季配乐（TS engine setSeason 的硬切版；crossfade 归后续）。
// 同季不重建（幂等）。
func (m *Mixer) SetSeason(season string) {
	if m.season == season {
		return
	}
	m.season = season
	m.restartMusic()
}

// SetFestival 切节庆版配乐（TS setFestival：更快、打击更密）。
func (m *Mixer) SetFestival(on bool) {
	if m.festival == on {
		return
	}
	m.festival = on
	m.restartMusic()
}

// restartMusic 换源重建播放器（换季 / 节庆版切换）：旧的 0.4s 渐弱关、
// 新的 0.8s 渐入（TS MUSIC_OFF_FADE/MUSIC_ON_FADE；crossfade 拆两条线）。
func (m *Mixer) restartMusic() {
	if m.season == "" {
		return
	}
	if m.music != nil {
		old := m.music
		go func() {
			for i := 1; i <= 8; i++ {
				v := float32(1 - float64(i)/8)
				m.cx.Post(func() { old.SetVolume(v) })
				time.Sleep(50 * time.Millisecond) // 8×50ms ≈ 0.4s 渐弱
			}
			m.cx.Post(func() { old.Pause(); old.Close() })
		}()
		m.music = nil
	}
	uri := musicURI(m.season, m.festival)
	log.Printf("tiny-town/audio: 音乐 %s（on=%v）", uri, m.musicOn)
	if !m.musicOn {
		return
	}
	m.music = audio.NewPlayer(m.cx, core.AudioSource{URI: uri}, core.AudioPlayerOptions{
		OnError: func(err error) {
			log.Printf("tiny-town/audio: 音乐失败 %s：%v", uri, err)
		},
	})
	m.music.SetLoop(true)
	m.music.SetVolume(0)
	m.music.Play(func(err error) {
		if err != nil {
			log.Printf("tiny-town/audio: 音乐播放失败 %s：%v", uri, err)
		}
	})
	go func() { // 0.8s 渐入
		for i := 1; i <= 8; i++ {
			v := float32(float64(i) / 8)
			m.cx.Post(func() { m.music.SetVolume(v) })
			time.Sleep(100 * time.Millisecond)
		}
	}()
}

// SetMusicEnabled 音乐开关（TS audioStore：偏好落盘在 UI 层，这里只管响不响）。
func (m *Mixer) SetMusicEnabled(on bool) {
	m.musicOn = on
	if !on && m.music != nil {
		m.music.Pause()
		return
	}
	if on {
		m.restartMusic()
	}
}

// SetSfxEnabled 音效开关（界面音效 + 环境音；环境音层一起静）。
func (m *Mixer) SetSfxEnabled(on bool) {
	m.sfxOn = on
	if !on && m.amb != nil {
		m.amb.silence() // 关音效=环境音四层一起静（TS 同 sfxBus）
	}
}

// SfxOn 是音效开关状态（SFX 播放前查）。
func (m *Mixer) SfxOn() bool { return m.sfxOn }

// —— SFX（6.1-2，TS sfx.ts）——
//
// cue 表：notice-warn/notice-bad/toast 三条 UI cue + sfx.select.{building} 建筑音。
// 冷却按 key 分开（TS SELECT_COOLDOWN_MS=120 按建筑、UI_COOLDOWN_MS=150 按 cue）。

// playShort 是短音播放（带冷却，TS shouldPlayCue 同款；sfx 关时不响）。
func (m *Mixer) playShort(key string, cooldownMs int) {
	if !m.sfxOn {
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
	if !m.sfxOn {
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
