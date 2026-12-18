import { describe, expect, it } from 'vitest'
import { BUILD_SPECS, EXPERIENCE_MAX, GREAT_CAMP_UPGRADE_COST } from '@src/game/core/balance'
import {
  SITE_STAGES,
  annexCandidates,
  buildBlock,
  buildMenuOf,
  isBuildingLocked,
  buildingSerialOf,
  lumberAnnexCandidates,
  campUpgradeBlock,
  facingAt,
  greatCampAnnexCandidates,
  greatCampUpgradeBlock,
  lumberUpgradeBlock,
  quarryAnnexCandidates,
  quarryUpgradeBlock,
  residenceUpgradeBlock,
  placeBlock,
  progressAt,
  stageAt,
  totalGameSecondsOf,
  type BuildSite,
  type PlaceableBuilding,
} from '@src/game/core/construction'
import {
  hexDistance,
  neighbors,
  sameCoord,
  tileKey,
  type TileCoord,
} from '@src/game/core/hex/coords'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import type { TileInfo, TileMap } from '@src/game/core/hex/tiles'

const FLAT: TileInfo = { inside: true, terrain: 'flat' }
const FOREST: TileInfo = { inside: true, terrain: 'forest', element: 'dense-forest' }
const LAKE: TileInfo = { inside: true, terrain: 'lake' }
const STONE: TileInfo = { inside: true, terrain: 'rocky', element: 'many-stones' }

/** 一张方方正正的空地小图，`cells` 里登记的格子覆盖默认值；图外当作不存在 */
function tilesOf(cells: Record<string, TileInfo>, size = 8): TileMap {
  const get = (coord: TileCoord): TileInfo | undefined => {
    if (Math.abs(coord.col) >= size || Math.abs(coord.row) >= size) return undefined
    return cells[tileKey(coord)] ?? FLAT
  }
  const map: TileMap = {
    get,
    withoutElement(coord) {
      const tile = get(coord)
      if (tile === undefined || tile.element === undefined) return map
      return tilesOf(
        { ...cells, [tileKey(coord)]: { inside: tile.inside, terrain: tile.terrain } },
        size,
      )
    },
    withElement(coord, element) {
      const tile = get(coord)
      if (tile === undefined || tile.element === element) return map
      return tilesOf(
        { ...cells, [tileKey(coord)]: { inside: tile.inside, terrain: tile.terrain, element } },
        size,
      )
    },
  }
  return map
}

const site = (
  building: PlaceableBuilding,
  startedAt: number | null,
  coord = { col: 1, row: 2 },
): BuildSite => ({ building, coord, startedAt, workers: [], paused: false })

describe('建筑编号', () => {
  it('同系按落位顺序 1 起编：营地不编号，伐木场 #2 升 timber camp 仍是 #2，之后新落的是 #3', () => {
    const camp = { col: 1, row: 1 }
    const first = { col: 3, row: 3 }
    const second = { col: 5, row: 5 }
    const sites = [
      { building: 'base-camp' as const, coord: camp },
      { building: 'lumber-camp' as const, coord: first },
      { building: 'lumber-camp' as const, coord: second },
    ]
    // 第二座伐木场升成 timber camp：号跟着建筑走，不重排
    const upgraded = sites.map((entry) =>
      sameCoord(entry.coord, second) ? { ...entry, building: 'timber-camp' as const } : entry,
    )
    const fresh = { col: 7, row: 7 }
    expect({
      camp: buildingSerialOf(sites, camp),
      first: buildingSerialOf(sites, first),
      second: buildingSerialOf(sites, second),
      upgraded: buildingSerialOf(upgraded, second),
      appended: buildingSerialOf([...upgraded, { building: 'lumber-camp', coord: fresh }], fresh),
      missing: buildingSerialOf(sites, { col: 9, row: 9 }),
    }).toEqual({ camp: null, first: 1, second: 2, upgraded: 2, appended: 3, missing: null })

    const annex = { col: 3, row: 2 }
    const timber = [
      { building: 'timber-camp' as const, coord: { col: 1, row: 1 }, annexes: [annex] },
    ]
    const market = [{ building: 'market' as const, coord: { col: 5, row: 5 } }]
    expect({
      annex: buildingSerialOf(timber, annex),
      market: buildingSerialOf(market, { col: 5, row: 5 }),
    }).toEqual({ annex: 1, market: null })
  })
})

