/**
 * P3.4 音频烘焙页：把 tiny-town 的四季配乐循环与界面音效离线渲染成 WAV。
 *
 * 用的是**同一个 Chrome Web Audio 实现**（OfflineAudioContext）——计划里的
 * 「Playwright + OfflineAudioContext 一次性导出」；合成器 / 排曲 / 音效表全部从 TS 源码
 * 现场 import（`@src/game/audio/*`），只有 engine.ts 的总线图按冻结源码（v0.2.16）复刻
 * （engine.ts 不导出 buildGraph / createImpulse，闭包拿不到；TS 仓已冻结，照抄不会漂移）。
 *
 * 四季循环的无缝性：把同一段 16 小节排 4 个周期渲染一遍，取第 3 个周期当循环文件。
 * 周期信号本来就带「上一周期的混响尾 / 释音尾」，所以第 3 周期天然是无缝的整周期；
 * 第 4 周期只用来验证稳态（w3≈w4 即接缝为零）。压缩器/混响的记忆都远短于一个周期。
 *
 * 每个文件渲染完立刻 POST 回 bake.mjs 落盘（`cmd/tiny-town/resources/audio/`），
 * 元数据经 `window.__BAKE__` 交给 Node 写 manifest.json。
 *
 * 这份文件是**纯 JS**：经虚拟模块喂给 vite，虚拟 id 不走 TS 转换（写成 .ts 会原样送到浏览器报语法错）。
 */
import { planSeasonPiece } from '@src/game/audio/score/plan'
import { SEASON_STYLES, STEPS_PER_BAR } from '@src/game/audio/score/style'
import { BUILDING_SELECT_CUES, UI_NOTES } from '@src/game/audio/sfx'
import { scheduleNote } from '@src/game/audio/synth'
import { mixSeed, mulberry32 } from '@src/game/core/random'

// —— 烘焙参数（记录进 manifest 的 score 段）——
const SR = 44100
const SEED = 42 // 与 golden 模拟同用 42；pieceIndex 0 = SHIFT_CYCLE 首位，无移调
const YEAR = 1
const PIECE_INDEX = 0
const LOOP_BARS = 16 // 循环窗口小节数：四季都是整数个和弦周期（见 ADR-005）
const PERIODS = 4 // 排 4 个周期；文件取第 3 个，第 4 个验证稳态
const FILE_PERIOD = 2 // 0-based

// —— engine.ts 总线链（冻结源码 v0.2.16 复刻；行号引自 src/game/audio/engine.ts）——
const MASTER_GAIN = 0.9 // engine.ts:21
const MASTER_LOWPASS = 8000 // engine.ts:22
const MUSIC_GAIN = 0.32 // engine.ts:23
const SFX_GAIN = 0.85 // engine.ts:24
const REVERB_SEND = 0.32 // engine.ts:25
const REVERB_RETURN = 0.45 // engine.ts:26

const state = { done: false, error: '', progress: '', sounds: [] }
window.__BAKE__ = state

