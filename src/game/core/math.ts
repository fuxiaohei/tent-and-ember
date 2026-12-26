/** 夹到 [min, max]：进度、档位与颜色插值共用 */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** 夹到 0~1：进度、淡入淡出与色阶档位共用 */
export function clamp01(value: number): number {
  return clamp(value, 0, 1)
}

/** 0~1 的平滑过渡，两端斜率为 0 */
export function smoothstep(t: number): number {
  return t * t * (3 - 2 * t)
}
