/**
 * 真图上的按棵掉：真实树量（30~40）下，刚过一棵的量不能连环掉。
 * （浏览器实测抓到过的 bug：掉过的树不在列表里，累计从 0 重数，一过单棵就掉光。）
 */
import { describe, expect, it } from 'vitest'
import {
  chopGather,
  tileAmountOf,
  type GatherWorld,
} from '@src/game/core/gather'
import { isForestElement } from '@src/game/core/hex/tiles'
import { MAX_FRAME, tierCells } from '@src/game/core/hex/expand'
import { decodeLocalKey, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { buildGrandLand } from '@src/game/core/hex/grandLand'
import type { GatherTask } from '@src/game/core/villagers'

describe('真图上的按棵掉', () => {
  it('分步结算：掉一棵的量只掉一棵，刚过界不连环', () => {
    const land = buildGrandLand({ seed: 7 })
    const world: GatherWorld = { tiles: land.tiles, props: land.props, fish: land.fish, frozen: false }
    let coord: TileCoord | null = null
    for (const key of tierCells(0)) {
      const cell = decodeLocalKey(MAX_FRAME, key)
      const tile = world.tiles.get(cell)
      if (tile?.inside && isForestElement(tile.element) && tileAmountOf(world, cell, 'wood') >= 90) {
        coord = cell
        break
      }
    }
    expect(coord).not.toBeNull()
    const firstWood = world.props.trees.find((tree) => sameCoord(tree, coord!))!.wood
    const amount = tileAmountOf(world, coord!, 'wood')
    const task: GatherTask = {
      villagerId: 0,
      target: coord!,
      resource: 'wood',
      amount,
      taken: 0,
    }
    // 采够第一棵：只掉那一棵
    const one = chopGather(task, world, firstWood)
    expect(tileAmountOf(one.world, coord!, 'wood')).toBe(amount - firstWood)
    // 刚过第一棵的量：已掉的不重数，后面的还在
    const two = chopGather(one.task, one.world, 1)
    expect(tileAmountOf(two.world, coord!, 'wood')).toBe(amount - firstWood)
  })
})