/** engine.ts:79-108 `createImpulse` 逐行照抄（闭包的 ctx 变成参数；种子与算法不动） */
function createImpulse(ctx, seconds) {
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

/** engine.ts:135-148：master(0.9) → 低通 8k → 压缩器 → destination */
function buildMaster(ctx) {
  const master = ctx.createGain()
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
  return master
}

/**
 * engine.ts:150-167（musicBus / reverbSend / convolver / reverbReturn）+ startTrack 的 dry/wet。
 * dry/wet 的 fade 是运行时换季用的，烘焙恒 1；混响时间按季节风格表（engine setReverbTime 同值）。
 */
function musicGraph(ctx, reverbSeconds) {
  const master = buildMaster(ctx)
  const musicBus = ctx.createGain()
  musicBus.gain.value = MUSIC_GAIN
  musicBus.connect(master)
  const reverbSend = ctx.createGain()
  reverbSend.gain.value = REVERB_SEND
  const convolver = ctx.createConvolver()
  convolver.buffer = createImpulse(ctx, reverbSeconds)
  const reverbReturn = ctx.createGain()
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
  const dry = ctx.createGain()
  dry.gain.value = 1
  dry.connect(musicBus)
  const wet = ctx.createGain()
  wet.gain.value = 1
  wet.connect(reverbSend)
  return { dry, wet }
}

/** engine.ts:152-155：sfx 直上 sfxBus（音效无混响送出，scheduleNote 的 wet 传 null） */
function sfxGraph(ctx) {
  const master = buildMaster(ctx)
  const sfxBus = ctx.createGain()
  sfxBus.gain.value = SFX_GAIN
  sfxBus.connect(master)
  return { bus: sfxBus }
}

/** 16-bit PCM WAV，music 文件带 smpl 循环点（整文件正向无限循环） */
function encodeWav16(channels, sampleRate, loop) {
  const numCh = channels.length
  const frames = channels[0].length
  const dataBytes = frames * numCh * 2
  const smplBytes = loop ? 8 + 60 : 0 // chunk 头 8 + 体 60
  // RIFF(12) + fmt(24) + smpl + data 头(8)
  const buffer = new ArrayBuffer(12 + 24 + smplBytes + 8 + dataBytes)
  const view = new DataView(buffer)
  let offset = 0
  const ascii = (text) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset++, text.charCodeAt(i))
  }
  const u32 = (value) => {
    view.setUint32(offset, value, true)
    offset += 4
  }
  const u16 = (value) => {
    view.setUint16(offset, value, true)
    offset += 2
  }
  ascii('RIFF')
  u32(buffer.byteLength - 8)
  ascii('WAVE')
  ascii('fmt ')
  u32(16)
  u16(1) // PCM
  u16(numCh)
  u32(sampleRate)
  u32(sampleRate * numCh * 2) // 字节率
  u16(numCh * 2) // 块对齐
  u16(16) // 位深
  if (loop) {
    ascii('smpl')
    u32(36 + 24)
    u32(0) // dwManufacturer
    u32(0) // dwProduct
    u32(Math.round(1e9 / sampleRate)) // dwSamplePeriod（ns）
    u32(60) // dwMIDIUnityNote
    u32(0) // dwMIDIPitchFraction
    u32(0) // dwSMPTEFormat
    u32(0) // dwSMPTEOffset
    u32(1) // cSampleLoops
    u32(0) // cbSamplerData
    u32(0) // dwIdentifier
    u32(0) // dwType：0 = 正向循环
    u32(loop.startFrames) // dwStart（含）
    u32(loop.endFrames - 1) // dwEnd：RIFF 约定含尾帧，manifest 里是半开区间
    u32(0) // dwFraction
    u32(0) // dwPlayCount：0 = 无限
  }
  ascii('data')
  u32(dataBytes)
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < numCh; c++) {
      const x = Math.max(-1, Math.min(1, channels[c][i]))
      view.setInt16(offset, Math.round(x < 0 ? x * 32768 : x * 32767), true)
      offset += 2
    }
  }
  return new Uint8Array(buffer)
}

function levels(channels) {
  let peak = 0
  let sum = 0
  let count = 0
  for (const data of channels) {
    for (let i = 0; i < data.length; i++) {
      const v = Math.abs(data[i])
      if (v > peak) peak = v
      sum += data[i] * data[i]
      count++
    }
  }
  return { peak, rms: Math.sqrt(sum / Math.max(1, count)) }
}

/** 两个立体声缓冲在头/尾窗口内的最大逐样本差 */
function maxOf(a, b, window, head) {
  let max = 0
  const from = head ? 0 : a[0].length - window
  for (let c = 0; c < 2; c++) {
    for (let i = from; i < from + window; i++) {
      const d = Math.abs(a[c][i] - b[c][i])
      if (d > max) max = d
    }
  }
  return max
}

