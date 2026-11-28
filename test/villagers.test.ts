import { describe, expect, it } from 'vitest'
import { BASE_CAMP_POPULATION } from '@src/game/core/balance'
import { facingAt, facingYaw, type BuildSite } from '@src/game/core/construction'
import { tileCenter, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import type { TileInfo, TileMap } from '@src/game/core/hex/tiles'
import {
  VILLAGER_NAMES,
  VILLAGER_SPOT_SLOTS,
  campDoor,
  campSpots,
  slotOffset,
  villagersAt,
  villagersOutAt,
  walkTargets,
} from '@src/game/core/villagers'

const FLAT: TileInfo = { inside: true, terrain: 'flat' }
const FOREST: TileInfo = { inside: true, terrain: 'forest', element: 'dense-forest' }
const LAKE: TileInfo = { inside: true, terrain: 'lake' }

/** 一张方方正正的空地小图，`blocked` 里的几格换成给的那一种；图外当作不存在 */
function tilesBlockedAt(
  blocked: readonly TileCoord[],
  tile: TileInfo = FOREST,
  all: TileInfo = FLAT,
): TileMap {
  const keys = new Set(blocked.map(tileKey))
  const map: TileMap = {
    get: (coord) => {
      if (Math.abs(coord.col) > 20 || Math.abs(coord.row) > 20) return undefined
      return keys.has(tileKey(coord)) ? tile : all
    },
    withoutElement: () => map,
  }
  return map
}

const CAMP: TileCoord = { col: 0, row: 0 }

function siteAt(coord: TileCoord): BuildSite {
  return { building: 'warehouse', coord, startedAt: 0 }
}

describe('居民', () => {
  it('同一张图同一座营地永远长出同一批人：名字不重、长相种子各不相同、住址是营地', () => {
    const first = villagersAt(CAMP, 4242)
    const again = villagersAt(CAMP, 4242)

    expect(first).toEqual(again)
    expect(first).toHaveLength(BASE_CAMP_POPULATION)
    expect(new Set(first.map((villager) => villager.name)).size).toBe(BASE_CAMP_POPULATION)
    expect(new Set(first.map((villager) => villager.seed)).size).toBe(BASE_CAMP_POPULATION)
    for (const villager of first) {
      expect(VILLAGER_NAMES).toContain(villager.name)
      expect(villager.home).toEqual(CAMP)
      expect(villager.workplace).toBeNull()
    }
    // 不一样的种子 / 营地会长出不一样的一批
    expect(villagersAt(CAMP, 4243)[0]?.seed).not.toBe(first[0]?.seed)
    expect(villagersAt({ col: 1, row: 0 }, 4242)[0]?.seed).not.toBe(first[0]?.seed)
  })

  it('空位只收走得过、又没盖东西的邻格，顺序固定；营地自己不算', () => {
    const tiles = tilesBlockedAt([{ col: 1, row: 0 }, { col: 0, row: 1 }])
    const spots = campSpots(CAMP, tiles, [siteAt({ col: 0, row: -1 })])
    expect(spots).toEqual([
      { col: -1, row: 1 },
      { col: -1, row: 0 },
      { col: -1, row: -1 },
    ])
    expect(spots.some((coord) => tileKey(coord) === tileKey(CAMP))).toBe(false)

    // 四周全是水：一个空位也没有，场景不挂人
    const shoreline = campSpots(CAMP, tilesBlockedAt([], LAKE, LAKE), [])
    expect(shoreline).toHaveLength(0)
  })

  it('闲逛只去相邻的空位：隔着一格的两个空位不从中间直穿', () => {
    // 营地东西两格彼此不相邻（中间隔着营地），南北两格才是相邻的
    const opposite = [
      { col: 1, row: 0 },
      { col: -1, row: 0 },
    ]
    expect(walkTargets(opposite, { col: 1, row: 0 })).toEqual([])

    const near = [...opposite, { col: 0, row: 1 }]
    expect(walkTargets(near, { col: 1, row: 0 })).toEqual([{ col: 0, row: 1 }])
    expect(walkTargets([], { col: 0, row: 0 })).toEqual([])
  })

  it('一格里的四个站位两两分开：同一格挤四个人也不会踩到一起', () => {
    const points = Array.from({ length: VILLAGER_SPOT_SLOTS }, (_, slot) =>
      slotOffset(slot, 8128),
    )
    expect(new Set(points.map((point) => `${point.x.toFixed(3)},${point.z.toFixed(3)}`)).size).toBe(
      VILLAGER_SPOT_SLOTS,
    )
    for (const point of points) {
      const radius = Math.hypot(point.x, point.z)
      // 站在格子里、又不缩到格心：格半径是 1
      expect(radius).toBeGreaterThan(0.3)
      expect(radius).toBeLessThan(0.5)
    }
  })

  it('作息窗口：08:00 出来，17:50 还在外面，18:00 整进屋', () => {
    expect(villagersOutAt(7.9)).toBe(false)
    expect(villagersOutAt(8)).toBe(true)
    expect(villagersOutAt(17.9)).toBe(true)
    expect(villagersOutAt(18)).toBe(false)
    expect(villagersOutAt(0)).toBe(false)
    expect(villagersOutAt(23)).toBe(false)
  })

  it('门口离格心 0.7，在帐篷的反侧 —— 出门不会从帐篷里穿出来', () => {
    const camp: TileCoord = { col: 3, row: 2 }
    const center = tileCenter(camp.col, camp.row)
    const door = campDoor(camp)
    const dx = door.x - center.x
    const dz = door.z - center.z
    expect(Math.hypot(dx, dz)).toBeCloseTo(0.7)

    // 帐篷在模型空间里偏后（-z）；门必须落在它的反侧
    const yaw = facingYaw(facingAt(camp, 'base-camp'))
    const tent = { x: -0.04, z: -0.26 }
    const tentX = tent.x * Math.cos(yaw) + tent.z * Math.sin(yaw)
    const tentZ = -tent.x * Math.sin(yaw) + tent.z * Math.cos(yaw)
    expect(dx * tentX + dz * tentZ).toBeLessThan(0)
  })
})
