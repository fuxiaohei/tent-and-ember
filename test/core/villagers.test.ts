/**
 * 村民数据与站位：名字派生、干活站位、营地选址。
 */
import { describe, expect, it } from 'vitest'
import { decodeLocalKey, tileCenter } from '@src/game/core/hex/coords'
import { MAX_FRAME, inTier, tierCells } from '@src/game/core/hex/expand'
import { buildGrandLand } from '@src/game/core/hex/grandLand'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import {
  VILLAGER_COUNT,
  VILLAGER_NAMES,
  homeSpots,
  slotOffset,
  villagersAt,
  villagersOutAt,
  walkTargets,
  workSpot,
} from '@src/game/core/villagers'
import type { TileInfo, TileMap } from '@src/game/core/hex/tiles'

/** 只装关心格子的格子表 */
function tilesOf(infos: Record<string, TileInfo>): TileMap {
  const map = new Map(Object.entries(infos))
  const get = (coord: { col: number; row: number }): TileInfo | undefined =>
    map.get(`${coord.col},${coord.row}`)
  return {
    get,
    withoutElement(coord) {
      const tile = get(coord)
      if (tile === undefined || tile.element === undefined) return this
      const next = new Map(map)
      next.set(`${coord.col},${coord.row}`, { inside: tile.inside, terrain: tile.terrain })
      return tilesOf(Object.fromEntries(next))
    },
    withElement(coord, element) {
      return tilesOf({ ...Object.fromEntries(map), [`${coord.col},${coord.row}`]: { ...get(coord)!, element } })
    },
  }
}

const camp = { col: 12, row: 15 }

describe('村民派生', () => {
  it('4 个短名不重复、同一局同一批人', () => {
    const first = villagersAt(camp, 7)
    expect(first).toHaveLength(VILLAGER_COUNT)
    expect(new Set(first.map((villager) => villager.name)).size).toBe(VILLAGER_COUNT)
    for (const villager of first) expect(VILLAGER_NAMES).toContain(villager.name)
    expect(villagersAt(camp, 7)).toEqual(first)
    expect(new Set(first.map((villager) => villager.seed)).size).toBe(VILLAGER_COUNT)
  })

  it('站位圈四等分：四个位互不重叠、都在格内', () => {
    const spots = [0, 1, 2, 3].map((slot) => slotOffset(slot, 7))
    for (const spot of spots) {
      expect(Math.hypot(spot.x, spot.z)).toBeLessThan(0.866)
    }
    for (let a = 0; a < spots.length; a++) {
      for (let b = a + 1; b < spots.length; b++) {
        expect(Math.hypot(spots[a]!.x - spots[b]!.x, spots[a]!.z - spots[b]!.z)).toBeGreaterThan(0.2)
      }
    }
  })
})

describe('作息', () => {
  it('07:00–19:00 出门，其余在帐篷里：18 点在外、19 点在家', () => {
    expect([6, 7, 18, 19, 23, 0].map((hours) => villagersOutAt(hours))).toEqual([
      false,
      true,
      true,
      false,
      false,
      false,
    ])
  })
})

describe('闲逛圈', () => {
  it('营地周围的陆地格才进圈；下一步只走邻格', () => {
    // 1 号邻居是水、2 号邻居出了地块：都进不了圈
    const tiles = tilesOf({
      '0,0': { inside: true, terrain: 'grass' },
      '1,0': { inside: true, terrain: 'lake' },
      '0,1': { inside: false, terrain: 'flat' },
      '-1,1': { inside: true, terrain: 'forest', element: 'dense-forest' },
      '-1,0': { inside: true, terrain: 'rocky', element: 'many-stones' },
      '-1,-1': { inside: true, terrain: 'grass' },
    })
    const spots = homeSpots({ col: 0, row: 0 }, tiles)
    // 有资源覆盖的（林 / 石）不进圈，只留真正的空地
    expect(spots).toEqual([{ col: -1, row: -1 }])
    // 从一格出发只收它的邻格：(-1,1) 不挨着 (-1,-1)，不进候选
    expect(walkTargets([{ col: -1, row: 1 }, { col: 0, row: 0 }], { col: -1, row: -1 })).toEqual([
      { col: 0, row: 0 },
    ])
    expect(walkTargets(spots, null)).toBe(spots)
  })

  it('真图上营地周围总有可走的格子', () => {
    const land = buildGrandLand({ seed: 7 })
    expect(homeSpots(land.camp, land.tiles).length).toBeGreaterThanOrEqual(4)
  })
})

describe('干活站位', () => {
  const target = { col: 8, row: 15 }

  it('面朝格心、向营地一侧偏；水格退到岸边', () => {
    const wood = workSpot(target, camp, 'wood')
    const fish = workSpot(target, camp, 'fish')
    const center = tileCenter(target.col, target.row)
    const campCenter = tileCenter(camp.col, camp.row)
    for (const spot of [wood, fish]) {
      // 站位在格心与营地之间那一侧
      expect((spot.x - center.x) * (campCenter.x - center.x)).toBeGreaterThanOrEqual(0)
      // 朝向格心
      const facing = Math.atan2(center.x - spot.x, center.z - spot.z)
      expect(Math.abs(spot.yaw - facing)).toBeLessThan(1e-9)
    }
    const dist = (spot: { x: number; z: number }): number =>
      Math.hypot(spot.x - center.x, spot.z - center.z)
    expect(dist(fish)).toBeGreaterThan(dist(wood))
  })
})

describe('营地选址', () => {
  it('起始窗里环上空地最多的空地格：在窗内、上得去、不长东西、周围敞亮', () => {
    const land = buildGrandLand({ seed: 7 })
    expect(inTier(0, land.camp.col, land.camp.row)).toBe(true)
    const tile = land.tiles.get(land.camp)!
    expect(tile.inside).toBe(true)
    expect(isWaterTerrain(tile.terrain)).toBe(false)
    expect(tile.element).toBeUndefined()
    // 同 seed 稳定；窗里真有空地可选
    expect(buildGrandLand({ seed: 7 }).camp).toEqual(land.camp)
    let empty = 0
    for (const key of tierCells(0)) {
      const cell = decodeLocalKey(MAX_FRAME, key)
      const info = land.tiles.get(cell)
      if (info?.inside && !isWaterTerrain(info.terrain) && info.element === undefined) empty++
    }
    expect(empty).toBeGreaterThan(0)
    // 周围的空地够四个人闲逛
    expect(homeSpots(land.camp, land.tiles).length).toBeGreaterThanOrEqual(4)
  })
})
