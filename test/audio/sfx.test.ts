import { describe, expect, it } from 'vitest'
import {
  BUILDING_SELECT_CUES,
  SELECT_COOLDOWN_MS,
  UI_COOLDOWN_MS,
  UI_CUES,
  UI_NOTES,
  cueForNotice,
  shouldPlayCue,
  type NoticeKind,
} from '@src/game/audio/sfx'
import type { VoiceId } from '@src/game/audio/score/types'

const NORMAL: readonly NoticeKind[] = ['people', 'gather']
const ERRORS: readonly NoticeKind[] = ['blocked', 'stalled', 'shortage']

/** D 大调五声：D E F# A B 的常用八度 */
const D_PENTATONIC: ReadonlySet<number> = new Set([62, 64, 66, 69, 71, 74, 76, 78, 79, 81, 83, 86, 88])
const ACCENT_VOICES: ReadonlySet<VoiceId> = new Set(['wood', 'triangle', 'steel', 'harp'])

describe('界面音效映射', () => {
  it('正常 + 气泡静音，异常气泡才有 cue', () => {
    for (const kind of NORMAL) {
      expect(cueForNotice(kind), kind).toBeNull()
    }
    for (const kind of ERRORS) {
      const notice = cueForNotice(kind)
      expect(notice, kind).not.toBeNull()
      expect(UI_CUES, kind).toContain(notice!.cue)
    }
    expect(cueForNotice('blocked')!.cue).toBe('notice-warn')
    expect(cueForNotice('stalled')!.cue).toBe('notice-warn')
    expect(cueForNotice('shortage')!.cue).toBe('notice-bad')
    expect(cueForNotice('blocked')!.cue).not.toBe(cueForNotice('shortage')!.cue)
    expect(cueForNotice('blocked')!.cooldownMs).toBe(UI_COOLDOWN_MS)
  })

  it('冷却窗口内不重响，窗口外放行', () => {
    expect(shouldPlayCue(1, undefined, UI_COOLDOWN_MS)).toBe(true)
    expect(shouldPlayCue(1, 0.9, UI_COOLDOWN_MS)).toBe(false)
    expect(shouldPlayCue(1, 0.85, UI_COOLDOWN_MS)).toBe(true)
    expect(shouldPlayCue(1, 0.885, SELECT_COOLDOWN_MS)).toBe(false)
    expect(shouldPlayCue(1, 0.875, SELECT_COOLDOWN_MS)).toBe(true)
  })

  it('异常与 toast 仍是短三连，正常气泡不占 cue 表', () => {
    expect(UI_NOTES['notice-warn'].map((note) => note.voice)).toEqual(['wood', 'wood', 'wood'])
    expect(UI_NOTES['notice-bad'].filter((note) => note.voice === 'bass')).toHaveLength(3)
    expect(UI_NOTES.toast.map((note) => note.voice)).toEqual(['marimba', 'marimba', 'marimba'])
    expect(Object.keys(UI_NOTES).sort()).toEqual(['notice-bad', 'notice-warn', 'toast'])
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
