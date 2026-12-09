import { describe, expect, it } from 'vitest'

import { type TileCoord } from '@src/game/core/hex/coords'
import type { CaravanView } from '@src/game/world/gameWorld'
import { GRID_FRAME } from '@src/game/core/hex/grid'

import type { TileMap } from '@src/game/core/hex/tiles'
import { createGameDriver, selectionOf, type SelectionView } from '@src/game/driver'
import { createGameWorld } from '@src/game/world/gameWorld'
import { placeCamp, placePlantation } from '../world/harness'
import { experienceViewOf, initialExperience } from '@src/game/core/experience'

import { EMPTY_RESOURCES } from '@src/game/core/resources'
import type { SiteView } from '@src/game/world/gameWorld'

describe('建筑读模型', () => {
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
  it('商队出现点标 Caravan post；驻扎那格多一行 Caravan，路上与别格都不带', () => {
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

    {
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
    }
  })
  it('换种植园作物同时走命令与地块卡：下一帧快照 / 卡片都是新作物与可选项', () => {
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

    {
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
    }
  })
})
