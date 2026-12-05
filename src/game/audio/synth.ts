/**
 * 合成器：一个声部 → 一组 Web Audio 节点。
 *
 * 这里只认识 VoiceId / 音高 / 时间 / 力度；混响送去哪、总音量多少由 engine 给。
 * 不读采样，噪声与混响脉冲都在运行时生成。
 */
import { mulberry32 } from '@src/game/core/random'
import type { VoiceId } from './score/types'

type NoiseBand = readonly [number, number]

interface VoiceSpec {
  readonly kind: 'tone' | 'noise'
  readonly wave?: OscillatorType
  readonly partials: readonly { readonly ratio: number; readonly gain: number }[]
  readonly attack: number
  readonly decay: number
  readonly release: number
  /** 衰减后保留的比例：拨弦接近 0，垫底接近 1 */
  readonly sustain: number
  readonly filter: number
  readonly q?: number
  readonly gain: number
  readonly wet: number
  readonly vibrato?: { readonly rate: number; readonly cents: number }
  /** 起音时高多少半音再滑回目标（钢鼓 / 鼓） */
  readonly pitchDrop?: number
  /** 打击乐不读 MIDI，固定基频 */
  readonly fixedHz?: number
  readonly noise?: { readonly band: NoiseBand; readonly level: number }
  /** 拍手：几段短噪声 */
  readonly bursts?: number
  readonly burstGap?: number
}

const VOICES: Record<VoiceId, VoiceSpec> = {
  flute: {
    kind: 'tone',
    wave: 'sine',
    partials: [
      { ratio: 1, gain: 1 },
      { ratio: 2, gain: 0.12 },
    ],
    attack: 0.06,
    decay: 0.12,
    release: 0.18,
    sustain: 0.72,
    filter: 4200,
    gain: 0.34,
    wet: 0.35,
    vibrato: { rate: 5, cents: 6 },
    noise: { band: [1800, 2800], level: 0.045 },
  },
  harp: {
    kind: 'tone',
    wave: 'triangle',
    partials: [
      { ratio: 1, gain: 1 },
      { ratio: 2, gain: 0.22 },
    ],
    attack: 0.004,
    decay: 0.8,
    release: 0.15,
    sustain: 0.04,
    filter: 4200,
    gain: 0.32,
    wet: 0.25,
  },
  steel: {
    kind: 'tone',
    wave: 'sine',
    partials: [
      { ratio: 1, gain: 1 },
      { ratio: 2, gain: 0.3 },
      { ratio: 3.9, gain: 0.12 },
    ],
    attack: 0.004,
    decay: 0.45,
    release: 0.18,
    sustain: 0.04,
    filter: 5200,
    gain: 0.34,
    wet: 0.2,
    pitchDrop: 2,
  },
  marimba: {
    kind: 'tone',
    wave: 'sine',
    partials: [
      { ratio: 1, gain: 1 },
      { ratio: 3.9, gain: 0.14 },
    ],
    attack: 0.003,
    decay: 0.32,
    release: 0.12,
    sustain: 0.03,
    filter: 3000,
    gain: 0.34,
    wet: 0.15,
  },
  vibes: {
    kind: 'tone',
    wave: 'sine',
    partials: [
      { ratio: 1, gain: 1 },
      { ratio: 4, gain: 0.16 },
      { ratio: 10, gain: 0.05 },
    ],
    attack: 0.004,
    decay: 2.1,
    release: 0.5,
    sustain: 0.18,
    filter: 7000,
    gain: 0.3,
    wet: 0.45,
  },
  bell: {
    kind: 'tone',
    wave: 'sine',
    partials: [
      { ratio: 1, gain: 1 },
      { ratio: 4, gain: 0.2 },
      { ratio: 10, gain: 0.08 },
    ],
    attack: 0.002,
    decay: 2.4,
    release: 0.6,
    sustain: 0.1,
    filter: 8000,
    gain: 0.25,
    wet: 0.5,
  },
  chime: {
    kind: 'tone',
    wave: 'sine',
    partials: [
      { ratio: 1, gain: 1 },
      { ratio: 2.76, gain: 0.16 },
      { ratio: 5.4, gain: 0.06 },
    ],
    attack: 0.002,
    decay: 0.3,
    release: 0.08,
    sustain: 0.02,
    filter: 6500,
    gain: 0.26,
    wet: 0,
  },
  pad: {
    kind: 'tone',
    wave: 'triangle',
    partials: [
      { ratio: 1, gain: 1 },
      { ratio: 1.004, gain: 0.85 },
      { ratio: 2.01, gain: 0.12 },
    ],
    attack: 1.1,
    decay: 0.3,
    release: 1.8,
    sustain: 0.72,
    filter: 1500,
    gain: 0.16,
    wet: 0.5,
  },
  bass: {
    kind: 'tone',
    wave: 'triangle',
    partials: [
      { ratio: 1, gain: 1 },
      { ratio: 0.5, gain: 0.2 },
    ],
    attack: 0.012,
    decay: 0.25,
    release: 0.18,
    sustain: 0.5,
    filter: 520,
    gain: 0.4,
    wet: 0,
  },
  shaker: {
    kind: 'noise',
    partials: [],
    attack: 0.004,
    decay: 0.07,
    release: 0.02,
    sustain: 0,
    filter: 7000,
    q: 0.9,
    gain: 0.12,
    wet: 0,
  },
  conga: {
    kind: 'tone',
    wave: 'sine',
    partials: [{ ratio: 1, gain: 1 }],
    attack: 0.005,
    decay: 0.16,
    release: 0.05,
    sustain: 0.02,
    filter: 900,
    gain: 0.34,
    wet: 0,
    pitchDrop: 7,
    fixedHz: 120,
  },
  clap: {
    kind: 'noise',
    partials: [],
    attack: 0.002,
    decay: 0.12,
    release: 0.02,
    sustain: 0,
    filter: 1600,
    q: 0.8,
    gain: 0.24,
    wet: 0,
    bursts: 3,
    burstGap: 0.012,
  },
  kick: {
    kind: 'tone',
    wave: 'sine',
    partials: [{ ratio: 1, gain: 1 }],
    attack: 0.004,
    decay: 0.22,
    release: 0.05,
    sustain: 0.01,
    filter: 200,
    gain: 0.45,
    wet: 0,
    pitchDrop: 12,
    fixedHz: 70,
  },
  wood: {
    kind: 'tone',
    wave: 'sine',
    partials: [
      { ratio: 1, gain: 1 },
      { ratio: 2.7, gain: 0.18 },
    ],
    attack: 0.002,
    decay: 0.05,
    release: 0.03,
    sustain: 0,
    filter: 2000,
    gain: 0.3,
    wet: 0,
    fixedHz: 800,
    noise: { band: [1400, 3200], level: 0.12 },
  },
  triangle: {
    kind: 'tone',
    wave: 'sine',
    partials: [
      { ratio: 1, gain: 1 },
      { ratio: 2.76, gain: 0.22 },
    ],
    attack: 0.001,
    decay: 0.4,
    release: 0.1,
    sustain: 0.01,
    filter: 6000,
    gain: 0.18,
    wet: 0.4,
    fixedHz: 1800,
  },
}

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>()

