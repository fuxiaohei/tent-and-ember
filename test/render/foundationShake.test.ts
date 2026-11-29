import { describe, expect, it } from 'vitest'
import { buildFoundationGeometry } from '@src/game/models/buildings/foundationModel'
import { shakePose } from '@src/game/render/sceneSites'

/** 地基本体的顶点：俯视铺在地上的一层层薄件 */
function bodyVertices(): Float32Array {
  return buildFoundationGeometry().body.getAttribute('position').array as Float32Array
}

/**
 * 工地整体绕 z 轴倾 `tilt`、往上抬 `lift` 之后，所有顶点里的最低 y。
 * 地面在 y = 0，低于这个数就是钻到草地底下去了。
 */
function lowestAfterShake(vertices: Float32Array, tilt: number, lift: number): number {
  let lowest = Infinity
  for (let index = 0; index < vertices.length; index += 3) {
    const x = vertices[index]!
    const y = vertices[index + 1]!
    lowest = Math.min(lowest, y * Math.cos(tilt) - x * Math.sin(tilt) + lift)
  }
  return lowest
}

describe('工地晃动', () => {
  it('走完整个晃动周期，地基没有一处顶到地面以下', () => {
    const vertices = bodyVertices()
    let lowest = Infinity
    // 倾角与弹跳两个频率（3.1 / 4.7）不同步，4 秒足够把两者的相对相位走完一遍
    for (let phase = 0; phase < Math.PI * 2; phase += 0.25) {
      for (let seconds = 0; seconds < 4; seconds += 0.05) {
        const { tilt, lift } = shakePose(seconds, phase)
        lowest = Math.min(lowest, lowestAfterShake(vertices, tilt, lift))
      }
    }
    expect(lowest).toBeGreaterThan(0)
  })
})