describe('建造规则', () => {
  it('落位先看地形与费用：水 / 树 / 石 / 图外 / 占用各有原因，营地免费、居住营地要 40 木', () => {
    const tiles = tilesOf({ '2,1': FOREST, '3,1': LAKE, '4,3': STONE })
    const empty = EMPTY_RESOURCES

    // 地形原因优先于费用
    const water = { col: 3, row: 1 }
    expect(placeBlock('lumber-camp', water, tiles, [], { ...empty, wood: 1000 })).toBe('water')

    // 伐木场 20 木
    const flat = { col: 1, row: 1 }
    expect(placeBlock('lumber-camp', flat, tiles, [], { ...empty, wood: 19 })).toBe('resources')
    expect(placeBlock('lumber-camp', flat, tiles, [], { ...empty, wood: 20 })).toBeNull()

    // 仓库要木 50 + 石 10，缺一种都不行
    const free = { col: 1, row: 3 }
    expect(placeBlock('warehouse', free, tiles, [], { ...empty, wood: 50 })).toBe('resources')
    expect(placeBlock('warehouse', free, tiles, [], { ...empty, wood: 50, stone: 10 })).toBeNull()

    // 熏鱼坊 60 木 + 10 石，缺一种都不行
    expect(placeBlock('smokehouse', free, tiles, [], { ...empty, wood: 60 })).toBe('resources')
    expect(placeBlock('smokehouse', free, tiles, [], { ...empty, wood: 60, stone: 10 })).toBeNull()

    // 营地免费；居住营地 40 木
    expect(placeBlock('base-camp', flat, tiles, [], empty)).toBeNull()
    expect(placeBlock('residence', free, tiles, [], { ...empty, wood: 39 })).toBe('resources')
    expect(placeBlock('residence', free, tiles, [], { ...empty, wood: 40 })).toBeNull()

    {
      const tiles = tilesOf({
        '1,1': FLAT,
        '2,1': { inside: true, terrain: 'lake' },
        '3,1': { inside: true, terrain: 'forest', element: 'dense-forest' },
        '4,1': { inside: true, terrain: 'rocky', element: 'many-stones' },
      })
      expect(buildBlock('base-camp', { col: 1, row: 1 }, tiles, [])).toBeNull()
      expect(buildBlock('base-camp', { col: 2, row: 1 }, tiles, [])).toBe('water')
      expect(buildBlock('base-camp', { col: 3, row: 1 }, tiles, [])).toBe('trees')
      expect(buildBlock('base-camp', { col: 4, row: 1 }, tiles, [])).toBe('stones')
      expect(buildBlock('base-camp', { col: 9, row: 9 }, tiles, [])).toBe('outside')
      expect(
        buildBlock('base-camp', { col: 1, row: 1 }, tiles, [
          site('lumber-camp', 0, { col: 1, row: 1 }),
        ]),
      ).toBe('occupied')
    }

    {
      const tiles = tilesOf({
        '1,1': FLAT,
        '2,1': LAKE,
        '3,1': FOREST,
        '4,1': { inside: true, terrain: 'rocky', element: 'many-stones' },
        '1,3': FLAT,
        '1,5': FLAT,
      })
      const taken = [site('warehouse', 0, { col: 1, row: 1 })]
      for (const building of ['warehouse', 'residence'] as const) {
        expect([
          buildBlock(building, { col: 1, row: 1 }, tiles, []),
          buildBlock(building, { col: 2, row: 1 }, tiles, []),
          buildBlock(building, { col: 3, row: 1 }, tiles, []),
          buildBlock(building, { col: 4, row: 1 }, tiles, []),
          buildBlock(building, { col: 9, row: 9 }, tiles, []),
          buildBlock(building, { col: 1, row: 1 }, tiles, taken),
          // 边上没有树没有石头也照落；不同座可以并排摆
          buildBlock(building, { col: 1, row: 5 }, tiles, [
            ...taken,
            site('residence', 0, { col: 1, row: 3 }),
          ]),
        ]).toEqual([null, 'water', 'trees', 'stones', 'outside', 'occupied', null])
      }
    }
  })

  it('起手营地三条活路：缺哪样报哪样（渔场 / 伐木场 / 采石场同款提示），走不到不算', () => {
    const spot = { col: 1, row: 1 }
    // 三样全缺按 水 → 树 → 石 报第一条
    expect(buildBlock('base-camp', spot, tilesOf({}), [])).toBe('no-shore')
    // 三样齐（水岸 / 林缘 / 石缘都走得到）才落得下
    expect(
      buildBlock('base-camp', spot, tilesOf({ '3,1': LAKE, '5,1': FOREST, '7,1': STONE }), []),
    ).toBeNull()
    expect(buildBlock('base-camp', spot, tilesOf({ '5,1': FOREST, '7,1': STONE }), [])).toBe(
      'no-shore',
    )
    expect(buildBlock('base-camp', spot, tilesOf({ '3,1': LAKE, '7,1': STONE }), [])).toBe(
      'no-trees',
    )
    expect(buildBlock('base-camp', spot, tilesOf({ '3,1': LAKE, '5,1': FOREST }), [])).toBe(
      'no-stones',
    )

    // 树在水墙外：地图上有树但走不到，照样报缺树
    const wall = Object.fromEntries(
      Array.from({ length: 15 }, (_, index) => [`4,${index - 7}`, LAKE]),
    )
    expect(
      buildBlock('base-camp', spot, tilesOf({ ...wall, '2,1': STONE, '6,1': FOREST }), []),
    ).toBe('no-trees')
  })

  it('落位约束：建筑隔一格、田格不建、唯一名额与商队出现点占用，种植园须有可种邻格', () => {
    {
      const tiles = tilesOf({})
      const stock = { ...EMPTY_RESOURCES, wood: 100 }
      const camp = site('base-camp', 0, { col: 1, row: 1 })

      // 贴着建筑的六格都不落，营地也算
      for (const next of neighbors(1, 1)) {
        expect(placeBlock('residence', next, tiles, [camp], stock)).toBe('adjacent')
      }
      // 隔一格就能落
      expect(placeBlock('residence', { col: 3, row: 1 }, tiles, [camp], stock)).toBeNull()

      // 田不算建筑：挨着田能落；踩在田上仍拦「田格不能建」
      const farm = site('plantation', 0, { col: 1, row: 1 })
      const field = neighbors(1, 1)[0]!
      const besideField = neighbors(field.col, field.row).find(
        (next) => hexDistance(next, farm.coord) > 1,
      )!
      expect(placeBlock('residence', besideField, tiles, [farm], stock, [field])).toBeNull()
      expect(placeBlock('residence', field, tiles, [farm], stock, [field])).toBe('field')

      {
        const stock = { ...EMPTY_RESOURCES, wood: 100, stone: 20 }
        const flat = { col: 1, row: 1 }
        expect(placeBlock('residence', flat, tilesOf({}), [], stock, [flat])).toBe('field')

        const blocked: Record<string, TileInfo> = {}
        for (const next of neighbors(flat.col, flat.row)) blocked[tileKey(next)] = FOREST
        expect(placeBlock('plantation', flat, tilesOf(blocked), [], stock)).toBe('no-fields')
        expect(placeBlock('plantation', flat, tilesOf(blocked), [], stock, [])).toBe('no-fields')

        // 唯一的空地是商队出现点：旗标占着，不算可种邻格
        const only = neighbors(flat.col, flat.row)[0]!
        const oneOpen: Record<string, TileInfo> = {}
        for (const next of neighbors(flat.col, flat.row)) {
          oneOpen[tileKey(next)] = sameCoord(next, only) ? FLAT : FOREST
        }
        expect(placeBlock('plantation', flat, tilesOf(oneOpen), [], stock)).toBeNull()
        expect(placeBlock('plantation', flat, tilesOf(oneOpen), [], stock, [], only)).toBe(
          'no-fields',
        )
      }
    }
    {
      const tiles = tilesOf({})
      const stock = { ...EMPTY_RESOURCES, wood: 50, stone: 10 }
      const post = { col: 2, row: 2 }
      expect({
        atPost: placeBlock('warehouse', post, tiles, [], stock, [], post),
        nextDoor: placeBlock('warehouse', { col: 4, row: 2 }, tiles, [], stock, [], post),
      }).toEqual({ atPost: 'occupied', nextDoor: null })
    }
    {
      const tiles = tilesOf({ '3,1': LAKE })
      const stock = { ...EMPTY_RESOURCES, wood: 80, stone: 20 }
      const open = { col: 1, row: 1 }
      // 费用 80 木 + 20 石
      expect(placeBlock('market', open, tiles, [], { ...EMPTY_RESOURCES, wood: 80 })).toBe(
        'resources',
      )
      expect(placeBlock('market', open, tiles, [], stock)).toBeNull()
      // 建成的占名额；在建工地也占名额
      expect(placeBlock('market', open, tiles, [site('market', 0, { col: 4, row: 4 })], stock)).toBe(
        'market-only',
      )
      expect(
        placeBlock('market', open, tiles, [site('market', null, { col: 4, row: 4 })], stock),
      ).toBe('market-only')
      // 名额先于地形：连水面格都直接报 market-only
      expect(
        buildBlock('market', { col: 3, row: 1 }, tiles, [site('market', 0, { col: 4, row: 4 })]),
      ).toBe('market-only')

      {
        const tiles = tilesOf({
          '1,1': FLAT,
          '1,3': FLAT,
          '1,5': FLAT,
          '2,1': FOREST,
          '2,3': FOREST,
          '2,5': FOREST,
        })
        const camp = site('base-camp', 0, { col: 1, row: 1 })
        expect(buildBlock('base-camp', { col: 1, row: 3 }, tiles, [camp])).toBe('occupied')
        expect(buildBlock('lumber-camp', { col: 1, row: 3 }, tiles, [camp])).toBeNull()

        const lumber = site('lumber-camp', 0, { col: 1, row: 3 })
        const built = [camp, lumber]
        expect(buildBlock('lumber-camp', { col: 1, row: 5 }, tiles, built)).toBeNull()
        expect(buildBlock('lumber-camp', { col: 1, row: 3 }, tiles, built)).toBe('occupied')
      }
    }
  })

  it('锯木场要贴着伐木场（含在建）：与伐木场互贴不拦，贴别的建筑照拦', () => {
    const tiles = tilesOf({})
    const lumber = site('lumber-camp', 0, { col: 1, row: 1 })
    const spot = neighbors(1, 1)[0]!
    // 隔着一格不贴：拦 no-lumber-camp
    expect(buildBlock('sawmill', { col: 3, row: 1 }, tiles, [lumber])).toBe('no-lumber-camp')
    // 贴着伐木场：豁免「贴太近」，费用够就能落（60 木 + 20 石）
    expect(placeBlock('sawmill', spot, tiles, [lumber], { ...EMPTY_RESOURCES, wood: 60 })).toBe(
      'resources',
    )
    expect(
      placeBlock('sawmill', spot, tiles, [lumber], { ...EMPTY_RESOURCES, wood: 60, stone: 20 }),
    ).toBeNull()
    // 在建的伐木场也算邻格
    expect(
      buildBlock('sawmill', spot, tiles, [site('lumber-camp', null, { col: 1, row: 1 })]),
    ).toBeNull()
    // 反向豁免：伐木场贴着已有锯木场也能落（自身树林条件仍要满足）
    const saw = site('sawmill', 0, { col: 1, row: 1 })
    const treeSpot = neighbors(spot.col, spot.row).find((next) => !sameCoord(next, saw.coord))!
    expect(
      buildBlock('lumber-camp', spot, tilesOf({ [tileKey(treeSpot)]: FOREST }), [saw]),
    ).toBeNull()
    // 豁免只给伐木场这一对：贴着别的建筑照拦
    expect(buildBlock('sawmill', spot, tiles, [site('residence', 0, { col: 1, row: 1 })])).toBe(
      'adjacent',
    )
  })

  it('被一圈林子围死的角落落不下去；砍掉一棵树、那一格变空地就通了', () => {
    // 六邻全是林子，(5,5) 自己还是空地
    const west = { col: 4, row: 5 }
    const ring = [
      { col: 6, row: 5 },
      { col: 6, row: 6 },
      { col: 5, row: 6 },
      west,
      { col: 5, row: 4 },
      { col: 6, row: 4 },
    ]
    const forest = (cells: readonly { col: number; row: number }[]) =>
      tilesOf(Object.fromEntries(cells.map((cell) => [tileKey(cell), FOREST])))
    const camp = site('base-camp', 0, { col: 0, row: 0 })

    expect(buildBlock('lumber-camp', { col: 5, row: 5 }, forest(ring), [camp])).toBe('unreachable')
    // 营地还没盖的时候没有路可走，这一条不拦
    expect(buildBlock('lumber-camp', { col: 5, row: 5 }, forest(ring), [])).toBeNull()
    // 把西边那一格的树砍掉：这一格成了空地，路通了
    const chopped = forest(ring).withoutElement(west)
    expect(buildBlock('lumber-camp', { col: 5, row: 5 }, chopped, [camp])).toBeNull()
  })

  it('资源建筑落位：紧挨目标地形，采矿 / 采土场等迁移者营建成，料格自身不能盖', () => {
    {
      const rocky = { inside: true, terrain: 'rocky', element: 'many-stones' } as const
      expect(buildBlock('quarry', { col: 1, row: 1 }, tilesOf({}), [])).toBe('no-stones')
      expect(buildBlock('quarry', { col: 1, row: 1 }, tilesOf({ '2,1': rocky }), [])).toBeNull()
      // 隔一格有石头不算边上
      expect(buildBlock('quarry', { col: 1, row: 1 }, tilesOf({ '3,1': rocky }), [])).toBe(
        'no-stones',
      )
      // 有石头的那一格自己不能盖
      expect(buildBlock('quarry', { col: 2, row: 1 }, tilesOf({ '2,1': rocky }), [])).toBe('stones')

      // 采矿场同款：六邻里得有一格铁矿石；矿点格自己不能盖，黏土也算
      const ore = { inside: true, terrain: 'rocky', element: 'iron-ore' } as const
      const camp = site('migrant-camp', 0, { col: 1, row: 3 })
      const built = totalGameSecondsOf('migrant-camp')
      expect(buildBlock('iron-mine', { col: 1, row: 1 }, tilesOf({}), [camp], [], built)).toBe(
        'no-iron-ore',
      )
      expect(
        buildBlock('iron-mine', { col: 1, row: 1 }, tilesOf({ '2,1': ore }), [camp], [], built),
      ).toBeNull()
      expect(
        buildBlock('iron-mine', { col: 1, row: 1 }, tilesOf({ '3,1': ore }), [camp], [], built),
      ).toBe('no-iron-ore')
      expect(
        buildBlock('iron-mine', { col: 2, row: 1 }, tilesOf({ '2,1': ore }), [camp], [], built),
      ).toBe('deposits')
      const clay = { inside: true, terrain: 'flat', element: 'clay' } as const
      expect(buildBlock('warehouse', { col: 1, row: 1 }, tilesOf({ '1,1': clay }), [])).toBe(
        'deposits',
      )
      // 采土场同款：六邻里得有一格黏土
      expect(buildBlock('clay-pit', { col: 1, row: 1 }, tilesOf({}), [camp], [], built)).toBe(
        'no-clay',
      )
      expect(
        buildBlock('clay-pit', { col: 1, row: 1 }, tilesOf({ '2,1': clay }), [camp], [], built),
      ).toBeNull()

      // 伐木场：六邻里得有一格林子，离得太远落不下去
      const far = tilesOf({ '1,1': FLAT })
      expect(buildBlock('lumber-camp', { col: 1, row: 1 }, far, [])).toBe('no-trees')
      // 隔一格有树不算边上
      const near = tilesOf({ '1,1': FLAT, '3,1': FOREST })
      expect(buildBlock('lumber-camp', { col: 1, row: 1 }, near, [])).toBe('no-trees')
      const beside = tilesOf({ '1,1': FLAT, '2,1': FOREST })
      expect(buildBlock('lumber-camp', { col: 1, row: 1 }, beside, [])).toBeNull()
    }
    {
      const ore = { inside: true, terrain: 'rocky', element: 'iron-ore' } as const
      const at = { col: 1, row: 1 }
      const camp = site('migrant-camp', 0, { col: 1, row: 3 })
      const built = totalGameSecondsOf('migrant-camp')
      const tiles = tilesOf({ '2,1': ore })
      expect(buildBlock('iron-mine', at, tiles, [], [], built)).toBe('no-migrant-camp')
      // 营地在建（工期没满）不算
      expect(buildBlock('iron-mine', at, tiles, [camp], [], built - 1)).toBe('no-migrant-camp')
      // 同一片土地的营地建成了
      expect(buildBlock('iron-mine', at, tiles, [camp], [], built)).toBeNull()
      // 别的土地上的营地不算
      const other = tilesOf({
        '2,1': ore,
        '1,3': { inside: true, terrain: 'flat', parcel: 2 },
      })
      expect(buildBlock('iron-mine', at, other, [camp], [], built)).toBe('no-migrant-camp')
      // 采土场同一条规则
      const clayTiles = tilesOf({ '2,1': { inside: true, terrain: 'flat', element: 'clay' } })
      expect(buildBlock('clay-pit', at, clayTiles, [], [], built)).toBe('no-migrant-camp')
      expect(buildBlock('clay-pit', at, clayTiles, [camp], [], built)).toBeNull()
    }
  })

  it('渔场落在靠岸的湖面，岸边还得走得到', () => {
    const shore = tilesOf({ '1,1': FLAT, '2,1': LAKE })
    expect(buildBlock('fishery', { col: 1, row: 1 }, shore, [])).toBe('not-lake')
    expect(buildBlock('fishery', { col: 2, row: 1 }, shore, [])).toBeNull()

    // 六邻全是水：离岸太远
    const middle = { col: 0, row: 0 }
    const pond = tilesOf(
      Object.fromEntries(
        [middle, ...neighbors(middle.col, middle.row)].map((cell) => [tileKey(cell), LAKE]),
      ),
    )
    expect(buildBlock('fishery', middle, pond, [])).toBe('no-shore')

    const taken = site('fishery', 0, { col: 2, row: 1 })
    expect(buildBlock('fishery', { col: 2, row: 1 }, shore, [taken])).toBe('occupied')

    // 岸边通不通：岸格走不到就落不下，那一格砍成空地就通
    const lake = { col: 4, row: 4 }
    const ring = neighbors(lake.col, lake.row)
    const forestShore = ring[0]!
    // 六邻只有一格陆地，其余都是水：渔场唯一的岸就是这片林子
    const cells: Record<string, TileInfo> = { [tileKey(lake)]: LAKE }
    ring.forEach((cell, index) => {
      cells[tileKey(cell)] = index === 0 ? FOREST : LAKE
    })
    const camp = site('base-camp', 0, { col: 0, row: 0 })
    const tiles = tilesOf(cells)

    expect(buildBlock('fishery', lake, tiles, [camp])).toBe('unreachable')
    expect(buildBlock('fishery', lake, tiles.withoutElement(forestShore), [camp])).toBeNull()
  })
})