/** 16 小节循环窗口：取本季曲子第一段 role 'a' 的前 16 小节（四季都恰好整数个和弦周期）；
 * festival=true 是节庆版（更快、打击更密，music.ts setFestival 同款） */
function planWindow(season, festival = false) {
  const piece = planSeasonPiece(SEED, season, YEAR, PIECE_INDEX, festival)
  const style = SEASON_STYLES[season]
  const step = 60 / piece.bpm / 4 // 秒/步，同 music.ts secondsPerStep
  let barStart = 0
  let acc = 0
  for (const section of style.form) {
    if (section.role === 'a') {
      barStart = acc
      break
    }
    acc += section.bars
  }
  const bars = piece.bars.filter((bar) => bar.index >= barStart && bar.index < barStart + LOOP_BARS)
  if (bars.length !== LOOP_BARS) {
    throw new Error(`${season}: 取到 ${bars.length} 小节，期望 ${LOOP_BARS}`)
  }
  return { piece, style, step, barStart, bars }
}

async function renderMusic(season, festival = false) {
  const { piece, style, step, barStart, bars } = planWindow(season, festival)
  // 周期帧数对齐 128（渲染量子），音符保持乐谱精确时刻：
  // Chrome 的 pitchDrop 频率滑音按渲染块 ZOH 渲染、整数帧起点对块相位敏感（probe 实证：
  // 同块相位远距渲染逐位相同，错相位可达 -22dBFS）。周期 ≡0 (mod 128) 让各周期块相位恒定。
  // 实测（ADR-005 §4）：此配置环点衔接位级干净（春头 0.5s 差 0、头 6s 1 LSB）；
  // 换 4096 对齐 + 步长反推（均匀速度差 0.09%）反而把春的环点弄到 -38dBFS，故弃。
  const periodFrames = Math.round((LOOP_BARS * STEPS_PER_BAR * step * SR) / 128) * 128
  const periodSeconds = periodFrames / SR
  const ctx = new OfflineAudioContext(2, periodFrames * PERIODS, SR)
  const { dry, wet } = musicGraph(ctx, style.reverbSeconds)
  for (let k = 0; k < PERIODS; k++) {
    const shift = k * periodSeconds
    for (const bar of bars) {
      for (const note of bar.notes) {
        const at = (note.startStep - barStart * STEPS_PER_BAR) * step + shift
        scheduleNote(ctx, dry, wet, note.voice, note.midi, at, note.lengthSteps * step, note.velocity)
      }
    }
  }
  const rendered = await ctx.startRendering()
  const both = [rendered.getChannelData(0), rendered.getChannelData(1)]
  const slice = (from) => both.map((data) => data.slice(from, from + periodFrames))
  const file = slice(FILE_PERIOD * periodFrames)
  const next = slice((FILE_PERIOD + 1) * periodFrames)
  if (new URLSearchParams(location.search).get('debug') === '1') {
    // 调试：把音符表也发出去，供差分定位
    const noteList = []
    for (const bar of bars) {
      for (const note of bar.notes) {
        noteList.push({
          voice: note.voice,
          midi: note.midi,
          relStep: note.startStep - barStart * STEPS_PER_BAR,
          frame: (note.startStep - barStart * STEPS_PER_BAR) * step * SR,
        })
      }
    }
    await fetch(`/bake-write?name=debug.${season}.notes.json`, {
      method: 'POST',
      body: JSON.stringify(noteList),
    })
    // 调试：把每个周期的原始渲染也 POST 出去（带 .p<k> 后缀），供差分定位
    for (let k = 0; k < PERIODS; k++) {
      const wav = encodeWav16(slice(k * periodFrames), SR, null)
      await fetch(`/bake-write?name=debug.${season}.p${k + 1}.wav`, { method: 'POST', body: wav })
    }
  }
  // 稳态指标：第 3 与第 4 周期逐样本差。≈0 说明周期信号已稳，循环文件无缝。
  let seamMax = 0
  let seamSum = 0
  for (let c = 0; c < 2; c++) {
    for (let i = 0; i < periodFrames; i++) {
      const d = Math.abs(file[c][i] - next[c][i])
      if (d > seamMax) seamMax = d
      seamSum += d * d
    }
  }
  return {
    channels: file,
    levels: levels(file),
    seam: {
      maxAbs: seamMax,
      rms: Math.sqrt(seamSum / (2 * periodFrames)),
      dbfs: seamMax > 0 ? 20 * Math.log10(seamMax) : -Infinity,
      // 环点衔接 = 头 6s 差（循环自播放，唯一听得见的接缝风险在环点）；尾 6s 是中环内容仅作参考
      wrapHead6s: maxOf(file, next, 6 * SR, true),
      wrapTail6s: maxOf(file, next, 6 * SR, false),
    },
    score: {
      season,
      seed: SEED,
      year: YEAR,
      pieceIndex: PIECE_INDEX,
      transposition: piece.shift,
      bpm: piece.bpm,
      loopBars: LOOP_BARS,
      windowBarStart: barStart,
      pieceBars: piece.bars.length,
      reverbSeconds: style.reverbSeconds,
      loopFrames: periodFrames,
      loopFramesIdeal: LOOP_BARS * STEPS_PER_BAR * step * SR,
      quantumAligned: 128,
    },
  }
}

