import { describe, expect, it, vi } from 'vitest'
import { DAY_GAME_SECONDS } from '@src/game/core/balance'
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import type { CaravanView } from '@src/game/world/gameWorld'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import type { MapProps } from '@src/game/core/hex/props'
import type { TileMap } from '@src/game/core/hex/tiles'
import {
  createGameDriver,
  selectionOf,
  type GameEvent,
  type HexGridScene,
  type SelectionView,
} from '@src/game/driver'
import { createGameWorld } from '@src/game/world/gameWorld'
import {
  advanceTo,
  freeSpot,
  openCamp,
  placeCamp,
  placePlantation,
  placeResidence,
} from './world/harness'
import { experienceViewOf, initialExperience } from '@src/game/core/experience'
import {
  EXPERIENCE_AGE2_MAX,
  EXPERIENCE_MAX,
  EXPERIENCE_UNLOCK_CAP,
  EXPERIENCE_UNLOCK_GAIN,
  GREAT_CAMP_UPGRADE_COST,
} from '@src/game/core/balance'
import { totalGameSecondsOf } from '@src/game/core/construction'
import {
  BASIC_RESOURCE_KINDS,
  EMPTY_RESOURCES,
  STORED_RESOURCE_KINDS,
} from '@src/game/core/resources'
import type { SiteView } from '@src/game/world/gameWorld'

function makeDriver(startSeconds = 0) {
  const events: GameEvent[] = []
  const driver = createGameDriver({
    frame: GRID_FRAME,
    startSeconds,
    onEvent: (event) => events.push(event),
  })
  return { driver, events }
}

/** 大营已建成、经验满格、资源正好够建镇：验 `town-founded` 那一拍 */
function greatCampReady(): ReturnType<ReturnType<typeof createGameWorld>['save']> {
  const base = createGameWorld({
    frame: GRID_FRAME,
    startSeconds: 3000,
    resources: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 400 },
  })
  placeCamp(base, openCamp(base.view()))
  const beforeUpgrade = base.save()
  const world = createGameWorld({
    frame: GRID_FRAME,
    save: {
      ...beforeUpgrade,
      experience: { ...beforeUpgrade.experience!, value: EXPERIENCE_MAX },
    },
  })
  world.input.upgradeCamp = true
  world.tick()
  advanceTo(world, world.view().seconds + totalGameSecondsOf('grand-camp'))
  const save = world.save()
  return {
    ...save,
    experience: { ...save.experience!, value: EXPERIENCE_MAX },
    // 结算对齐此刻、先记木材里程碑：这一拍不因送经验把 100 夹回 AGE II 上限
    consumption: { ...save.consumption, lastMealAt: save.seconds },
    chronicle: {
      ...save.chronicle!,
      milestones: [...(save.chronicle?.milestones ?? []), { id: 'wood-stock', at: 0 }],
    },
    storage: { ...save.storage, camp: { ...EMPTY_RESOURCES, ...GREAT_CAMP_UPGRADE_COST } },
  }
}

