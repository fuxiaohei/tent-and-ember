// Package audio 是音频层（TS src/game/audio 对应）。
//
// 6.1-1 最小闭环：Mixer 一条音乐总线（季节配乐流式循环）+ 一条音效总线；
// 开关两条独立（TS engine.ts 同款：音乐开关只停配乐，音效开关管界面音效与环境音）。
// 资产是 P6.1-0 烘的 34 条 WAV（resources/audio/，manifest.json 记元数据）——
// 总线增益已烘进 WAV（TS MUSIC_GAIN/SFX_GAIN 复刻），播放 Volume 1.0 即 TS 同混音。
//
// 待补（6.1 全量）：切季 crossfade 2.5s、节庆版配乐、SFX cue 表+冷却、
// 环境音四层排期（ambienceLevels 纯表）、页面隐藏暂停、混响（烘时已含）。
package audio

import (
	"fmt"
	"log"

	"github.com/nsgo-dev/nsgo/audio"
	"github.com/nsgo-dev/nsgo/core"
)

// Mixer 是音频总控：音乐（季节配乐流式循环）+ 音效开关两条线。
type Mixer struct {
	cx       *core.Scope
	music    *audio.Player
	season   string
	festival bool
	musicOn  bool
	sfxOn    bool
}

// NewMixer 建总控；音乐默认开（TS audioStore 缺省都开）。
func NewMixer(cx *core.Scope) *Mixer {
	return &Mixer{cx: cx, musicOn: true, sfxOn: true}
}

// musicURI 是季节配乐的资源名（festival 是节庆版）。
func musicURI(season string, festival bool) string {
	if festival {
		return fmt.Sprintf("asset:audio/music.festival.%s.wav", season)
	}
	return fmt.Sprintf("asset:audio/music.%s.wav", season)
}

// SetSeason 换季配乐（TS engine setSeason 的硬切版；crossfade 归全量）。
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

// restartMusic 换源重建播放器（换季 / 节庆版切换）。
func (m *Mixer) restartMusic() {
	if m.season == "" {
		return
	}
	if m.music != nil {
		m.music.Pause()
		m.music.Close()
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
	m.music.Play(func(err error) {
		if err != nil {
			log.Printf("tiny-town/audio: 音乐播放失败 %s：%v", uri, err)
		}
	})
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

// SetSfxEnabled 音效开关（接界面音效 / 环境音；6.1-2/3 生效）。
func (m *Mixer) SetSfxEnabled(on bool) { m.sfxOn = on }

// SfxOn 是音效开关状态（SFX 播放前查）。
func (m *Mixer) SfxOn() bool { return m.sfxOn }
