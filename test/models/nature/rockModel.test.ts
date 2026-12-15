import { describe, expect, it } from 'vitest'
import type { RockPlacement } from '@src/game/core/hex/rocks'
import { pushRock } from '@src/game/models/nature/rockModel'

const rock: RockPlacement = {
  col: 2,
  row: 2,
  x: 0,
  z: 0,
  scale: 0.5,
  yaw: 0.4,
  colorIndex: 2,
  variant: 12345,
  stone: 4,
}

/** 顶点色里最亮的一档亮度：看雪盖盖到多白 */
function maxLuminance(colors: readonly number[]): number {
  let max = 0
  for (let index = 0; index < colors.length; index += 3) {
    const lum = colors[index]! * 0.2126 + colors[index + 1]! * 0.7152 + colors[index + 2]! * 0.0722
    if (lum > max) max = lum
  }
  return max
}

describe('石头雪盖', () => {
  it('雪只换色不添几何：同一石头雪前雪后位置一字不差，顶面盖白一截', () => {
    const barePositions: number[] = []
    const snowyPositions: number[] = []
    const bareColors: number[] = []
    const snowyColors: number[] = []
    pushRock(barePositions, bareColors, rock, 0)
    pushRock(snowyPositions, snowyColors, rock, 1)

    expect({ positions: snowyPositions, colorCount: snowyColors.length }).toEqual({
      positions: barePositions,
      colorCount: bareColors.length,
    })
    // 雪版最亮的面（石顶）接近雪色，裸版到不了这个亮度
    expect(maxLuminance(snowyColors)).toBeGreaterThan(maxLuminance(bareColors) + 0.15)
    expect(snowyColors).not.toEqual(bareColors)
  })
})