describe('游戏驱动层', () => {
  it('建镇那一拍只发一条 town-founded，后续帧与读档都不再补发', () => {
    const { driver, events } = makeDriver()
    driver.loadGame(greatCampReady())
    driver.upgradeGreatCamp()
    driver.step(0)
    const foundedEvents = (): GameEvent[] => events.filter((event) => event.type === 'town-founded')
    expect(foundedEvents()).toEqual([
      { type: 'town-founded', at: driver.view().founded!.at },
    ])
    driver.step(0)
    expect(foundedEvents()).toHaveLength(1)

    const reloaded = makeDriver()
    reloaded.driver.loadGame(driver.saveGame())
    reloaded.driver.step(0)
    expect(reloaded.events.filter((event) => event.type === 'town-founded')).toEqual([])
  })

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

  it('游戏日翻页发一条 day-started：同一天与暂停不发，一次 tick 跨多天也只发一条', () => {
    const { driver, events } = makeDriver()
    const days = (): number => events.filter((event) => event.type === 'day-started').length

    // 两步共 20 游戏小时：还在第一天
    driver.step(60)
    driver.step(60)
    expect(days()).toBe(0)

    // 跨过一次 0 点
    driver.step(24)
    expect(days()).toBe(1)

    // 一次 tick 跨多天也只发一条
    driver.step(360)
    expect(days()).toBe(2)

    // 暂停不推进、不发
    driver.setSpeed(0)
    driver.step(400)
    expect(days()).toBe(2)
  })

  it('loadGame 整局换到存档时刻，倍率保留，之后照常推进', () => {
    const source = makeDriver(5000)
    source.driver.setSpeed(2)
    const save = source.driver.saveGame()

    const target = makeDriver(0)
    target.driver.setSpeed(2)
    target.driver.loadGame(save)
    expect(target.driver.view().seconds).toBe(5000)
    expect(target.driver.speed()).toBe(2)

    target.driver.step(1)
    expect(target.driver.view().seconds).toBeCloseTo(5000 + 2 * 10 * 60)
  })

  it('经验变动按 notice 发 experience-changed：AGE II 顶格时买科技发一条 tech +10，上限跟着涨，同一条不重发', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      resources: { ...EMPTY_RESOURCES, coin: 500, food: 500 },
    })
    placeCamp(world)
    const saved = world.save()
    const { driver, events } = makeDriver()
    driver.loadGame({
      ...saved,
      experience: { ...saved.experience!, age: 2, value: EXPERIENCE_AGE2_MAX },
    })
    const xpEvents = (): GameEvent[] => events.filter((event) => event.type === 'experience-changed')

    driver.buyTech('tax')
    driver.step(0)
    expect(xpEvents()).toEqual([
      { type: 'experience-changed', reason: 'tech', delta: EXPERIENCE_UNLOCK_GAIN },
    ])
    expect(driver.view().experience).toMatchObject({
      value: EXPERIENCE_AGE2_MAX + EXPERIENCE_UNLOCK_GAIN,
      cap: EXPERIENCE_AGE2_MAX + EXPERIENCE_UNLOCK_CAP,
    })
    driver.step(0)
    expect(xpEvents()).toHaveLength(1)
  })

  it('里程碑达成发一条带 goal 的 experience-changed：其余类别不带 goal，同一条不重发', () => {
    // 木头留 120、金币留 90：付完费用后够买 Taxation，但不到 wood-stock / coin-purse 的门槛
    const world = createGameWorld({
      frame: GRID_FRAME,
      resources: { ...EMPTY_RESOURCES, wood: 120, stone: 500, food: 500, coin: 90 },
    })
    placeCamp(world)
    const spot = freeSpot(world.view(), 'lumber-camp')!
    world.input.place = { building: 'lumber-camp', coord: spot }
    world.tick()
    for (let hour = 0; hour < 24; hour++) {
      const site = world.view().sites.find((entry) => sameCoord(entry.coord, spot))
      if (site?.stage === 'finished') break
      advanceTo(world, world.view().seconds + 3600)
    }
    const saved = world.save()
    const { driver, events } = makeDriver()
    // 读档时镇志是空的：已建成的伐木场第一帧照常达成
    driver.loadGame({
      ...saved,
      chronicle: {
        milestones: [],
        deliveries: 0,
        trades: 0,
        tradeValue: 0,
        incidentAt: null,
        festivals: 0,
        petitions: 0,
        orders: 0,
        foundedAt: null,
        events: [],
        departures: 0,
      },
    })
    driver.step(0)
    driver.buyTech('tax')
    driver.step(0)
    driver.step(0)
    const xpEvents = events.filter((event) => event.type === 'experience-changed')
    expect({
      milestone: xpEvents[0],
      milestoneHasGoal: xpEvents[0] !== undefined && 'goal' in xpEvents[0],
      tech: xpEvents[1],
      techHasGoal: xpEvents[1] !== undefined && 'goal' in xpEvents[1],
      total: xpEvents.length,
    }).toEqual({
      milestone: {
        type: 'experience-changed',
        reason: 'milestone',
        delta: 4,
        goal: 'lumber-camp',
      },
      milestoneHasGoal: true,
      tech: { type: 'experience-changed', reason: 'tech', delta: EXPERIENCE_UNLOCK_GAIN },
      techHasGoal: false,
      total: 2,
    })
  })

  it('大事记：读档不补报旧条目，新条目逐条发 chronicle-entry', () => {
    // 断粮世界：一个居所村民挂上离乡计时，档里再塞两条旧大事记当存量
    const world = createGameWorld({
      frame: GRID_FRAME,
      resources: { ...EMPTY_RESOURCES, wood: 500, stone: 500 },
    })
    placeCamp(world)
    const residence = placeResidence(world)
    const leaver = world.view().villagers.find((villager) => sameCoord(villager.home, residence))!
    const saved = world.save()
    const { driver, events } = makeDriver()
    driver.loadGame({
      ...saved,
      villagers: saved.villagers.map((villager) =>
        villager.id === leaver.id ? { ...villager, mood: 0, leavingSince: saved.seconds } : villager,
      ),
      chronicle: {
        ...saved.chronicle!,
        events: [
          { type: 'departure', at: 0, name: 'Old One' },
          { type: 'arrival', at: 1, name: 'Old Two' },
        ],
      },
    })
    // 一拍跨过离乡拍点：旧条目不补报，只有新走的那条发出来
    driver.step(330)
    const entries = events.filter((event) => event.type === 'chronicle-entry')
    expect(entries.map((event) => event.entry.name)).toEqual([leaver.name])
  })

  it('暂停开关只给建成的生产建筑：暂停时不带 Workers 与 Gathering', () => {
    const camp: TileCoord = { col: 0, row: 0 }
    const tiles: TileMap = {
      get: () => ({ inside: true, terrain: 'flat' }),
      withoutElement: () => tiles,
      withElement: () => tiles,
    }
    const base = {
      coord: camp,
      startedAt: 0,
      workers: [],
      stage: 'finished' as const,
      progress: 1,
      working: false,
      workNow: true,
    }
    const pausedSite: SiteView = {
      ...base,
      building: 'lumber-camp',
      paused: true,
      harvest: {
        camp,
        resource: 'wood',
        target: camp,
        remaining: 12,
        stored: 4,
        capacity: 100,
        full: false,
        exhausted: false,
      },
    }
    const view: SelectionView = {
      plantings: [],
      tiles,
      props: { trees: [], rocks: [] },
      fish: new Map(),
      campUpgrade: 'experience',
      greatCampUpgrade: null,
      experience: experienceViewOf(initialExperience(0), 0),
      sites: [pausedSite],
      caravanPost: null,
      caravan: null,
      stores: [],
      fields: [],
    }
    const selection = selectionOf(view, camp)!
    expect(selection.pause).toEqual({ paused: true })
    // 暂停时不显示 0 工人的 Workers 行，也不标 Gathering
    expect(selection.job).toBeUndefined()
    expect(selection.gathering).toBeUndefined()

    // 仓库没有暂停开关
    const warehouse: SiteView = { ...base, building: 'warehouse', paused: false }
    expect(selectionOf({ ...view, sites: [warehouse] }, camp)?.pause).toBeUndefined()

    // 没建成的伐木场也没有
    const foundation: SiteView = {
      ...base,
      building: 'lumber-camp',
      stage: 'foundation',
      paused: false,
    }
    expect(selectionOf({ ...view, sites: [foundation] }, camp)?.pause).toBeUndefined()
  })

  it('建筑名带同系编号：第二座仓库是 #2，营地不编号', () => {
    const first: TileCoord = { col: 0, row: 0 }
    const second: TileCoord = { col: 2, row: 0 }
    const camp: TileCoord = { col: 4, row: 0 }
    const tiles: TileMap = {
      get: () => ({ inside: true, terrain: 'flat' }),
      withoutElement: () => tiles,
      withElement: () => tiles,
    }
    const site = (coord: TileCoord, building: SiteView['building']): SiteView => ({
      coord,
      building,
      startedAt: 0,
      workers: [],
      paused: false,
      stage: 'finished',
      progress: 1,
      working: false,
      workNow: true,
    })
    const view: SelectionView = {
      plantings: [],
      tiles,
      props: { trees: [], rocks: [] },
      fish: new Map(),
      campUpgrade: null,
      greatCampUpgrade: null,
      experience: experienceViewOf(initialExperience(0), 0),
      sites: [site(camp, 'base-camp'), site(first, 'warehouse'), site(second, 'warehouse')],
      caravanPost: null,
      caravan: null,
      stores: [],
      fields: [],
    }
    expect({
      first: selectionOf(view, first)?.serial,
      second: selectionOf(view, second)?.serial,
      camp: selectionOf(view, camp)?.serial,
    }).toEqual({ first: 1, second: 2, camp: undefined })
  })

  it('商队出现点那格标 Caravan post 建筑，别的格不标', () => {
    const post: TileCoord = { col: 1, row: 0 }
    const camp: TileCoord = { col: 0, row: 0 }
    const tiles: TileMap = {
      get: () => ({ inside: true, terrain: 'flat' }),
      withoutElement: () => tiles,
      withElement: () => tiles,
    }
    const view: SelectionView = {
      plantings: [],
      tiles,
      props: { trees: [], rocks: [] },
      fish: new Map(),
      campUpgrade: null,
      greatCampUpgrade: null,
      experience: experienceViewOf(initialExperience(0), 0),
      sites: [],
      caravanPost: post,
      caravan: null,
      stores: [],
      fields: [],
    }
    expect({
      atPost: selectionOf(view, post)?.building,
      elsewhere: selectionOf(view, camp)?.building,
    }).toEqual({ atPost: 'caravan-post', elsewhere: undefined })
  })

  it('商队驻在的那格多一行 Caravan：歇脚 / 过夜才有，走在路上与别格都不带', () => {
    const at: TileCoord = { col: 1, row: 0 }
    const elsewhere: TileCoord = { col: 0, row: 0 }
    const tiles: TileMap = {
      get: () => ({ inside: true, terrain: 'flat' }),
      withoutElement: () => tiles,
      withElement: () => tiles,
    }
    const base: SelectionView = {
      plantings: [],
      tiles,
      props: { trees: [], rocks: [] },
      fish: new Map(),
      campUpgrade: null,
      greatCampUpgrade: null,
      experience: experienceViewOf(initialExperience(0), 0),
      sites: [],
      caravanPost: null,
      caravan: null,
      stores: [],
      fields: [],
    }
    const trip = (stage: CaravanView['stage']): CaravanView => ({
      stage,
      target: at,
      route: [at],
      progress: 0,
    })
    expect({
      resting: selectionOf({ ...base, caravan: trip('resting') }, at)?.caravan,
      camped: selectionOf({ ...base, caravan: trip('camped') }, at)?.caravan,
      walking: selectionOf({ ...base, caravan: trip('walking') }, at)?.caravan,
      returning: selectionOf({ ...base, caravan: trip('returning') }, at)?.caravan,
      elsewhere: selectionOf({ ...base, caravan: trip('camped') }, elsewhere)?.caravan,
    }).toEqual({
      resting: 'resting',
      camped: 'camped',
      walking: undefined,
      returning: undefined,
      elsewhere: undefined,
    })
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

    expect(selectionOf(view, camp)?.storage).toEqual({
      total: 120,
      capacity: 400,
      stock: campStock,
      kinds: BASIC_RESOURCE_KINDS,
    })
    expect(selectionOf(view, store)?.storage).toEqual({
      total: 8,
      capacity: 600,
      stock: warehouseStock,
      kinds: BASIC_RESOURCE_KINDS,
    })

    // 明细的种类随纪元：AGE I 只列基础四种（上两条），AGE II 列六种仓储货物（金币在资源栏）
    expect(
      selectionOf({ ...view, experience: { ...view.experience, age: 2 } }, camp)?.storage?.kinds,
    ).toEqual(STORED_RESOURCE_KINDS)
  })
  it('换种植园的作物：命令走一圈，下一帧快照就换掉', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      startSeconds: 8 * 3600,
      resources: { ...EMPTY_RESOURCES, wood: 200, stone: 200, food: 200, coin: 200 },
    })
    placeCamp(world)
    const plantation = placePlantation(world)
    world.input.buyTech = 'corn'
    world.tick()

    const driver = createGameDriver({ frame: GRID_FRAME, save: world.save() })
    driver.setPlantationCrop(plantation, 'corn')
    driver.step(1)
    const farm = driver.view().sites.find((site) => site.building === 'plantation')!.farm!
    expect({ crop: farm.crop, choices: farm.cropChoices }).toEqual({
      crop: 'corn',
      choices: ['berry', 'corn'],
    })
  })

  it('地块卡拿种植园现在种的作物与能选的几种', () => {
    const camp: TileCoord = { col: 0, row: 0 }
    const tiles: TileMap = {
      get: () => ({ inside: true, terrain: 'flat' }),
      withoutElement: () => tiles,
      withElement: () => tiles,
    }
    const site: SiteView = {
      building: 'plantation',
      coord: camp,
      startedAt: 0,
      workers: [],
      paused: false,
      stage: 'finished',
      progress: 1,
      working: false,
      workNow: true,
      farm: {
        crop: 'corn',
        cropChoices: ['berry', 'corn'],
        target: null,
        harvesting: false,
        stored: 0,
        capacity: 100,
        full: false,
      },
    }
    const view: SelectionView = {
      plantings: [],
      tiles,
      props: { trees: [], rocks: [] },
      fish: new Map(),
      campUpgrade: null,
      greatCampUpgrade: null,
      experience: experienceViewOf(initialExperience(0), 0),
      sites: [site],
      caravanPost: null,
      caravan: null,
      stores: [],
      fields: [],
    }
    expect(selectionOf(view, camp)?.inventory).toMatchObject({
      crop: 'corn',
      cropChoices: ['berry', 'corn'],
    })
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
      setTiles: noop,
      setBuildMode: noop,
      advance: noop,
      resetView: noop,
      dispose: noop,
      anchorOf: () => undefined,
    } as unknown as HexGridScene
    vi.stubGlobal('requestAnimationFrame', () => 0)
    const driver = createGameDriver({
      frame: GRID_FRAME,
      createScene: async () => scene,
    })
    driver.mount({} as HTMLElement)
    await new Promise((resolve) => setTimeout(resolve, 0))
    const [a, b] = driver
      .view()
      .grid.cells.filter((cell) => driver.view().tiles.get(cell)?.inside)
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
})