async function renderCue(notes, label) {
  const last = notes.reduce((max, note) => Math.max(max, note.at + note.duration), 0)
  const frames = Math.ceil((last + 1.2) * SR) // 余量：释音 + 压缩器 release
  const ctx = new OfflineAudioContext(1, frames, SR)
  const { bus } = sfxGraph(ctx)
  const sfxBoost = 1.2 // 用户 2026-12-13 音量 +20% 拍板（SFX 播放链已满幅，烘进 WAV）
  const start = 0.01 // sfx.ts:147 playNotes 的起点
  for (const note of notes) {
    scheduleNote(ctx, bus, null, note.voice, note.midi, start + note.at, note.duration, note.velocity * sfxBoost)
  }
  const rendered = await ctx.startRendering()
  const data = rendered.getChannelData(0)
  // 裁尾：-60dBFS 以下算静音；留 50ms，至少 200ms
  let lastLoud = 0
  for (let i = data.length - 1; i >= 0; i--) {
    if (Math.abs(data[i]) > 0.001) {
      lastLoud = i
      break
    }
  }
  const end = Math.min(data.length, Math.max(Math.ceil(0.2 * SR), lastLoud + Math.round(0.05 * SR)))
  const file = [data.slice(0, end)]
  return {
    channels: file,
    levels: levels(file),
    score: { cue: label, noteCount: notes.length },
  }
}

const jobs = []
for (const season of ['spring', 'summer', 'autumn', 'winter']) {
  jobs.push({ name: `music.${season}`, kind: 'music', run: () => renderMusic(season) })
}
// P6.1 增量：节庆版配乐（engine setFestival）+ 环境音四层样本（ambience.ts 音色复刻）
for (const season of ['spring', 'summer', 'autumn', 'winter']) {
  jobs.push({ name: `music.festival.${season}`, kind: 'music', run: () => renderMusic(season, true) })
}
jobs.push({ name: 'ambience.rain', kind: 'ambience', loop: true, run: () => renderAmbienceBed('rain') })
jobs.push({ name: 'ambience.wind', kind: 'ambience', loop: true, run: () => renderAmbienceBed('wind') })
for (let variant = 1; variant <= 3; variant++) {
  jobs.push({ name: `ambience.bird.${variant}`, kind: 'ambience', run: () => renderAmbienceChirp('bird', variant) })
  jobs.push({ name: `ambience.insect.${variant}`, kind: 'ambience', run: () => renderAmbienceChirp('insect', variant) })
}
for (const [cue, notes] of Object.entries(UI_NOTES)) {
  jobs.push({ name: `sfx.${cue}`, kind: 'sfx', run: () => renderCue(notes, cue) })
}
for (const [building, notes] of Object.entries(BUILDING_SELECT_CUES)) {
  jobs.push({
    name: `sfx.select.${building}`,
    kind: 'sfx',
    run: () => renderCue(notes, `select:${building}`),
  })
}

