/**
 * 固定步长时钟：渲染帧率变化不影响模拟步数。
 *
 * `Clock.hz(60)` 表示每秒 60 步。非正整数会在创建时直接报错，
 * 避免 59.94 / 0 这类值悄悄把固定步长循环搞坏。
 */

export interface FixedClock {
  readonly hz: number
  readonly stepSeconds: number
  /** 传入真实经过的秒数，返回本次应该跑多少个固定步 */
  advance(deltaSeconds: number): number
  /** 丢弃累积的不足一步的时间 */
  reset(): void
}

export const Clock = {
  hz(rate: number): FixedClock {
    if (!Number.isInteger(rate) || rate <= 0) {
      throw new Error('Clock.hz 需要一个正整数：每秒的固定步数')
    }
    const stepSeconds = 1 / rate
    let accumulator = 0
    return {
      hz: rate,
      stepSeconds,
      advance(deltaSeconds: number): number {
        if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return 0
        accumulator += deltaSeconds
        let steps = 0
        // 防止切标签页回来后一次补上千帧
        const maxSteps = rate * 5
        while (accumulator >= stepSeconds && steps < maxSteps) {
          accumulator -= stepSeconds
          steps++
        }
        if (steps === maxSteps) accumulator = 0
        return steps
      },
      reset(): void {
        accumulator = 0
      },
    }
  },
}
