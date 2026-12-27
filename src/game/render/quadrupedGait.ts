/**
 * 四足动物走路共用的节奏：侧向序列四拍步（左后 → 左前 → 右后 → 右前）。
 *
 * 支撑相脚贴地匀速后扫（角速度恒定，脚不打滑），摆动相平滑收回并把膝弯一下；
 * 步频与摆幅由调用方给 —— 驴慢、羊快。待机时的抖耳也在这里。
 */

/** 四条腿的相位（周）：左右错半拍、前后再错半拍，四脚依次落地 */
const WALK_PHASE = { BL: 0, FL: 0.25, BR: 0.5, FR: 0.75 } as const

export type QuadrupedLeg = keyof typeof WALK_PHASE

/** 支撑相占比：一只脚大半时间踩在地上 */
const STANCE = 0.62

/** 取 0~1 的小数部分；负时间也折回同一周期 */
const fract = (value: number): number => value - Math.floor(value)

/**
 * 腿在一个步周期里的摆角（绕 x，负 = 向前）；相位是 0~1 的小数。
 * 支撑相匀速后扫、膝角归零，摆动相平滑收回、膝只在摆动相弯一下。
 */
function strideLeg(phase: number, swing: number, knee: number): { thigh: number; shin: number } {
  if (phase < STANCE) return { thigh: swing * (2 * (phase / STANCE) - 1), shin: 0 }
  const s = (phase - STANCE) / (1 - STANCE)
  const eased = s * s * (3 - 2 * s)
  return { thigh: swing * (1 - 2 * eased), shin: knee * Math.sin(Math.PI * s) }
}

/** 某一时刻某条腿的摆角：步频（弧度/秒）决定一个周期走多快，四腿按固定相位错开 */
export function walkLeg(
  seconds: number,
  rate: number,
  leg: QuadrupedLeg,
  swing: number,
  knee: number,
): { thigh: number; shin: number } {
  return strideLeg(fract(seconds * (rate / (2 * Math.PI)) + WALK_PHASE[leg]), swing, knee)
}

/** 眼骨沿竖向缩放，睡着时留一道细缝。 */
export function eyeOpenness(seconds: number, asleep: boolean): number {
  const blink = asleep ? 1 : Math.max(0, 1 - Math.abs((seconds % 3.7) - 2.4) / 0.11)
  return 1 - 0.86 * blink
}

/** 待机时的短脉冲：每 2π/rate 秒鼓一下，其余时间贴近 0（耳朵偶尔一抖） */
export const flick = (seconds: number, rate: number, phase: number): number =>
  Math.max(0, Math.sin(seconds * rate + phase)) ** 6
