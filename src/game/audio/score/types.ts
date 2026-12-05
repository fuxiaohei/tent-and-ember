/**
 * 配乐的数据形状：纯数据，不含 AudioContext / DOM。
 *
 * 一拍 = 一个小节 16 步（十六分音符）；事件都带绝对步数，调度层按小节取。
 */
import type { SeasonKind } from '@src/game/core/season'

export type VoiceId =
  | 'flute'
  | 'harp'
  | 'steel'
  | 'marimba'
  | 'vibes'
  | 'pad'
  | 'bass'
  | 'shaker'
  | 'conga'
  | 'clap'
  | 'kick'
  | 'wood'
  | 'triangle'
  | 'bell'
  | 'chime'

export type SectionRole = 'intro' | 'a' | 'b' | 'c' | 'outro'

export interface NoteEvent {
  readonly voice: VoiceId
  /** 打击乐不带音高，填 0 */
  readonly midi: number
  /** 这一段的绝对步数（从 0 起） */
  readonly startStep: number
  readonly lengthSteps: number
  readonly velocity: number
}

export interface ScoreBar {
  readonly index: number
  readonly section: SectionRole
  readonly chordName: string
  /** 只放「从这一小节开始」的事件；跨小节的延音留一条长事件 */
  readonly notes: readonly NoteEvent[]
}

export interface SeasonPiece {
  readonly season: SeasonKind
  readonly year: number
  readonly pieceIndex: number
  /** 这一段的移调：0 / +2 / -2 个半音 */
  readonly shift: number
  readonly bpm: number
  readonly bars: readonly ScoreBar[]
  readonly totalSteps: number
}

export interface ChordSpec {
  /** 显示名，如 Dm7 */
  readonly name: string
  /** 相对主音的半音偏移；第一个是根音 */
  readonly offsets: readonly number[]
}

export interface Progression {
  readonly name: string
  readonly chords: readonly ChordSpec[]
}

export interface SectionPlan {
  readonly role: SectionRole
  readonly bars: number
  /** 用风格表里的第几套进行 */
  readonly progression: 0 | 1
}

export interface MotifNote {
  /** 音级：0 = 主音，7 = 高八度主音 */
  readonly degree: number
  readonly steps: number
}

export type Motif = readonly MotifNote[]

export interface PercussionPattern {
  readonly voice: VoiceId
  readonly steps: readonly number[]
  readonly velocity: number
  /** 1 = 引子 / 尾 / 秋 C 段，2 = A，3 = B */
  readonly minDensity: number
}

export interface SectionAccent {
  readonly voice: VoiceId
  readonly at: 'start' | 'end'
  readonly step: number
  readonly velocity: number
  /** bell 这类有音高的点缀走音域，triangle 这类无音高的填 0 */
  readonly pitched: boolean
}

export type NoteRange = readonly [number, number]

export interface SeasonRanges {
  readonly bass: NoteRange
  readonly arp: NoteRange
  readonly lead: NoteRange
  readonly pad: NoteRange
  readonly bell?: NoteRange
}

export interface BassStep {
  /** 小节内第几步 */
  readonly step: number
  /** 取和弦的第几个音（0 根 / 1 三 / 2 五 / 3 七） */
  readonly tone: number
  readonly length: number
}

export interface SeasonStyle {
  readonly season: SeasonKind
  readonly bpm: number
  readonly bpmRange: NoteRange
  /** 基准主音 MIDI：D4 = 62，C4 = 60 */
  readonly tonic: number
  /** 相对主音的音阶半音表 */
  readonly scale: readonly number[]
  /** 一个和弦占几小节 */
  readonly chordBars: number
  readonly progressions: readonly [Progression, Progression]
  readonly form: readonly SectionPlan[]
  readonly motifs: readonly [Motif, Motif]
  readonly ranges: SeasonRanges
  readonly lead: VoiceId
  readonly arp: VoiceId
  readonly arpSteps: readonly number[]
  readonly arpPattern: readonly number[]
  readonly bassPattern: readonly BassStep[]
  readonly percussion: readonly PercussionPattern[]
  readonly accent?: SectionAccent
  readonly reverbSeconds: number
}