/**
 * 环境音循环床（P6.1）：rain = 白噪 → 高通 800；wind = 白噪 → 低通 420（滤波
 * 频率带 0.07Hz 慢摆）——ambience.ts 的噪声层链逐节复刻；首尾 100ms 等功率
 * 交叉淡化缝合，循环无咔哒。总增益 0.12 与层增益不烘进样本（Go Mixer 侧乘）。
 */
async function renderAmbienceBed(kind) {
  const seconds = 10
  const frames = Math.ceil(seconds * SR)
  const ctx = new OfflineAudioContext(1, frames, SR)
  const noise = ctx.createBuffer(1, Math.floor(SR * 2), SR)
  const data = noise.getChannelData(0)
  const rng = mulberry32(mixSeed(0x9e3779b9, 1)) // ambience.ts noiseBufferFor 同款种子
  if (kind === 'wind') {
    // 风床音色改良（P6 实机拍板，有意偏差）：白噪→粉噪（低频厚高频柔，更像风
    // "呼"不像"沙"）+ 两节低通 24dB/oct 砍泄漏毛刺——TS 是白噪单节低通，安静环境显沙
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
    for (let i = 0; i < data.length; i++) {
      const white = rng() * 2 - 1
      b0 = 0.99886 * b0 + white * 0.0555179
      b1 = 0.99332 * b1 + white * 0.0750759
      b2 = 0.969 * b2 + white * 0.153852
      b3 = 0.8665 * b3 + white * 0.3104856
      b4 = 0.55 * b4 + white * 0.5329522
      b5 = -0.7616 * b5 - white * 0.016898
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11
      b6 = white * 0.115926
    }
  } else {
    for (let i = 0; i < data.length; i++) data[i] = rng() * 2 - 1 // 雨：白噪（TS 同款，A 拍板保持）
  }
  const source = ctx.createBufferSource()
  source.buffer = noise
  source.loop = true
  const filter = ctx.createBiquadFilter()
  const filter2 = ctx.createBiquadFilter()
  if (kind === 'rain') {
    filter.type = 'highpass'
    filter.frequency.value = 800 // RAIN_HIGHPASS（单节，TS 同款）
  } else {
    filter.type = 'lowpass'
    filter.frequency.value = 420 // WIND_LOWPASS
    filter2.type = 'lowpass'
    filter2.frequency.value = 420 // 第二节：24dB/oct
    const wobble = ctx.createOscillator()
    wobble.frequency.value = 0.07 // WIND_WOBBLE_HZ
    const depth = ctx.createGain()
    depth.gain.value = 420 * 0.4 // WIND_LOWPASS * 0.4
    wobble.connect(depth)
    depth.connect(filter.frequency)
    depth.connect(filter2.frequency)
    wobble.start()
  }
  source.connect(filter)
  if (kind === 'rain') {
    filter.connect(ctx.destination)
  } else {
    filter.connect(filter2)
    filter2.connect(ctx.destination)
  }
  source.start()
  const rendered = await ctx.startRendering()
  const out = rendered.getChannelData(0)
  // P6 修：增益物理封顶烘进 WAV（TS 全链 TRIM × AMB_GAIN × SFX_GAIN × MASTER_GAIN），
  // 播放侧只乘层系数——渐变失控也不会炸耳（实机沙沙声教训）
  const trim = kind === 'rain' ? 0.15 : 0.2
  const bakedGain = trim * 0.12 * 0.85 * 0.9
  for (let i = 0; i < out.length; i++) out[i] *= bakedGain
  // 首尾 100ms 等功率 crossfade 缝合：头段 = 头×√t + 尾×√(1−t)，循环无咔哒
  const fade = Math.round(0.1 * SR)
  for (let i = 0; i < fade; i++) {
    const t = i / fade
    out[i] = out[i] * Math.sqrt(t) + out[frames - fade + i] * Math.sqrt(1 - t)
  }
  return { channels: [out], levels: levels([out]), score: { kind, seconds } }
}