describe('建造时长与阶段', () => {
  it('建造时长与阶段：营地一段比其它建筑短；各自两段后建成；没来齐工人停在地基；进度两段合一', () => {
    const camp = site('base-camp', 100)
    const campStage = BUILD_SPECS['base-camp'].stageGameSeconds
    expect(stageAt(camp, 100 + campStage - 1)).toBe('foundation')
    expect(stageAt(camp, 100 + campStage)).toBe('construction')
    expect(stageAt(camp, 100 + totalGameSecondsOf('base-camp'))).toBe('finished')

    const lumber = site('lumber-camp', 100)
    const lumberStage = BUILD_SPECS['lumber-camp'].stageGameSeconds
    expect(lumberStage).toBeGreaterThan(campStage)
    expect(stageAt(lumber, 100 + lumberStage - 1)).toBe('foundation')
    expect(stageAt(lumber, 100 + lumberStage)).toBe('construction')
    expect(stageAt(lumber, 100 + totalGameSecondsOf('lumber-camp'))).toBe('finished')

    const started = site('base-camp', 100)
    const total = totalGameSecondsOf('base-camp')
    const at = started.startedAt!
    const seen = [
      stageAt(started, at),
      stageAt(started, at + total / 2),
      stageAt(started, at + total),
    ]
    expect(seen).toEqual([...SITE_STAGES])

    // 有岗位的工地在人来齐之前不动工：startedAt 为 null 时永远停在地基
    const waiting: BuildSite = {
      building: 'lumber-camp',
      coord: { col: 1, row: 2 },
      startedAt: null,
      workers: [],
      paused: false,
    }
    expect(stageAt(waiting, 0)).toBe('foundation')
    expect(stageAt(waiting, 10 * 24 * 3600)).toBe('foundation')
    expect(progressAt(waiting, 10 * 24 * 3600)).toBe(0)

    // 进度按两段合起来算：一半一档，建成钉在 1，时钟回跳归零
    const progressSite = site('lumber-camp', 100)
    const progressTotal = totalGameSecondsOf('lumber-camp')
    expect(progressAt(progressSite, 100)).toBe(0)
    expect(progressAt(progressSite, 100 + progressTotal / 2)).toBeCloseTo(0.5)
    expect(progressAt(progressSite, 100 + progressTotal)).toBe(1)
    expect(progressAt(progressSite, 100 + progressTotal * 5)).toBe(1)
    expect(progressAt(progressSite, 50)).toBe(0)
  })

  it('朝向只由格子与建筑决定：同一格永远同一档，落在六档内', () => {
    const first = facingAt({ col: 3, row: 4 }, 'base-camp')
    expect(facingAt({ col: 3, row: 4 }, 'base-camp')).toBe(first)
    expect(first).toBeGreaterThanOrEqual(0)
    expect(first).toBeLessThan(6)
  })
})

