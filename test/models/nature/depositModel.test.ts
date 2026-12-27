import { describe, expect, it } from 'vitest'
import { tileAt } from '@src/game/core/hex/coords'
import type { DepositPlacement } from '@src/game/core/hex/deposits'
import { pushDeposit } from '@src/game/models/nature/depositModel'

/** 生产摆位的极端档：贴边落点（±0.07）+ 各自的最大块 */
const depositOf = (
  kind: DepositPlacement['kind'],
  scale: number,
  variant: number,
): DepositPlacement => ({
  kind,
  col: 0,
  row: 0,
  x: 0.07,
  z: 0.07,
  scale,
  yaw: (variant * Math.PI) / 12,
  variant,
  amount: 1,
})

const CLAY_MAX_SCALE = (0.4 + 0.16) * 0.8
const IRON_MAX_SCALE = (0.58 + 0.16) * 1.3

/** 全部顶点都落在本格里 */
function staysInTile(positions: readonly number[]): boolean {
  for (let index = 0; index < positions.length; index += 3) {
    const { col, row } = tileAt(positions[index]!, positions[index + 2]!)
    if (col !== 0 || row !== 0) return false
  }
  return true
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

const clay = depositOf('clay', CLAY_MAX_SCALE, 5)
const iron = depositOf('iron-ore', IRON_MAX_SCALE, 5)

describe('矿点', () => {
  it('矿脉与黏土滩都收在本格里：最大块、贴边落点、转一圈都不越界', () => {
    const outside: number[] = []
    for (let variant = 0; variant < 48; variant++) {
      for (const [kind, scale] of [
        ['clay', CLAY_MAX_SCALE],
        ['iron-ore', IRON_MAX_SCALE],
      ] as const) {
        const positions: number[] = []
        pushDeposit(positions, [], depositOf(kind, scale, variant))
        if (!staysInTile(positions)) outside.push(variant)
      }
    }
    expect(outside).toEqual([])
  })

  it('雪只改铁矿顶色：雪前雪后位置一字不差，顶面盖白一截', () => {
    const barePositions: number[] = []
    const snowyPositions: number[] = []
    const bareColors: number[] = []
    const snowyColors: number[] = []
    pushDeposit(barePositions, bareColors, iron, 0)
    pushDeposit(snowyPositions, snowyColors, iron, 1)
    expect({
      positions: snowyPositions,
      colorCount: snowyColors.length,
      whitened: maxLuminance(snowyColors) > maxLuminance(bareColors) + 0.15,
    }).toEqual({ positions: barePositions, colorCount: bareColors.length, whitened: true })
  })

  it('湿泥不积雪：黏土滩雪前雪后一字不差', () => {
    const barePositions: number[] = []
    const snowyPositions: number[] = []
    const bareColors: number[] = []
    const snowyColors: number[] = []
    pushDeposit(barePositions, bareColors, clay, 0)
    pushDeposit(snowyPositions, snowyColors, clay, 1)
    expect({ positions: snowyPositions, colors: snowyColors }).toEqual({
      positions: barePositions,
      colors: bareColors,
    })
  })
})