/**
 * 环境音单声（P6.1）：bird = 正弦 2400→3400Hz 上滑啁啾串 2-4 啁（间隔 0.13s）；
 * insect = 三角波 3300-3600Hz 短唧——ambience.ts chirpAt/insectChirp 音色复刻。
 * variant 换 rng 盐出变体；裁尾同 renderCue（-60dBFS 静音、留 50ms、至少 200ms）。
 */
async function renderAmbienceChirp(kind, variant) {
  const rng = mulberry32(mixSeed(0x9e3779b9, 100 + variant))
  const events = []
  if (kind === 'bird') {
    const count = Math.floor(2 + rng() * 3) // BIRD_CHIRPS 2~4
    for (let i = 0; i < count; i++) {
      events.push({ at: 0.02 + i * 0.13, from: 2400 + rng() * 600, to: 3400 + rng() * 700 })
    }
  } else {
    events.push({ at: 0.02, from: 3300 + rng() * 300, to: 0 })
  }
  const last = events[events.length - 1].at + 0.2
  const frames = Math.ceil(last * SR)
  const ctx = new OfflineAudioContext(1, frames, SR)
  const gain0 = ctx.createGain()
  gain0.connect(ctx.destination)
  for (const ev of events) {
    const osc = ctx.createOscillator()
    osc.type = kind === 'bird' ? 'sine' : 'triangle'
    const gain = ctx.createGain()
    if (kind === 'bird') {
      osc.frequency.setValueAtTime(ev.from, ev.at)
      osc.frequency.exponentialRampToValueAtTime(ev.to, ev.at + 0.06)
      gain.gain.setValueAtTime(0, ev.at)
      gain.gain.linearRampToValueAtTime(0.38, ev.at + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.001, ev.at + 0.11)
      osc.start(ev.at)
      osc.stop(ev.at + 0.14)
    } else {
      osc.frequency.setValueAtTime(ev.from, ev.at)
      gain.gain.setValueAtTime(0, ev.at)
      gain.gain.linearRampToValueAtTime(0.15, ev.at + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.001, ev.at + 0.07)
      osc.start(ev.at)
      osc.stop(ev.at + 0.1)
    }
    osc.connect(gain)
    gain.connect(gain0)
  }
  const rendered = await ctx.startRendering()
  const data = rendered.getChannelData(0)
  const bakedGain = 0.12 * 0.85 * 0.9 // TS 总线链（AMB_GAIN×SFX_GAIN×MASTER_GAIN）
  for (let i = 0; i < data.length; i++) data[i] *= bakedGain
  let lastLoud = 0
  for (let i = data.length - 1; i >= 0; i--) {
    if (Math.abs(data[i]) > 0.001) {
      lastLoud = i
      break
    }
  }
  const end = Math.min(data.length, Math.max(Math.ceil(0.2 * SR), lastLoud + Math.round(0.05 * SR)))
  return { channels: [data.slice(0, end)], levels: levels([data]), score: { kind, variant, events: events.length } }
}

const probeNotes = []

/**
 * ?probe=1：机制验证——conga（pitchDrop 频率滑音）在不同「渲染量子相位」下的渲染。
 * A–F 同相位远距系列（δ 全是 128 的倍数 → 帧号 mod 128 相同）：差 ≈0 → 与绝对时间无关；
 * G/H/I 与 B 同类远距但帧号 mod 128 偏 +64/+16/+1：差显著 → 依赖 128 帧渲染块的
 * ZOH 网格相位（实证值见 ADR-005 §4：−21.9/−31.8/−55.7dBFS）。
 */
