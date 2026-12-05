/**
 * 音乐 / 音效偏好：两个独立的 localStorage 键，缺省都开。
 *
 * 解析只认 `off`；缺省、坏值、隐私模式读失败都按开。
 */
const MUSIC_KEY = 'tiny-town/music'
const SFX_KEY = 'tiny-town/sfx'

export function parseAudioFlag(raw: string | null): boolean {
  return raw !== 'off'
}

function readFlag(key: string): boolean {
  try {
    return parseAudioFlag(localStorage.getItem(key))
  } catch {
    return true
  }
}

function writeFlag(key: string, enabled: boolean): void {
  try {
    localStorage.setItem(key, enabled ? 'on' : 'off')
  } catch {
    // 隐私模式 / 满：偏好不落盘，按当前会话的默认值继续
  }
}

export function readMusicEnabled(): boolean {
  return readFlag(MUSIC_KEY)
}

export function readSfxEnabled(): boolean {
  return readFlag(SFX_KEY)
}

export function writeMusicEnabled(enabled: boolean): void {
  writeFlag(MUSIC_KEY, enabled)
}

export function writeSfxEnabled(enabled: boolean): void {
  writeFlag(SFX_KEY, enabled)
}
