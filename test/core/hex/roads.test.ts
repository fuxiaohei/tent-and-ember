/**
 * 路网：新建筑接上最近的路 / 建筑、路段只加边不重复；绕太远的走线拉近道。
 */
import { describe, expect, it } from 'vitest'
import {
  linkKey,
  roadTo,
  shortcutOf,
  withLinks,
  type RoadLink,
} from '@src/game/core/hex/roads'
import {
  neighbors,
  tileKey,
  type TileCoord,
} from '@src/game/core/hex/coords'
import { tilesOf } from '@test/core/worldFixtures'

const camp = { col: 0, row: 0 }

describe('铺路', () => {
  it('接最近的路或建筑：第一座接营地，第二座接最近的一格；被围住交回空', () => {
    // (4,2) 六面被林子围死
    const wall = Object.fromEntries(
      neighbors(4, 2).map((coord) => [
        tileKey(coord),
        { inside: true, terrain: 'forest', element: 'dense-forest' },
      ]),
    )
    const tiles = tilesOf({ ...wall, '4,2': { inside: true, terrain: 'grass' } })
    // 第一座：路网空，接到营地
    const first = roadTo({ col: 2, row: 0 }, { roads: [], sites: [camp] }, tiles)
    expect({
      head: first[0],
      tail: first[first.length - 1],
      steps: first.length - 1,
    }).toEqual({ head: { col: 2, row: 0 }, tail: camp, steps: 2 })
    // 第二座：接到最近的 (2,0)，不是营地
    const roads = withLinks([], first)
    const second = roadTo({ col: 4, row: 0 }, { roads, sites: [camp, { col: 2, row: 0 }] }, tiles)
    expect(second[second.length - 1]).toEqual({ col: 2, row: 0 })
    // 被围住的格走不到路网
    expect(roadTo({ col: 4, row: 2 }, { roads, sites: [camp] }, tiles)).toEqual([])
  })

  it('withLinks 只加边不重复；近道省得够多才拉', () => {
    const tiles = tilesOf({})
    // 直走 4 段的两地，路网绕了 12 段
    const detour: readonly TileCoord[] = [
      { col: 0, row: 0 },
      { col: 0, row: 1 },
      { col: 0, row: 2 },
      { col: 0, row: 3 },
      { col: 0, row: 4 },
      { col: 1, row: 4 },
      { col: 2, row: 4 },
      { col: 3, row: 4 },
      { col: 4, row: 4 },
      { col: 4, row: 3 },
      { col: 4, row: 2 },
      { col: 4, row: 1 },
      { col: 4, row: 0 },
    ]
    const roads = withLinks([], detour)
    expect(roads).toHaveLength(12)
    // 同一条线再并：一段不多，原样交回同一份
    expect(withLinks(roads, detour)).toBe(roads)
    // 绕出一半以上、又省下够多段 → 拉一条直走进图
    const shortcut = shortcutOf({ col: 0, row: 0 }, { col: 4, row: 0 }, roads, tiles)
    expect(shortcut).toEqual([
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 2, row: 0 },
      { col: 3, row: 0 },
      { col: 4, row: 0 },
    ])
    // 已经够直的不拉（起终点相邻更不拉）
    const laid = withLinks(roads, shortcut) as readonly RoadLink[]
    expect(shortcutOf({ col: 0, row: 0 }, { col: 4, row: 0 }, laid, tiles)).toEqual([])
    expect(shortcutOf({ col: 0, row: 0 }, { col: 1, row: 0 }, laid, tiles)).toEqual([])
  })
})