describe('营地升级条件', () => {
  const STONE: TileInfo = { inside: true, terrain: 'flat', element: 'many-stones' }
  const FULL = { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 200 }
  const home = { col: 1, row: 1 }
  const camp = site('base-camp', 0, home)
  /** 营地已建成（工期 2 × 10 分钟） */
  const BUILT = 60 * 60

  it('营地升级：先建完再验经验与资源，附属格候选人只认空地（含大营附格）', () => {
    {
      const tiles = tilesOf({})
      expect(campUpgradeBlock(tiles, [camp], [], FULL, 100, 0)).toBe('not-finished')
      expect(campUpgradeBlock(tiles, [site('base-camp', null, home)], [], FULL, 100, 9999)).toBe(
        'not-finished',
      )
      expect(campUpgradeBlock(tiles, [camp], [], FULL, 100, BUILT)).toBeNull()

      expect(campUpgradeBlock(tiles, [camp], [], FULL, 99, BUILT)).toBe('experience')
      expect(campUpgradeBlock(tiles, [camp], [], { ...FULL, wood: 99 }, 100, BUILT)).toBe('wood')
      expect(campUpgradeBlock(tiles, [camp], [], { ...FULL, stone: 19 }, 100, BUILT)).toBe('stone')
      expect(campUpgradeBlock(tiles, [camp], [], { ...FULL, food: 199 }, 100, BUILT)).toBe('food')
    }
    {
      const [a, b, c, d, e, f] = neighbors(home.col, home.row)
      const tiles = tilesOf({
        [tileKey(a!)]: LAKE,
        [tileKey(b!)]: FOREST,
        [tileKey(c!)]: STONE,
      })
      const sites: BuildSite[] = [
        camp,
        site('residence', 0, d!),
        { ...site('grand-camp', 0, { col: 5, row: 5 }), annexes: [e!] },
      ]
      expect(annexCandidates(home, tiles, sites, [f!])).toEqual([])
      expect(campUpgradeBlock(tiles, sites, [f!], FULL, 100, BUILT)).toBe('no-annex')
      // 只有水格被堵：候选就是其余五个，按邻居顺序
      expect(annexCandidates(home, tilesOf({ [tileKey(a!)]: LAKE }), [], [])).toEqual([
        b!,
        c!,
        d!,
        e!,
        f!,
      ])

      {
        const tiles = tilesOf({})
        const annex = neighbors(home.col, home.row)[0]!
        const grand: BuildSite = { ...site('grand-camp', 0, home), annexes: [annex] }
        const besideAnnex = neighbors(annex.col, annex.row).find(
          (next) => hexDistance(next, home) > 1,
        )!
        expect(buildBlock('residence', besideAnnex, tiles, [grand])).toBe('adjacent')
        // 没营地也不能凭空落一座大营
        expect(placeBlock('grand-camp', { col: 2, row: 2 }, tiles, [], FULL)).toBe('upgrade-only')
      }
    }
  })

})

