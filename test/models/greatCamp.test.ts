/**
 * 大帐三格的朝向：场景只按 `annexes[0]` 算 yaw，模型的本地格必须正好落在两张附格上。
 * 取奇数行验 odd-r 偏移，附格在东南时两种摆法都要对。
 */
import { describe, expect, it } from 'vitest'
import { annexYawAt, greatCampAnnexCandidates } from '@src/game/core/construction'
import { neighbors, tileCenter } from '@src/game/core/hex/coords'
import type { TileMap } from '@src/game/core/hex/tiles'
import { BUILDINGS } from '@src/game/models/buildings/registry'

const flat: TileMap = {
  get: () => ({ inside: true, terrain: 'flat' }),
  withoutElement: () => flat,
  withElement: () => flat,
}

/** three.js 的绕 y 旋转：与场景 `group.rotation.y` 同一套 */
function rotate(point: { readonly x: number; readonly z: number }, yaw: number): { x: number; z: number } {
  return {
    x: point.x * Math.cos(yaw) + point.z * Math.sin(yaw),
    z: -point.x * Math.sin(yaw) + point.z * Math.cos(yaw),
  }
}

describe('大帐三格朝向', () => {
  it('两种摆法：模型本地三格转过 yaw 后正落在主格与两张附格上', () => {
    const home = { col: 4, row: 5 }
    const existing = neighbors(home.col, home.row)[1]!
    const modelTiles = BUILDINGS['great-camp'].tiles!
    const candidates = greatCampAnnexCandidates(home, existing, flat, [], [])
    expect(candidates).toHaveLength(2)

    const origin = tileCenter(home.col, home.row)
    for (const pair of candidates) {
      const yaw = annexYawAt(home, pair[0]!)
      for (let index = 0; index < pair.length; index++) {
        const local = modelTiles[index + 1]!
        const moved = rotate(tileCenter(local.col, local.row), yaw)
        const wanted = tileCenter(pair[index]!.col, pair[index]!.row)
        expect(moved.x).toBeCloseTo(wanted.x - origin.x)
        expect(moved.z).toBeCloseTo(wanted.z - origin.z)
      }
    }
  })
})
