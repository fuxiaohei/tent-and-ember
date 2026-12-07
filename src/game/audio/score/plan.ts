/**
 * 四季排曲：seed + 季节 + 年份 + 段序号 → 64 小节的事件表。
 *
 * 只做数据，不碰 AudioContext；播放器按小节取事件。
 * 同一组输入永远同一份结果，换 seed / 年份会换进行与动机。
 */
import { mixSeed, mulberry32 } from '@src/game/core/random'
import { SEASON_ORDER, type SeasonKind } from '@src/game/core/season'
import {
  SECTION_DENSITY,
  SEASON_STYLES,
  festivalStyleOf,
  SHIFT_CYCLE,
  STEPS_PER_BAR,
} from './style'
import type {
  ChordSpec,
  Motif,
  NoteEvent,
  NoteRange,
  ScoreBar,
  SeasonPiece,
  SeasonStyle,
  SectionRole,
} from './types'

const SCORE_SALT = 0x9e3779b9

interface Rng {
  float(): number
  chance(probability: number): boolean
  int(min: number, max: number): number
  pick<T>(values: readonly T[]): T
}

function createRng(seed: number): Rng {
  const next = mulberry32(seed)
  const float = (): number => next()
  return {
    float,
    chance: (probability) => float() < probability,
    int: (min, max) => min + Math.floor(float() * (max - min + 1)),
    pick: <T>(values: readonly T[]): T => values[Math.floor(float() * values.length)]!,
  }
}

const pcOf = (midi: number): number => ((midi % 12) + 12) % 12
const pitch = (tonic: number, offset: number): number => ((tonic + offset) % 12 + 12) % 12

/** 在音域里找离 preferred 最近的某个音高类 */
function pickInRange(pc: number, range: NoteRange, preferred: number): number {
  const target = Math.min(range[1], Math.max(range[0], Math.round(preferred)))
  const wanted = pcOf(pc)
  for (let distance = 0; distance <= 12; distance++) {
    const candidates = distance === 0 ? [target] : [target - distance, target + distance]
    for (const candidate of candidates) {
      if (candidate < range[0] || candidate > range[1]) continue
      if (pcOf(candidate) === wanted) return candidate
    }
  }
  for (let midi = range[0]; midi <= range[1]; midi++) {
    if (pcOf(midi) === wanted) return midi
  }
  return target
}

function clampToRange(midi: number, range: NoteRange): number {
  if (midi >= range[0] && midi <= range[1]) return midi
  const lower = midi + 12 * Math.ceil((range[0] - midi) / 12)
  const upper = midi - 12 * Math.ceil((midi - range[1]) / 12)
  const candidates = [lower, upper].filter((value) => value >= range[0] && value <= range[1])
  if (candidates.length === 0) return range[0]
  return candidates.reduce((best, value) =>
    Math.abs(value - midi) < Math.abs(best - midi) ? value : best,
  )
}

/** 同一个音级可能有几个八度：取离上一个音最近的那个，旋律不会每次跳回低八度 */
function closestInRange(midi: number, range: NoteRange, preferred: number): number {
  const candidates: number[] = []
  for (let value = midi; value <= range[1]; value += 12) {
    if (value >= range[0]) candidates.push(value)
  }
  for (let value = midi - 12; value >= range[0]; value -= 12) {
    if (value <= range[1]) candidates.push(value)
  }
  if (candidates.length === 0) return clampToRange(midi, range)
  return candidates.reduce((best, value) =>
    Math.abs(value - preferred) < Math.abs(best - preferred) ? value : best,
  )
}

/** 和弦在某个音域里的排列：根 / 三 / 五 / 七按顺序往上铺 */
function voicing(tonic: number, chord: ChordSpec, range: NoteRange, count: number): number[] {
  const pcs = chord.offsets
    .slice(0, Math.max(1, Math.min(count, chord.offsets.length)))
    .map((offset) => pitch(tonic, offset))
  const center = (range[0] + range[1]) / 2
  const out: number[] = []
  for (let index = 0; index < pcs.length; index++) {
    let midi = pickInRange(pcs[index]!, range, center + (index - (pcs.length - 1) / 2) * 3)
    while (out.includes(midi) && midi + 12 <= range[1]) midi += 12
    out.push(midi)
  }
  return out.sort((left, right) => left - right)
}

function nearestChordTone(
  midi: number,
  tonic: number,
  chord: ChordSpec,
  range: NoteRange,
): number {
  let best = midi
  let bestDistance = Number.POSITIVE_INFINITY
  for (const offset of chord.offsets) {
    const candidate = pickInRange(pitch(tonic, offset), range, midi)
    const distance = Math.abs(candidate - midi)
    if (distance < bestDistance) {
      best = candidate
      bestDistance = distance
    }
  }
  return best
}