describe('大营建镇条件', () => {
  const FULL = {
    ...EMPTY_RESOURCES,
    wood: GREAT_CAMP_UPGRADE_COST.wood!,
    stone: GREAT_CAMP_UPGRADE_COST.stone!,
    food: GREAT_CAMP_UPGRADE_COST.food!,
    plank: GREAT_CAMP_UPGRADE_COST.plank!,
  }
  const home = { col: 2, row: 2 }
  const annex = neighbors(home.col, home.row)[0]!
  const grand: BuildSite = { ...site('grand-camp', 0, home), annexes: [annex] }
  /** 大营两段各 30 分钟 */
  const BUILT = 60 * 60

  it('大营建镇：先建完、经验资源达标，第三格只认已有附格两侧且候选保序', () => {
    {
      const tiles = tilesOf({})
      expect(greatCampUpgradeBlock(tiles, [grand], [], FULL, EXPERIENCE_MAX, 0)).toBe('not-finished')
      expect(greatCampUpgradeBlock(tiles, [grand], [], FULL, EXPERIENCE_MAX, BUILT)).toBeNull()
      expect(greatCampUpgradeBlock(tiles, [grand], [], FULL, EXPERIENCE_MAX - 1, BUILT)).toBe(
        'experience',
      )
      expect(
        greatCampUpgradeBlock(
          tiles,
          [grand],
          [],
          { ...FULL, wood: FULL.wood - 1 },
          EXPERIENCE_MAX,
          BUILT,
        ),
      ).toBe('wood')
      expect(
        greatCampUpgradeBlock(
          tiles,
          [grand],
          [],
          { ...FULL, stone: FULL.stone - 1 },
          EXPERIENCE_MAX,
          BUILT,
        ),
      ).toBe('stone')
      expect(
        greatCampUpgradeBlock(
          tiles,
          [grand],
          [],
          { ...FULL, food: FULL.food - 1 },
          EXPERIENCE_MAX,
          BUILT,
        ),
      ).toBe('food')
      expect(
        greatCampUpgradeBlock(
          tiles,
          [grand],
          [],
          { ...FULL, plank: FULL.plank - 1 },
          EXPERIENCE_MAX,
          BUILT,
        ),
      ).toBe('plank')
    }
    {
      const tiles = tilesOf({})
      const candidates = greatCampAnnexCandidates(home, annex, tiles, [grand], [])
      expect(candidates).toHaveLength(2)
      for (const pair of candidates) {
        expect(pair).toContainEqual(annex)
        expect(hexDistance(pair[0]!, pair[1]!)).toBe(1)
        expect(hexDistance(home, pair[0]!)).toBe(1)
        expect(hexDistance(home, pair[1]!)).toBe(1)
      }
      // 两侧都塞上住处：没有第三格，建镇拦住
      const blocked: BuildSite[] = [
        grand,
        ...neighbors(annex.col, annex.row)
          .filter((next) => hexDistance(next, home) === 1)
          .map((coord) => site('residence', 0, coord)),
      ]
      expect(greatCampAnnexCandidates(home, annex, tiles, blocked, [])).toEqual([])
      expect(greatCampUpgradeBlock(tiles, blocked, [], FULL, EXPERIENCE_MAX, BUILT)).toBe('no-annex')
    }
  })

})

