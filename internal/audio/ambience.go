// ambience.go（TS src/game/audio/ambience.ts 1:1）：鸟 / 虫 / 雨 / 风四层环境音。
//
// 目标音量是「时段 × 季节 × 天气」的纯表（AmbienceLevelsOf）；雨 / 风是循环床
// （P6.1-0 烘的 ambience.rain/wind，常开播放、层增益控响度），鸟 / 虫按间隔
// 排期短声（ambience.bird/insect 变体，固定盐 rng 排期、同局可复现），每层只留
// 一个待触发。层增益改目标走 1.6 秒渐变（TS ramp 同款；NSGo 无渐变原语，小步
// 逼近 + 提到引擎 goroutine 执行）。
//
// 总增益 AMBIENCE_GAIN=0.12 明显低于配乐（烘 WAV 时总线增益已含），不跟 bgm 抢。
package audio

import (
	"log"
	"os"
	"time"

	"github.com/nsgo-dev/nsgo/audio"
	"github.com/nsgo-dev/nsgo/core"
)

// AmbienceLevels 是四层目标系数（0~1）。
type AmbienceLevels struct {
	Birds, Insects, Rain, Wind float64
}

// TS ambience.ts 常量逐字复刻。
const (
	AmbienceFadeSeconds = 1.6
	AmbienceGain        = 0.12
	ambienceWindTrim    = 0.2
	ambienceRainTrim    = 0.15
	birdStringMin       = 2.5 // BIRD_STRING_SECONDS[0]
	birdStringMax       = 7   // BIRD_STRING_SECONDS[1]
	insectMin           = 0.35
	insectMax           = 1.1
)

// ambienceBusGain 是 TS 总线链增益（AMB_GAIN×SFX_GAIN×MASTER_GAIN =
// 0.12×0.85×0.9）：sfx/music 的总线增益烘进了 WAV（manifest 口径），但
// ambience 床 / 变体烘的是原始音色（未乘总线链）——Go 侧在这里补乘，
// 否则沙沙声比 TS 响十倍（P6 实机实证）。
const ambienceBusGain = AmbienceGain * 0.85 * 0.9

// ambienceListenTrim 是听感系数（用户实机定的 0.7）：TS 参考混音略响，
// 整体环境音收一档（2026-12-13 实机拍板）。
const ambienceListenTrim = 0.84 // 0.7×1.2（用户 2026-12-13 音量 +20% 拍板）

// windListenTrim 是风床的额外一档（实机再拍板）：风=白噪低通合成（TS 音色），
// 安静环境里低频轰显"沙沙"，单独压到 0.45。
const windListenTrim = 0.45

// AmbienceLevelsOf 是目标音量表（TS ambienceLevels 1:1）：
// 时段 × 季节 × 天气 → 四层系数。
// phase: dawn/day/dusk/night；season: spring/summer/autumn/winter；weather: clear/rain/snow。
func AmbienceLevelsOf(phase, season, weather string) AmbienceLevels {
	rain := 0.0
	if weather == "rain" {
		rain = 0.75
	}
	return AmbienceLevels{
		Birds:   birdsLevel(phase, season, weather),
		Insects: insectsLevel(phase, season, weather),
		Rain:    rain,
		Wind:    windLevel(season, weather),
	}
}

// birdsLevel：清晨 / 白天、非冬、非雪；雨里压小（TS birdsLevel）。
func birdsLevel(phase, season, weather string) float64 {
	if season == "winter" || weather == "snow" {
		return 0
	}
	if phase != "dawn" && phase != "day" {
		return 0
	}
	if weather == "rain" {
		return 0.12
	}
	if phase == "dawn" {
		return 0.9
	}
	return 0.55
}

// insectsLevel：黄昏 / 夜、非冬、非雨雪；黄昏是夜里的一半（TS insectsLevel）。
func insectsLevel(phase, season, weather string) float64 {
	if season == "winter" || weather == "rain" || weather == "snow" {
		return 0
	}
	if phase != "dusk" && phase != "night" {
		return 0
	}
	night := 0.4
	if season == "summer" {
		night = 0.8
	} else if season == "spring" {
		night = 0.55
	}
	if phase == "dusk" {
		return night * 0.5
	}
	return night
}

// windLevel：风按天气排大小：雪 > 冬 > 雨 > 常年（TS ambienceLevels 的 wind）。
func windLevel(season, weather string) float64 {
	if weather == "snow" {
		return 0.7
	}
	if season == "winter" {
		return 0.55
	}
	if weather == "rain" {
		return 0.35
	}
	return 0.25
}

// —— 排期 rng（TS mulberry32(mixSeed(0x9e3779b9, 2)) 1:1，固定盐同局可复现）——

type ambienceRng struct{ state uint32 }

func newAmbienceRng() *ambienceRng {
	return &ambienceRng{state: mixSeed32(0x9e3779b9, 2)}
}

