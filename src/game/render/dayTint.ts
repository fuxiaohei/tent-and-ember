/**
 * 昼夜色调：两套色板乘在地面 / 树 / 湖 / 石头上。
 *
 * 白天与夜晚用固定色板；清晨 / 黄昏只在两个色板之间按进度插值，
 * 就是天亮到天黑的明暗变化，不带清晨 / 黄昏的色温。
 * 清屏色的不透明度跟天黑程度走：白天全透明，露出页面底色。
 */
import { Color } from 'three/webgpu'
import { smoothstep } from '@src/game/core/math'
import type { DayPhase } from '@src/game/core/dayPhase'

/** 白天原色：轻微去蓝提暖，不压白墙 */
const DAY_TINT = new Color('#fffaf0')
/** 夜晚冷蓝：整体压暗，绿色偏青 */
const NIGHT_TINT = new Color('#7080aa')

/** 夜色：白天不透明度为 0，看不到 */
export const NIGHT_SKY = new Color('#1e2a44')

/** 当前色调写进 `target`：uniform 每帧复用同一个 Color，不新建对象 */
export function dayTintAt(phase: DayPhase, progress: number, target: Color): Color {
  if (phase === 'day') return target.copy(DAY_TINT)
  if (phase === 'night') return target.copy(NIGHT_TINT)
  if (phase === 'dawn') return target.copy(NIGHT_TINT).lerp(DAY_TINT, smoothstep(progress))
  return target.copy(DAY_TINT).lerp(NIGHT_TINT, smoothstep(progress))
}

/** 0 = 白天、1 = 夜晚；清晨 / 黄昏各走完整的一段 */
export function nightnessAt(phase: DayPhase, progress: number): number {
  if (phase === 'night') return 1
  if (phase === 'day') return 0
  if (phase === 'dawn') return 1 - smoothstep(progress)
  return smoothstep(progress)
}
