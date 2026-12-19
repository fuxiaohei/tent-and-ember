/**
 * 界面音效：短促、干净、不占混响。
 *
 * `cueForNotice` 只给异常气泡 cue；正常 + 气泡静音。`playCue` 排提示，
 * `playBuildingCue` 按建筑排「选中」双音。
 */
import type { BuildingId } from '@src/game/core/hex/specimens'
import type { VoiceId } from './score/types'
import { scheduleNote } from './synth'

export type UiCue = 'notice-warn' | 'notice-bad' | 'toast'

export const UI_CUES: readonly UiCue[] = ['notice-warn', 'notice-bad', 'toast']

export type NoticeKind = 'people' | 'gather' | 'blocked' | 'stalled' | 'shortage'

interface SfxNote {
  readonly voice: VoiceId
  readonly midi: number
  /** 相对这一条 cue 起点的秒数 */
  readonly at: number
  readonly duration: number
  readonly velocity: number
}

export const UI_NOTES: Record<UiCue, readonly SfxNote[]> = {
  'notice-warn': [
    { voice: 'wood', midi: 0, at: 0, duration: 0.06, velocity: 0.5 },
    { voice: 'wood', midi: 0, at: 0.085, duration: 0.06, velocity: 0.4 },
    { voice: 'wood', midi: 0, at: 0.17, duration: 0.06, velocity: 0.3 },
  ],
  'notice-bad': [
    { voice: 'bass', midi: 50, at: 0, duration: 0.12, velocity: 0.4 },
    { voice: 'bass', midi: 50, at: 0.08, duration: 0.12, velocity: 0.34 },
    { voice: 'bass', midi: 50, at: 0.16, duration: 0.12, velocity: 0.28 },
    { voice: 'wood', midi: 0, at: 0.02, duration: 0.05, velocity: 0.18 },
  ],
  toast: [
    { voice: 'marimba', midi: 62, at: 0, duration: 0.1, velocity: 0.44 },
    { voice: 'marimba', midi: 62, at: 0.09, duration: 0.1, velocity: 0.38 },
    { voice: 'marimba', midi: 62, at: 0.18, duration: 0.1, velocity: 0.32 },
  ],
}

