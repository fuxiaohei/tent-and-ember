/**
 * 音频引擎：一个 AudioContext、music / sfx 两条总线、生成混响、解锁与页面隐藏。
 *
 * 音乐与音效各自开关：音乐开关只停配乐，音效开关同时管界面音效与环境音
 * （同一条 sfxBus）；两个都关时不建 AudioContext。
 */
import type { DayPhase } from '@src/game/core/dayPhase'
import { mixSeed, mulberry32 } from '@src/game/core/random'
import { DEFAULT_SEASON, type SeasonKind } from '@src/game/core/season'
import type { Weather } from '@src/game/core/weather'
import type { BuildingId } from '@src/game/core/hex/specimens'
import { ambienceLevels, createAmbience, type Ambience } from './ambience'
import { createMusicTrack, type MusicTrack } from './music'
import { SEASON_STYLES } from './score/style'
import {
  playBuildingCue,
  playCue,
  SELECT_COOLDOWN_MS,
  UI_COOLDOWN_MS,
  shouldPlayCue,
  type UiCue,
} from './sfx'

const MASTER_GAIN = 0.9
const MASTER_LOWPASS = 8000
const MUSIC_GAIN = 0.32
const SFX_GAIN = 0.85
const REVERB_SEND = 0.32
const REVERB_RETURN = 0.45
const MUSIC_ON_FADE = 0.8
const MUSIC_OFF_FADE = 0.4
const SEASON_CROSSFADE = 2.5
const SEED_FADE = 1
const SFX_FADE = 0.1

export interface AudioEngineOptions {
  readonly seed?: number
  /** 音乐音量 0–100 */
  readonly musicVolume?: number
  /** 音效 / 环境音音量 0–100 */
  readonly sfxVolume?: number
}

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 100
  return Math.min(100, Math.max(0, Math.round(value)))
}

export interface AudioEngine {
  unlock(): Promise<boolean>
  setSeason(season: SeasonKind, year: number): void
  /** 节庆版配乐：更快、打击更密；关掉切回季版 */
  setFestival(on: boolean): void
  /** 载入存档：seed 与季节 / 年份一起换，只重排一次 */
  setSeed(seed: number, season?: SeasonKind, year?: number): void
  setMusicVolume(volume: number): void
  setSfxVolume(volume: number): void
  /** 环境音按「时段 × 季节 × 天气」喂；元组没变不重排 */
  setAmbience(phase: DayPhase, season: SeasonKind, weather: Weather): void
  play(cue: UiCue, cooldownMs?: number): void
  /** 选中建筑：每种建筑一条，冷却按建筑分开 */
  playBuilding(building: BuildingId): void
  dispose(): void
}

interface TrackNodes {
  readonly track: MusicTrack
  readonly dry: GainNode
  readonly wet: GainNode
}

