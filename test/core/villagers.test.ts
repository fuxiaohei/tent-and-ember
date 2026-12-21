import { describe, expect, it } from 'vitest'
import { VILLAGERS_PER_HOME } from '@src/game/core/balance'
import { facingAt, facingYaw, type BuildSite } from '@src/game/core/construction'
import {
  neighbors,
  sameCoord,
  tileCenter,
  tileKey,
  type TileCoord,
} from '@src/game/core/hex/coords'
import type { TileInfo, TileMap } from '@src/game/core/hex/tiles'
import {
  HARVEST_STAND_GAP,
  HARVEST_STAND_RADIUS,
  VILLAGER_NAMES,
  VILLAGER_SPOT_SLOTS,
  arrivalCountOf,
  harvestSpot,
  homeDoor,
  homeRingWalk,
  homeSpots,
  harvestVillager,
  idleVillagers,
  jobPickScore,
  pickVillagerAt,
  slotOffset,
  traitMatches,
  traitOf,
  villagersAt,
  villagersOutAt,
  walkTargets,
  workerSpot,
  type Villager,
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
    withElement: () => map,
  }
  return map
}

const CAMP: TileCoord = { col: 0, row: 0 }

function siteAt(coord: TileCoord): BuildSite {
  return { building: 'warehouse', coord, startedAt: 0, workers: [], paused: false }
}

