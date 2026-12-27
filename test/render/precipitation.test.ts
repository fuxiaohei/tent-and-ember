import { describe, expect, it } from 'vitest'
import { LineSegments } from 'three/webgpu'
import { createPrecipitation, RAIN_STREAK_MAX_HALF_LENGTH } from '@src/game/render/precipitation'

/** 每片降水的线段最低点；地面是 y = 0 */
function lowestVertex(rain: ReturnType<typeof createPrecipitation>): number {
  const line = rain.group.children[0] as LineSegments
  const array = line.geometry.getAttribute('position').array as Float32Array
  let lowest = Infinity
  for (let index = 1; index < array.length; index += 3) {
    lowest = Math.min(lowest, array[index]!)
  }
  return lowest
}

describe('降水回绕', () => {
  it('单帧下落超过落区高度时，雨丝最多露出半段，不会越落越深', () => {
    const rain = createPrecipitation({
      cells: [
        { col: 0, row: 0 },
        { col: 1, row: 1 },
      ],
      seed: 1,
      kind: 'rain',
    })
    rain.setVisible(true)
    // 4× 下 250ms 卡顿正好推进 1 个缩放秒，雨速最高 18，远超落区高度 7
    for (let frame = 0; frame < 10; frame++) {
      rain.advance(1, 0.25)
      // 线段中心落在地面时，最低的顶点仍有半段在下面
      expect(lowestVertex(rain)).toBeGreaterThanOrEqual(-RAIN_STREAK_MAX_HALF_LENGTH)
    }
    rain.dispose()
  })

  it('空 cells 没有降水：不抛错、线段是空的、每一帧都不算「动了」', () => {
    const rain = createPrecipitation({ cells: [], seed: 1, kind: 'rain' })
    rain.setVisible(true)
    const moved = rain.advance(1, 0.25)
    const line = rain.group.children[0] as LineSegments
    const vertices = line.geometry.getAttribute('position').count
    rain.dispose()
    expect({ moved, vertices }).toEqual({ moved: false, vertices: 0 })
  })
})
