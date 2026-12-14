import { describe, expect, it } from 'vitest'
import { isStoneTerrain } from '@src/game/core/balance'
import { totalGameSecondsOf } from '@src/game/core/construction'
import { hexDistance, localKey, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { coverageCells } from '@src/game/core/hex/coverage'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { isStoneElement } from '@src/game/core/hex/tiles'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { createGameWorld, type GameWorld } from '@src/game/world/gameWorld'
import { advanceTo, freeSpot, placeCamp } from './harness'

/** 开一局：营地 + 一座仓库收货 + 一座建成的采石场 */
function quarryTown(): { readonly world: GameWorld; readonly quarry: TileCoord } {
  const world = createGameWorld({
    resources: {
      ...EMPTY_RESOURCES,
      wood: 550,
      stone: 250,
      food: 1000,
      coin: 150,
    },
  })
  placeCamp(world)
  // 车只往装得下的仓储送：先把仓库立起来收货，营地那份被食物占满也不碍事
  world.input.place = { building: 'warehouse', coord: freeSpot(world.view(), 'warehouse')! }
  world.tick()
  const quarry = freeSpot(world.view(), 'quarry')!
  world.input.place = { building: 'quarry', coord: quarry }
  world.tick()
  const siteOf = () => world.view().sites.find((entry) => sameCoord(entry.coord, quarry))!
  for (let hour = 0; hour < 24 && siteOf().stage !== 'finished'; hour++) {
    advanceTo(world, world.view().seconds + 3600)
  }
  return { world, quarry }
}

const siteAt = (world: GameWorld, quarry: TileCoord) =>
  world.view().sites.find((entry) => sameCoord(entry.coord, quarry))!

/** 推时间到边上采出第一格采完的石窝（采石场挑最近的石头格下手）；3 小时一跳，赶得上发车的工作时段 */
function untilDug(world: GameWorld, quarry: TileCoord): void {
  for (let step = 0; step < 320 && siteAt(world, quarry).quarryUpgrade !== null; step++) {
    advanceTo(world, world.view().seconds + 3 * 3600)
  }
}

describe('采石场升级石料场（世界）', () => {
  it('科技没买时没有升级按钮，提交升级也不动', () => {
    const { world, quarry } = quarryTown()
    expect(siteAt(world, quarry).quarryUpgrade).toBeUndefined()
    world.input.upgradeQuarry = quarry
    world.tick()
    expect(siteAt(world, quarry).building).toBe('quarry')
  })

  it('石头没采完就升不了，采完放行；附属格落在采空的石头地形上，建完继续采石', () => {
    const { world, quarry } = quarryTown()
    world.input.buyTech = 'dig-stone'
    world.tick()
    expect(siteAt(world, quarry).quarryUpgrade).toBe('no-annex')

    untilDug(world, quarry)
    expect(siteAt(world, quarry).quarryUpgrade).toBeNull()

    world.input.upgradeQuarry = quarry
    world.tick()
    const upgraded = siteAt(world, quarry)
    const annex = upgraded.annexes![0]!
    const tile = world.view().tiles.get(annex)!
    expect({
      building: upgraded.building,
      stage: upgraded.stage,
      next: hexDistance(annex, quarry),
      stoneTerrain: isStoneTerrain(tile.terrain),
      element: tile.element,
      workers: upgraded.workers.length,
    }).toEqual({
      building: 'stone-yard',
      stage: 'foundation',
      next: 1,
      stoneTerrain: true,
      element: undefined,
      workers: 2,
    })

    // 再点一次不会换附属格
    world.input.upgradeQuarry = quarry
    world.tick()
    expect(siteAt(world, quarry).annexes?.[0]).toEqual(annex)

    advanceTo(world, upgraded.startedAt! + totalGameSecondsOf('stone-yard'))
    const done = siteAt(world, quarry)
    expect({
      building: done.building,
      stage: done.stage,
      harvest: done.harvest?.resource,
      workers: done.workers.length,
    }).toEqual({ building: 'stone-yard', stage: 'finished', harvest: 'stone', workers: 2 })
  })

  it('升级施工期间不挖石：建完那一拍不把工期补成产量', () => {
    const { world, quarry } = quarryTown()
    world.input.buyTech = 'dig-stone'
    world.tick()
    untilDug(world, quarry)
    const before = siteAt(world, quarry).harvest!.stored
    world.input.upgradeQuarry = quarry
    world.tick()
    const upgraded = siteAt(world, quarry)
    advanceTo(world, upgraded.startedAt! + totalGameSecondsOf('stone-yard'))
    expect(siteAt(world, quarry).harvest!.stored).toBeCloseTo(before)
  })

  it('石头全采完后采石坑照旧按地形挖石', () => {
    const { world, quarry } = quarryTown()
    world.input.buyTech = 'dig-stone'
    world.tick()
    untilDug(world, quarry)
    world.input.upgradeQuarry = quarry
    world.tick()
    const upgraded = siteAt(world, quarry)
    advanceTo(world, upgraded.startedAt! + totalGameSecondsOf('stone-yard'))

    // 存档里把覆盖里的石头都当采完：元素进 cleared、石堆从 props 清掉
    const saved = world.save()
    const view = world.view()
    const extra = coverageCells(quarry, 4, view.tiles)
      .filter((coord) => isStoneElement(view.tiles.get(coord)?.element))
      .map((coord) => localKey(saved.frame ?? GRID_FRAME, coord.col, coord.row))
    const mined = createGameWorld({
      save: {
        ...saved,
        cleared: [...saved.cleared, ...extra],
        // 发车门槛抬到天上：这一测只看采石坑的产量，不让车把存量拉走
        harvests: saved.harvests.map((entry) => ({ ...entry, sendAt: 1e9 })),
        props: {
          ...saved.props,
          rocks: saved.props.rocks.filter((rock) => hexDistance(quarry, rock) > 4),
        },
      },
    })
    // 先跑一拍：目标重挑，石头都采完了就挑不到
    mined.tick()
    const site = mined.view().sites.find((entry) => sameCoord(entry.coord, quarry))!
    expect({ target: site.harvest?.target, exhausted: site.harvest?.exhausted }).toEqual({
      target: null,
      exhausted: true,
    })
    const before = site.harvest!.stored
    advanceTo(mined, mined.view().seconds + 4 * 3600)
    expect(
      mined.view().sites.find((entry) => sameCoord(entry.coord, quarry))!.harvest!.stored,
    ).toBeGreaterThan(before)
  })

  it('存档往返：石料场、附属格与施工进度都读得回来', () => {
    const { world, quarry } = quarryTown()
    world.input.buyTech = 'dig-stone'
    world.tick()
    untilDug(world, quarry)
    world.input.upgradeQuarry = quarry
    world.tick()
    const upgraded = siteAt(world, quarry)
    advanceTo(world, upgraded.startedAt! + totalGameSecondsOf('stone-yard') / 2)
    const saved = world.save()
    const loaded = createGameWorld({ save: saved }).view()
    const restored = loaded.sites.find((entry) => sameCoord(entry.coord, quarry))!
    expect({
      building: restored.building,
      annex: restored.annexes?.[0],
      stage: restored.stage,
      owned: loaded.trade.tech.owned,
    }).toEqual({
      building: 'stone-yard',
      annex: upgraded.annexes?.[0],
      stage: 'construction',
      owned: ['dig-stone'],
    })
  })
})
