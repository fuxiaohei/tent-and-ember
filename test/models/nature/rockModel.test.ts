import { describe, expect, it } from 'vitest'
import { SCALE_MIN, SCALE_SPREAD, type RockPlacement } from '@src/game/core/hex/rocks'
import { tileAt } from '@src/game/core/hex/coords'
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

it('最大号岩块在石堆最外侧旋转，石肩与脚边碎片都留在本格', () => {
  const outside: number[] = []
  for (let variant = 0; variant < 48; variant++) {
    const positions: number[] = []
    pushRock(positions, [], {
      ...rock, col: 0, row: 0, x: 0.506, scale: SCALE_MIN + SCALE_SPREAD, yaw: variant * Math.PI / 12, variant,
    })
    for (let i = 0; i < positions.length; i += 3) {
      const { col, row } = tileAt(positions[i]!, positions[i + 2]!)
      if (col !== 0 || row !== 0) {
        outside.push(variant)
        break
      }
    }
  }
  expect(outside).toEqual([])
})

describe('石头雪盖', () => {
  it('雪只换色不添几何：同一石头雪前雪后位置一字不差，顶面盖白一截', () => {
    const barePositions: number[] = []
    const snowyPositions: number[] = []
    const bareColors: number[] = []
    const snowyColors: number[] = []
    pushRock(barePositions, bareColors, rock, 0)
    pushRock(snowyPositions, snowyColors, rock, 1)

    // 雪版最亮的面（石顶）接近雪色，裸版到不了这个亮度
    expect({
      positions: snowyPositions,
      colorCount: snowyColors.length,
      whitened: maxLuminance(snowyColors) > maxLuminance(bareColors) + 0.15,
      recolored: snowyColors.some((value, index) => value !== bareColors[index]),
    }).toEqual({
      positions: barePositions,
      colorCount: bareColors.length,
      whitened: true,
      recolored: true,
    })
  })
})