describe('照片模式', () => {
  it('时钟覆盖只换场景色调、清掉回世界秒数；capturePhoto 原样交回场景的 blob', async () => {
    const times: number[] = []
    const blob = new Blob(['shot'], { type: 'image/png' })
    const noop = (): void => {}
    const scene = {
      setTime: (seconds: number) => times.push(seconds),
      capture: async () => blob,
      setSelected: noop,
      setSelectedVillager: noop,
      setFestival: noop,
      flyToVillager: noop,
      setMode: noop,
      setWeather: noop,
      setSeason: noop,
      setProps: noop,
      setSites: noop,
      setCaravan: noop,
      setFields: noop,
      setVillagers: noop,
      setGuests: noop,
      setRoads: noop,
      setTiles: noop,
      setBuildMode: noop,
      advance: noop,
      resetView: noop,
      dispose: noop,
      anchorOf: () => undefined,
    } as unknown as HexGridScene
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback)
      return frames.length
    })
    vi.stubGlobal('cancelAnimationFrame', noop)
    const driver = createGameDriver({ frame: GRID_FRAME, createScene: async () => scene })
    // 场景没起来拍不出
    expect(await driver.capturePhoto()).toBeNull()
    driver.mount({} as HTMLElement)
    await new Promise((resolve) => setTimeout(resolve, 0))
    times.length = 0
    driver.setClockOverride(5.5 * 3600)
    frames.splice(0).forEach((tick) => tick(performance.now()))
    expect(times).toEqual([5.5 * 3600])
    driver.setClockOverride(null)
    frames.splice(0).forEach((tick) => tick(performance.now()))
    expect(times.at(-1)).toBe(driver.view().seconds)
    // 越界夹回一天之内
    driver.setClockOverride(DAY_GAME_SECONDS + 100)
    frames.splice(0).forEach((tick) => tick(performance.now()))
    expect(times.at(-1)).toBe(DAY_GAME_SECONDS - 1)
    expect(await driver.capturePhoto()).toBe(blob)
    driver.dispose()
  })
})
