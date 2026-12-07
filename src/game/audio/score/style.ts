/**
 * 四季风格表：速度、调、进行、动机、曲式、音域、音色与混响。
 *
 * 数值来自 0.2.9-1 plan 的风格表；本版只做合成器，不读音频文件。
 * 这里全是数据，加一季 / 换一套进行只改这张表。
 */
import type { SeasonKind } from '@src/game/core/season'
import type {
  BassStep,
  ChordSpec,
  Motif,
  PercussionPattern,
  Progression,
  SeasonStyle,
  SectionPlan,
  SectionRole,
} from './types'

export const STEPS_PER_BAR = 16

/** 每段的移调周期：16 段一轮，±2 个半音 */
export const SHIFT_CYCLE = [0, 0, 0, 0, 2, 2, 2, 0, 0, 0, -2, -2, -2, 0, 0, 0] as const

/** 段落密度：打击与主奏按它加减 */
export const SECTION_DENSITY: Record<SectionRole, number> = {
  intro: 1,
  a: 2,
  b: 3,
  c: 1,
  outro: 1,
}

const chord = (name: string, ...offsets: number[]): ChordSpec => ({ name, offsets })
const progression = (name: string, ...chords: ChordSpec[]): Progression => ({ name, chords })

// —— 春 / 夏：D 大调 ——

const D_MAJOR = [0, 2, 4, 5, 7, 9, 11] as const
const SPRING_I = chord('D', 0, 4, 7)
const SPRING_V = chord('A', 7, 11, 14)
const SPRING_VI = chord('Bm', 9, 12, 16)
const SPRING_IV = chord('G', 5, 9, 12)

const SPRING_HOPE = progression('I–V–vi–IV', SPRING_I, SPRING_V, SPRING_VI, SPRING_IV)
const SPRING_GROW = progression('I–IV–V–I', SPRING_I, SPRING_IV, SPRING_V, SPRING_I)

const SPRING_MOTIFS: readonly [Motif, Motif] = [
  [
    { degree: 0, steps: 4 },
    { degree: 2, steps: 2 },
    { degree: 4, steps: 2 },
    { degree: 5, steps: 4 },
    { degree: 4, steps: 2 },
    { degree: 2, steps: 2 },
  ],
  [
    { degree: 0, steps: 2 },
    { degree: 2, steps: 2 },
    { degree: 4, steps: 4 },
    { degree: 2, steps: 2 },
    { degree: 4, steps: 2 },
    { degree: 5, steps: 4 },
  ],
]

const SUMMER_SUN = progression('I–IV–V–I', SPRING_I, SPRING_IV, SPRING_V, SPRING_I)
const SUMMER_PARTY = progression('I–V–vi–IV', SPRING_I, SPRING_V, SPRING_VI, SPRING_IV)

const SUMMER_MOTIFS: readonly [Motif, Motif] = [
  [
    { degree: 0, steps: 3 },
    { degree: 2, steps: 1 },
    { degree: 4, steps: 2 },
    { degree: 2, steps: 2 },
    { degree: 5, steps: 4 },
    { degree: 4, steps: 2 },
    { degree: 2, steps: 2 },
  ],
  [
    { degree: 5, steps: 4 },
    { degree: 4, steps: 2 },
    { degree: 2, steps: 2 },
    { degree: 4, steps: 4 },
    { degree: 2, steps: 2 },
    { degree: 0, steps: 2 },
  ],
]

// —— 秋：D 多利亚 ——

const D_DORIAN = [0, 2, 3, 5, 7, 9, 10] as const
const AUTUMN_I7 = chord('Dm7', 0, 3, 7, 10)
const AUTUMN_IV = chord('G', 5, 9, 12)
const AUTUMN_BVII = chord('Cmaj7', 10, 14, 17, 21)
const AUTUMN_V7 = chord('Am7', 7, 10, 14, 17)
const AUTUMN_III = chord('Fmaj7', 3, 7, 10, 14)

const AUTUMN_LEAVES = progression('i7–IV–bVII–v7', AUTUMN_I7, AUTUMN_IV, AUTUMN_BVII, AUTUMN_V7)
const AUTUMN_WIND = progression(
  'IV–bVII–III–i7',
  AUTUMN_IV,
  AUTUMN_BVII,
  AUTUMN_III,
  AUTUMN_I7,
)

