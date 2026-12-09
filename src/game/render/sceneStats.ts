/**
 * 调试统计：rAF 数帧，每秒报一次 FPS / 三角形 / draw call。
 */
import type { WebGPURenderer } from 'three/webgpu'

export interface SceneStats {
  readonly fps: number
  readonly triangles: number
  readonly drawCalls: number
}

const STATS_INTERVAL_MS = 1000

export function createStatsTicker(
  renderer: WebGPURenderer,
  onChange: (stats: SceneStats) => void,
): { dispose(): void } {
  let raf = 0
  let frames = 0
  let start = performance.now()

  const tick = (now: number): void => {
    raf = requestAnimationFrame(tick)
    frames += 1
    const elapsed = now - start
    if (elapsed < STATS_INTERVAL_MS) return
    // 切后台回来这一窗没有意义，丢掉重开
    if (elapsed > STATS_INTERVAL_MS * 3) {
      start = now
      frames = 0
      return
    }
    const info = renderer.info.render
    onChange({
      fps: (frames * 1000) / elapsed,
      triangles: info.triangles,
      drawCalls: info.drawCalls,
    })
    start = now
    frames = 0
  }

  raf = requestAnimationFrame(tick)
  return { dispose: () => cancelAnimationFrame(raf) }
}
