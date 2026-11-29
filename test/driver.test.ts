import { describe, expect, it } from 'vitest'
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import type { MapProps } from '@src/game/core/hex/props'
import type { TileMap } from '@src/game/core/hex/tiles'
import { createGameDriver, selectionOf, type GameEvent } from '@src/game/driver'
import type { WorldView } from '@src/game/world/gameWorld'

function makeDriver(startSeconds = 0) {
  const events: GameEvent[] = []
  const driver = createGameDriver({
    frame: GRID_FRAME,
    startSeconds,
    onEvent: (event) => events.push(event),
  })
  return { driver, events }
}

describe('游戏驱动层', () => {
  it('倍率与暂停只改宿主输入，step 后从快照读回；继续回到暂停前倍率', () => {
    const { driver } = makeDriver()

    driver.setSpeed(2)
    expect(driver.speed()).toBe(2)
    driver.step(1)
    expect(driver.view().speed).toBe(2)
    expect(driver.view().seconds).toBeCloseTo(2 * 10 * 60)

    driver.togglePause()
    expect(driver.speed()).toBe(0)
    driver.step(1)
    expect(driver.view().seconds).toBeCloseTo(2 * 10 * 60)

    driver.togglePause()
    expect(driver.speed()).toBe(2)
    driver.step(1)
    expect(driver.view().seconds).toBeCloseTo(4 * 10 * 60)
  })

  it('选格点同一格收起、点别的格换过去、点空白保持', () => {
    const { driver, events } = makeDriver()
    const cells = driver.view().grid.cells
    const first = cells[0]!
    const second = cells[cells.length - 1]!

    driver.select(first)
    expect(events.at(-1)).toMatchObject({
      type: 'tile-selected',
      tile: { coord: first },
    })

    // 点空白不收起
    driver.select(null)
    expect(events).toHaveLength(1)

    driver.select(second)
    expect(events.at(-1)).toMatchObject({
      type: 'tile-selected',
      tile: { coord: second },
    })

    driver.select(second)
    expect(events.at(-1)).toEqual({ type: 'tile-selected', tile: null })
  })

  it('选中的是采集目标格：那一项资源扣掉已采部分，并带上采的是什么', () => {
    const at: TileCoord = { col: 1, row: 0 }
    const camp: TileCoord = { col: 0, row: 0 }
    const tiles: TileMap = {
      get: (coord) => {
        if (!sameCoord(coord, at) && !sameCoord(coord, camp)) return undefined
        return sameCoord(coord, at)
          ? { inside: true, terrain: 'forest', element: 'dense-forest' }
          : { inside: true, terrain: 'flat' }
      },
      withoutElement: () => tiles,
    }
    const props: MapProps = {
      trees: [{ ...at, wood: 30 }] as unknown as MapProps['trees'],
      rocks: [],
    }
    const site = {
      building: 'lumber-camp',
      coord: camp,
      startedAt: 0,
      workers: [],
      stage: 'finished',
      progress: 1,
      working: false,
      harvest: {
        camp,
        resource: 'wood',
        target: at,
        remaining: 12,
        stored: 8.7,
        capacity: 400,
        full: false,
      },
    }
    const view = { tiles, props, fish: new Map(), sites: [site] } as unknown as WorldView

    const selection = selectionOf(view, at)!
    expect(selection.gathering).toBe('wood')
    expect(selection.resources.wood).toBe(12)
    // 伐木场自己那一格不是目标格，但卡片要带库存 / 上限
    expect(selectionOf(view, camp)?.gathering).toBeUndefined()
    expect(selectionOf(view, camp)?.inventory).toEqual({
      resource: 'wood',
      stored: 8,
      capacity: 400,
      full: false,
    })

    const idle = { ...view, sites: [] } as unknown as WorldView
    const plain = selectionOf(idle, at)!
    expect(plain.gathering).toBeUndefined()
    expect(plain.resources.wood).toBe(30)

    // 采石场的目标格：扣的是石头，不是木头
    const stony: TileMap = {
      ...tiles,
      get: (coord) =>
        sameCoord(coord, at)
          ? { inside: true, terrain: 'gravel', element: 'few-stones' }
          : { inside: true, terrain: 'flat' },
    }
    const rocks: MapProps = {
      trees: [],
      rocks: [{ ...at, stone: 40 }] as unknown as MapProps['rocks'],
    }
    const quarry = {
      ...site,
      building: 'quarry',
      harvest: { ...site.harvest, resource: 'stone', remaining: 25 },
    }
    const stoneView = {
      ...view,
      tiles: stony,
      props: rocks,
      sites: [{ ...quarry, harvest: { ...quarry.harvest, camp } }],
    } as unknown as WorldView
    const stonePick = selectionOf(stoneView, at)!
    expect(stonePick.gathering).toBe('stone')
    expect(stonePick.resources.stone).toBe(25)
    expect(stonePick.resources.wood).toBe(0)

    // 渔场的目标格：扣的是鱼（现值满、被捞掉的部分单独扣）
    const water: TileMap = {
      ...tiles,
      get: (coord) =>
        sameCoord(coord, at)
          ? { inside: true, terrain: 'lake' }
          : { inside: true, terrain: 'flat' },
    }
    const fish = new Map([[`${at.col},${at.row}`, { cap: 120, current: 120, since: 0 }]])
    const fishery = {
      ...site,
      building: 'fishery',
      harvest: { ...site.harvest, resource: 'fish', remaining: 90 },
    }
    const fishView = {
      ...view,
      tiles: water,
      props: { trees: [], rocks: [] },
      fish,
      sites: [{ ...fishery, harvest: { ...fishery.harvest, camp } }],
    } as unknown as WorldView
    const fishPick = selectionOf(fishView, at)!
    expect(fishPick.gathering).toBe('fish')
    expect(fishPick.resources.fish).toEqual({ current: 90, cap: 120 })
    expect(fishPick.resources.wood).toBe(0)
  })
})
