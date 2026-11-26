/**
 * 昼夜色调：四套色板乘在地面 / 树 / 湖 / 石头上。
 *
 * 白天与夜晚用固定色板；清晨 / 黄昏按进度在两个色板之间插值，
 * 中间经过一套暖色（清晨偏粉、黄昏偏橙），天色是连续变的，没有硬切。
 * 清屏色的不透明度跟天黑程度走：白天全透明，露出页面底色。
 */
import { Color } from 'three/webgpu'
import type { DayPhase } from '@src/game/core/dayPhase'

/** 白天原色 */
const DAY_TINT = new Color('#ffffff')
/** 夜晚冷蓝：整体压暗，绿色偏青 */
const NIGHT_TINT = new Color('#6d7ba6')
/** 清晨暖粉：05:00–06:00 的中段 */
const DAWN_TINT = new Color('#ffe2d3')
/** 黄昏暖橙：17:00–18:00 的中段 */
const DUSK_TINT = new Color('#ffd0b6')

/** 夜色：白天不透明度为 0，看不到 */
export const NIGHT_SKY = new Color('#1c2333')

/** 0→1 的平滑过渡，两端斜率为 0，换段时颜色不会折一下 */
const smoothstep = (t: number): number => t * t * (3 - 2 * t)

/** 当前色调写进 `target`：uniform 每帧复用同一个 Color，不新建对象 */
export function dayTintAt(phase: DayPhase, progress: number, target: Color): Color {
  if (phase === 'day') return target.copy(DAY_TINT)
  if (phase === 'night') return target.copy(NIGHT_TINT)
  if (phase === 'dawn') {
    if (progress < 0.5) {
      return target.copy(NIGHT_TINT).lerp(DAWN_TINT, smoothstep(progress * 2))
    }
    return target.copy(DAWN_TINT).lerp(DAY_TINT, smoothstep(progress * 2 - 1))
  }
  if (progress < 0.5) {
    return target.copy(DAY_TINT).lerp(DUSK_TINT, smoothstep(progress * 2))
  }
  return target.copy(DUSK_TINT).lerp(NIGHT_TINT, smoothstep(progress * 2 - 1))
}

/** 0 = 白天、1 = 夜晚；清晨 / 黄昏各走完整的一段 */
export function nightnessAt(phase: DayPhase, progress: number): number {
  if (phase === 'night') return 1
  if (phase === 'day') return 0
  if (phase === 'dawn') return 1 - smoothstep(progress)
  return smoothstep(progress)
}
