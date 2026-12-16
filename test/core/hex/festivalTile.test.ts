import { describe, expect, it } from 'vitest'
import {
  festivalSpotsOf,
  festivalTileOf,
} from '@src/game/core/hex/festivalTile'
import { hexDistance, neighbors, sameCoord, tileKey, type TileCoord } from '@src/game/core/hex/coords'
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

/** 以 center 为心、半径 radius 的小图：没给的地表全铺 FLAT，后来的覆盖先铺的 */
function disk(
  center: TileCoord,
  radius: number,
  entries: readonly (readonly [TileCoord, TileInfo])[] = [],
): TileMap {
  const all: (readonly [TileCoord, TileInfo])[] = []
  for (let dcol = -radius; dcol <= radius; dcol++) {
    for (let drow = -radius; drow <= radius; drow++) {
      const coord = { col: center.col + dcol, row: center.row + drow }
      if (hexDistance(center, coord) <= radius) all.push([coord, FLAT])
    }
  }
  return aroundCamp([...all, ...entries])
}

describe('节庆站位', () => {
  it('节庆站位：中心 1~3 圈每格 3 人先近后远，建筑 / 树石 / 水 / 旗标不站，无空地交空表', () => {
    {
      const center: TileCoord = { col: 3, row: 3 }
      const spots = festivalSpotsOf(center, disk(center, 4), [])
      const perTile = new Map<string, number[]>()
      for (const spot of spots) {
        const key = tileKey(spot.coord)
        perTile.set(key, [...(perTile.get(key) ?? []), spot.slot])
      }
      expect({
        // 一圈 6 / 12 / 18 格，每格 3 人
        total: spots.length,
        byDistance: [1, 2, 3].map(
          (distance) => spots.filter((spot) => hexDistance(center, spot.coord) === distance).length,
        ),
        threePerTile: [...perTile.values()].every((slots) => slots.join() === '0,1,2'),
        nearestFirst: spots.every(
          (spot, index) =>
            index === 0 ||
            hexDistance(center, spots[index - 1]!.coord) <= hexDistance(center, spot.coord),
        ),
      }).toEqual({
        total: 108,
        byDistance: [18, 36, 54],
        threePerTile: true,
        nearestFirst: true,
      })
    }
    {
      const center: TileCoord = { col: 3, row: 3 }
      const ring = neighbors(center.col, center.row)
      const building = ring[0]!
      const annex = ring[1]!
      const forest = ring[2]!
      const stone = ring[3]!
      const lake = ring[4]!
      const post = ring[5]!
      const spots = festivalSpotsOf(
        center,
        disk(center, 4, [
          [forest, { inside: true, terrain: 'flat', element: 'dense-forest' }],
          [stone, { inside: true, terrain: 'flat', element: 'many-stones' }],
          [lake, LAKE],
        ]),
        [{ coord: building, annexes: [annex] }],
        post,
      )
      const used = new Set(spots.map((spot) => tileKey(spot.coord)))
      expect({
        building: used.has(tileKey(building)),
        annex: used.has(tileKey(annex)),
        forest: used.has(tileKey(forest)),
        stone: used.has(tileKey(stone)),
        lake: used.has(tileKey(lake)),
        post: used.has(tileKey(post)),
        // 一圈六格全废，一圈没人；人都在外圈
        ringOne: spots.filter((spot) => hexDistance(center, spot.coord) === 1).length,
      }).toEqual({
        building: false,
        annex: false,
        forest: false,
        stone: false,
        lake: false,
        post: false,
        ringOne: 0,
      })
    }
    {
      const center: TileCoord = { col: 3, row: 3 }
      expect(festivalSpotsOf(center, aroundCamp([[center, FLAT]]), [])).toEqual([])
    }
  })

})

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
      // 商队旗标格不落中心
      avoidPost: !sameCoord(festivalTileOf(camp, flat, [], ring[0]!), ring[0]!),
    }).toEqual({
      lastSpot: open,
      full: camp,
      allWater: camp,
      stable: true,
      inRing: true,
      avoidPost: true,
    })
  })
})
