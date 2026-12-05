/**
 * 界面音效：短促、干净、不占混响。
 *
 * `cueForNotice` 把气泡种类映射到 cue 与冷却；`playCue` 只负责排几个音符。
 */
import type { VoiceId } from './score/types'
import { scheduleNote } from './synth'

export type UiCue =
  | 'select-building'
  | 'notice-good'
  | 'notice-warn'
  | 'notice-bad'
  | 'toast'

export const UI_CUES: readonly UiCue[] = [
  'select-building',
  'notice-good',
  'notice-warn',
  'notice-bad',
  'toast',
]

export type NoticeKind = 'people' | 'gather' | 'blocked' | 'stalled' | 'shortage'

interface SfxNote {
  readonly voice: VoiceId
  readonly midi: number
  /** 相对这一条 cue 起点的秒数 */
  readonly at: number
  readonly duration: number
  readonly velocity: number
}

const CUES: Record<UiCue, readonly SfxNote[]> = {
  'select-building': [
    { voice: 'marimba', midi: 74, at: 0, duration: 0.12, velocity: 0.42 },
    { voice: 'marimba', midi: 81, at: 0.07, duration: 0.12, velocity: 0.34 },
  ],
  'notice-good': [
    { voice: 'marimba', midi: 74, at: 0, duration: 0.14, velocity: 0.34 },
    { voice: 'marimba', midi: 78, at: 0.08, duration: 0.14, velocity: 0.27 },
  ],
  'notice-warn': [
    { voice: 'wood', midi: 0, at: 0, duration: 0.06, velocity: 0.55 },
    { voice: 'wood', midi: 0, at: 0.09, duration: 0.06, velocity: 0.45 },
  ],
  'notice-bad': [
    { voice: 'bass', midi: 50, at: 0, duration: 0.12, velocity: 0.5 },
    { voice: 'bass', midi: 53, at: 0.06, duration: 0.12, velocity: 0.4 },
    { voice: 'wood', midi: 0, at: 0.02, duration: 0.05, velocity: 0.28 },
  ],
  toast: [
    { voice: 'vibes', midi: 76, at: 0, duration: 0.2, velocity: 0.3 },
    { voice: 'vibes', midi: 79, at: 0.08, duration: 0.2, velocity: 0.25 },
  ],
}

/** 同类冷却；采集类 500 ms，其余 150 ms */
export const UI_COOLDOWN_MS = 150
export const GATHER_COOLDOWN_MS = 500

export function cueForNotice(kind: NoticeKind): { cue: UiCue; cooldownMs: number } {
  switch (kind) {
    case 'people':
      return { cue: 'notice-good', cooldownMs: UI_COOLDOWN_MS }
    case 'gather':
      return { cue: 'notice-good', cooldownMs: GATHER_COOLDOWN_MS }
    case 'blocked':
    case 'stalled':
      return { cue: 'notice-warn', cooldownMs: UI_COOLDOWN_MS }
    case 'shortage':
      return { cue: 'notice-bad', cooldownMs: UI_COOLDOWN_MS }
  }
}

export function shouldPlayCue(
  now: number,
  lastAt: number | undefined,
  cooldownMs: number,
): boolean {
  return lastAt === undefined || now - lastAt >= cooldownMs / 1000
}

export function playCue(ctx: BaseAudioContext, destination: AudioNode, cue: UiCue): void {
  const start = ctx.currentTime + 0.01
  for (const note of CUES[cue]) {
    scheduleNote(
      ctx,
      destination,
      null,
      note.voice,
      note.midi,
      start + note.at,
      note.duration,
      note.velocity,
    )
  }
}