func (r *ambienceRng) next() float64 {
	r.state += 0x6d2b79f5
	t := r.state
	t = (t ^ (t >> 15)) * (t | 1)
	t ^= t + (t^(t>>7))*(t|61)
	return float64((t^(t>>14))>>0) / 4294967296
}

func mixSeed32(a, b uint32) uint32 {
	x := a*0x9e3779b9 + b*0x85ebca6b
	x = (x ^ (x >> 16)) * 0x2545f491
	x = (x ^ (x >> 13)) * 0x27d4eb2f
	return x ^ (x >> 16)
}

// —— 运行态 ——

// ambience 是四层环境音的运行态。
type ambience struct {
	m                *Mixer
	rng              *ambienceRng
	rain             *audio.Player // 雨床（常开循环）
	wind             *audio.Player // 风床（常开循环）
	birdOn, insectOn bool          // 排期在不在（每层只留一个待触发）
	targets          AmbienceLevels
	mutedShorts      bool // 调试开关：排期短声静音
	disposed         bool
	paused           bool // 应用后台（LifecycleBackground）：床暂停、排期停
	silenced         bool // 音效开关关闭（sfxBus=0）：静音但保留目标，重开恢复
	birdStop         func() bool
	insectStop       func() bool
}

func newAmbience(m *Mixer) *ambience {
	a := &ambience{m: m, rng: newAmbienceRng()}
	// TINY_TOWN_AMBIENCE 调试开关（沙沙声二分定位）：off=全静 / rain=只雨床 /
	// wind=只风床 / birds=只排期短声 / 全缺省=正常。
	mode := os.Getenv("TINY_TOWN_AMBIENCE")
	log.Printf("tiny-town/audio: 环境音起（mode=%q，雨风循环床常开）", mode)
	// 床按需建（ensureBed）——这里只管调试开关的短声静音。
	if mode == "off" || mode == "rain" || mode == "wind" {
		a.mutedShorts = true // 排期短声一起关
	}
	return a
}

// setLevels 改目标（TS setLevels）：层增益 1.6s 渐变 + 排期开 / 停。
func (a *ambience) setLevels(next AmbienceLevels) {
	if a.disposed {
		return
	}
	a.targets = next
	a.applyLevels()
}

// applyLevels 把当前 targets 落到床与排期；后台 / 音效关闭时只记目标不启声。
func (a *ambience) applyLevels() {
	if a.disposed || a.paused || a.silenced {
		return
	}
	next := a.targets
	// 按需建 / 拆床（P6 沙沙声根因绕法）：平台 AudioOpen 只存 volume 不设
	// native、AudioSet 又判"值未变"不发命令 → 起播默认音量恒响。不需要的床
	// 干脆不建 / 不播（rain=0 时没有雨床 = 没有沙沙），要响的床起播即正确音量。
	a.ensureBed(&a.rain, "asset:audio/ambience.rain.wav", next.Rain*ambienceListenTrim)
	a.ensureBed(&a.wind, "asset:audio/ambience.wind.wav", next.Wind*ambienceListenTrim*windListenTrim)
	if next.Birds > 0 {
		if !a.birdOn {
			a.birdOn = true
			a.schedule(birdStringMin, birdStringMax, true)
		}
	} else {
		a.birdOn = false
	}
	if next.Insects > 0 {
		if !a.insectOn {
			a.insectOn = true
			a.schedule(insectMin, insectMax, false)
		}
	} else {
		a.insectOn = false
	}
	log.Printf("tiny-town/audio: 环境音 birds=%.2f insects=%.2f rain=%.2f wind=%.2f",
		next.Birds, next.Insects, next.Rain, next.Wind)
}

// schedule 是鸟 / 虫排期（TS schedule 1:1）：随机间隔 → 响一声 → 再排下一次；
// 每层只留一个待触发；目标为 0 就不响也不排。
func (a *ambience) schedule(lo, hi float64, bird bool) {
	wait := time.Duration((lo + a.rng.next()*(hi-lo)) * float64(time.Second))
	a.m.cx.Run(func() {
		stop := a.m.cx.AfterFunc(wait, func() {
			if bird {
				a.birdStop = nil
			} else {
				a.insectStop = nil
			}
			if a.disposed || a.paused || a.silenced {
				return
			}
			target := a.targets.Insects
			if bird {
				a.birdOn, target = false, a.targets.Birds
			} else {
				a.insectOn = false
			}
			if target <= 0 {
				return
			}
			a.fire(bird)
			if bird {
				a.birdOn = true
			} else {
				a.insectOn = true
			}
			a.schedule(lo, hi, bird)
		})
		if bird {
			a.birdStop = stop
		} else {
			a.insectStop = stop
		}
	})
}

// cancelSchedules 停掉鸟 / 虫排期（静音 / 后台 / dispose 用）。
func (a *ambience) cancelSchedules() {
	if a.birdStop != nil {
		a.birdStop()
		a.birdStop = nil
	}
	if a.insectStop != nil {
		a.insectStop()
		a.insectStop = nil
	}
	a.birdOn, a.insectOn = false, false
}

