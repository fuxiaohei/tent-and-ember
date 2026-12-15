import { describe, expect, it } from 'vitest'
import { snowCoveredAt, stepSnowLevel } from '@src/game/core/snowCover'

/** 连走 `count` 个整点的雪量 */
function steps(level: number, count: number, snowing: boolean): number {
  for (let hour = 0; hour < count; hour++) level = stepSnowLevel(level, snowing)
  return level
}

describe('积雪覆盖', () => {
  it('雪量步进：下雪每小时积 1% 封顶 20%，其余天气每小时化 3% 归零为止', () => {
    expect({
      filled: steps(0, 21, true),
      over: steps(0, 40, true),
      melted: steps(0.2, 7, false),
      floor: stepSnowLevel(0.01, false),
      // 下雪不化：积得再少也是往上走
      kept: stepSnowLevel(0.05, true) > 0.05,
    }).toEqual({ filled: 0.2, over: 0.2, melted: 0, floor: 0, kept: true })
  })

  it('盖哪件按哈希阈值：零雪不盖、满雪全盖、幼林豁免，换年重新摇', () => {
    const items = Array.from({ length: 24 }, (_, index) => ({
      x: index * 0.37,
      z: index * -0.19,
    }))
    const covered = (year: number, level: number): number =>
      items.filter((item) => snowCoveredAt({ seed: 7, year, level }, 'tree', item)).length

    expect({
      empty: covered(3, 0),
      full: covered(3, 1),
      // 半雪量随机盖一部分：不是全盖也不是全不盖
      partial: covered(3, 0.5) > 0 && covered(3, 0.5) < 24,
      young: snowCoveredAt(
        { seed: 7, year: 3, level: 1 },
        'tree',
        { x: 1.5, z: -0.25, young: true },
      ),
      rerolled: items.some(
        (item) =>
          snowCoveredAt({ seed: 7, year: 3, level: 0.5 }, 'tree', item) !==
          snowCoveredAt({ seed: 7, year: 4, level: 0.5 }, 'tree', item),
      ),
    }).toEqual({ empty: 0, full: 24, partial: true, young: false, rerolled: true })
  })
})