const AUTUMN_MOTIFS: readonly [Motif, Motif] = [
  [
    { degree: 7, steps: 4 },
    { degree: 6, steps: 2 },
    { degree: 5, steps: 2 },
    { degree: 4, steps: 4 },
    { degree: 3, steps: 2 },
    { degree: 2, steps: 2 },
  ],
  [
    { degree: 4, steps: 4 },
    { degree: 3, steps: 2 },
    { degree: 2, steps: 2 },
    { degree: 4, steps: 4 },
    { degree: 5, steps: 2 },
    { degree: 4, steps: 2 },
  ],
]

// —— 冬：C 大调，空五度 ——

const C_MAJOR = [0, 2, 4, 5, 7, 9, 11] as const
const WINTER_C5 = chord('C5', 0, 7)
const WINTER_A5 = chord('A5', 9, 16)
const WINTER_F5 = chord('F5', 5, 12)
const WINTER_E5 = chord('E5', 4, 11)
const WINTER_C7 = chord('Cmaj7', 0, 4, 7, 11)
const WINTER_EM7 = chord('Em7', 4, 7, 11, 14)
const WINTER_AM7 = chord('Am7', 9, 12, 16, 19)

const WINTER_EMPTY = progression('C5–A5–F5–E5', WINTER_C5, WINTER_A5, WINTER_F5, WINTER_E5)
const WINTER_WARM = progression('Cmaj7–Em7–Am7–Cmaj7', WINTER_C7, WINTER_EM7, WINTER_AM7, WINTER_C7)

const WINTER_MOTIFS: readonly [Motif, Motif] = [
  [
    { degree: 0, steps: 8 },
    { degree: 4, steps: 4 },
    { degree: 2, steps: 4 },
  ],
  [
    { degree: 4, steps: 6 },
    { degree: 2, steps: 4 },
    { degree: 0, steps: 6 },
  ],
]

const SPRING_FORM: readonly SectionPlan[] = [
  { role: 'intro', bars: 8, progression: 0 },
  { role: 'a', bars: 16, progression: 0 },
  { role: 'b', bars: 16, progression: 1 },
  { role: 'a', bars: 16, progression: 0 },
  { role: 'outro', bars: 8, progression: 0 },
]

const SUMMER_FORM: readonly SectionPlan[] = [
  { role: 'a', bars: 16, progression: 0 },
  { role: 'b', bars: 16, progression: 1 },
  { role: 'a', bars: 16, progression: 0 },
  { role: 'b', bars: 16, progression: 1 },
]

const AUTUMN_FORM: readonly SectionPlan[] = [
  { role: 'a', bars: 16, progression: 0 },
  { role: 'b', bars: 16, progression: 1 },
  { role: 'c', bars: 16, progression: 1 },
  { role: 'a', bars: 16, progression: 0 },
]

const WINTER_FORM: readonly SectionPlan[] = [
  { role: 'a', bars: 24, progression: 0 },
  { role: 'b', bars: 16, progression: 1 },
  { role: 'a', bars: 24, progression: 0 },
]

const SPRING_BASS: readonly BassStep[] = [
  { step: 0, tone: 0, length: 6 },
  { step: 6, tone: 2, length: 2 },
  { step: 8, tone: 0, length: 6 },
  { step: 14, tone: 1, length: 2 },
]

const SUMMER_BASS: readonly BassStep[] = [
  { step: 0, tone: 0, length: 4 },
  { step: 4, tone: 2, length: 4 },
  { step: 8, tone: 0, length: 4 },
  { step: 12, tone: 1, length: 4 },
]

const AUTUMN_BASS: readonly BassStep[] = [
  { step: 0, tone: 0, length: 7 },
  { step: 8, tone: 2, length: 7 },
]

const WINTER_BASS: readonly BassStep[] = [{ step: 0, tone: 0, length: 15 }]

const SPRING_PERCUSSION: readonly PercussionPattern[] = [
  { voice: 'shaker', steps: [0, 2, 4, 6, 8, 10, 12, 14], velocity: 0.2, minDensity: 2 },
  { voice: 'conga', steps: [0, 8], velocity: 0.34, minDensity: 2 },
]

const SUMMER_PERCUSSION: readonly PercussionPattern[] = [
  { voice: 'shaker', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], velocity: 0.18, minDensity: 2 },
  { voice: 'conga', steps: [0, 6, 8, 14], velocity: 0.32, minDensity: 2 },
  { voice: 'clap', steps: [4, 12], velocity: 0.28, minDensity: 3 },
  { voice: 'kick', steps: [0, 8], velocity: 0.3, minDensity: 2 },
]