describe('伐木场升级条件', () => {
  const home = { col: 2, row: 2 }
  const built = 60 * 60
  const lumber = site('lumber-camp', 0, home)

  it('伐木场升级：须有附属格、附格可落林子（锯木场 / 旗标除外），timber camp 按伐木场认', () => {
    {
      const tiles = tilesOf({})
      expect(lumberUpgradeBlock(lumber, tiles, [lumber], [], null, 0)).toBe('not-finished')
      expect(lumberUpgradeBlock(lumber, tiles, [lumber], [], null, built)).toBeNull()

      const around = neighbors(home.col, home.row)
      const full: BuildSite[] = [
        lumber,
        ...around.slice(0, 5).map((coord) => site('residence', 0, coord)),
        { ...site('warehouse', 0, { col: 6, row: 6 }), annexes: [around[5]!] },
      ]
      expect(lumberAnnexCandidates(home, tiles, full, [])).toEqual([])
      expect(lumberUpgradeBlock(lumber, tiles, full, [], null, built)).toBe('no-annex')
    }
    {
      const around = neighbors(home.col, home.row)
      const tiles = tilesOf({ [tileKey(around[2]!)]: FOREST })
      expect(lumberAnnexCandidates(home, tiles, [lumber], [])).toEqual(around)
      expect(annexCandidates(home, tiles, [lumber], [])).toEqual(
        around.filter((coord) => !sameCoord(coord, around[2]!)),
      )

      const sites: BuildSite[] = [lumber, site('sawmill', 0, around[0]!)]
      expect(lumberAnnexCandidates(home, tilesOf({}), sites, [], around[1]!)).toEqual(around.slice(2))
      expect(lumberUpgradeBlock(lumber, tilesOf({}), sites, [], around[1]!, built)).toBeNull()
    }
    {
      const tiles = tilesOf({})
      const timber = site('timber-camp', 0, { col: 1, row: 2 })
      expect(buildBlock('sawmill', { col: 2, row: 2 }, tiles, [timber])).not.toBe('no-lumber-camp')
      expect(buildBlock('sawmill', { col: 5, row: 5 }, tiles, [timber])).toBe('no-lumber-camp')
      expect(placeBlock('timber-camp', { col: 1, row: 1 }, tiles, [], EMPTY_RESOURCES)).toBe(
        'upgrade-only',
      )
    }
  })

})