function degreeMidi(tonic: number, scale: readonly number[], degree: number): number {
  const length = scale.length
  const octave = Math.floor(degree / length)
  const index = ((degree % length) + length) % length
  return tonic + octave * 12 + scale[index]!
}

function padForBar(
  style: SeasonStyle,
  tonic: number,
  chord: ChordSpec,
  barIndex: number,
): NoteEvent[] {
  const range: NoteRange = [style.ranges.pad[0], style.ranges.pad[1]]
  const notes = voicing(tonic, chord, range, Math.min(3, chord.offsets.length))
  const length = style.chordBars * STEPS_PER_BAR - 1
  return notes.map((midi) => ({
    voice: 'pad',
    midi,
    startStep: barIndex * STEPS_PER_BAR,
    lengthSteps: length,
    velocity: 0.24,
  }))
}

function bassForBar(
  style: SeasonStyle,
  tonic: number,
  chord: ChordSpec,
  barIndex: number,
): NoteEvent[] {
  const range: NoteRange = [style.ranges.bass[0], style.ranges.bass[1]]
  const rootPc = pitch(tonic, chord.offsets[0]!)
  const root = pickInRange(rootPc, range, range[0] + 2)
  const out: NoteEvent[] = []
  for (const step of style.bassPattern) {
    const tone = Math.min(step.tone, chord.offsets.length - 1)
    const notePc = pitch(tonic, chord.offsets[tone]!)
    const preferred = tone === 0 ? root : root + (tone === 2 ? 7 : tone === 1 ? 4 : 10)
    out.push({
      voice: 'bass',
      midi: pickInRange(notePc, range, preferred),
      startStep: barIndex * STEPS_PER_BAR + step.step,
      lengthSteps: step.length,
      velocity: 0.5,
    })
  }
  return out
}

function arpForBar(
  style: SeasonStyle,
  tonic: number,
  chord: ChordSpec,
  barIndex: number,
): NoteEvent[] {
  const notes = voicing(tonic, chord, style.ranges.arp, Math.min(3, chord.offsets.length))
  const out: NoteEvent[] = []
  for (let index = 0; index < style.arpSteps.length; index++) {
    const step = style.arpSteps[index]!
    const tone = style.arpPattern[(index + barIndex) % style.arpPattern.length]!
    out.push({
      voice: style.arp,
      midi: notes[tone % notes.length]!,
      startStep: barIndex * STEPS_PER_BAR + step,
      lengthSteps: style.season === 'summer' ? 1 : 2,
      velocity: 0.32 + (index % 2 === 0 ? 0.04 : 0),
    })
  }
  return out
}

function melodyForBar(
  style: SeasonStyle,
  tonic: number,
  chord: ChordSpec,
  barIndex: number,
  barInPhrase: number,
  motif: Motif,
  preferred: number,
  rng: Rng,
): { notes: NoteEvent[]; lastMidi: number } {
  let notes = motif
  let degreeShift = 0
  let forceEnd = false
  if (barInPhrase === 1) {
    degreeShift = rng.pick([-1, 1])
    forceEnd = true
  } else if (barInPhrase === 2) {
    notes = motif.slice(0, Math.max(2, Math.ceil(motif.length / 2)))
  } else if (barInPhrase === 3) {
    notes = [
      { degree: rng.int(0, 4), steps: 12 },
      { degree: rng.int(0, 4), steps: 4 },
    ]
    forceEnd = true
  }

  const range: NoteRange = [style.ranges.lead[0], style.ranges.lead[1]]
  const out: NoteEvent[] = []
  let step = 0
  let previous = preferred
  for (let index = 0; index < notes.length; index++) {
    const note = notes[index]!
    const degree = Math.min(7, Math.max(0, note.degree + degreeShift))
    let midi = closestInRange(degreeMidi(tonic, style.scale, degree), range, previous)
    const strong = step % 8 === 0
    if (strong) {
      const snapped = nearestChordTone(midi, tonic, chord, range)
      if (Math.abs(snapped - midi) <= 2) midi = snapped
    }
    if (forceEnd && index === notes.length - 1) {
      midi = nearestChordTone(midi, tonic, chord, range)
    }
    previous = midi
    out.push({
      voice: style.lead,
      midi,
      startStep: barIndex * STEPS_PER_BAR + step,
      lengthSteps: note.steps,
      velocity: strong ? 0.62 : 0.55,
    })
    step += note.steps
    if (step >= STEPS_PER_BAR) break
  }
  return { notes: out, lastMidi: previous }
}

