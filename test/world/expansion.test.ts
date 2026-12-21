import { describe, expect, it } from 'vitest'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { decodeLocalKey, neighbors, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { isWalkable, shortestWalk } from '@src/game/core/hex/reach'
import { buildBlock } from '@src/game/core/construction'
import { roadPath } from '@src/game/core/hex/roads'
import {
  GLOBAL_FRAME,
  expansionOrder,
  parcelGeometry,
  patchCorridor,
  unlockCells,
} from '@src/game/core/hex/parcels'
import type { GameSave } from '@src/game/core/save'
import { createGameWorld } from '@src/game/world/gameWorld'
import type { WorldView } from '@src/game/world/gameWorld'
import { freeSpot, openCamp, placeCamp } from './harness'

/** 用 seed 3：方向 cw（第二块右上），第二块上黏土 / 铁矿都有 */
const SEED = 3

function coinWorld(coin: number) {
  return createGameWorld({
    seed: SEED,
    resources: { ...EMPTY_RESOURCES, coin },
  })
}

/** 当前世界的全部格子：拓土前 = 主岛，拓土后含新块与补丁（补丁允许伸进块 0 的地界，不能按 col 卡） */
function allCells(view: WorldView): readonly TileCoord[] {
  return view.grid.cells
}

/** 格子状态快照：坐标 → 地形 / 元素 */
function snapshot(view: WorldView, cells: readonly TileCoord[]): Map<string, string> {
  return new Map(
    cells.map((cell) => {
      const tile = view.tiles.get(cell)
      return [`${cell.col},${cell.row}`, `${tile?.terrain}:${tile?.element ?? ''}`] as const
    }),
  )
}

/** 逐格对：旧清单里的每一格，拓土后状态一样 */
function sameCells(before: Map<string, string>, after: Map<string, string>): boolean {
  return [...before].every(([key, value]) => after.get(key) === value)
}

/** `'col,row'` → 格子 */
function coordOfKey(key: string): TileCoord {
  const [col, row] = key.split(',').map(Number)
  return { col: col!, row: row! }
}

describe('拓土：买地与生效面', () => {
  it('买下 land1 的那一帧第二块地生效：新格可走、补丁走廊压平连着两岸；买前新块一格都不可走', () => {
    const world = coinWorld(400)
    const second = [...unlockCells(parcelGeometry(SEED, 'cw'), 1)].map((key) =>
      decodeLocalKey(GLOBAL_FRAME, key),
    )
    const walkableBefore = second.filter((cell) => isWalkable(world.view().tiles.get(cell))).length
    world.input.buyTech = 'land1'
    world.tick()
    const after = world.view()
    const corridor = [...patchCorridor(parcelGeometry(SEED, 'cw'), [0, 1])].map((key) =>
      decodeLocalKey(GLOBAL_FRAME, key),
    )
    const around = corridor.flatMap((cell) => neighbors(cell.col, cell.row))
    const blockCols = GLOBAL_FRAME.cols / 2
    const oldEnd = around.find((cell) => cell.col < blockCols && isWalkable(after.tiles.get(cell)))
    const freshEnd = around.find((cell) => cell.col >= blockCols && isWalkable(after.tiles.get(cell)))
    expect({
      walkableBefore,
      parcels: after.parcels,
      corridorFlat: corridor.every((cell) => isWalkable(after.tiles.get(cell))),
      linked:
        oldEnd !== undefined &&
        freshEnd !== undefined &&
        shortestWalk(oldEnd, [freshEnd], after.tiles).length > 0,
    }).toEqual({
      walkableBefore: 0,
      parcels: [0, 1],
      corridorFlat: true,
      linked: true,
    })
  })

  it('land2 开第三块牧野：新档恒 cw 落 position 2，牧野无矿无密林；旧 ccw 档第三块仍 position 2；已解锁块逐格不变', () => {
    const world = coinWorld(1000)
    world.input.buyTech = 'land1'
    world.tick()
    const beforeThird = snapshot(world.view(), allCells(world.view()))
    world.input.buyTech = 'land2'
    world.tick()
    const after = world.view()
    const thirdId = expansionOrder(after.expansion)[2]!
    const thirdCells = allCells(after).filter((cell) => after.tiles.get(cell)?.parcel === thirdId + 1)
    const terrains = new Set(thirdCells.map((cell) => after.tiles.get(cell)?.terrain))
    const hasOre = thirdCells.some((cell) => {
      const element = after.tiles.get(cell)?.element
      return element === 'clay' || element === 'iron-ore'
    })
    const hasDense = thirdCells.some((cell) => after.tiles.get(cell)?.element === 'dense-forest')
    const base = coinWorld(1000).save()
    const ccw = createGameWorld({ save: { ...base, expansion: 'ccw', parcels: [0] } })
    ccw.input.buyTech = 'land1'
    ccw.tick()
    ccw.input.buyTech = 'land2'
    ccw.tick()
    const ccwView = ccw.view()
    expect({
      direction: after.expansion,
      parcels: after.parcels,
      thirdId,
      thirdIsMeadow: thirdCells.length > 0 && [...terrains].every((t) => t === 'meadow' || t === 'lake' || t === 'deeplake'),
      hasOre,
      hasDense,
      oldUnchanged: sameCells(beforeThird, snapshot(after, [...beforeThird.keys()].map((key) => {
        const [col, row] = key.split(',').map(Number)
        return { col, row }
      }))),
      ccwThirdId: expansionOrder(ccwView.expansion)[2]!,
      ccwParcels: ccwView.parcels,
    }).toEqual({
      direction: 'cw',
      parcels: [0, 1, 2],
      thirdId: 2,
      thirdIsMeadow: true,
      hasOre: false,
      hasDense: false,
      oldUnchanged: true,
      ccwThirdId: 2,
      ccwParcels: [0, 3, 2],
    })
  })

  it('扣费与拒单：400 扣对、399 整单拒且不动、已买不再扣', () => {
    const poor = coinWorld(399)
    poor.input.buyTech = 'land1'
    poor.tick()
    const rejected = { coin: coinOf(poor.save()), parcels: poor.view().parcels }

    const rich = coinWorld(400)
    rich.input.buyTech = 'land1'
    rich.tick()
    const paid = coinOf(rich.save())
    rich.input.buyTech = 'land1'
    rich.tick()
    return expect({
      rejected,
      paid,
      rebuy: coinOf(rich.save()),
    }).toEqual({
      rejected: { coin: 399, parcels: [0] },
      paid: 0,
      rebuy: 0,
    })
  })

  it('主岛逐格不变、矿点只在新块：主岛没有黏土 / 铁矿元素', () => {
    const world = coinWorld(400)
    const before = snapshot(world.view(), allCells(world.view()))
    world.input.buyTech = 'land1'
    world.tick()
    const view = world.view()
    const deposits = view.props.deposits ?? []
    return expect({
      mainSame: sameCells(before, snapshot(view, [...before.keys()].map(coordOfKey))),
      clayOnMain: [...before.keys()].map(coordOfKey).some((cell) => view.tiles.get(cell)?.element === 'clay'),
      ironOnMain: [...before.keys()].map(coordOfKey).some((cell) => view.tiles.get(cell)?.element === 'iron-ore'),
      clayHas: deposits.some((deposit) => deposit.kind === 'clay'),
      ironHas: deposits.some((deposit) => deposit.kind === 'iron-ore'),
      allFresh: deposits.every((deposit) => deposit.col >= GLOBAL_FRAME.cols / 2),
    }).toEqual({
      mainSame: true,
      clayOnMain: false,
      ironOnMain: false,
      clayHas: true,
      ironHas: true,
      allFresh: true,
    })
  })

  it('锁着的地块不进玩法也不进画面：不可走不可建、树石不进快照；翻开才露', () => {
    const world = coinWorld(400)
    const view = world.view()
    const second = [...unlockCells(parcelGeometry(SEED, 'cw'), 1)].map((key) =>
      decodeLocalKey(GLOBAL_FRAME, key),
    )
    const lockedState = {
      walkable: second.filter((cell) => isWalkable(view.tiles.get(cell))).length,
      buildable: second.filter((cell) => buildBlock('residence', cell, view.tiles, view.sites) === null)
        .length,
      propsShown:
        view.props.trees.some((tree) => tree.col >= GLOBAL_FRAME.cols / 2) ||
        (view.props.deposits ?? []).some((deposit) => deposit.col >= GLOBAL_FRAME.cols / 2),
    }
    world.input.buyTech = 'land1'
    world.tick()
    const after = world.view()
    return expect({
      lockedState,
      walkableAfter: second.filter((cell) => isWalkable(after.tiles.get(cell))).length > 0,
      propsAfter:
        after.props.trees.some((tree) => tree.col >= GLOBAL_FRAME.cols / 2) &&
        (after.props.deposits ?? []).some((deposit) => deposit.col >= GLOBAL_FRAME.cols / 2),
    }).toEqual({
      lockedState: { walkable: 0, buildable: 0, propsShown: false },
      walkableAfter: true,
      propsAfter: true,
    })
  })

  it('开新图后能在新土地上建迁移者营地（主岛不许，落位在序号 2 起的格子）', () => {
    const world = createGameWorld({
      seed: SEED,
      resources: { ...EMPTY_RESOURCES, coin: 400, wood: 200, stone: 20 },
    })
    placeCamp(world, openCamp(world.view()))
    // 先有市场才拓得了土，路网也从它那儿铺出来
    world.input.place = { building: 'market', coord: freeSpot(world.view(), 'market')! }
    world.tick()
    world.input.buyTech = 'land1'
    world.tick()
    const spot = freeSpot(world.view(), 'migrant-camp')!
    world.input.place = { building: 'migrant-camp', coord: spot }
    world.tick()
    const view = world.view()
    return expect({
      parcel: view.tiles.get(spot)?.parcel,
      built: view.sites.some((entry) => entry.building === 'migrant-camp'),
    }).toEqual({ parcel: 2, built: true })
  })

  it('开新图后驿站跟着地图边缘走：旗挪到海岸边缘、补一条直通市场的路、落成时刻不动', () => {
    const world = createGameWorld({
      seed: SEED,
      resources: { ...EMPTY_RESOURCES, wood: 600, stone: 600, food: 600, coin: 400 },
    })
    placeCamp(world, openCamp(world.view()))
    const market = freeSpot(world.view(), 'market')!
    world.input.place = { building: 'market', coord: market }
    world.tick()
    const spot = world.save().caravanPost
    const placedAt = spot != null && 'placedAt' in spot ? spot.placedAt : undefined
    // 造一个「旗在内陆」的档：拓土后它就不再是边缘，必须重挑
    const inner = world
      .view()
      .grid.cells.find((cell) =>
        neighbors(cell.col, cell.row).every(
          (near) => world.view().tiles.get(near)?.inside === true,
        ),
      )!
    const loaded = createGameWorld({
      save: { ...world.save(), caravanPost: { coord: inner, placedAt: placedAt ?? 0 } },
    })
    loaded.input.buyTech = 'land1'
    loaded.tick()
    const view = loaded.view()
    const post = view.caravanPost!
    const after = loaded.save().caravanPost
    return expect({
      moved: !sameCoord(post, inner),
      onEdge: neighbors(post.col, post.row).some((near) => view.tiles.get(near)?.inside !== true),
      roadFromPost: roadPath(post, market, view.roads).length > 0,
      placedAtKept: after != null && 'placedAt' in after ? after.placedAt : undefined,
    }).toEqual({
      moved: true,
      onEdge: true,
      roadFromPost: true,
      placedAtKept: placedAt,
    })
  })

  it('存读档：新档写 mapSize / expansion / parcels；旧档缺 mapSize 按 medium 单块读且主岛逐格不变', () => {
    const world = coinWorld(400)
    world.input.buyTech = 'land1'
    world.tick()
    const saved = world.save()
    const restored = createGameWorld({ save: saved })
    const view = restored.view()
    expect({
      mapSize: saved.mapSize,
      expansion: saved.expansion,
      parcels: saved.parcels,
      restoredParcels: view.parcels,
      freshInside: view.grid.cells.some(
        (cell) => cell.col >= GLOBAL_FRAME.cols / 2 && view.tiles.get(cell)?.inside === true,
      ),
    }).toEqual({
      mapSize: 'small',
      expansion: 'cw',
      parcels: [0, 1],
      restoredParcels: [0, 1],
      freshInside: true,
    })

    {
      const medium = createGameWorld({
        seed: SEED,
        mapSize: 'medium',
        resources: { ...EMPTY_RESOURCES, coin: 400 },
      })
      const single = medium.save()
      const mainBefore = snapshot(medium.view(), allCells(medium.view()))
      const {
        mapSize: _mapSize,
        frame: _frame,
        expansion: _expansion,
        parcels: _parcels,
        ...legacy
      } = single
      const restored = createGameWorld({ save: legacy as GameSave })
      const view = restored.view()
      expect({
        parcels: view.parcels,
        onlyMain: view.grid.cells.every((cell) => cell.col < 32 && cell.row < 40),
        mainSame: sameCells(mainBefore, snapshot(view, [...mainBefore.keys()].map(coordOfKey))),
        expansion: view.expansion,
      }).toEqual({ parcels: [0], onlyMain: true, mainSame: true, expansion: 'cw' })
    }
  })
})

/** 仓里的金币 */
function coinOf(save: GameSave): number {
  return save.storage.camp.coin
}
