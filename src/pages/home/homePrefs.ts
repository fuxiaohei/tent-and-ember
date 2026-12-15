/**
 * 首页 HUD 偏好：显示 FPS card。localStorage 存 `on` / `off`，缺省关。
 */
const SHOW_FPS_KEY = 'tent-and-ember/show-fps'

export function readShowFps(): boolean {
  try {
    return localStorage.getItem(SHOW_FPS_KEY) === 'on'
  } catch {
    return false
  }
}

export function writeShowFps(enabled: boolean): void {
  try {
    localStorage.setItem(SHOW_FPS_KEY, enabled ? 'on' : 'off')
  } catch {
    // 隐私模式 / 满：偏好不落盘，按当前会话的值继续
  }
}
