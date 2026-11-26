import { describe, expect, it } from 'vitest'
import { frameRect, tileCenter } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { shapeMap } from '@src/game/core/hex/mapShape'
import { cloudCoverageOf } from '@src/game/core/weather'
import { layoutCloudShadows, shadowPositionAt } from '@src/game/render/cloudLayout'

const rect = frameRect(GRID_FRAME)

/** 地块格子中心有多少比例落在云影里；`radiusScale` 与云影整体放大的边长一致 */
function coverage(seed: number, seconds: number, radiusScale = 1): number {
  const field = layoutCloudShadows(rect, seed)
  const cells = shapeMap(GRID_FRAME, seed).cells.map((cell) => tileCenter(cell.col, cell.row))
  const covered = cells.filter((point) =>
    field.blobs.some((blob) => {
      const at = shadowPositionAt(blob, field, seconds)
      return Math.hypot(at.x - point.x, at.z - point.z) <= blob.radius * radiusScale
    }),
  ).length
  return covered / cells.length
}

describe('多云天气的云影', () => {
  it('同 seed 摆位一致，云影盖住地块的一半到七成', () => {
    expect(layoutCloudShadows(rect, 7)).toEqual(layoutCloudShadows(rect, 7))

    const samples = [20261113, 7, 42, 1].flatMap((seed) =>
      [0, 20, 40, 60].map((seconds) => coverage(seed, seconds)),
    )
    const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length
    expect(Math.min(...samples)).toBeGreaterThan(0.45)
    expect(Math.max(...samples)).toBeLessThan(0.75)
    expect(mean).toBeGreaterThan(0.5)
    expect(mean).toBeLessThan(0.7)
  })

  it('雨天云影覆盖比多云多两成', () => {
    const rainScale = Math.sqrt(cloudCoverageOf('rain'))
    const cloudyScale = Math.sqrt(cloudCoverageOf('cloudy'))

    const samples = [20261113, 7, 42, 1].flatMap((seed) =>
      [0, 20, 40, 60].map((seconds) => {
        const cloudy = coverage(seed, seconds, cloudyScale)
        const rain = coverage(seed, seconds, rainScale)
        return rain / cloudy
      }),
    )
    const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length
    expect(mean).toBeGreaterThan(1.15)
    expect(mean).toBeLessThan(1.25)
  })

  it('雪天的云量跟雨天一样，比多云多两成', () => {
    expect(cloudCoverageOf('snow')).toBe(cloudCoverageOf('rain'))

    const snowScale = Math.sqrt(cloudCoverageOf('snow'))
    const cloudyScale = Math.sqrt(cloudCoverageOf('cloudy'))

    const samples = [20261113, 7, 42, 1].flatMap((seed) =>
      [0, 20, 40, 60].map((seconds) => {
        const cloudy = coverage(seed, seconds, cloudyScale)
        const snow = coverage(seed, seconds, snowScale)
        return snow / cloudy
      }),
    )
    const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length
    expect(mean).toBeGreaterThan(1.15)
    expect(mean).toBeLessThan(1.25)
  })

  it('影子飘出边界会从对面绕回', () => {
    const field = layoutCloudShadows(rect, 20261113)
    const area = field.area
    for (const seconds of [0, 37.5, 600, 86_400]) {
      for (const blob of field.blobs) {
        const at = shadowPositionAt(blob, field, seconds)
        expect(at.x).toBeGreaterThanOrEqual(area.minX)
        expect(at.x).toBeLessThanOrEqual(area.maxX)
        expect(at.z).toBeGreaterThanOrEqual(area.minZ)
        expect(at.z).toBeLessThanOrEqual(area.maxZ)
      }
    }
  })
})