function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const cached = noiseCache.get(ctx)
  if (cached !== undefined) return cached
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(1, rate, rate)
  const data = buffer.getChannelData(0)
  const rng = mulberry32(0x51f15e)
  for (let index = 0; index < data.length; index++) {
    data[index] = rng() * 2 - 1
  }
  noiseCache.set(ctx, buffer)
  return buffer
}

function outputGain(
  ctx: BaseAudioContext,
  dry: AudioNode,
  wet: AudioNode | null,
  wetAmount: number,
): { out: GainNode; send: GainNode | null } {
  const out = ctx.createGain()
  out.gain.value = 0
  out.connect(dry)
  let send: GainNode | null = null
  if (wet !== null && wetAmount > 0) {
    send = ctx.createGain()
    send.gain.value = wetAmount
    out.connect(send)
    send.connect(wet)
  }
  return { out, send }
}

function cleanupOnEnd(source: AudioScheduledSourceNode, nodes: readonly AudioNode[]): void {
  source.onended = (): void => {
    for (const node of nodes) node.disconnect()
  }
}

function envelope(
  gain: AudioParam,
  start: number,
  end: number,
  peak: number,
  spec: VoiceSpec,
): void {
  const attackEnd = start + spec.attack
  const decayEnd = attackEnd + spec.decay
  const noteEnd = end - spec.release
  const sustain = Math.max(0.0001, peak * spec.sustain)
  gain.setValueAtTime(0, start)
  gain.linearRampToValueAtTime(Math.max(0.0001, peak), attackEnd)
  gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * (spec.sustain + 0.08)), decayEnd)
  gain.setValueAtTime(sustain, noteEnd)
  gain.exponentialRampToValueAtTime(0.0001, end)
  gain.linearRampToValueAtTime(0, end + 0.02)
}