describe('居民', () => {
  it('同一张图同一座住址永远长出同一批人；第二座接在后面 id 顺延、名字与营地那批不重', () => {
    const first = villagersAt(CAMP, 4242)
    const again = villagersAt(CAMP, 4242)

    expect(first).toEqual(again)
    expect(first).toHaveLength(VILLAGERS_PER_HOME)
    expect(new Set(first.map((villager) => villager.name)).size).toBe(VILLAGERS_PER_HOME)
    expect(new Set(first.map((villager) => villager.seed)).size).toBe(VILLAGERS_PER_HOME)
    for (const villager of first) {
      expect(VILLAGER_NAMES).toContain(villager.name)
      expect(villager.home).toEqual(CAMP)
      expect(villager.workplace).toBeNull()
    }
    // 不一样的种子 / 住址会长出不一样的一批
    expect(villagersAt(CAMP, 4243)[0]?.seed).not.toBe(first[0]?.seed)
    expect(villagersAt({ col: 1, row: 0 }, 4242)[0]?.seed).not.toBe(first[0]?.seed)

    // 第二座住址接在后面：id 顺延、名字全局不重、住址各自一格
    const home: TileCoord = { col: 4, row: -2 }
    const homeCrew = villagersAt(home, 4242, first.length)
    expect(homeCrew.map((villager) => villager.id)).toEqual([4, 5, 6, 7])
    for (const villager of homeCrew) expect(villager.home).toEqual(home)
    const names = [...first, ...homeCrew].map((villager) => villager.name)
    expect(new Set(names).size).toBe(names.length)
    expect(new Set([...first, ...homeCrew].map((villager) => villager.seed)).size).toBe(8)
  })

  it('每座住址只收自己周围走得过、没盖东西的邻格；闲逛只去相邻空位', () => {
    const tiles = tilesBlockedAt([
      { col: 1, row: 0 },
      { col: 0, row: 1 },
    ])
    const spots = homeSpots(CAMP, tiles, [siteAt({ col: 0, row: -1 })])
    expect(spots).toEqual([
      { col: -1, row: 1 },
      { col: -1, row: 0 },
      { col: -1, row: -1 },
    ])
    expect(spots.some((coord) => tileKey(coord) === tileKey(CAMP))).toBe(false)

    // 四周全是水：一个空位也没有，场景不挂人
    const shoreline = homeSpots(CAMP, tilesBlockedAt([], LAKE, LAKE), [])
    expect(shoreline).toHaveLength(0)

    // 闲逛只去相邻的空位：隔着一格的两个空位不从中间直穿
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

  it('居民站位与走动：同格工位不重叠且朝格心，闲逛只绕住址邻格', () => {
    const points = Array.from({ length: VILLAGER_SPOT_SLOTS }, (_, slot) => slotOffset(slot, 8128))
    expect(new Set(points.map((point) => `${point.x.toFixed(3)},${point.z.toFixed(3)}`)).size).toBe(
      VILLAGER_SPOT_SLOTS,
    )
    for (const point of points) {
      const radius = Math.hypot(point.x, point.z)
      // 站在格子里、又不缩到格心：格半径是 1
      expect(radius).toBeGreaterThan(0.3)
      expect(radius).toBeLessThan(0.5)
    }

    {
      const coord: TileCoord = { col: 4, row: 3 }
      const center = tileCenter(coord.col, coord.row)
      const first = workerSpot(0, coord, 'lumber-camp')
      const second = workerSpot(1, coord, 'lumber-camp')
      expect(Math.hypot(first.x - second.x, first.z - second.z)).toBeGreaterThan(0.4)
      for (const spot of [first, second]) {
        // 站在格子里（格半径 1），但不在格心
        expect(Math.hypot(spot.x - center.x, spot.z - center.z)).toBeLessThan(1)
        expect(Math.hypot(spot.x - center.x, spot.z - center.z)).toBeGreaterThan(0.3)
        // 朝向格心：朝前的方向是 (sin yaw, cos yaw)
        const facing =
          Math.sin(spot.yaw) * (center.x - spot.x) + Math.cos(spot.yaw) * (center.z - spot.z)
        expect(facing).toBeCloseTo(Math.hypot(center.x - spot.x, center.z - spot.z))
      }
    }
    const from: TileCoord = { col: -1, row: 0 }
    const to: TileCoord = { col: 1, row: 0 }
    const flat = tilesBlockedAt([])
    const path = homeRingWalk(CAMP, from, to, flat)
    expect(path[0]).toEqual(from)
    expect(path.at(-1)).toEqual(to)
    expect(path.some((coord) => sameCoord(coord, CAMP))).toBe(false)
    for (let index = 1; index < path.length; index++) {
      expect(neighbors(path[index - 1]!.col, path[index - 1]!.row)).toContainEqual(path[index])
    }

    // 同格交回一格；两端有一个不在营地邻位上就交回空
    expect(homeRingWalk(CAMP, from, from, flat)).toEqual([from])
    expect(homeRingWalk(CAMP, { col: 3, row: 3 }, to, flat)).toEqual([])

    // 近的那一边被水挡住就绕远的一边；两边都挡住才交回空
    const next = path[1]!
    const oneSide = homeRingWalk(CAMP, from, to, tilesBlockedAt([next], LAKE, FLAT))
    expect(oneSide.at(-1)).toEqual(to)
    expect(oneSide.some((coord) => sameCoord(coord, next))).toBe(false)
    const ringBlocked = neighbors(CAMP.col, CAMP.row).filter(
      (coord) => !sameCoord(coord, from) && !sameCoord(coord, to),
    )
    expect(homeRingWalk(CAMP, from, to, tilesBlockedAt(ringBlocked, LAKE, FLAT))).toEqual([])
  })

  it('作息窗口：08:00 出来，17:50 还在外面，18:00 整进屋', () => {
    expect(villagersOutAt(7.9)).toBe(false)
    expect(villagersOutAt(8)).toBe(true)
    expect(villagersOutAt(17.9)).toBe(true)
    expect(villagersOutAt(18)).toBe(false)
    expect(villagersOutAt(0)).toBe(false)
    expect(villagersOutAt(23)).toBe(false)
  })

  it('补岗按分数升序取前几个：已有工作地的不进候选，打平按 id；派工分数=距离 60%+特质 40%', () => {
    const crew = villagersAt(CAMP, 4242)
    const busy = crew.map((villager, index) =>
      index === 0 ? { ...villager, workplace: { col: 2, row: 2 } } : villager,
    )
    expect(idleVillagers(busy, 2).map((villager) => villager.id)).toEqual([1, 2])
    expect(idleVillagers(busy, 1).map((villager) => villager.id)).toEqual([1])
    expect(idleVillagers(busy, 99)).toHaveLength(3)
    expect(idleVillagers([], 2)).toEqual([])

    {
      const seeds = Array.from({ length: 200 }, (_, index) => index + 1)
      const matched = seeds.filter((seed) => traitMatches(traitOf(seed), 'fishery'))
      const plain = seeds.filter((seed) => !traitMatches(traitOf(seed), 'fishery'))
      // 0/2 不对口、1/3 对口
      const crew: Villager[] = [plain[0]!, matched[0]!, plain[1]!, matched[1]!].map(
        (seed, index) => ({
          id: index,
          name: `V${index}`,
          seed,
          home: CAMP,
          workplace: null,
          mood: 60,
        }),
      )
      const scoreOf = (villager: Villager): number =>
        traitMatches(traitOf(villager.seed), 'fishery') ? 0 : 1
      expect({
        all: idleVillagers(crew, 4, scoreOf).map((villager) => villager.id),
        fill: idleVillagers(crew, 2, scoreOf).map((villager) => villager.id),
        tie: idleVillagers(crew, 4, () => 0).map((villager) => villager.id),
      }).toEqual({ all: [1, 3, 0, 2], fill: [1, 3], tie: [0, 1, 2, 3] })
    }

    const score = (distance: number, maxDistance: number, matched: boolean): number =>
      Number(jobPickScore(distance, maxDistance, matched).toFixed(6))
    expect({
      // 近的不对口（0.6×0.1 + 0.4）压过远的对口（0.6×1）
      nearUnmatched: score(1, 10, false),
      farMatched: score(10, 10, true),
      // 差距不大时对口反超：九成远的不对口输给对口的
      matchedBeatsNearUnmatched: jobPickScore(9, 10, false) > jobPickScore(10, 10, true),
      // 全同距时特质定胜负；没人跑过远路时归一底保 1
      sameDistanceMatched: score(5, 5, true),
      sameDistanceUnmatched: score(5, 5, false),
      zeroDistance: score(0, 0, true),
    }).toEqual({
      nearUnmatched: 0.46,
      farMatched: 0.6,
      matchedBeatsNearUnmatched: true,
      sameDistanceMatched: 0.6,
      sameDistanceUnmatched: 1,
      zeroDistance: 0,
    })
  })

  it('特质同种子同结果，六种都摇得到；对口按建筑查，林场与伐木场同斧手', () => {
    const seeds = Array.from({ length: 200 }, (_, index) => index * 7919 + 13)
    const traits = seeds.map(traitOf)
    expect({
      stable: seeds.every((seed, index) => traitOf(seed) === traits[index]),
      kinds: [...new Set(traits)].sort(),
      lumber: traitMatches('axer', 'lumber-camp'),
      timber: traitMatches('axer', 'timber-camp'),
      wrong: traitMatches('axer', 'quarry'),
    }).toEqual({
      stable: true,
      kinds: ['axer', 'fisher', 'green-thumb', 'handy', 'mason', 'optimist'],
      lumber: true,
      timber: true,
      wrong: false,
    })
  })

  it('居民门口与伐木工站位：门口在帐篷反侧，伐木工只留一个在来路侧面向格心', () => {
    {
      const camp: TileCoord = { col: 3, row: 2 }
      const center = tileCenter(camp.col, camp.row)
      const door = homeDoor(camp, 'base-camp')
      const dx = door.x - center.x
      const dz = door.z - center.z
      expect(Math.hypot(dx, dz)).toBeCloseTo(0.7)
      expect(
        Math.hypot(
          homeDoor(camp, 'residence').x - center.x,
          homeDoor(camp, 'residence').z - center.z,
        ),
      ).toBeCloseTo(0.7)

      // 帐篷在模型空间里偏后（-z）；门必须落在它的反侧
      const yaw = facingYaw(facingAt(camp, 'base-camp'))
      const tent = { x: -0.04, z: -0.26 }
      const tentX = tent.x * Math.cos(yaw) + tent.z * Math.sin(yaw)
      const tentZ = -tent.x * Math.sin(yaw) + tent.z * Math.cos(yaw)
      expect(dx * tentX + dz * tentZ).toBeLessThan(0)

      // 大营是双格建筑：模型按主 → 附方位摆，门跟着转，永远在隔壁格的侧面
      const annex: TileCoord = { col: 4, row: 2 }
      const annexDoor = homeDoor(camp, 'grand-camp', [annex])
      const annexCenter = tileCenter(annex.col, annex.row)
      expect(
        (annexDoor.x - center.x) * (annexCenter.x - center.x) +
          (annexDoor.z - center.z) * (annexCenter.z - center.z),
      ).toBeCloseTo(0)
      expect(Math.hypot(annexDoor.x - center.x, annexDoor.z - center.z)).toBeCloseTo(0.7)
    }
    {
      const crew = villagersAt(CAMP, 4242)
      const camp: TileCoord = { col: 2, row: 1 }
      const other: TileCoord = { col: 5, row: 5 }
      const assigned = crew.map((villager, index) => ({
        ...villager,
        workplace: index < 2 ? camp : index === 2 ? other : null,
      }))

      expect(harvestVillager(assigned, camp)?.id).toBe(0)
      expect(harvestVillager(assigned, other)?.id).toBe(2)
      expect(harvestVillager(assigned, { col: 9, row: 9 })).toBeNull()
      expect(harvestVillager([], camp)).toBeNull()

      // 砍树站位在来路那一侧、离格心一臂、面朝格心
      const coord: TileCoord = { col: 3, row: 2 }
      const center = tileCenter(coord.col, coord.row)
      const from = { x: center.x + 0.9, z: center.z - 0.4 }
      const spot = harvestSpot(coord, from)

      expect(Math.hypot(spot.x - center.x, spot.z - center.z)).toBeCloseTo(HARVEST_STAND_RADIUS)
      // 站在来路那一侧：与 from 相对格心的方向同向
      const inward =
        (spot.x - center.x) * (from.x - center.x) + (spot.z - center.z) * (from.z - center.z)
      expect(inward).toBeGreaterThan(0)
      // 朝向格心：朝前的方向是 (sin yaw, cos yaw)
      const facing =
        Math.sin(spot.yaw) * (center.x - spot.x) + Math.cos(spot.yaw) * (center.z - spot.z)
      expect(facing).toBeCloseTo(HARVEST_STAND_RADIUS)

      // 正好站在格心（走位不会发生）：仍交出格内一点和确定朝向
      const fallback = harvestSpot(coord, center)
      expect(Math.hypot(fallback.x - center.x, fallback.z - center.z)).toBeCloseTo(
        HARVEST_STAND_RADIUS,
      )
      expect(Number.isFinite(fallback.yaw)).toBe(true)

      // 砍树的人对着树：站在树朝镜头那一侧、离树干一臂，朝向树干
      const treeCoord: TileCoord = { col: 3, row: 2 }
      const treeCenter = tileCenter(treeCoord.col, treeCoord.row)
      const nearTree = { x: treeCenter.x + 0.42, z: treeCenter.z - 0.3 }
      const farTree = { x: treeCenter.x - 0.7, z: treeCenter.z + 0.2 }
      const fromFar = { x: treeCenter.x + 6, z: treeCenter.z + 6 }
      // 镜头在 (sin, cos) 方向：人站到树与镜头之间，树就不会挡住人
      const viewYaw = Math.PI / 4
      const treeSpot = harvestSpot(treeCoord, fromFar, [farTree, nearTree], viewYaw)

      // 挑最靠镜头的那棵：站位就在它旁边一臂远
      const treeGap = Math.hypot(treeSpot.x - nearTree.x, treeSpot.z - nearTree.z)
      expect(treeGap).toBeCloseTo(HARVEST_STAND_GAP)
      // 站在树朝镜头那一侧（再偏一点，不正对镜头）
      const camera = { x: Math.sin(viewYaw), z: Math.cos(viewYaw) }
      const towardCamera = (treeSpot.x - nearTree.x) * camera.x + (treeSpot.z - nearTree.z) * camera.z
      expect(towardCamera).toBeGreaterThan(HARVEST_STAND_GAP * 0.5)
      expect(towardCamera).toBeLessThan(HARVEST_STAND_GAP)
      // 朝向树干：朝前的方向是 (sin yaw, cos yaw)
      const treeFacing =
        Math.sin(treeSpot.yaw) * (nearTree.x - treeSpot.x) +
        Math.cos(treeSpot.yaw) * (nearTree.z - treeSpot.z)
      expect(treeFacing).toBeCloseTo(treeGap)
      // 树贴在格边时不追到隔壁格去：站位仍在格内
      const rim = { x: treeCenter.x + 0.8, z: treeCenter.z }
      const clamped = harvestSpot(treeCoord, fromFar, [rim], viewYaw)
      expect(Math.hypot(clamped.x - treeCenter.x, clamped.z - treeCenter.z)).toBeLessThanOrEqual(
        0.72 + 1e-9,
      )
    }
  })

})

describe('找人', () => {
  const pick = (x: number, y: number, radius = 18): number | null =>
    pickVillagerAt(
      [
        { id: 3, x: 10, y: 10, visible: true },
        { id: 7, x: 12, y: 11, visible: true },
        { id: 9, x: 11, y: 11, visible: false },
      ],
      x,
      y,
      radius,
    )

  it('找人：半径内取最近且可见，超距 / 空候选 / 不可见交 null，并列取 id 小', () => {
    expect(pick(11, 11)).toBe(7)
    // 9 离得最近但不在场，落到次近的 3
    expect(pick(10.5, 10.5)).toBe(3)
    expect(pick(100, 100)).toBeNull()
    expect(pickVillagerAt([], 0, 0, 18)).toBeNull()

    {
      expect(
        pickVillagerAt(
          [
            { id: 5, x: 1, y: 0, visible: true },
            { id: 2, x: -1, y: 0, visible: true },
          ],
          0,
          0,
          18,
        ),
      ).toBe(2)
    }
  })

})

describe('缺人摇号', () => {
  it('0 位不来、1 位来 1、2~3 位摇 1~2、≥4 位摇 2~3；同 salt 同结果', () => {
    const salts = Array.from({ length: 50 }, (_, index) => index + 1)
    expect({
      empty: arrivalCountOf(0, 1),
      single: arrivalCountOf(1, 1),
      small: salts.every((salt) => {
        const count = arrivalCountOf(2, salt)
        return count >= 1 && count <= 2
      }),
      smallThree: salts.every((salt) => {
        const count = arrivalCountOf(3, salt)
        return count >= 1 && count <= 2
      }),
      big: salts.every((salt) => {
        const count = arrivalCountOf(8, salt)
        return count >= 2 && count <= 3
      }),
      same: arrivalCountOf(6, 42) === arrivalCountOf(6, 42),
    }).toEqual({
      empty: 0,
      single: 1,
      small: true,
      smallThree: true,
      big: true,
      same: true,
    })
  })

  it('同地块优先：距离项折半，同地块远者压过跨地块近者（同不对口）', () => {
    expect({
      halved: jobPickScore(6, 8, false, true) < jobPickScore(6, 8, false, false),
      sameParcelWins: jobPickScore(6, 8, false, true) < jobPickScore(5, 8, false, false),
      crossUnchanged: jobPickScore(6, 8, false, false),
    }).toEqual({ halved: true, sameParcelWins: true, crossUnchanged: 0.85 })
  })
})
