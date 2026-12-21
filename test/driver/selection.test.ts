import { describe, expect, it, vi } from 'vitest'

import { neighbors, sameCoord, type TileCoord } from '@src/game/core/hex/coords'

import type { MapProps } from '@src/game/core/hex/props'
import type { TileMap } from '@src/game/core/hex/tiles'
import {
  createGameDriver,
  selectionOf,
  type GameEvent,
  type HexGridScene,
  type SelectionView,
} from '@src/game/driver'

import { experienceViewOf, initialExperience } from '@src/game/core/experience'

import { EMPTY_RESOURCES } from '@src/game/core/resources'
import type { SiteView } from '@src/game/world/gameWorld'
import { createGameWorld } from '@src/game/world/gameWorld'
import { advanceTo, freeSpot, openCamp, placeCamp } from '../world/harness'
import { makeDriver } from './fixtures'

describe('选中与卡片', () => {
  it('选中变化时发事件，点空白不发', () => {
    const { driver, events } = makeDriver()
    const cells = driver.view().grid.cells
    const first = cells[0]!
    const second = cells[cells.length - 1]!

    driver.select(first)
    expect(events.at(-1)).toMatchObject({
      type: 'tile-selected',
      tile: { coord: first },
      changed: true,
    })

    driver.select(second)
    expect(events.at(-1)).toMatchObject({
      type: 'tile-selected',
      tile: { coord: second },
      changed: true,
    })

    // 点空白不改变选中：面板不会因为点背景消失
    driver.select(null)
    expect(events).toHaveLength(2)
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
      withElement: () => tiles,
    }
    const props: MapProps = {
      trees: [{ ...at, wood: 30 }] as unknown as MapProps['trees'],
      rocks: [],
    }
    const site: SiteView = {
      building: 'lumber-camp',
      coord: camp,
      startedAt: 0,
      workers: [{ id: 0, arriveAt: 0 }],
      paused: false,
      stage: 'finished',
      progress: 1,
      working: false,
      workNow: true,
      harvest: {
        camp,
        resource: 'wood',
        target: at,
        remaining: 12,
        stored: 8.7,
        capacity: 400,
        full: false,
        exhausted: false,
      },
    }
    const view: SelectionView = {
      plantings: [],
      tiles,
      props,
      fish: new Map(),
      campUpgrade: 'experience',
      greatCampUpgrade: null,
      experience: experienceViewOf(initialExperience(0), 0),
      sites: [site],
      caravanPost: null,
      caravan: null,
      stores: [],
      fields: [],
    }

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
      exhausted: false,
    })

    // 范围里采光了：卡片带 exhausted，界面据此把状态行改成红色提示
    const depleted: SiteView = {
      ...site,
      harvest: { ...site.harvest!, target: null, remaining: 0, exhausted: true },
    }
    expect(selectionOf({ ...view, sites: [depleted] }, camp)?.inventory?.exhausted).toBe(true)

    const idle: SelectionView = { ...view, sites: [] }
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
    const quarry: SiteView = {
      ...site,
      building: 'quarry',
      harvest: { ...site.harvest!, resource: 'stone', remaining: 25 },
    }
    const stoneView: SelectionView = { ...view, tiles: stony, props: rocks, sites: [quarry] }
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
    const fishery: SiteView = {
      ...site,
      building: 'fishery',
      harvest: { ...site.harvest!, resource: 'fish', remaining: 90 },
    }
    const fishView: SelectionView = {
      ...view,
      tiles: water,
      props: { trees: [], rocks: [] },
      fish,
      sites: [fishery],
    }
    const fishPick = selectionOf(fishView, at)!
    expect(fishPick.gathering).toBe('fish')
    expect(fishPick.resources.fish).toEqual({ current: 90, cap: 120 })
    expect(fishPick.resources.wood).toBe(0)

    // 采土场的目标格：扣的是矿点里的黏土余量，鱼不动
    const oreTiles: TileMap = {
      ...tiles,
      get: (coord) =>
        sameCoord(coord, at)
          ? { inside: true, terrain: 'meadow', element: 'clay' }
          : { inside: true, terrain: 'flat' },
    }
    const deposit = (kind: 'clay' | 'iron-ore', amount: number) => ({
      ...at,
      kind,
      amount,
      x: 0,
      z: 0,
      scale: 1,
      yaw: 0,
      variant: 0,
    })
    const clayProps: MapProps = {
      trees: [],
      rocks: [],
      deposits: [deposit('clay', 230)],
    }
    const clayPit: SiteView = {
      ...site,
      building: 'clay-pit',
      harvest: { ...site.harvest!, resource: 'clay', remaining: 40 },
    }
    const clayPick = selectionOf({ ...view, tiles: oreTiles, props: clayProps, sites: [clayPit] }, at)!
    expect(clayPick.gathering).toBe('clay')
    expect(clayPick.resources.clay).toBe(40)
    expect(clayPick.resources.fish).toEqual({ current: 0, cap: 0 })

    // 采矿场产出是金属，扣的是铁矿石余量
    const ironProps: MapProps = {
      trees: [],
      rocks: [],
      deposits: [deposit('iron-ore', 540)],
    }
    const mine: SiteView = {
      ...site,
      building: 'iron-mine',
      harvest: { ...site.harvest!, resource: 'metal', remaining: 100 },
    }
    const ironPick = selectionOf({ ...view, tiles: oreTiles, props: ironProps, sites: [mine] }, at)!
    expect(ironPick.gathering).toBe('metal')
    expect(ironPick.resources.iron).toBe(100)
  })
  it('采矿场采着铁矿石：矿点余量实时下走，不重新点卡片也重发', () => {
    // 世界层把场景搭到「采矿场正采一块铁矿石」，再整档喂给驱动（种子 3：新块上黏土 / 铁矿都有）
    const world = createGameWorld({
      seed: 3,
      resources: { ...EMPTY_RESOURCES, coin: 400, wood: 600, stone: 200, food: 400 },
    })
    placeCamp(world, openCamp(world.view()))
    world.input.place = { building: 'market', coord: freeSpot(world.view(), 'market')! }
    world.tick()
    world.input.buyTech = 'land1'
    world.tick()
    const built = (building: 'migrant-camp' | 'iron-mine'): void => {
      world.input.place = { building, coord: freeSpot(world.view(), building)! }
      world.tick()
      for (let hour = 0; hour < 24; hour++) {
        const site = world.view().sites.find((entry) => entry.building === building)
        if (site?.stage === 'finished') return
        advanceTo(world, world.view().seconds + 3600)
      }
    }
    built('migrant-camp') // 采矿场要等这片新地的迁移者营建成
    built('iron-mine')
    // 推到真的采上一块铁矿石：夜里不开工就等到白天
    for (let hour = 0; hour < 30; hour++) {
      const site = world.view().sites.find((entry) => entry.building === 'iron-mine')
      if (site?.harvest?.target != null) break
      advanceTo(world, world.view().seconds + 3600)
    }

    const target = world.view().sites.find((entry) => entry.building === 'iron-mine')!.harvest!.target!
    const events: GameEvent[] = []
    const driver = createGameDriver({ save: world.save(), onEvent: (event) => events.push(event) })
    driver.select(target)
    const picked = events.at(-1) as Extract<GameEvent, { type: 'tile-selected' }>
    // 只推帧不点格：余量每下走一格，卡片自己重发一次
    for (let i = 0; i < 8; i++) driver.step(36)
    const refreshes = events.filter(
      (event): event is Extract<GameEvent, { type: 'tile-selected' }> =>
        event.type === 'tile-selected',
    )
    expect({
      hasIron: (picked.tile?.resources.iron ?? 0) > 0,
      refreshed: refreshes.length > 1,
      sameTile: refreshes.at(-1)?.changed === false,
      tickedDown: refreshes.at(-1)!.tile!.resources.iron < picked.tile!.resources.iron,
    }).toEqual({ hasIron: true, refreshed: true, sameTile: true, tickedDown: true })
    driver.dispose()
  })
  it('选中营地与仓库：卡片各带这一份仓储的合计与上限', () => {
    const camp: TileCoord = { col: 0, row: 0 }
    const store: TileCoord = { col: 1, row: 0 }
    const tiles: TileMap = {
      get: (coord) =>
        sameCoord(coord, camp) || sameCoord(coord, store)
          ? { inside: true, terrain: 'flat' }
          : undefined,
      withoutElement: () => tiles,
      withElement: () => tiles,
    }
    const site = (building: SiteView['building'], coord: TileCoord): SiteView => ({
      building,
      coord,
      startedAt: 0,
      workers: [],
      paused: false,
      stage: 'finished',
      progress: 1,
      working: false,
      workNow: true,
    })
    const campStock = { ...EMPTY_RESOURCES, wood: 60, food: 100 }
    const warehouseStock = { ...EMPTY_RESOURCES, stone: 5, fish: 3 }
    const view: SelectionView = {
      plantings: [],
      tiles,
      props: { trees: [], rocks: [] },
      fish: new Map(),
      campUpgrade: 'experience',
      greatCampUpgrade: null,
      experience: experienceViewOf(initialExperience(0), 0),
      sites: [site('base-camp', camp), site('warehouse', store)],
      caravanPost: null,
      caravan: null,
      fields: [],
      stores: [
        {
          coord: camp,
          building: 'base-camp',
          stock: campStock,
          capacity: 400,
          total: 120,
        },
        {
          coord: store,
          building: 'warehouse',
          stock: warehouseStock,
          capacity: 600,
          total: 8,
        },
      ],
    }

    const age12Kinds = ['wood', 'stone', 'food', 'fish', 'plank', 'smoked-fish']
    expect(selectionOf(view, camp)?.storage).toEqual({
      total: 120,
      capacity: 400,
      stock: campStock,
      kinds: age12Kinds,
    })
    expect(selectionOf(view, store)?.storage).toEqual({
      total: 8,
      capacity: 600,
      stock: warehouseStock,
      kinds: age12Kinds,
    })

    // 明细的种类随纪元：AGE I / II 都是六种仓储货物（金币在资源栏外）
    expect(
      selectionOf({ ...view, experience: { ...view.experience, age: 2 } }, camp)?.storage?.kinds,
    ).toEqual(age12Kinds)
    // AGE III 再列黏土 / 砖 / 金属 / 工具（与资源栏第三行同一批，功能接入前恒 0）
    expect(
      selectionOf({ ...view, experience: { ...view.experience, age: 3 } }, camp)?.storage?.kinds,
    ).toEqual(['wood', 'stone', 'food', 'fish', 'plank', 'smoked-fish', 'clay', 'brick', 'metal', 'tools'])
  })
  it('场景点人收格换独立卡、卡内点人就地展开；换格收人', async () => {
    // 假场景各管各的圈：`setSelected` 管格圈、`setSelectedVillager` 管人圈、`flyToVillager` 记飞镜头
    const ring: { tile: unknown; villager: number | null } = { tile: null, villager: null }
    const flown: number[] = []
    const noop = (): void => {}
    const scene = {
      setSelected(coord: TileCoord | null) {
        ring.tile = coord
      },
      setSelectedVillager(id: number | null) {
        ring.villager = id
      },
      flyToVillager(id: number) {
        flown.push(id)
      },
      setMode: noop,
      setWeather: noop,
      setSeason: noop,
      setTime: noop,
      setProps: noop,
      setSites: noop,
      setCaravan: noop,
      setFields: noop,
      setVillagers: noop,
      setGuests: noop,
      setRoads: noop,
      setStoneRoads: noop,
      setTiles: noop,
      setBuildMode: noop,
      advance: noop,
      resetView: noop,
      dispose: noop,
      anchorOf: () => undefined,
    } as unknown as HexGridScene
    vi.stubGlobal('requestAnimationFrame', () => 0)
    const driver = createGameDriver({
      createScene: async () => scene,
    })
    driver.mount({} as HTMLElement)
    await new Promise((resolve) => setTimeout(resolve, 0))
    const [a, b] = driver.view().grid.cells.filter((cell) => driver.view().tiles.get(cell)?.inside)
    expect(a).toBeDefined()
    expect(b).toBeDefined()

    driver.select(a!)
    driver.focusVillager(2)
    // 卡内点人：格圈人圈并存
    expect(ring).toMatchObject({ tile: a, villager: 2 })
    // Esc 收人不动格
    driver.focusVillager(null)
    expect(ring).toMatchObject({ tile: a, villager: null })
    // 场景点人：收格换独立卡
    driver.selectVillager(3)
    expect(ring).toMatchObject({ tile: null, villager: 3 })
    // 同一个人再点收起
    driver.selectVillager(3)
    expect(ring).toMatchObject({ villager: null })
    // 换格把人一起收掉
    driver.select(a!)
    driver.focusVillager(4)
    driver.select(b!)
    expect(ring).toMatchObject({ tile: b, villager: null })
    // 飞镜头只跟点名单：卡内点人飞，场景点人与收起不飞
    expect(flown).toEqual([2, 4])
    driver.dispose()
    // dispose 后世界不再推进
    const seconds = driver.view().seconds
    driver.step(3600)
    expect(driver.view().seconds).toBe(seconds)
    vi.unstubAllGlobals()
  })

  it('通勤 >4 游戏小时工地卡提示建 residence；4h 整不提示', () => {
    const site: TileCoord = { col: 0, row: 0 }
    const tiles: TileMap = {
      get: () => ({ inside: true, terrain: 'grass' }),
      withoutElement: () => tiles,
      withElement: () => tiles,
    }
    const walk = (steps: number): TileCoord => {
      let at = site
      for (let i = 0; i < steps; i++) at = neighbors(at.col, at.row)[0]!
      return at
    }
    const viewFor = (home: TileCoord): SelectionView =>
      ({
        tiles,
        props: { trees: [], rocks: [] },
        fish: new Map(),
        sites: [
          {
            building: 'lumber-camp',
            coord: site,
            startedAt: 0,
            workers: [{ id: 1, arriveAt: 0 }],
            paused: false,
            stage: 'finished',
            progress: 1,
            working: true,
            workNow: true,
          },
        ],
        caravanPost: null,
        caravan: null,
        stores: [],
        fields: [],
        campUpgrade: null,
        greatCampUpgrade: null,
        experience: experienceViewOf(initialExperience(0), 0),
        plantings: [],
        villagers: [{ id: 1, home }],
        roads: [],
      }) as unknown as SelectionView
    expect({
      over: selectionOf(viewFor(walk(33)), site)?.commuteHint,
      at4h: selectionOf(viewFor(walk(32)), site)?.commuteHint,
      near: selectionOf(viewFor(walk(1)), site)?.commuteHint,
    }).toEqual({ over: true, at4h: undefined, near: undefined })
  })

  it('超 48 格无本地仓提示本地建仓；48 格整不提示；仓库卡看漏网工地', () => {
    const warehouse: TileCoord = { col: 0, row: 0 }
    const tiles: TileMap = {
      get: () => ({ inside: true, terrain: 'grass' }),
      withoutElement: () => tiles,
      withElement: () => tiles,
    }
    const walk = (steps: number): TileCoord => {
      let at = warehouse
      for (let i = 0; i < steps; i++) at = neighbors(at.col, at.row)[0]!
      return at
    }
    const homeAt = (coord: TileCoord) => ({
      building: 'residence',
      coord,
      startedAt: 0,
      workers: [],
      paused: false,
      stage: 'finished',
      progress: 1,
      working: false,
      workNow: true,
    })
    const viewFor = (home: TileCoord, withWarehouse: boolean): SelectionView =>
      ({
        tiles,
        props: { trees: [], rocks: [] },
        fish: new Map(),
        sites: [
          homeAt(home),
          ...(withWarehouse
            ? [{ ...homeAt(warehouse), building: 'warehouse' }]
            : []),
        ],
        caravanPost: null,
        caravan: null,
        stores: withWarehouse ? [{ coord: warehouse, stock: EMPTY_RESOURCES, capacity: 600 }] : [],
        fields: [],
        campUpgrade: null,
        greatCampUpgrade: null,
        experience: experienceViewOf(initialExperience(0), 0),
        plantings: [],
      }) as unknown as SelectionView
    const far = walk(49)
    const edge = walk(48)
    expect({
      farNoWarehouse: selectionOf(viewFor(far, false), far)?.localWarehouseHint,
      edgeCovered: selectionOf(viewFor(edge, true), edge)?.localWarehouseHint,
      farRemoteWarehouse: selectionOf(viewFor(far, true), far)?.localWarehouseHint,
      warehouseCard: selectionOf(viewFor(far, true), warehouse)?.localWarehouseHint,
      warehouseAllCovered: selectionOf(viewFor(edge, true), warehouse)?.localWarehouseHint,
    }).toEqual({
      farNoWarehouse: true,
      edgeCovered: undefined,
      farRemoteWarehouse: true,
      warehouseCard: true,
      warehouseAllCovered: undefined,
    })
  })
})