export function createAudioEngine(options: AudioEngineOptions = {}): AudioEngine {
  let ctx: AudioContext | null = null
  let master: GainNode | null = null
  let musicBus: GainNode | null = null
  let sfxBus: GainNode | null = null
  let reverbSend: GainNode | null = null
  let reverbReturn: GainNode | null = null
  let convolver: ConvolverNode | null = null
  let reverbSeconds = 0
  let visibilityHandler: (() => void) | null = null
  let current: TrackNodes | null = null
  let ambience: Ambience | null = null
  let ambienceTuple: readonly [DayPhase, SeasonKind, Weather] | null = null
  const retiring = new Set<{ readonly dry: GainNode; readonly wet: GainNode }>()
  let unlocked = false
  let disposed = false
  let musicVolume = clampVolume(options.musicVolume ?? 100)
  let sfxVolume = clampVolume(options.sfxVolume ?? 100)
  let season: SeasonKind = DEFAULT_SEASON
  let year = 1
  let festival = false
  let seed = options.seed ?? 0
  const lastCueAt = new Map<string, number>()

  const createImpulse = (seconds: number): AudioBuffer | null => {
    if (ctx === null) return null
    const rate = ctx.sampleRate
    const length = Math.max(1, Math.floor(rate * (seconds + 0.2)))
    const buffer = ctx.createBuffer(2, length, rate)
    const rng = mulberry32(mixSeed(0x51f15e, Math.round(seconds * 100)))
    const preDelay = Math.floor(rate * 0.02)
    const channels = [buffer.getChannelData(0), buffer.getChannelData(1)]
    let peak = 0
    for (const data of channels) {
      let low = 0
      for (let index = 0; index < length; index++) {
        if (index < preDelay) {
          data[index] = 0
          continue
        }
        const time = (index - preDelay) / rate
        low += (rng() * 2 - 1 - low) * (0.5 - 0.42 * Math.min(1, time / seconds))
        const value = low * 10 ** ((-3 * time) / seconds)
        data[index] = value
        peak = Math.max(peak, Math.abs(value))
      }
    }
    if (peak > 0) {
      const scale = 0.4 / peak
      for (const data of channels) {
        for (let index = 0; index < length; index++) data[index] *= scale
      }
    }
    return buffer
  }

  const setReverbTime = (seconds: number): void => {
    if (convolver === null) return
    if (Math.abs(reverbSeconds - seconds) < 0.05) return
    const buffer = createImpulse(seconds)
    if (buffer === null) return
    convolver.buffer = buffer
    reverbSeconds = seconds
  }

  const ramp = (param: AudioParam, target: number, seconds: number): void => {
    if (ctx === null) return
    const now = ctx.currentTime
    param.cancelScheduledValues(now)
    param.setValueAtTime(param.value, now)
    param.linearRampToValueAtTime(target, now + Math.max(0.01, seconds))
  }

  const applySfxGain = (fade: number): void => {
    if (sfxBus === null) return
    ramp(sfxBus.gain, SFX_GAIN * (sfxVolume / 100), fade)
  }

  const applyMusicGain = (fade: number): void => {
    if (musicBus === null) return
    ramp(musicBus.gain, MUSIC_GAIN * (musicVolume / 100), fade)
  }

  const buildGraph = (): void => {
    if (ctx === null) return
    master = ctx.createGain()
    master.gain.value = MASTER_GAIN
    const lowpass = ctx.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.value = MASTER_LOWPASS
    const compressor = ctx.createDynamicsCompressor()
    compressor.threshold.value = -10
    compressor.knee.value = 10
    compressor.ratio.value = 4
    compressor.attack.value = 0.02
    compressor.release.value = 0.25
    master.connect(lowpass)
    lowpass.connect(compressor)
    compressor.connect(ctx.destination)

    musicBus = ctx.createGain()
    musicBus.gain.value = MUSIC_GAIN * (musicVolume / 100)
    musicBus.connect(master)
    sfxBus = ctx.createGain()
    sfxBus.gain.value = SFX_GAIN * (sfxVolume / 100)
    sfxBus.connect(master)
    ambience = createAmbience(ctx, sfxBus)

    reverbSend = ctx.createGain()
    reverbSend.gain.value = REVERB_SEND
    convolver = ctx.createConvolver()
    reverbReturn = ctx.createGain()
    reverbReturn.gain.value = REVERB_RETURN
    const high = ctx.createBiquadFilter()
    high.type = 'highpass'
    high.frequency.value = 250
    const low = ctx.createBiquadFilter()
    low.type = 'lowpass'
    low.frequency.value = 4500
    reverbSend.connect(convolver)
    convolver.connect(reverbReturn)
    reverbReturn.connect(high)
    high.connect(low)
    low.connect(master)
    setReverbTime(2.2)

    if (typeof document !== 'undefined' && visibilityHandler === null) {
      visibilityHandler = (): void => {
        if (ctx === null) return
        if (document.visibilityState === 'hidden') void ctx.suspend()
        else void ctx.resume()
      }
      document.addEventListener('visibilitychange', visibilityHandler)
    }
  }

  const stopTrack = (fade: number): void => {
    const nodes = current
    current = null
    if (nodes === null) return
    nodes.track.stop()
    if (ctx === null) {
      nodes.dry.disconnect()
      nodes.wet.disconnect()
      return
    }
    const now = ctx.currentTime
    for (const node of [nodes.dry, nodes.wet]) {
      node.gain.cancelScheduledValues(now)
      node.gain.setValueAtTime(node.gain.value, now)
      node.gain.linearRampToValueAtTime(0, now + Math.max(0, fade))
    }
    const pair = { dry: nodes.dry, wet: nodes.wet }
    retiring.add(pair)
    window.setTimeout(() => {
      pair.dry.disconnect()
      pair.wet.disconnect()
      retiring.delete(pair)
    }, (fade + 0.2) * 1000)
  }

  const startTrack = (fade: number): void => {
    if (ctx === null || musicBus === null || reverbSend === null || musicVolume <= 0) return
    stopTrack(fade)
    setReverbTime(SEASON_STYLES[season].reverbSeconds)
    const dry = ctx.createGain()
    const wet = ctx.createGain()
    dry.gain.value = 0
    wet.gain.value = 0
    dry.connect(musicBus)
    wet.connect(reverbSend)
    const track = createMusicTrack(ctx, { dry, wet }, season, year, seed, festival)
    const now = ctx.currentTime
    const end = now + Math.max(0.05, fade)
    dry.gain.linearRampToValueAtTime(1, end)
    wet.gain.linearRampToValueAtTime(1, end)
    current = { track, dry, wet }
  }

  const unlock = async (): Promise<boolean> => {
    if (disposed) return false
    if (ctx === null) {
      try {
        ctx = new AudioContext({ latencyHint: 'playback' })
      } catch {
        return false
      }
      buildGraph()
    }
    if (ctx.state !== 'running') {
      try {
        await ctx.resume()
      } catch {
        return false
      }
    }
    if (ctx.state !== 'running') return false
    if (disposed) return false
    unlocked = true
    applySfxGain(SFX_FADE)
    // 解锁前只记元组，建好总线后补上
    if (ambience !== null && ambienceTuple !== null) {
      ambience.setLevels(ambienceLevels(ambienceTuple[0], ambienceTuple[1], ambienceTuple[2]))
    }
    if (musicVolume > 0 && current === null) startTrack(MUSIC_ON_FADE)
    return true
  }

  return {
    unlock,

    setSeason(nextSeason: SeasonKind, nextYear: number): void {
      if (season === nextSeason && year === nextYear) return
      season = nextSeason
      year = Math.max(0, Math.floor(nextYear))
      if (ctx !== null && musicVolume > 0) startTrack(SEASON_CROSSFADE)
    },

    setFestival(on: boolean): void {
      if (festival === on) return
      festival = on
      if (ctx !== null && musicVolume > 0) startTrack(SEASON_CROSSFADE)
    },

    setSeed(nextSeed: number, nextSeason?: SeasonKind, nextYear?: number): void {
      const targetSeason = nextSeason ?? season
      const targetYear = nextYear === undefined ? year : Math.max(0, Math.floor(nextYear))
      if (seed === nextSeed && season === targetSeason && year === targetYear) return
      seed = nextSeed
      season = targetSeason
      year = targetYear
      if (ctx !== null && musicVolume > 0) startTrack(SEED_FADE)
    },

    setMusicVolume(volume: number): void {
      const next = clampVolume(volume)
      if (musicVolume === next) return
      const wasOn = musicVolume > 0
      musicVolume = next
      const isOn = musicVolume > 0
      applyMusicGain(MUSIC_ON_FADE)
      if (isOn) {
        if (ctx === null) {
          void unlock()
          return
        }
        void ctx.resume()
        if (!wasOn && current === null) startTrack(MUSIC_ON_FADE)
        return
      }
      if (wasOn) stopTrack(MUSIC_OFF_FADE)
    },

    setSfxVolume(volume: number): void {
      const next = clampVolume(volume)
      if (sfxVolume === next) return
      const wasOn = sfxVolume > 0
      sfxVolume = next
      applySfxGain(SFX_FADE)
      if (sfxVolume <= 0 || wasOn) return
      if (ctx === null) {
        void unlock()
        return
      }
      void ctx.resume()
    },

    setAmbience(phase: DayPhase, season: SeasonKind, weather: Weather): void {
      if (
        ambienceTuple !== null &&
        ambienceTuple[0] === phase &&
        ambienceTuple[1] === season &&
        ambienceTuple[2] === weather
      ) {
        return
      }
      ambienceTuple = [phase, season, weather]
      if (unlocked && ambience !== null) ambience.setLevels(ambienceLevels(phase, season, weather))
    },

    play(cue: UiCue, cooldownMs: number = UI_COOLDOWN_MS): void {
      if (sfxVolume <= 0 || !unlocked || ctx === null || sfxBus === null) return
      const now = ctx.currentTime
      if (!shouldPlayCue(now, lastCueAt.get(cue), cooldownMs)) return
      lastCueAt.set(cue, now)
      playCue(ctx, sfxBus, cue)
    },

    playBuilding(building: BuildingId): void {
      if (sfxVolume <= 0 || !unlocked || ctx === null || sfxBus === null) return
      const now = ctx.currentTime
      const key = `select-building:${building}`
      if (!shouldPlayCue(now, lastCueAt.get(key), SELECT_COOLDOWN_MS)) return
      lastCueAt.set(key, now)
      playBuildingCue(ctx, sfxBus, building)
    },

    dispose(): void {
      if (disposed) return
      disposed = true
      stopTrack(0)
      ambience?.dispose()
      ambience = null
      ambienceTuple = null
      for (const pair of retiring) {
        pair.dry.disconnect()
        pair.wet.disconnect()
      }
      retiring.clear()
      if (visibilityHandler !== null && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', visibilityHandler)
        visibilityHandler = null
      }
      for (const node of [musicBus, sfxBus, reverbSend, reverbReturn, master]) node?.disconnect()
      convolver?.disconnect()
      musicBus = null
      sfxBus = null
      reverbSend = null
      reverbReturn = null
      convolver = null
      master = null
      const closing = ctx
      ctx = null
      unlocked = false
      if (closing !== null) void closing.close()
    },
  }
}
