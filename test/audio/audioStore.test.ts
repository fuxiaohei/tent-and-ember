import { describe, expect, it } from 'vitest'
import { parseAudioFlag } from '@src/game/audio/audioStore'

describe('音频偏好', () => {
  it('只有 off 关；缺省、坏值、读失败都按开', () => {
    expect(parseAudioFlag(null)).toBe(true)
    expect(parseAudioFlag('on')).toBe(true)
    expect(parseAudioFlag('off')).toBe(false)
    expect(parseAudioFlag('junk')).toBe(true)
  })
})
