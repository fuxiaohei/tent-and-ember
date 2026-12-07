import { describe, expect, it } from 'vitest'
import { festivalTileOf } from '@src/game/core/hex/festivalTile'
import { neighbors, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import type { TileInfo, TileMap } from '@src/game/core/hex/tiles'

const FLAT: TileInfo = { inside: true, terrain: 'flat' }
const LAKE: TileInfo = { inside: true, terrain: 'lake' }

/** 营地一圈的小图：按给的地表铺，没给的算图外 */
function aroundCamp(entries: readonly (readonly [TileCoord, TileInfo])[]): TileMap {
  const cells = new Map(entries.map(([coord, info]) => [`${coord.col},${coord.row}`, info]))
  return {
    get: (coord) => cells.get(`${coord.col},${coord.row}`),
    withoutElement: () => aroundCamp(entries),
    withElement: () => aroundCamp(entries),
  }
}

describe('节庆中心落格', () => {
  it('营地旁只留一块空地就落它；全占着落回营地；湖里的不落', () => {
    const camp: TileCoord = { col: 0, row: 0 }
    const ring = neighbors(camp.col, camp.row)
    const flat = aroundCamp([[camp, FLAT], ...ring.map((coord) => [coord, FLAT] as const)])
    const water = aroundCamp([
      [camp, FLAT],
      ...ring.map((coord) => [coord, LAKE] as const),
    ])
    const open = ring[4]!
    return expect({
      // 六个邻居占五个，剩下那块就是落点
      lastSpot: festivalTileOf(
        camp,
        flat,
        ring.filter((coord) => coord !== open).map((coord) => ({ coord })),
      ),
      // 全占着落回营地
      full: festivalTileOf(camp, flat, ring.map((coord) => ({ coord }))),
      // 全是湖（走不通）也落回营地
      allWater: festivalTileOf(camp, water, []),
      // 空着的时候落点就是邻居里的一块，而且同一张图不跳
      stable: sameCoord(festivalTileOf(camp, flat, []), festivalTileOf(camp, flat, [])),
      inRing: ring.some((coord) => sameCoord(coord, festivalTileOf(camp, flat, []))),
    }).toEqual({
      lastSpot: open,
      full: camp,
      allWater: camp,
      stable: true,
      inRing: true,
    })
  })
})
