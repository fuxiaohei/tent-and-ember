/** 夹到 0~1：表现层的进度 / 淡入淡出共用 */
export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}