function toneNote(
  ctx: BaseAudioContext,
  dry: AudioNode,
  wet: AudioNode | null,
  spec: VoiceSpec,
  midi: number,
  at: number,
  duration: number,
  velocity: number,
): void {
  const start = Math.max(at, ctx.currentTime + 0.005)
  const hold = Math.max(0.03, duration)
  const end = start + Math.max(hold, spec.attack + spec.decay + 0.01) + spec.release
  const stop = end + 0.05
  const { out, send } = outputGain(ctx, dry, wet, spec.wet)
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = spec.filter
  filter.Q.value = spec.q ?? 0.7
  filter.connect(out)

  const baseHz = spec.fixedHz ?? 440 * 2 ** ((midi - 69) / 12)
  const peak = Math.max(0.0001, velocity * spec.gain)
  envelope(out.gain, start, end, peak, spec)

  const nodes: AudioNode[] = send === null ? [out, filter] : [out, filter, send]
  const oscillators: OscillatorNode[] = []
  for (const partial of spec.partials) {
    const osc = ctx.createOscillator()
    osc.type = spec.wave ?? 'sine'
    const hz = baseHz * partial.ratio
    if (spec.pitchDrop !== undefined) {
      osc.frequency.setValueAtTime(hz * 2 ** (spec.pitchDrop / 12), start)
      osc.frequency.exponentialRampToValueAtTime(hz, start + 0.09)
    } else {
      osc.frequency.value = hz
    }
    const gain = ctx.createGain()
    gain.gain.value = partial.gain
    osc.connect(gain)
    gain.connect(filter)
    osc.start(start)
    osc.stop(stop)
    oscillators.push(osc)
    nodes.push(osc, gain)
  }

  if (spec.vibrato !== undefined && oscillators.length > 0) {
    const lfo = ctx.createOscillator()
    lfo.type = 'sine'
    lfo.frequency.value = spec.vibrato.rate
    const depth = ctx.createGain()
    depth.gain.value = spec.vibrato.cents
    lfo.connect(depth)
    for (const osc of oscillators) depth.connect(osc.detune)
    lfo.start(start)
    lfo.stop(stop)
    nodes.push(lfo, depth)
  }

  if (spec.noise !== undefined) {
    const source = ctx.createBufferSource()
    source.buffer = noiseBuffer(ctx)
    source.loop = true
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = (spec.noise.band[0] + spec.noise.band[1]) / 2
    band.Q.value = spec.q ?? 0.8
    const noiseGain = ctx.createGain()
    noiseGain.gain.setValueAtTime(0, start)
    noiseGain.gain.linearRampToValueAtTime(peak * spec.noise.level, start + Math.max(0.005, spec.attack))
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, end)
    source.connect(band)
    band.connect(noiseGain)
    noiseGain.connect(out)
    source.start(start)
    source.stop(stop)
    nodes.push(source, band, noiseGain)
    cleanupOnEnd(source, nodes)
    return
  }

  const first = oscillators[0]
  if (first !== undefined) cleanupOnEnd(first, nodes)
}

function noiseNote(
  ctx: BaseAudioContext,
  dry: AudioNode,
  wet: AudioNode | null,
  spec: VoiceSpec,
  at: number,
  duration: number,
  velocity: number,
): void {
  const start = Math.max(at, ctx.currentTime + 0.005)
  const hold = Math.max(0.03, duration)
  const end = start + Math.max(hold, spec.attack + spec.decay + 0.01) + spec.release
  const stop = end + 0.05
  const { out, send } = outputGain(ctx, dry, wet, spec.wet)
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = spec.filter
  band.Q.value = spec.q ?? 0.8
  band.connect(out)
  const peak = Math.max(0.0001, velocity * spec.gain)
  envelope(out.gain, start, end, peak, spec)

  const nodes: AudioNode[] = send === null ? [out, band] : [out, band, send]
  const bursts = Math.max(1, spec.bursts ?? 1)
  const gap = spec.burstGap ?? 0
  for (let index = 0; index < bursts; index++) {
    const source = ctx.createBufferSource()
    source.buffer = noiseBuffer(ctx)
    source.loop = true
    const burstGain = ctx.createGain()
    burstGain.gain.setValueAtTime(0, start + index * gap)
    burstGain.gain.linearRampToValueAtTime(1, start + index * gap + 0.002)
    burstGain.gain.exponentialRampToValueAtTime(0.0001, start + index * gap + 0.03)
    source.connect(burstGain)
    burstGain.connect(band)
    source.start(start + index * gap)
    source.stop(stop)
    nodes.push(source, burstGain)
    if (index === 0) cleanupOnEnd(source, nodes)
  }
}

/** 排一个音符；`wet` 为 null 时全干（界面音效 / 离线无混响） */
export function scheduleNote(
  ctx: BaseAudioContext,
  dry: AudioNode,
  wet: AudioNode | null,
  voice: VoiceId,
  midi: number,
  at: number,
  duration: number,
  velocity: number,
): void {
  const spec = VOICES[voice]
  if (spec.kind === 'noise') {
    noiseNote(ctx, dry, wet, spec, at, duration, velocity)
    return
  }
  toneNote(ctx, dry, wet, spec, midi, at, duration, velocity)
}