/** 每个建筑一条：两个马林巴主音 + 一个短重音 */
export const BUILDING_SELECT_CUES: Record<BuildingId, readonly SfxNote[]> = {
  'base-camp': [
    { voice: 'marimba', midi: 74, at: 0, duration: 0.11, velocity: 0.3 },
    { voice: 'marimba', midi: 81, at: 0.06, duration: 0.12, velocity: 0.24 },
    { voice: 'wood', midi: 0, at: 0, duration: 0.045, velocity: 0.16 },
  ],
  'grand-camp': [
    { voice: 'marimba', midi: 74, at: 0, duration: 0.11, velocity: 0.3 },
    { voice: 'marimba', midi: 83, at: 0.06, duration: 0.12, velocity: 0.24 },
    { voice: 'wood', midi: 0, at: 0, duration: 0.045, velocity: 0.2 },
  ],
  'great-camp': [
    { voice: 'marimba', midi: 74, at: 0, duration: 0.11, velocity: 0.32 },
    { voice: 'marimba', midi: 86, at: 0.06, duration: 0.12, velocity: 0.26 },
    { voice: 'wood', midi: 0, at: 0, duration: 0.045, velocity: 0.22 },
  ],
  'lumber-camp': [
    { voice: 'marimba', midi: 74, at: 0, duration: 0.11, velocity: 0.3 },
    { voice: 'marimba', midi: 78, at: 0.06, duration: 0.12, velocity: 0.24 },
    { voice: 'wood', midi: 0, at: 0.055, duration: 0.045, velocity: 0.16 },
  ],
  'timber-camp': [
    { voice: 'marimba', midi: 76, at: 0, duration: 0.11, velocity: 0.3 },
    { voice: 'marimba', midi: 83, at: 0.06, duration: 0.12, velocity: 0.24 },
    { voice: 'wood', midi: 0, at: 0.055, duration: 0.045, velocity: 0.2 },
  ],
  sawmill: [
    { voice: 'marimba', midi: 78, at: 0, duration: 0.11, velocity: 0.3 },
    { voice: 'marimba', midi: 83, at: 0.06, duration: 0.12, velocity: 0.24 },
    { voice: 'wood', midi: 0, at: 0, duration: 0.045, velocity: 0.18 },
  ],
  warehouse: [
    { voice: 'marimba', midi: 71, at: 0, duration: 0.11, velocity: 0.3 },
    { voice: 'marimba', midi: 78, at: 0.06, duration: 0.12, velocity: 0.24 },
    { voice: 'triangle', midi: 0, at: 0, duration: 0.05, velocity: 0.12 },
  ],
  market: [
    { voice: 'marimba', midi: 79, at: 0, duration: 0.11, velocity: 0.3 },
    { voice: 'marimba', midi: 86, at: 0.06, duration: 0.12, velocity: 0.24 },
    { voice: 'triangle', midi: 0, at: 0, duration: 0.05, velocity: 0.14 },
  ],
  'caravan-post': [
    { voice: 'marimba', midi: 81, at: 0, duration: 0.11, velocity: 0.3 },
    { voice: 'marimba', midi: 86, at: 0.06, duration: 0.12, velocity: 0.24 },
    { voice: 'steel', midi: 86, at: 0, duration: 0.1, velocity: 0.12 },
  ],
  'migrant-camp': [
    { voice: 'marimba', midi: 71, at: 0, duration: 0.11, velocity: 0.3 },
    { voice: 'marimba', midi: 76, at: 0.06, duration: 0.12, velocity: 0.24 },
    { voice: 'wood', midi: 0, at: 0, duration: 0.045, velocity: 0.16 },
  ],
  'festival-center': [
    { voice: 'marimba', midi: 83, at: 0, duration: 0.11, velocity: 0.3 },
    { voice: 'marimba', midi: 88, at: 0.06, duration: 0.12, velocity: 0.24 },
    { voice: 'triangle', midi: 0, at: 0, duration: 0.06, velocity: 0.16 },
  ],
  quarry: [
    { voice: 'marimba', midi: 62, at: 0, duration: 0.11, velocity: 0.32 },
    { voice: 'marimba', midi: 69, at: 0.06, duration: 0.12, velocity: 0.26 },
    { voice: 'wood', midi: 0, at: 0, duration: 0.045, velocity: 0.2 },
  ],
  'stone-yard': [
    { voice: 'marimba', midi: 62, at: 0, duration: 0.11, velocity: 0.32 },
    { voice: 'marimba', midi: 71, at: 0.06, duration: 0.12, velocity: 0.26 },
    { voice: 'wood', midi: 0, at: 0, duration: 0.045, velocity: 0.2 },
  ],
  'clay-pit': [
    { voice: 'marimba', midi: 64, at: 0, duration: 0.11, velocity: 0.32 },
    { voice: 'marimba', midi: 71, at: 0.06, duration: 0.12, velocity: 0.26 },
    { voice: 'wood', midi: 0, at: 0, duration: 0.045, velocity: 0.2 },
  ],
  'iron-mine': [
    { voice: 'marimba', midi: 69, at: 0, duration: 0.11, velocity: 0.32 },
    { voice: 'marimba', midi: 76, at: 0.06, duration: 0.12, velocity: 0.26 },
    { voice: 'wood', midi: 0, at: 0, duration: 0.045, velocity: 0.2 },
  ],
  'brick-kiln': [
    { voice: 'marimba', midi: 66, at: 0, duration: 0.11, velocity: 0.32 },
    { voice: 'marimba', midi: 74, at: 0.06, duration: 0.12, velocity: 0.26 },
    { voice: 'wood', midi: 0, at: 0, duration: 0.045, velocity: 0.2 },
  ],
  workshop: [
    { voice: 'marimba', midi: 69, at: 0, duration: 0.11, velocity: 0.32 },
    { voice: 'marimba', midi: 74, at: 0.06, duration: 0.12, velocity: 0.26 },
    { voice: 'steel', midi: 74, at: 0, duration: 0.1, velocity: 0.12 },
  ],
  'stone-residence': [
    { voice: 'marimba', midi: 78, at: 0, duration: 0.11, velocity: 0.3 },
    { voice: 'marimba', midi: 81, at: 0.06, duration: 0.12, velocity: 0.24 },
    { voice: 'harp', midi: 81, at: 0, duration: 0.16, velocity: 0.12 },
  ],
  fishery: [
    { voice: 'marimba', midi: 81, at: 0, duration: 0.11, velocity: 0.26 },
    { voice: 'marimba', midi: 88, at: 0.06, duration: 0.12, velocity: 0.2 },
    { voice: 'steel', midi: 88, at: 0, duration: 0.1, velocity: 0.1 },
  ],
  smokehouse: [
    { voice: 'marimba', midi: 74, at: 0, duration: 0.11, velocity: 0.3 },
    { voice: 'marimba', midi: 79, at: 0.06, duration: 0.12, velocity: 0.24 },
    { voice: 'wood', midi: 0, at: 0, duration: 0.045, velocity: 0.16 },
  ],
  plantation: [
    { voice: 'marimba', midi: 76, at: 0, duration: 0.11, velocity: 0.3 },
    { voice: 'marimba', midi: 81, at: 0.06, duration: 0.12, velocity: 0.24 },
    { voice: 'harp', midi: 81, at: 0, duration: 0.16, velocity: 0.12 },
  ],
  residence: [
    { voice: 'marimba', midi: 76, at: 0, duration: 0.11, velocity: 0.3 },
    { voice: 'marimba', midi: 78, at: 0.06, duration: 0.12, velocity: 0.24 },
    { voice: 'wood', midi: 0, at: 0, duration: 0.045, velocity: 0.14 },
  ],
  tavern: [
    { voice: 'marimba', midi: 69, at: 0, duration: 0.11, velocity: 0.3 },
    { voice: 'marimba', midi: 78, at: 0.06, duration: 0.12, velocity: 0.24 },
    { voice: 'wood', midi: 0, at: 0, duration: 0.045, velocity: 0.18 },
  ],
  ranch: [
    { voice: 'marimba', midi: 71, at: 0, duration: 0.11, velocity: 0.3 },
    { voice: 'marimba', midi: 79, at: 0.06, duration: 0.12, velocity: 0.24 },
    { voice: 'wood', midi: 0, at: 0, duration: 0.045, velocity: 0.16 },
  ],
  loom: [
    { voice: 'marimba', midi: 79, at: 0, duration: 0.11, velocity: 0.3 },
    { voice: 'marimba', midi: 81, at: 0.06, duration: 0.12, velocity: 0.24 },
    { voice: 'harp', midi: 81, at: 0, duration: 0.16, velocity: 0.12 },
  ],
}

/** 同一座建筑再点；换建筑各算各的 */
export const SELECT_COOLDOWN_MS = 120

/** 异常提示同类冷却 */
export const UI_COOLDOWN_MS = 150

/** 正常 + 气泡（人口 / 采集）静音；异常气泡才给 cue */
export function cueForNotice(kind: NoticeKind): { cue: UiCue; cooldownMs: number } | null {
  switch (kind) {
    case 'people':
    case 'gather':
      return null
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

function playNotes(
  ctx: BaseAudioContext,
  destination: AudioNode,
  notes: readonly SfxNote[],
): void {
  const start = ctx.currentTime + 0.01
  for (const note of notes) {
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

export function playCue(ctx: BaseAudioContext, destination: AudioNode, cue: UiCue): void {
  playNotes(ctx, destination, UI_NOTES[cue])
}

export function playBuildingCue(
  ctx: BaseAudioContext,
  destination: AudioNode,
  building: BuildingId,
): void {
  playNotes(ctx, destination, BUILDING_SELECT_CUES[building])
}
