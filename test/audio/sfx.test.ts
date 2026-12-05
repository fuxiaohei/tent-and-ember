import { describe, expect, it } from 'vitest'
import {
  GATHER_COOLDOWN_MS,
  UI_COOLDOWN_MS,
  UI_CUES,
  cueForNotice,
  shouldPlayCue,
  type NoticeKind,
} from '@src/game/audio/sfx'

const NOTICES: readonly NoticeKind[] = ['people', 'gather', 'blocked', 'stalled', 'shortage']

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
  })
})
