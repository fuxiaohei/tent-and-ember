import { describe, expect, it } from 'vitest'
import type { DepositPlacement } from '@src/game/core/hex/deposits'
import { pushDeposit } from '@src/game/models/nature/depositModel'

const clay: DepositPlacement = {
  kind: 'clay',
  col: 2,
  row: 2,
  x: 0,
  z: 0,
  scale: 0.48,
  yaw: 0.4,
  variant: 0x51a7c3d2,
  amount: 230,
}

const iron: DepositPlacement = { ...clay, kind: 'iron-ore', scale: 0.988, amount: 540 }

/** 顶点色里最亮的一档亮度：看雪盖盖到多白 */
function maxLuminance(colors: readonly number[]): number {
  let max = 0
  for (let index = 0; index < colors.length; index += 3) {
    const lum = colors[index]! * 0.2126 + colors[index + 1]! * 0.7152 + colors[index + 2]! * 0.0722
    if (lum > max) max = lum
  }
  return max
}

/** 一份矿点的几何：位置 + 顶点色 */
function depositOf(
  deposit: DepositPlacement,
  snow: number,
): { positions: number[]; colors: number[] } {
  const positions: number[] = []
  const colors: number[] = []
  pushDeposit(positions, colors, deposit, snow)
  return { positions, colors }
}

describe('矿点雪盖', () => {
  it('铁矿石顶盖雪、黏土不积雪', () => {
    const ironBare = depositOf(iron, 0)
    const ironSnowy = depositOf(iron, 1)
    const clayBare = depositOf(clay, 0)
    const claySnowy = depositOf(clay, 1)

    // 雪只换色不添几何
    expect(ironSnowy.positions).toEqual(ironBare.positions)
    // 雪版最亮的面（矿石顶）盖白一截
    expect(maxLuminance(ironSnowy.colors)).toBeGreaterThan(maxLuminance(ironBare.colors) + 0.15)
    // 黏土是湿泥，下雪也不盖
    expect(claySnowy.colors).toEqual(clayBare.colors)
  })
})