async function runProbe() {
  const sr = SR
  const q = 128
  const f0 = 1000000
  const marks = {
    // 标记之间隔 ≥4s 不重叠；δ 逐级减半测量子网格真值（同 mod 128 → 逐位相同）
    A: f0,
    B: f0 + 2048000 + 2048,
    C: f0 + 2 * 2048000 + 1024,
    D: f0 + 3 * 2048000 + 512,
    E: f0 + 4 * 2048000 + 256,
    F: f0 + 5 * 2048000 + 128,
    // 错相位对照：远距 + 帧号 mod 128 偏 +64/+16/+1
    G: f0 + 6 * 2048000 + 2048 + 64,
    H: f0 + 7 * 2048000 + 2048 + 16,
    I: f0 + 8 * 2048000 + 2048 + 1,
  }
  const ctx = new OfflineAudioContext(2, marks.I + 4 * sr, sr)
  const { dry, wet } = musicGraph(ctx, 1.8)
  for (const frame of Object.values(marks)) {
    scheduleNote(ctx, dry, wet, 'conga', 0, frame / sr, 60 / 92 / 4, 0.34)
  }
  const rendered = await ctx.startRendering()
  const win = (frame) => [0, 1].map((c) => rendered.getChannelData(c).slice(frame, frame + Math.round(1.5 * sr)))
  const cmp = (label, x, y) => {
    const a = win(x)
    const b = win(y)
    let maxAbs = 0
    let sum = 0
    for (let c = 0; c < 2; c++) {
      for (let i = 0; i < a[0].length; i++) {
        const d = Math.abs(a[c][i] - b[c][i])
        if (d > maxAbs) maxAbs = d
        sum += d * d
      }
    }
    return [label, { maxAbs, rms: Math.sqrt(sum / (2 * a[0].length)) }]
  }
  const report = Object.fromEntries([
    cmp('δ=2048 同相位', marks.A, marks.B),
    cmp('δ=1024 同相位', marks.A, marks.C),
    cmp('δ=512 同相位', marks.A, marks.D),
    cmp('δ=256 同相位', marks.A, marks.E),
    cmp('δ=128 同相位', marks.A, marks.F),
    cmp('+64 帧错相位', marks.B, marks.G),
    cmp('+16 帧错相位', marks.B, marks.H),
    cmp('+1 帧错相位', marks.B, marks.I),
  ])
  state.sounds.push({ probe: report })
  return report
}

try {
  if (new URLSearchParams(location.search).get('probe') === '1') {
    await runProbe()
    state.done = true
  } else {
    const only = new URLSearchParams(location.search).get('only')
    const wanted = only === null ? null : new Set(only.split(','))
    for (const job of jobs) {
      if (wanted !== null && !wanted.has(job.name)) continue
    state.progress = job.name
    console.log(`[bake] 渲染 ${job.name} …`)
      const { channels, levels: lv, seam, score } = await job.run()
      const loop = job.kind === 'music' ? { startFrames: 0, endFrames: channels[0].length } : null
      const wav = encodeWav16(channels, SR, loop)
      const res = await fetch(`/bake-write?name=${encodeURIComponent(job.name)}.wav`, {
        method: 'POST',
        body: wav,
      })
      if (!res.ok) throw new Error(`落盘 ${job.name} 失败：HTTP ${res.status}`)
      state.sounds.push({
        name: job.name,
        file: `${job.name}.wav`,
        kind: job.kind,
        channels: channels.length,
        sampleRate: SR,
        frames: channels[0].length,
        durationSeconds: Number((channels[0].length / SR).toFixed(6)),
        loop,
        gain: 1,
        peak: Number(lv.peak.toFixed(6)),
        rms: Number(lv.rms.toFixed(6)),
        ...(seam ? { seam } : {}),
        score,
      })
      console.log(`[bake] ${job.name} 完成：${channels[0].length} 帧`)
    }
    state.progress = ''
    state.done = true
  }
} catch (error) {
  state.error = String((error && error.stack) || error)
  console.error('[bake] 失败：', state.error)
}
