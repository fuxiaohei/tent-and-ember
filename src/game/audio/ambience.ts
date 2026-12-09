/**
 * 环境音：鸟 / 虫 / 雨 / 风 四层，目标音量是「时段 × 季节 × 天气」的纯表；
 * 合成层挂在音效总线上，改目标走 1.6 秒淡入淡出。
 *
 * 循环噪声（风 / 雨）建好常开，增益到 0 即静音；鸟 / 虫按间隔排期短声，
 * 目标为 0 就不再排（每层只留一个待触发，页面挂起不会叠）。排期时刻用
 * 固定盐起 `mulberry32`，同局可复现。
 */
import type { DayPhase } from '@src/game/core/dayPhase'
import { mixSeed, mulberry32 } from '@src/game/core/random'
import type { SeasonKind } from '@src/game/core/season'
import type { Weather } from '@src/game/core/weather'

/** 层增益淡入淡出时长：与天气过渡同款 */
export const AMBIENCE_FADE_SECONDS = 1.6

/** 环境音总增益：明显低于配乐（engine 的 MUSIC_GAIN），不跟 bgm 抢 */
export const AMBIENCE_GAIN = 0.12

export interface AmbienceLevels {
  readonly birds: number
  readonly insects: number
  readonly rain: number
  readonly wind: number
}

/** 目标音量表：时段 × 季节 × 天气 → 四层系数（0~1） */
export function ambienceLevels(
  phase: DayPhase,
  season: SeasonKind,
  weather: Weather,
): AmbienceLevels {
  return {
    birds: birdsLevel(phase, season, weather),
    insects: insectsLevel(phase, season, weather),
    rain: weather === 'rain' ? 0.75 : 0,
    // 风按天气排大小：雪 > 冬 > 雨 > 常年
    wind: weather === 'snow' ? 0.7 : season === 'winter' ? 0.55 : weather === 'rain' ? 0.35 : 0.25,
  }
}

/** 鸟：清晨 / 白天、非冬、非雪；雨里压小 */
function birdsLevel(phase: DayPhase, season: SeasonKind, weather: Weather): number {
  if (season === 'winter' || weather === 'snow') return 0
  if (phase !== 'dawn' && phase !== 'day') return 0
  if (weather === 'rain') return 0.12
  return phase === 'dawn' ? 0.9 : 0.55
}

/** 虫：黄昏 / 夜、非冬、非雨雪；黄昏是夜里的一半 */
function insectsLevel(phase: DayPhase, season: SeasonKind, weather: Weather): number {
  if (season === 'winter' || weather === 'rain' || weather === 'snow') return 0
  if (phase !== 'dusk' && phase !== 'night') return 0
  const night = season === 'summer' ? 0.8 : season === 'spring' ? 0.55 : 0.4
  return phase === 'dusk' ? night * 0.5 : night
}

export interface Ambience {
  /** 换目标：层增益淡到新值，鸟 / 虫排期跟着开 / 关 */
  setLevels(levels: AmbienceLevels): void
  dispose(): void
}

/** 噪声层内部配平：白噪声本底比鸟 / 虫响，压到 bgm 之下 */
const WIND_TRIM = 0.2
const RAIN_TRIM = 0.15
const WIND_LOWPASS = 420
const RAIN_HIGHPASS = 800
const WIND_WOBBLE_HZ = 0.07
const BIRD_STRING_SECONDS: readonly [number, number] = [2.5, 7]
const BIRD_CHIRPS: readonly [number, number] = [2, 4]
const BIRD_CHIRP_GAP = 0.13
const INSECT_SECONDS: readonly [number, number] = [0.35, 1.1]

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>()

/** 每个 context 一份白噪声，风 / 雨共用 */
function noiseBufferFor(ctx: BaseAudioContext): AudioBuffer {
  const cached = noiseBuffers.get(ctx)
  if (cached !== undefined) return cached
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  const rng = mulberry32(mixSeed(0x9e3779b9, 1))
  for (let index = 0; index < data.length; index++) data[index] = rng() * 2 - 1
  noiseBuffers.set(ctx, buffer)
  return buffer
}