const AUTUMN_PERCUSSION: readonly PercussionPattern[] = [
  { voice: 'wood', steps: [8, 14], velocity: 0.24, minDensity: 1 },
]

const WINTER_PERCUSSION: readonly PercussionPattern[] = []

/** 节庆版的加速比：同季风格、更快 */
const FESTIVAL_TEMPO = 1.18

/** 节庆版：同季风格、更快（打击更密在编曲那边加成） */
export function festivalStyleOf(style: SeasonStyle): SeasonStyle {
  return {
    ...style,
    bpm: Math.round(style.bpm * FESTIVAL_TEMPO),
    bpmRange: [
      Math.round(style.bpmRange[0] * FESTIVAL_TEMPO),
      Math.round(style.bpmRange[1] * FESTIVAL_TEMPO),
    ],
  }
}

export const SEASON_STYLES: Record<SeasonKind, SeasonStyle> = {
  spring: {
    season: 'spring',
    bpm: 92,
    bpmRange: [88, 96],
    tonic: 62,
    scale: D_MAJOR,
    chordBars: 2,
    progressions: [SPRING_HOPE, SPRING_GROW],
    form: SPRING_FORM,
    motifs: SPRING_MOTIFS,
    ranges: {
      bass: [36, 47],
      arp: [50, 64],
      lead: [62, 83],
      pad: [50, 69],
    },
    lead: 'flute',
    arp: 'harp',
    arpSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    arpPattern: [0, 1, 2, 1],
    bassPattern: SPRING_BASS,
    percussion: SPRING_PERCUSSION,
    accent: { voice: 'triangle', at: 'end', step: 14, velocity: 0.16, pitched: false },
    reverbSeconds: 1.8,
  },
  summer: {
    season: 'summer',
    bpm: 112,
    bpmRange: [108, 116],
    tonic: 62,
    scale: D_MAJOR,
    chordBars: 1,
    progressions: [SUMMER_SUN, SUMMER_PARTY],
    form: SUMMER_FORM,
    motifs: SUMMER_MOTIFS,
    ranges: {
      bass: [36, 47],
      arp: [50, 64],
      lead: [62, 83],
      pad: [50, 69],
    },
    lead: 'steel',
    arp: 'harp',
    arpSteps: [0, 2, 3, 6, 8, 10, 11, 14],
    arpPattern: [0, 2, 1, 2, 0, 1, 2, 1],
    bassPattern: SUMMER_BASS,
    percussion: SUMMER_PERCUSSION,
    reverbSeconds: 1.8,
  },
  autumn: {
    season: 'autumn',
    bpm: 76,
    bpmRange: [72, 80],
    tonic: 62,
    scale: D_DORIAN,
    chordBars: 2,
    progressions: [AUTUMN_LEAVES, AUTUMN_WIND],
    form: AUTUMN_FORM,
    motifs: AUTUMN_MOTIFS,
    ranges: {
      bass: [36, 47],
      arp: [50, 64],
      lead: [62, 83],
      pad: [50, 69],
    },
    lead: 'marimba',
    arp: 'harp',
    arpSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    arpPattern: [2, 1, 0, 1, 2, 1, 0, 1],
    bassPattern: AUTUMN_BASS,
    percussion: AUTUMN_PERCUSSION,
    reverbSeconds: 2.2,
  },
  winter: {
    season: 'winter',
    bpm: 64,
    bpmRange: [60, 68],
    tonic: 60,
    scale: C_MAJOR,
    chordBars: 2,
    progressions: [WINTER_EMPTY, WINTER_WARM],
    form: WINTER_FORM,
    motifs: WINTER_MOTIFS,
    ranges: {
      bass: [36, 45],
      arp: [57, 71],
      lead: [71, 84],
      pad: [48, 67],
      bell: [71, 83],
    },
    lead: 'vibes',
    arp: 'harp',
    arpSteps: [0, 8],
    arpPattern: [0, 1],
    bassPattern: WINTER_BASS,
    percussion: WINTER_PERCUSSION,
    accent: { voice: 'bell', at: 'start', step: 0, velocity: 0.2, pitched: true },
    reverbSeconds: 2.8,
  },
}

/** 风格表的曲式总小节数：都是 64 */
export const PIECE_BARS = SPRING_FORM.reduce((sum, section) => sum + section.bars, 0)