describe('采石场升级条件', () => {
  const home = { col: 2, row: 2 }
  const built = 60 * 60
  const quarry = site('quarry', 0, home)
  const STONE: TileInfo = { inside: true, terrain: 'rocky', element: 'many-stones' }
  const DUG: TileInfo = { inside: true, terrain: 'rocky' }
  const GRAVEL_DUG: TileInfo = { inside: true, terrain: 'gravel' }

  it('附属格只认采完的石头空格；采到一半挡 no-annex、建完前挡 not-finished，有一格采完放行', () => {
    const [half, dug, gravel, , forest] = neighbors(home.col, home.row)
    const tiles = tilesOf({
      [tileKey(half!)]: STONE,
      [tileKey(dug!)]: DUG,
      [tileKey(gravel!)]: GRAVEL_DUG,
      [tileKey(forest!)]: FOREST,
    })
    expect(quarryAnnexCandidates(home, tiles, [quarry], [])).toEqual([dug, gravel])
    // 被建筑 / 田 / 旗标占掉的格子同样不算：占满就没有候选
    expect(
      quarryAnnexCandidates(home, tiles, [quarry, site('warehouse', 0, dug!)], [gravel!], forest!),
    ).toEqual([])

    const [half2, dug2] = neighbors(home.col, home.row)
    const blockTiles = tilesOf({ [tileKey(half2!)]: STONE, [tileKey(dug2!)]: DUG })
    expect({
      unfinished: quarryUpgradeBlock(quarry, blockTiles, [quarry], [], null, 0),
      ok: quarryUpgradeBlock(quarry, blockTiles, [quarry], [], null, built),
      blocked: quarryUpgradeBlock(
        quarry,
        blockTiles,
        [quarry, site('warehouse', 0, dug2!)],
        [],
        null,
        built,
      ),
    }).toEqual({ unfinished: 'not-finished', ok: null, blocked: 'no-annex' })
  })

  it('石料场与石造住宅只走升级且保号，新落建筑接续编号', () => {
    expect({
      stoneYard: placeBlock('stone-yard', { col: 1, row: 1 }, tilesOf({}), [], EMPTY_RESOURCES),
      stoneResidence: placeBlock(
        'stone-residence',
        { col: 1, row: 1 },
        tilesOf({}),
        [],
        EMPTY_RESOURCES,
      ),
    }).toEqual({ stoneYard: 'upgrade-only', stoneResidence: 'upgrade-only' })
    {
      const sites = [
        { building: 'quarry' as const, coord: { col: 1, row: 1 } },
        { building: 'quarry' as const, coord: { col: 3, row: 3 } },
      ]
      const upgraded = sites.map((entry) =>
        sameCoord(entry.coord, { col: 3, row: 3 })
          ? { ...entry, building: 'stone-yard' as const }
          : entry,
      )
      const fresh = { col: 7, row: 7 }
      expect({
        upgraded: buildingSerialOf(upgraded, { col: 3, row: 3 }),
        appended: buildingSerialOf([...upgraded, { building: 'quarry', coord: fresh }], fresh),
      }).toEqual({ upgraded: 2, appended: 3 })
    }
    {
      const sites = [
        { building: 'residence' as const, coord: { col: 1, row: 1 } },
        { building: 'residence' as const, coord: { col: 3, row: 3 } },
      ]
      const upgraded = sites.map((entry) =>
        sameCoord(entry.coord, { col: 3, row: 3 })
          ? { ...entry, building: 'stone-residence' as const }
          : entry,
      )
      const fresh = { col: 7, row: 7 }
      expect({
        upgraded: buildingSerialOf(upgraded, { col: 3, row: 3 }),
        appended: buildingSerialOf([...upgraded, { building: 'residence', coord: fresh }], fresh),
      }).toEqual({ upgraded: 2, appended: 3 })
    }
  })

})

