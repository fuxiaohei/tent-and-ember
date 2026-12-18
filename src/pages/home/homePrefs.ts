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

/** 贴边滚屏：指针贴近画布四边时镜头自动平移。缺省关 */
const EDGE_PAN_KEY = 'tent-and-ember/edge-pan'

export function readEdgePan(): boolean {
  try {
    return localStorage.getItem(EDGE_PAN_KEY) === 'on'
  } catch {
    return false
  }
}

export function writeEdgePan(enabled: boolean): void {
  try {
    localStorage.setItem(EDGE_PAN_KEY, enabled ? 'on' : 'off')
  } catch {
    // 隐私模式 / 满：偏好不落盘，按当前会话的值继续
  }
}

/** 地形素材：开 = 地表长草叶小花，关 = 回平色填色。缺省开 */
const TERRAIN_SURFACE_KEY = 'tent-and-ember/terrain-surface'

export function readTerrainSurface(): boolean {
  try {
    return localStorage.getItem(TERRAIN_SURFACE_KEY) !== 'off'
  } catch {
    return true
  }
}

export function writeTerrainSurface(enabled: boolean): void {
  try {
    localStorage.setItem(TERRAIN_SURFACE_KEY, enabled ? 'on' : 'off')
  } catch {
    // 隐私模式 / 满：偏好不落盘，按当前会话的值继续
  }
}
