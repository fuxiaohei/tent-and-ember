import { describe, expect, it } from 'vitest'
import { frameRect, tileCenter } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { shapeMap } from '@src/game/core/hex/mapShape'
import { cloudCoverageOf } from '@src/game/core/weather'
import { layoutCloudShadows } from '@src/game/render/cloudLayout'
import { shadowScaleOf } from '@src/game/render/cloudShadows'

const rect = frameRect(GRID_FRAME)

/** 地块格子中心有多少比例落在云影里；`radiusScale` 与云影整体放大的边长一致 */
function coverage(seed: number, radiusScale = 1): number {
  const field = layoutCloudShadows(rect, seed)
  const cells = shapeMap(GRID_FRAME, seed).cells.map((cell) => tileCenter(cell.col, cell.row))
  const covered = cells.filter((point) =>
    field.blobs.some(
      (blob) => Math.hypot(blob.x - point.x, blob.z - point.z) <= blob.radius * radiusScale,
    ),
  ).length
  return covered / cells.length
}

describe('多云天气的云影', () => {
  it('同 seed 摆位一致，云影盖住地块的一半到七成', () => {
    expect(layoutCloudShadows(rect, 7)).toEqual(layoutCloudShadows(rect, 7))

    const samples = [20261113, 7, 42, 1, 99, 5].map((seed) => coverage(seed))
    const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length
    expect(Math.min(...samples)).toBeGreaterThan(0.45)
    expect(Math.max(...samples)).toBeLessThan(0.75)
    expect(mean).toBeGreaterThan(0.5)
    expect(mean).toBeLessThan(0.7)
  })

  it('覆盖面积倍率映射成影子边长倍率：开方', () => {
    expect([0, 1, 2, 4].map((coverage) => shadowScaleOf(coverage))).toEqual([
      0,
      1,
      Math.SQRT2,
      2,
    ])
  })

  it('雨天与雪天的云影覆盖都比多云多两成', () => {
    const cloudyScale = shadowScaleOf(cloudCoverageOf('cloudy'))
    for (const weather of ['rain', 'snow'] as const) {
      const scale = shadowScaleOf(cloudCoverageOf(weather))
      const samples = [20261113, 7, 42, 1, 99, 5].map((seed) => {
        const cloudy = coverage(seed, cloudyScale)
        return coverage(seed, scale) / cloudy
      })
      const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length
      expect(mean).toBeGreaterThan(1.15)
      expect(mean).toBeLessThan(1.25)
    }
  })
})