describe('住宅升级条件', () => {
  const home = { col: 2, row: 2 }
  const built = totalGameSecondsOf('residence')
  const house = site('residence', 0, home)
  const stock = { ...EMPTY_RESOURCES, wood: 50, stone: 50 }

  it('住宅要先建好，再看木头 / 石头：差一样就拦，恰好放行；树石围死就 no-annex', () => {
    const ring = neighbors(home.col, home.row)
    const tiles = tilesOf({})
    const walled = tilesOf(Object.fromEntries(ring.map((next) => [tileKey(next), FOREST])))
    expect({
      fresh: residenceUpgradeBlock(site('residence', null, home), tiles, [], [], stock, null, built),
      woodless: residenceUpgradeBlock(house, tiles, [house], [], EMPTY_RESOURCES, null, built),
      stoneless: residenceUpgradeBlock(
        house,
        tiles,
        [house],
        [],
        { ...EMPTY_RESOURCES, wood: 50, stone: 49 },
        null,
        built,
      ),
      walled: residenceUpgradeBlock(house, walled, [house], [], stock, null, built),
      ok: residenceUpgradeBlock(house, tiles, [house], [], stock, null, built),
    }).toEqual({
      fresh: 'not-finished',
      woodless: 'wood',
      stoneless: 'stone',
      walled: 'no-annex',
      ok: null,
    })
  })
})

describe('砖窑解锁', () => {
  it('砖窑 / 工坊要先买下各自的科技才进菜单；没买的默认开放照旧', () => {
    expect({
      hidden: buildMenuOf(3).includes('brick-kiln'),
      shown: buildMenuOf(3, ['bricks']).includes('brick-kiln'),
      locked: isBuildingLocked('brick-kiln', []),
      open: isBuildingLocked('brick-kiln', ['bricks']),
      forgeHidden: buildMenuOf(3, ['bricks']).includes('workshop'),
      forgeShown: buildMenuOf(3, ['tool-forge']).includes('workshop'),
      forgeLocked: isBuildingLocked('workshop', ['bricks']),
      forgeOpen: isBuildingLocked('workshop', ['tool-forge']),
      sawmill: isBuildingLocked('sawmill', []),
    }).toEqual({
      hidden: false,
      shown: true,
      locked: true,
      open: false,
      forgeHidden: false,
      forgeShown: true,
      forgeLocked: true,
      forgeOpen: false,
      sawmill: false,
    })
  })
})

describe('迁移者营地', () => {
  const LAND2: TileInfo = { inside: true, terrain: 'flat', parcel: 2 }
  const LAND3: TileInfo = { inside: true, terrain: 'flat', parcel: 3 }
  const stock = { ...EMPTY_RESOURCES, wood: 120 }

  it('只建在新土地、每片一座；可达对路网，还没铺就连最近的建筑', () => {
    const tiles = tilesOf({
      '3,1': LAND2,
      '5,1': LAND2,
      '3,3': LAND3,
    })
    const roads = [{ from: { col: 3, row: 0 }, to: { col: 3, row: 1 } }]
    expect(placeBlock('migrant-camp', { col: 1, row: 1 }, tiles, [], stock, [], null, roads)).toBe(
      'new-land-only',
    )
    const first = site('migrant-camp', null, { col: 5, row: 1 })
    expect(
      placeBlock('migrant-camp', { col: 3, row: 1 }, tiles, [first], stock, [], null, roads),
    ).toBe('one-per-parcel')
    expect(
      placeBlock('migrant-camp', { col: 3, row: 3 }, tiles, [first], stock, [], null, roads),
    ).toBeNull()

    {
      const at = { col: 3, row: 1 }
      const one = tilesOf({ '3,1': LAND2 })
      expect(placeBlock('migrant-camp', at, one, [], stock, [], null, [])).toBe('no-road')
      expect(placeBlock('migrant-camp', at, one, [], stock, [], null, roads)).toBeNull()
      const neighbor = site('warehouse', 0, { col: 5, row: 1 })
      expect(placeBlock('migrant-camp', at, one, [neighbor], stock, [], null, [])).toBeNull()
    }
  })
})