function percussionForBar(
  style: SeasonStyle,
  barIndex: number,
  role: SectionRole,
  boost = 1,
): NoteEvent[] {
  const density = SECTION_DENSITY[role] * boost
  const out: NoteEvent[] = []
  for (const pattern of style.percussion) {
    if (density < pattern.minDensity) continue
    for (const step of pattern.steps) {
      out.push({
        voice: pattern.voice,
        midi: 0,
        startStep: barIndex * STEPS_PER_BAR + step,
        lengthSteps: 1,
        velocity: pattern.velocity * (step % 2 === 0 ? 1 : 0.82),
      })
    }
  }
  return out
}

function accentForBar(
  style: SeasonStyle,
  tonic: number,
  chord: ChordSpec,
  barIndex: number,
  barInSection: number,
  sectionBars: number,
): NoteEvent[] {
  const accent = style.accent
  if (accent === undefined) return []
  const wanted =
    (accent.at === 'start' && barInSection === 0) ||
    (accent.at === 'end' && barInSection === sectionBars - 1)
  if (!wanted) return []
  let midi = 0
  if (accent.pitched) {
    const range = style.ranges.bell ?? style.ranges.lead
    midi = pickInRange(pitch(tonic, chord.offsets[0]!), range, range[0] + 4)
  }
  return [
    {
      voice: accent.voice,
      midi,
      startStep: barIndex * STEPS_PER_BAR + accent.step,
      lengthSteps: 1,
      velocity: accent.velocity,
    },
  ]
}

export function planSeasonPiece(
  seed: number,
  season: SeasonKind,
  year: number,
  pieceIndex: number,
  festival = false,
): SeasonPiece {
  const style = festival ? festivalStyleOf(SEASON_STYLES[season]) : SEASON_STYLES[season]
  const safeYear = Math.max(0, Math.floor(year))
  const safePiece = Math.max(0, Math.floor(pieceIndex))
  const rng = createRng(
    mixSeed(SCORE_SALT, seed, SEASON_ORDER.indexOf(season) + 1, safeYear, safePiece),
  )
  const shift = SHIFT_CYCLE[safePiece % SHIFT_CYCLE.length]!
  const tonic = style.tonic + shift
  const motif = style.motifs[(safeYear + safePiece) % style.motifs.length]!
  const totalBars = style.form.reduce((sum, section) => sum + section.bars, 0)

  const bars: ScoreBar[] = []
  let barIndex = 0
  let lastLeadMidi: number | null = null
  const leadCenter = (style.ranges.lead[0] + style.ranges.lead[1]) / 2
  for (const section of style.form) {
    const sectionProgression = style.progressions[section.progression]!
    for (let barInSection = 0; barInSection < section.bars; barInSection++) {
      const chord =
        sectionProgression.chords[
          Math.floor(barInSection / style.chordBars) % sectionProgression.chords.length
        ]!
      const chordStart = barInSection % style.chordBars === 0
      const notes: NoteEvent[] = []
      if (chordStart) notes.push(...padForBar(style, tonic, chord, barIndex))
      notes.push(...bassForBar(style, tonic, chord, barIndex))
      notes.push(...arpForBar(style, tonic, chord, barIndex))
      if (section.role === 'a' || section.role === 'b') {
        const melody = melodyForBar(
          style,
          tonic,
          chord,
          barIndex,
          barInSection % 4,
          motif,
          lastLeadMidi ?? leadCenter,
          rng,
        )
        notes.push(...melody.notes)
        lastLeadMidi = melody.lastMidi
      }
      notes.push(...percussionForBar(style, barIndex, section.role, festival ? 2 : 1))
      notes.push(
        ...accentForBar(style, tonic, chord, barIndex, barInSection, section.bars),
      )
      bars.push({ index: barIndex, notes })
      barIndex++
    }
  }

  const lastBar = bars[bars.length - 1]
  if (lastBar !== undefined) {
    const pedal = pickInRange(
      pitch(tonic, 0),
      style.ranges.pad,
      style.ranges.pad[0] + 7,
    )
    bars[bars.length - 1] = {
      ...lastBar,
      notes: [
        ...lastBar.notes,
        {
          voice: 'pad',
          midi: pedal,
          startStep: lastBar.index * STEPS_PER_BAR,
          lengthSteps: STEPS_PER_BAR + 8,
          velocity: 0.14,
        },
      ],
    }
  }

  return {
    season,
    year: safeYear,
    pieceIndex: safePiece,
    shift,
    bpm: style.bpm,
    bars,
    totalSteps: totalBars * STEPS_PER_BAR,
  }
}
