/**
 * 音乐 / 音效音量偏好：各自一个 localStorage 键，0–100，缺省 100。
 *
 * 兼容旧值：`on` 当 100，`off` 当 0；坏值 / 隐私模式读失败都按 100。
 */
const MUSIC_KEY = 'tent-and-ember/music'
const SFX_KEY = 'tent-and-ember/sfx'

/** 音量夹在 0–100 的整数 */
export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 100
  return Math.min(100, Math.max(0, Math.round(value)))
}

function parseAudioVolume(raw: string | null): number {
  if (raw === null || raw === 'on') return 100
  if (raw === 'off') return 0
  return clampVolume(Number(raw))
}

function readVolume(key: string): number {
  try {
    return parseAudioVolume(localStorage.getItem(key))
  } catch {
    return 100
  }
}

function writeVolume(key: string, volume: number): void {
  try {
    localStorage.setItem(key, String(clampVolume(volume)))
  } catch {
    // 隐私模式 / 满：偏好不落盘，按当前会话的值继续
  }
}

export function readMusicVolume(): number {
  return readVolume(MUSIC_KEY)
}

export function readSfxVolume(): number {
  return readVolume(SFX_KEY)
}

export function writeMusicVolume(volume: number): void {
  writeVolume(MUSIC_KEY, volume)
}

export function writeSfxVolume(volume: number): void {
  writeVolume(SFX_KEY, volume)
}
