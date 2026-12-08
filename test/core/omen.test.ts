import { describe, expect, it } from 'vitest'
import { OMEN_FUEL_HARSH, OMEN_FUEL_WARM } from '@src/game/core/balance'
import { fuelRateOf, omenOf, omenSeasonOf, type Omen } from '@src/game/core/omen'

describe('年景', () => {
  it('同种子同年永远同一条；不同年各摇各的', () => {
    for (let year = 1; year <= 10; year++) expect(omenOf(77, year)).toBe(omenOf(77, year))
    expect(new Set(Array.from({ length: 12 }, (_, i) => omenOf(77, i + 1))).size).toBeGreaterThan(1)
  })

  it('每条年景只落在自己那一季', () => {
    expect({
      'cold-spring': omenSeasonOf('cold-spring'),
      'fish-boom': omenSeasonOf('fish-boom'),
      'fish-famine': omenSeasonOf('fish-famine'),
      'autumn-rain': omenSeasonOf('autumn-rain'),
      'warm-winter': omenSeasonOf('warm-winter'),
      'harsh-winter': omenSeasonOf('harsh-winter'),
    }).toEqual({
      'cold-spring': 'spring',
      'fish-boom': 'summer',
      'fish-famine': 'summer',
      'autumn-rain': 'autumn',
      'warm-winter': 'winter',
      'harsh-winter': 'winter',
    })
  })

  it('扫一批种子：六种都出过，冬季两种合计约占一半且每条都比别的常见', () => {
    const counts = new Map<Omen, number>()
    for (let seed = 1; seed <= 40; seed++) {
      for (let year = 1; year <= 40; year++) {
        const omen = omenOf(seed, year)
        counts.set(omen, (counts.get(omen) ?? 0) + 1)
      }
    }
    const total = 40 * 40
    expect(counts.size).toBe(6)
    const winter = (counts.get('warm-winter') ?? 0) + (counts.get('harsh-winter') ?? 0)
    // 权重 2:2:1:1:1:1 → 冬天合计一半
    expect(Math.abs(winter - (total - winter))).toBeLessThan(total * 0.05)
    // 每条冬季年景（2 份）都比任何一条别的（1 份）常见
    const winterMin = Math.min(counts.get('warm-winter')!, counts.get('harsh-winter')!)
    const otherMax = Math.max(
      counts.get('cold-spring')!,
      counts.get('fish-boom')!,
      counts.get('fish-famine')!,
      counts.get('autumn-rain')!,
    )
    expect(winterMin).toBeGreaterThan(otherMax)
  })

  it('柴火倍率：暖冬 0.7 / 严冬 1.3，其余 1', () => {
    expect(fuelRateOf('warm-winter')).toBe(OMEN_FUEL_WARM)
    expect(fuelRateOf('harsh-winter')).toBe(OMEN_FUEL_HARSH)
    expect(fuelRateOf('cold-spring')).toBe(1)
    expect(fuelRateOf('fish-boom')).toBe(1)
    expect(fuelRateOf('fish-famine')).toBe(1)
    expect(fuelRateOf('autumn-rain')).toBe(1)
  })
})
