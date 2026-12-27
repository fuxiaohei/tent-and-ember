/**
 * 首页开关偏好：日夜交替 / 地形素材 / 贴边滚屏 / 显示 FPS，localStorage 存 `on` / `off`。
 */
const KEY_PREFIX = 'tiny-town-lite/'

/** 各个开关的存储名 */
export const PREFS = {
  dayNight: 'day-night',
  terrainSurface: 'terrain-surface',
  edgePan: 'edge-pan',
  showFps: 'show-fps',
} as const

/** 存过的开关；没存过 / 坏值 / 读不了（隐私模式）都用 `fallback` */
export function readPref(name: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(KEY_PREFIX + name)
    return raw === 'on' ? true : raw === 'off' ? false : fallback
  } catch {
    return fallback
  }
}

export function writePref(name: string, enabled: boolean): void {
  try {
    localStorage.setItem(KEY_PREFIX + name, enabled ? 'on' : 'off')
  } catch {
    // 隐私模式 / 满：偏好不落盘，按当前会话的值继续
  }
}