export function createAmbience(ctx: BaseAudioContext, out: GainNode): Ambience {
  const rng = mulberry32(mixSeed(0x9e3779b9, 2))
  const master = ctx.createGain()
  master.gain.value = AMBIENCE_GAIN
  master.connect(out)
  const layerOf = (): GainNode => {
    const gain = ctx.createGain()
    gain.gain.value = 0
    gain.connect(master)
    return gain
  }
  const layers = {
    birds: layerOf(),
    insects: layerOf(),
    rain: layerOf(),
    wind: layerOf(),
  }

  // 风：循环噪声 → 低通，滤波频率带慢速起伏
  const windSource = ctx.createBufferSource()
  windSource.buffer = noiseBufferFor(ctx)
  windSource.loop = true
  const windFilter = ctx.createBiquadFilter()
  windFilter.type = 'lowpass'
  windFilter.frequency.value = WIND_LOWPASS
  const wobble = ctx.createOscillator()
  wobble.frequency.value = WIND_WOBBLE_HZ
  const wobbleDepth = ctx.createGain()
  wobbleDepth.gain.value = WIND_LOWPASS * 0.4
  wobble.connect(wobbleDepth)
  wobbleDepth.connect(windFilter.frequency)
  windSource.connect(windFilter)
  windFilter.connect(layers.wind)
  windSource.start()
  wobble.start()

  // 雨：循环噪声 → 高通
  const rainSource = ctx.createBufferSource()
  rainSource.buffer = noiseBufferFor(ctx)
  rainSource.loop = true
  const rainFilter = ctx.createBiquadFilter()
  rainFilter.type = 'highpass'
  rainFilter.frequency.value = RAIN_HIGHPASS
  rainSource.connect(rainFilter)
  rainFilter.connect(layers.rain)
  rainSource.start()

  let disposed = false
  let targets: AmbienceLevels = { birds: 0, insects: 0, rain: 0, wind: 0 }
  let birdTimer: number | null = null
  let insectTimer: number | null = null

  const ramp = (gain: GainNode, target: number): void => {
    const now = ctx.currentTime
    gain.gain.cancelScheduledValues(now)
    gain.gain.setValueAtTime(gain.gain.value, now)
    gain.gain.linearRampToValueAtTime(target, now + AMBIENCE_FADE_SECONDS)
  }

  /** 一声短鸣：正弦快速上滑 */
  const chirpAt = (when: number): void => {
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    const gain = ctx.createGain()
    osc.frequency.setValueAtTime(2400 + rng() * 600, when)
    osc.frequency.exponentialRampToValueAtTime(3400 + rng() * 700, when + 0.06)
    gain.gain.setValueAtTime(0, when)
    gain.gain.linearRampToValueAtTime(0.38, when + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.11)
    osc.connect(gain)
    gain.connect(layers.birds)
    osc.start(when)
    osc.stop(when + 0.14)
    osc.onended = (): void => {
      osc.disconnect()
      gain.disconnect()
    }
  }

  /** 一串鸟鸣：2~4 声 */
  const birdString = (): void => {
    const count = Math.floor(BIRD_CHIRPS[0] + rng() * (BIRD_CHIRPS[1] - BIRD_CHIRPS[0] + 1))
    const start = ctx.currentTime + 0.02
    for (let index = 0; index < count; index++) chirpAt(start + index * BIRD_CHIRP_GAP)
  }

  /** 一声虫唧：短三角波，音调压低不刺耳 */
  const insectChirp = (): void => {
    const when = ctx.currentTime + 0.02
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    const gain = ctx.createGain()
    osc.frequency.setValueAtTime(3300 + rng() * 300, when)
    gain.gain.setValueAtTime(0, when)
    gain.gain.linearRampToValueAtTime(0.15, when + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.07)
    osc.connect(gain)
    gain.connect(layers.insects)
    osc.start(when)
    osc.stop(when + 0.09)
    osc.onended = (): void => {
      osc.disconnect()
      gain.disconnect()
    }
  }

  const schedule = (
    bounds: readonly [number, number],
    fire: () => void,
    slot: 'bird' | 'insect',
  ): void => {
    const timer = window.setTimeout(
      () => {
        if (slot === 'bird') birdTimer = null
        else insectTimer = null
        const target = slot === 'bird' ? targets.birds : targets.insects
        if (disposed || target <= 0) return
        fire()
        schedule(bounds, fire, slot)
      },
      (bounds[0] + rng() * (bounds[1] - bounds[0])) * 1000,
    )
    if (slot === 'bird') birdTimer = timer
    else insectTimer = timer
  }

  const stopSlot = (slot: 'bird' | 'insect'): void => {
    const timer = slot === 'bird' ? birdTimer : insectTimer
    if (timer !== null) window.clearTimeout(timer)
    if (slot === 'bird') birdTimer = null
    else insectTimer = null
  }

  return {
    setLevels(next: AmbienceLevels): void {
      if (disposed) return
      targets = next
      ramp(layers.birds, next.birds)
      ramp(layers.insects, next.insects)
      ramp(layers.rain, next.rain * RAIN_TRIM)
      ramp(layers.wind, next.wind * WIND_TRIM)
      if (next.birds > 0) {
        if (birdTimer === null) schedule(BIRD_STRING_SECONDS, birdString, 'bird')
      } else stopSlot('bird')
      if (next.insects > 0) {
        if (insectTimer === null) schedule(INSECT_SECONDS, insectChirp, 'insect')
      } else stopSlot('insect')
    },

    dispose(): void {
      if (disposed) return
      disposed = true
      stopSlot('bird')
      stopSlot('insect')
      windSource.stop()
      rainSource.stop()
      wobble.stop()
      windSource.disconnect()
      rainSource.disconnect()
      windFilter.disconnect()
      rainFilter.disconnect()
      wobble.disconnect()
      wobbleDepth.disconnect()
      for (const gain of Object.values(layers)) gain.disconnect()
      master.disconnect()
    },
  }
}