// pause 应用后台：暂停循环床并停排期（回前台 resume 继续）。
func (a *ambience) pause() {
	if a.disposed || a.paused {
		return
	}
	a.paused = true
	a.cancelSchedules()
	if a.rain != nil {
		a.rain.Pause()
	}
	if a.wind != nil {
		a.wind.Pause()
	}
}

// resume 应用回前台：恢复循环床与排期（若音效已关则保持静音，等 restore）。
func (a *ambience) resume() {
	if a.disposed || !a.paused {
		return
	}
	a.paused = false
	a.applyLevels()
}

// fire 响一声短鸣（bird=一串啁啾变体 / insect=单唧变体；固定盐随机选变体）。
func (a *ambience) fire(bird bool) {
	if a.mutedShorts {
		return
	}
	variant := 1 + int(a.rng.next()*3)
	if variant > 3 {
		variant = 3
	}
	name := "insect"
	level := a.targets.Insects
	if bird {
		name = "bird"
		level = a.targets.Birds
	}
	a.m.playShortNoCooldown("ambience:"+name+string(rune('0'+variant)), level*ambienceListenTrim) // busGain 烘进 WAV
}

// silence 关音效时四层一起静（TS 同 sfxBus）：停排期、床音量归零，目标保留。
func (a *ambience) silence() {
	a.silenced = true
	a.cancelSchedules()
	setPlayerVolume(a.m, a.rain, 0)
	setPlayerVolume(a.m, a.wind, 0)
}

// restore 重开音效：按当前 targets 恢复床与排期（后台中则由 resume 接管）。
func (a *ambience) restore() {
	if a.disposed || !a.silenced {
		return
	}
	a.silenced = false
	a.applyLevels()
}

// dispose 停床与排期（TS dispose）。
func (a *ambience) dispose() {
	a.disposed = true
	a.cancelSchedules()
	if a.rain != nil {
		a.rain.Pause()
		a.rain.Close()
	}
	if a.wind != nil {
		a.wind.Pause()
		a.wind.Close()
	}
}

// —— 播放器小工具（渐变 = 小步 SetVolume；Player 方法归引擎 goroutine）——

func newLoopPlayer(m *Mixer, uri string, silent bool) *audio.Player {
	p := audio.NewPlayer(m.cx, core.AudioSource{URI: uri}, core.AudioPlayerOptions{
		OnError: func(err error) { log.Printf("tiny-town/audio: 循环床失败 %s：%v", uri, err) },
	})
	p.SetLoop(true)
	p.SetVolume(0) // 先静音再起播：Play 默认音量 1.0，反了会开场全幅度沙沙（实机实证）
	if silent {
		log.Printf("tiny-town/audio: 床不 Play（实证档）%s", uri)
		return p
	}
	p.Play(func(err error) {
		if err != nil {
			log.Printf("tiny-town/audio: 循环床播放失败 %s：%v", uri, err)
		}
	})
	return p
}

// ensureBed 按需建 / 拆循环床：target>0 建床起播（渐入到目标音量）；
// target=0 拆床（Pause+Close）——不建就不响，绕开平台静音坑。
func (a *ambience) ensureBed(slot **audio.Player, uri string, target float64) {
	if target <= 0.0001 {
		if *slot != nil {
			log.Printf("tiny-town/audio: 床拆 %s", uri)
			p := *slot
			*slot = nil
			a.m.cx.Post(func() { p.Pause(); p.Close() })
		}
		return
	}
	if *slot == nil {
		log.Printf("tiny-town/audio: 床起 %s（→%.3f）", uri, target)
		*slot = newLoopPlayer(a.m, uri, false)
		setPlayerVolume(a.m, *slot, 0)
	} else if (*slot).State() == audio.PlayerPaused {
		(*slot).Play(nil)
	}
	rampPlayer(a.m, *slot, target, AmbienceFadeSeconds)
}

func setPlayerVolume(m *Mixer, p *audio.Player, v float64) {
	if p == nil {
		return
	}
	m.cx.Post(func() { p.SetVolume(float32(v)) }) // Post：渐变 goroutine 跨线程调（Run 归 graph 线程）
}

// rampPlayer 是层增益线性渐变（TS ramp 的 linearRampToValueAtTime 等价）：
// 20 步小步逼近，后台 goroutine 跑（不阻 UI）；Player 方法走引擎 goroutine。
func rampPlayer(m *Mixer, p *audio.Player, target, seconds float64) {
	if p == nil {
		return
	}
	go func() {
		steps := 20
		for i := 1; i <= steps; i++ {
			t := float64(i) / float64(steps)
			setPlayerVolume(m, p, target*t)
			if i < steps {
				time.Sleep(time.Duration(seconds * float64(time.Second) / float64(steps)))
			}
		}
		log.Printf("tiny-town/audio: 循环床渐变完 → %.3f", target)
	}()
}
