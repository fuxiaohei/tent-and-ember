import { describe, expect, it } from 'vitest'
import { GATHER_RANGE_TILES, TERRAIN_KINDS } from '@src/game/core/balance'
import { gatherResourceAt, type GatherWorld } from '@src/game/core/gather'
import { hexDistance, localKey, type TileCoord } from '@src/game/core/hex/coords'
import {
  MAX_FRAME,
  MAX_TIER,
  TIER_COUNT,
  foggedCells,
  inTier,
  ringCells,
  tierCells,
  tierFrame,
} from '@src/game/core/hex/expand'
import { buildGrandLand } from '@src/game/core/hex/grandLand'

/** 三个区：起始窗 + 两个扩大环 */
const TIERS = [0, 1, 2] as const

describe('扩大档位', () => {
  it('低档窗口套在高档里，每扩大一档露出的那一圈 = 高档 − 低档', () => {
    // 套嵌：低档的格永远在高档里
    expect([...tierCells(0)].every((key) => tierCells(1).has(key))).toBe(true)
    expect([...tierCells(1)].every((key) => tierCells(2).has(key))).toBe(true)

    // 环 = 高档 − 低档；tier 0 没有上一档，整窗就是环
    for (const tier of TIERS) {
      const lower = tier === 0 ? new Set<number>() : tierCells(tier - 1)
      expect({
        tier,
        ringIsDifference: [...ringCells(tier)].sort((a, b) => a - b).join() ===
          [...tierCells(tier)].filter((key) => !lower.has(key)).sort((a, b) => a - b).join(),
      }).toEqual({ tier, ringIsDifference: true })
    }
  })

  it('越界的档位夹回合法档：-1 取起始窗，99 取整图', () => {
    expect({ below: tierFrame(-1), above: tierFrame(99) }).toEqual({
      below: tierFrame(0),
      above: tierFrame(MAX_TIER),
    })
  })

  it('雾 = 整图减当前窗口；窗口外的格才在雾里', () => {
    for (const tier of TIERS) {
      const fog = foggedCells(tier)
      expect(fog.size).toBe(MAX_FRAME.cols * MAX_FRAME.rows - tierCells(tier).size)
      for (const key of fog) {
        const col = key % MAX_FRAME.cols
        const row = Math.floor(key / MAX_FRAME.cols)
        expect(inTier(tier, col, row)).toBe(false)
      }
    }
  })
})

describe('大图的资源', () => {
  it('营地 8 格内树 / 石 / 鱼三种齐：派工开得了张（几个种子都够）', () => {
    for (const seed of [7, 20261113, 3, 99]) {
      const land = buildGrandLand({ seed })
      const world: GatherWorld = {
        tiles: land.tiles,
        props: land.props,
        fish: land.fish,
        frozen: false,
      }
      const found = new Set<string>()
      for (let row = land.camp.row - GATHER_RANGE_TILES; row <= land.camp.row + GATHER_RANGE_TILES; row++) {
        for (let col = land.camp.col - GATHER_RANGE_TILES; col <= land.camp.col + GATHER_RANGE_TILES; col++) {
          const coord = { col, row }
          if (hexDistance(land.camp, coord) > GATHER_RANGE_TILES) continue
          const resource = gatherResourceAt(world, coord)
          if (resource !== null) found.add(resource)
        }
      }
      expect([...found].sort()).toEqual(['fish', 'stone', 'wood'])
    }
  })

  it('最小的图里就有石头；黏土与铁只在扩大环，每环一片', () => {
    const land = buildGrandLand({ seed: 7 })
    const deposits = land.props.deposits ?? []

    // 起始窗：有石头（岩床 / 砾石边上有石头），没有矿
    const start = tierCells(0)
    const startRocks = land.props.rocks.filter((rock) => start.has(localKey(MAX_FRAME, rock.col, rock.row)))
    expect(startRocks.length).toBeGreaterThan(0)
    expect(deposits.filter((deposit) => start.has(localKey(MAX_FRAME, deposit.col, deposit.row)))).toEqual([])

    // 每个扩大环：一片黏土 + 一片铁
    for (let tier = 1; tier < TIER_COUNT; tier++) {
      const ring = ringCells(tier)
      const kinds = new Set(
        deposits
          .filter((deposit) => ring.has(localKey(MAX_FRAME, deposit.col, deposit.row)))
          .map((deposit) => deposit.kind),
      )
      expect({ tier, kinds: [...kinds].sort() }).toEqual({ tier, kinds: ['clay', 'iron-ore'] })
    }

    // 矿点进地面元素，且矿点格不长树、不摆石头
    const depositKeys = new Set(deposits.map((deposit) => `${deposit.col},${deposit.row}`))
    for (const deposit of deposits) {
      expect(land.tiles.get(deposit)?.element).toBe(deposit.kind)
    }
    for (const tree of land.props.trees) expect(depositKeys.has(`${tree.col},${tree.row}`)).toBe(false)
    for (const rock of land.props.rocks) expect(depositKeys.has(`${rock.col},${rock.row}`)).toBe(false)
  })

  it('每个区都有林、有湖：四档地形 × 三个区（外环是环带挖不出湖，只验林）', () => {
    for (const terrain of TERRAIN_KINDS) {
      const land = buildGrandLand({ seed: 7, terrain })
      for (const tier of TIERS) {
        const region = tier === 0 ? tierCells(0) : ringCells(tier)
        let water = 0
        let forest = 0
        for (const key of region) {
          const coord = { col: key % MAX_FRAME.cols, row: Math.floor(key / MAX_FRAME.cols) }
          const tile = land.tiles.get(coord)
          if (tile?.terrain === 'lake' || tile?.terrain === 'deeplake') water++
          if (tile?.element === 'dense-forest' || tile?.element === 'sparse-forest') forest++
        }
        expect({
          terrain,
          tier,
          forest: forest > 0,
          lake: water > 0 || tier === MAX_TIER,
        }).toEqual({ terrain, tier, forest: true, lake: true })
      }
    }
  })

  it('羊圈按区：起始窗没有，第一环一群、外环两群，圈不跨环、互不相接', () => {
    const key = (cell: TileCoord): number => localKey(MAX_FRAME, cell.col, cell.row)
    for (const terrain of TERRAIN_KINDS) {
      const land = buildGrandLand({ seed: 7, terrain })
      const start = tierCells(0)
      const rings = [1, 2].map((tier) => {
        const ring = ringCells(tier)
        return land.pens.filter((pen) => pen.cells.every((cell) => ring.has(key(cell))))
      })
      // 两群圈最近的格至少差三格（选址时中间留了两格缓冲）
      let nearest = Number.POSITIVE_INFINITY
      for (const pen of land.pens) {
        for (const other of land.pens) {
          if (pen === other) continue
          for (const cell of pen.cells) {
            for (const near of other.cells) nearest = Math.min(nearest, hexDistance(cell, near))
          }
        }
      }
      expect({
        terrain,
        inStart: land.pens.some((pen) => pen.cells.some((cell) => start.has(key(cell)))),
        perRing: rings.map((pens) => pens.length),
        onlyInRings: land.pens.length === rings.reduce((sum, pens) => sum + pens.length, 0),
        apart: nearest >= 3,
      }).toEqual({ terrain, inStart: false, perRing: [1, 2], onlyInRings: true, apart: true })
    }
  })
})
