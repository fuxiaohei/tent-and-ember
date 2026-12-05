import { describe, expect, it } from 'vitest'
import {
  BUILDING_SELECT_CUES,
  GATHER_COOLDOWN_MS,
  SELECT_COOLDOWN_MS,
  UI_COOLDOWN_MS,
  UI_CUES,
  UI_NOTES,
  cueForNotice,
  shouldPlayCue,
  type NoticeKind,
} from '@src/game/audio/sfx'
import type { VoiceId } from '@src/game/audio/score/types'

const NOTICES: readonly NoticeKind[] = ['people', 'gather', 'blocked', 'stalled', 'shortage']

/** D 大调五声：D E F# A B 的常用八度 */
const D_PENTATONIC: ReadonlySet<number> = new Set([62, 64, 66, 69, 71, 74, 76, 78, 79, 81, 83, 86, 88])
const ACCENT_VOICES: ReadonlySet<VoiceId> = new Set(['wood', 'triangle', 'steel', 'harp'])

describe('界面音效映射', () => {
  it('每种气泡都有 cue，正常类与异常类分开', () => {
    for (const kind of NOTICES) {
      expect(UI_CUES).toContain(cueForNotice(kind).cue)
    }
    expect(cueForNotice('people').cue).toBe('notice-good')
    expect(cueForNotice('gather').cue).toBe('notice-good')
    expect(cueForNotice('blocked').cue).toBe('notice-warn')
    expect(cueForNotice('stalled').cue).toBe('notice-warn')
    expect(cueForNotice('shortage').cue).toBe('notice-bad')
    expect(cueForNotice('people').cue).not.toBe(cueForNotice('shortage').cue)
    expect(cueForNotice('gather').cooldownMs).toBe(GATHER_COOLDOWN_MS)
    expect(cueForNotice('people').cooldownMs).toBe(UI_COOLDOWN_MS)
  })

  it('冷却窗口内不重响，窗口外放行', () => {
    expect(shouldPlayCue(1, undefined, UI_COOLDOWN_MS)).toBe(true)
    expect(shouldPlayCue(1, 0.9, UI_COOLDOWN_MS)).toBe(false)
    expect(shouldPlayCue(1, 0.85, UI_COOLDOWN_MS)).toBe(true)
    expect(shouldPlayCue(1, 0.6, GATHER_COOLDOWN_MS)).toBe(false)
    expect(shouldPlayCue(1, 0.5, GATHER_COOLDOWN_MS)).toBe(true)
    expect(shouldPlayCue(1, 0.885, SELECT_COOLDOWN_MS)).toBe(false)
    expect(shouldPlayCue(1, 0.875, SELECT_COOLDOWN_MS)).toBe(true)
  })

  it('提示改成木叩 / 低音三连，不再是铃声', () => {
    expect(UI_NOTES['notice-good'].map((note) => note.voice)).toEqual(['wood', 'wood', 'wood'])
    expect(UI_NOTES['notice-warn'].map((note) => note.voice)).toEqual(['wood', 'wood', 'wood'])
    expect(UI_NOTES['notice-bad'].filter((note) => note.voice === 'bass')).toHaveLength(3)
    expect(UI_NOTES.toast.map((note) => note.voice)).toEqual(['marimba', 'marimba', 'marimba'])
  })
})

describe('建筑选择音', () => {
  it('每座建筑三个音，主音在 D 五声内，双音组合不重复且事件表短', () => {
    const signatures = new Set<string>()
    for (const [building, notes] of Object.entries(BUILDING_SELECT_CUES)) {
      expect(notes, building).toHaveLength(3)
      const [first, second, accent] = notes
      expect([first!.voice, second!.voice], building).toEqual(['marimba', 'marimba'])
      expect(D_PENTATONIC.has(first!.midi), `${building} 第一音`).toBe(true)
      expect(D_PENTATONIC.has(second!.midi), `${building} 第二音`).toBe(true)
      expect(ACCENT_VOICES.has(accent!.voice), `${building} 重音`).toBe(true)
      const signature = `${first!.midi}-${second!.midi}`
      expect(signatures.has(signature), `${building} 与已有建筑同音`).toBe(false)
      signatures.add(signature)
      expect(Math.max(...notes.map((note) => note.at + note.duration)), building).toBeLessThan(0.2)
    }
    expect(signatures.size).toBe(Object.keys(BUILDING_SELECT_CUES).length)
  })
})
