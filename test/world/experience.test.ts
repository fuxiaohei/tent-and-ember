import { describe, expect, it } from 'vitest'
import {
  CAMP_UPGRADE_POP,
  DAY_GAME_SECONDS,
  EXPERIENCE_AGE_START_MAX,
  EXPERIENCE_AGE2_UNLOCK_CAP,
  EXPERIENCE_AGE3_UNLOCK_CAP,
  GREAT_CAMP_UPGRADE_COST,
  EXPERIENCE_CAMP_GAIN,
  EXPERIENCE_DAILY_GAIN,
  EXPERIENCE_MAX,
  EXPERIENCE_UNLOCK_GAIN,
  GAME_SECONDS_PER_REAL_SECOND,
  START_GAME_SECONDS,
  VILLAGERS_PER_HOME,
  type TechId,
} from '@src/game/core/balance'
import {
  buildBlock,
  housingOf,
  storageCapacityOf,
  totalGameSecondsOf,
} from '@src/game/core/construction'
import type { ExperienceState } from '@src/game/core/experience'

import { hexDistance, neighbors, sameCoord } from '@src/game/core/hex/coords'


import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { type GameSave } from '@src/game/core/save'

import { createGameWorld } from '@src/game/world/gameWorld'

import { advanceTo, freeSpot } from './harness'
import { age2Save, age2Town, age3Save, campSave, fedSave, greatCampSave } from './fixtures'

describe('经验接线', () => {
  /** 建好营地再说话：没村民没楼就没有断粮 / 欠费的事实 */
  const openTown = (
    wood: number,
    stone: number,
    food: number,
  ): ReturnType<typeof createGameWorld> => {
    const world = createGameWorld({
      seed: 1,
      startSeconds: START_GAME_SECONDS,
      resources: { ...EMPTY_RESOURCES, wood, stone, food },
    })
    const camp = world
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, world.view().tiles, []) === null)!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds =
      totalGameSecondsOf('base-camp') / (GAME_SECONDS_PER_REAL_SECOND * world.view().speed)
    world.tick()
    return world
  }

  const jump = (world: ReturnType<typeof createGameWorld>, hours: number): void => {
    world.input.realSeconds = (hours * 3600) / (GAME_SECONDS_PER_REAL_SECOND * world.view().speed)
    world.tick()
  }

  it('放下营地 +20 并交出一条 camp 变动；断粮满 6 小时、维护欠费满 12 小时各扣 1（AGE1 看木柴、AGE2 要两样都拿不出）', () => {
    const world = openTown(100, 0, 0)
    expect(world.view().experience.value).toBe(EXPERIENCE_CAMP_GAIN)
    expect(world.view().experience.notices).toEqual([
      expect.objectContaining({ reason: 'camp', delta: EXPERIENCE_CAMP_GAIN }),
    ])
    jump(world, 6)
    expect(world.view().experience.value).toBe(EXPERIENCE_CAMP_GAIN - 1)

    // AGE1 只看木柴：清光满 12 小时扣 1，石头在不在都一样
    const broke = openTown(0, 100, 1000)
    jump(broke, 12)
    expect(broke.view().experience.value).toBe(EXPERIENCE_CAMP_GAIN - 1)

    const poor = openTown(0, 0, 1000)
    jump(poor, 12)
    expect(poor.view().experience.value).toBe(EXPERIENCE_CAMP_GAIN - 1)

    // AGE2 起两样都拿不出才扣：木柴清光但石头付得出就不算
    const half = age2Town(0, 100)
    jump(half, 12)
    const empty = age2Town(0, 0)
    jump(empty, 12)
    const upkeepOf = (world: ReturnType<typeof age2Town>): number =>
      world.view().experience.notices.filter((notice) => notice.reason === 'upkeep').length
    expect({ stoneLeft: upkeepOf(half), noneLeft: upkeepOf(empty) }).toEqual({
      stoneLeft: 0,
      noneLeft: 1,
    })
  })

  it('平安日过凌晨 4 点 +3', () => {
    const world = openTown(100, 0, 1000)
    jump(world, 20)
    expect(world.view().experience.value).toBe(EXPERIENCE_CAMP_GAIN + EXPERIENCE_DAILY_GAIN)
  })

  it('旧档没有经验字段：从 0 读起，存回去带上字段', () => {
    const world = openTown(100, 0, 1000)
    const saved = world.save()
    expect(saved.experience?.value).toBe(EXPERIENCE_CAMP_GAIN)
    const restored = createGameWorld({
      save: { ...saved, experience: undefined },
    })
    expect(restored.view().experience.value).toBe(0)
    expect(restored.save().experience?.value).toBe(0)
  })
})

describe('营地升级', () => {
  it('全兑现：扣资源、经验归零进 AGE II、+4 人，工地变 grand camp 带附属格；建完是建成态', () => {
    const { save, spot } = campSave()
    const restored = createGameWorld({ save: fedSave(save) })
    const before = restored.view()
    expect(before.campUpgrade).toBeNull()
    restored.input.upgradeCamp = true
    restored.tick()
    const after = restored.view()
    const site = after.sites[0]!
    expect(site.building).toBe('grand-camp')
    expect(site.stage).not.toBe('finished')
    expect(
      neighbors(spot.col, spot.row).some(
        (next) => site.annexes?.some((annex) => sameCoord(next, annex)) ?? false,
      ),
    ).toBe(true)
    expect(after.experience).toMatchObject({ value: 0, age: 2, cap: EXPERIENCE_AGE_START_MAX })
    expect(after.storage).toEqual(EMPTY_RESOURCES)
    expect(after.population.people).toBe(before.population.people + CAMP_UPGRADE_POP)
    expect(after.campUpgrade).not.toBeNull()
    // 建造期间：仓储跟 basecamp 同一份规格；住房是大营规格（升级那刻 +4 人已同址迁入）
    expect(housingOf(site.building)).toBe(housingOf('base-camp') + CAMP_UPGRADE_POP)
    expect(storageCapacityOf(site.building)).toBe(storageCapacityOf('base-camp'))
    // 建完就是 grand camp
    restored.input.realSeconds = 10
    restored.tick()
    expect(restored.view().sites[0]!.stage).toBe('finished')
  })

  it('条件不满足不生效并报出缺项：经验没满、资源差一档、边上没空位都拦得住', () => {
    const { save, spot } = campSave()
    const rich = fedSave(save)
    // 经验没满
    const noXp = createGameWorld({
      save: { ...rich, experience: save.experience },
    })
    noXp.input.upgradeCamp = true
    noXp.tick()
    expect(noXp.view().sites[0]!.building).toBe('base-camp')
    expect(noXp.view().campUpgrade).toBe('experience')
    // 资源差一档（木 99）
    const noWood = createGameWorld({
      save: {
        ...rich,
        storage: {
          ...rich.storage,
          camp: { ...EMPTY_RESOURCES, wood: 99, stone: 20, food: 200, fish: 0 },
        },
      },
    })
    noWood.input.upgradeCamp = true
    noWood.tick()
    expect(noWood.view().sites[0]!.building).toBe('base-camp')
    expect(noWood.view().campUpgrade).toBe('wood')
    // 边上没空位：六个邻居全占
    const locked = createGameWorld({
      save: {
        ...rich,
        sites: [
          ...rich.sites,
          ...neighbors(spot.col, spot.row).map((coord) => ({
            building: 'residence' as const,
            coord,
            startedAt: 0,
            workers: [],
            paused: false,
          })),
        ],
      },
    })
    locked.input.upgradeCamp = true
    locked.tick()
    expect(locked.view().sites[0]!.building).toBe('base-camp')
    expect(locked.view().campUpgrade).toBe('no-annex')
  })

  it('旧档兼容：经验没有 age 读回 AGE I、上限照旧，工地没有 annex 照常', () => {
    const { save } = campSave()
    const restored = createGameWorld({
      save: {
        ...save,
        experience: {
          value: 7,
          settledAt: 0,
          incident: false,
          starveHours: 0,
          upkeepHours: 0,
        } as ExperienceState,
      },
    })
    const view = restored.view()
    expect(view.experience).toMatchObject({ value: 7, age: 1, cap: EXPERIENCE_MAX })
    expect(view.sites[0]!.annexes).toBeUndefined()
    // 存回去也还是 AGE I
    expect(restored.save().experience?.age).toBe(1)
  })
})

describe('大营建镇', () => {
  it('一键建镇：扣费、进 AGE III、记 foundedAt、三格 12 床 +4 人，目标条改镇志', () => {
    const { save, spot, annex } = greatCampSave()
    const world = createGameWorld({ save })
    const before = world.view()
    expect(before.greatCampUpgrade).toBeNull()
    expect(before.founded).toBeNull()
    world.input.upgradeGreatCamp = true
    world.tick()
    const after = world.view()
    const site = after.sites[0]!
    expect(site.building).toBe('great-camp')
    expect(site.stage).not.toBe('finished')
    // 保住原来的附格，第三格紧贴主格与附格
    expect(site.annexes).toHaveLength(2)
    expect(site.annexes).toContainEqual(annex)
    expect(hexDistance(site.annexes![0]!, site.annexes![1]!)).toBe(1)
    expect(hexDistance(spot, site.annexes![0]!)).toBe(1)
    expect(hexDistance(spot, site.annexes![1]!)).toBe(1)
    expect(after.experience).toMatchObject({ value: 0, age: 3, cap: EXPERIENCE_AGE_START_MAX })
    expect(after.founded).toMatchObject({ at: after.seconds, days: 1 })
    expect(after.population.people).toBe(before.population.people + CAMP_UPGRADE_POP)
    expect(housingOf('great-camp')).toBe(VILLAGERS_PER_HOME * 3)
    expect(after.homes[0]).toMatchObject({ capacity: VILLAGERS_PER_HOME * 3 })
    expect(after.storage).toEqual(EMPTY_RESOURCES)
    expect(after.goal.kind).toBe('milestone')
  })

  it('补人从最大 id 续号：离乡后再建镇，id 与名字都不撞', () => {
    const { save } = greatCampSave()
    const without = {
      ...save,
      villagers: save.villagers.filter((villager) => villager.id !== 1),
    }
    const world = createGameWorld({ save: without })
    world.input.upgradeGreatCamp = true
    world.tick()
    const villagers = world.view().villagers
    expect(villagers).toHaveLength(without.villagers.length + CAMP_UPGRADE_POP)
    expect(new Set(villagers.map((villager) => villager.id)).size).toBe(villagers.length)
    expect(new Set(villagers.map((villager) => villager.name)).size).toBe(villagers.length)
  })

  it('四条各自拒：没建完 / 经验 99 / 缺一种资源 / 没有第三格，建筑都不动', () => {
    const { save, spot, annex } = greatCampSave()
    const base = save.sites[0]!
    const cases: readonly {
      readonly name: string
      readonly save: GameSave
      readonly block: string
    }[] = [
      {
        name: '没建完',
        save: { ...save, sites: [{ ...base, startedAt: save.seconds }] },
        block: 'not-finished',
      },
      {
        name: '经验 99',
        save: { ...save, experience: { ...save.experience!, value: EXPERIENCE_MAX - 1 } },
        block: 'experience',
      },
      {
        name: '缺木头',
        save: {
          ...save,
          storage: {
            ...save.storage,
            camp: { ...save.storage.camp, wood: GREAT_CAMP_UPGRADE_COST.wood! - 1 },
          },
        },
        block: 'wood',
      },
      {
        name: '没有第三格',
        save: {
          ...save,
          sites: [
            base,
            ...neighbors(spot.col, spot.row)
              .filter((next) => hexDistance(next, annex) === 1)
              // 用不触发里程碑的建筑占位：这一拍不送经验，经验才停在 100
              .map((coord) => ({
                building: 'market' as const,
                coord,
                startedAt: 0,
                workers: [],
                paused: false,
              })),
          ],
        },
        block: 'no-annex',
      },
    ]
    for (const entry of cases) {
      const world = createGameWorld({ save: entry.save })
      world.input.upgradeGreatCamp = true
      world.tick()
      expect({
        name: entry.name,
        building: world.view().sites[0]!.building,
        block: world.view().greatCampUpgrade,
      }).toEqual({ name: entry.name, building: 'grand-camp', block: entry.block })
    }
  })

  it('旧档单格 annex 读成 annexes 列表，建镇后仍保住那一格', () => {
    const { save, annex } = greatCampSave()
    const site = save.sites[0]!
    const { annexes: _drop, ...rest } = site
    const legacy = {
      ...save,
      sites: [{ ...rest, annex }],
    } as unknown as GameSave
    const world = createGameWorld({ save: legacy })
    expect(world.view().sites[0]!.annexes).toEqual([annex])
    world.input.upgradeGreatCamp = true
    world.tick()
    expect(world.view().sites[0]!.annexes).toContainEqual(annex)
  })
})

describe('AGE II 解锁', () => {
  it('建市场：经验 +10、上限 20 → 40，交出一条 market 变动；经验顶在 20 时再建读数是 30 / 40', () => {
    const world = createGameWorld({ save: age2Save(0) })
    expect(world.view().experience).toMatchObject({ value: 0, age: 2, cap: EXPERIENCE_AGE_START_MAX })
    world.input.place = { building: 'market', coord: freeSpot(world.view(), 'market')! }
    world.tick()
    expect(world.view().experience).toMatchObject({
      value: EXPERIENCE_UNLOCK_GAIN,
      cap: EXPERIENCE_AGE_START_MAX + EXPERIENCE_AGE2_UNLOCK_CAP,
    })
    expect(world.view().experience.notices).toEqual([
      expect.objectContaining({ reason: 'market', delta: EXPERIENCE_UNLOCK_GAIN }),
    ])

    // 旧上限已经顶满：先抬上限再给，+10 不被 20 截断
    const full = createGameWorld({ save: age2Save(EXPERIENCE_AGE_START_MAX) })
    full.input.place = { building: 'market', coord: freeSpot(full.view(), 'market')! }
    full.tick()
    expect(full.view().experience).toMatchObject({
      value: EXPERIENCE_AGE_START_MAX + EXPERIENCE_UNLOCK_GAIN,
      cap: EXPERIENCE_AGE_START_MAX + EXPERIENCE_AGE2_UNLOCK_CAP,
    })
  })

  it('买科技：每张经验 +10、上限 +20，各交一条 tech 变动；三张买齐再建市场，上限到满格', () => {
    const world = createGameWorld({ save: age2Save(0) })
    const caps: number[] = []
    for (const [index, id] of (['tree-planting', 'corn', 'tax'] as const).entries()) {
      world.input.buyTech = id
      world.tick()
      expect(world.view().experience.value).toBe(EXPERIENCE_UNLOCK_GAIN * (index + 1))
      caps.push(world.view().experience.cap)
    }
    expect(caps).toEqual([
      EXPERIENCE_AGE_START_MAX + EXPERIENCE_AGE2_UNLOCK_CAP,
      EXPERIENCE_AGE_START_MAX + 2 * EXPERIENCE_AGE2_UNLOCK_CAP,
      EXPERIENCE_AGE_START_MAX + 3 * EXPERIENCE_AGE2_UNLOCK_CAP,
    ])
    expect(world.view().experience.notices.map((notice) => notice.reason)).toEqual([
      'tech',
      'tech',
      'tech',
    ])

    world.input.place = { building: 'market', coord: freeSpot(world.view(), 'market')! }
    world.tick()
    expect(world.view().experience).toMatchObject({
      value: 4 * EXPERIENCE_UNLOCK_GAIN,
      cap: EXPERIENCE_MAX,
    })
  })

  it('小时结算按派生上限封顶：顶在 20 时买一张科技，平安过 04:00 涨过 20；上限不入档，读回照解锁项算', () => {
    const world = createGameWorld({ save: age2Save(EXPERIENCE_AGE_START_MAX) })
    world.input.buyTech = 'corn'
    world.tick()
    // 01:10 往后推 3 小时，跨过 04:00 的日奖励
    world.input.realSeconds = (3 * 3600) / GAME_SECONDS_PER_REAL_SECOND
    world.tick()
    expect(world.view().experience.value).toBe(
      EXPERIENCE_AGE_START_MAX + EXPERIENCE_UNLOCK_GAIN + EXPERIENCE_DAILY_GAIN,
    )

    const restored = createGameWorld({ save: world.save() })
    expect(restored.view().experience).toMatchObject({
      value: EXPERIENCE_AGE_START_MAX + EXPERIENCE_UNLOCK_GAIN + EXPERIENCE_DAILY_GAIN,
      cap: EXPERIENCE_AGE_START_MAX + EXPERIENCE_AGE2_UNLOCK_CAP,
    })
  })
})


describe('AGE III 经验上限', () => {
  const AGE3_REGULAR: readonly TechId[] = [
    'cabbage-head',
    'wheat-ear',
    'stone-residence',
    'bricks',
    'dig-stone',
    'tool-forge',
    'machinery',
    'stone-roads',
  ]

  it('买 8 张常规科技：每张上限 +10、送 +10 经验，全部买齐上限 100；land1 不抬上限', () => {
    const world = createGameWorld({ save: age3Save(0) })
    expect(world.view().experience).toMatchObject({
      value: 0,
      age: 3,
      cap: EXPERIENCE_AGE_START_MAX,
    })
    for (const [index, id] of AGE3_REGULAR.entries()) {
      world.input.buyTech = id
      world.tick()
      expect(world.view().experience).toMatchObject({
        value: (index + 1) * EXPERIENCE_UNLOCK_GAIN,
        cap: EXPERIENCE_AGE_START_MAX + (index + 1) * EXPERIENCE_AGE3_UNLOCK_CAP,
      })
    }
    expect(world.view().experience.cap).toBe(EXPERIENCE_MAX)
    world.input.buyTech = 'land1'
    world.tick()
    expect(world.view().experience).toMatchObject({
      value: 9 * EXPERIENCE_UNLOCK_GAIN,
      cap: EXPERIENCE_MAX,
    })
  })

  it('小时结算按派生上限封顶：顶在 20 不会再涨；买一张科技后上限变 30 并接住 +10', () => {
    const world = createGameWorld({ save: age3Save(18) })
    const nextFour =
      (Math.floor(world.view().seconds / DAY_GAME_SECONDS) + 1) * DAY_GAME_SECONDS + 4 * 3600
    advanceTo(world, nextFour + 2 * 3600)
    expect(world.view().experience).toMatchObject({ value: 20, cap: 20 })
    advanceTo(world, nextFour + DAY_GAME_SECONDS + 2 * 3600)
    expect(world.view().experience).toMatchObject({ value: 20, cap: 20 })
    world.input.buyTech = 'bricks'
    world.tick()
    expect(world.view().experience).toMatchObject({ value: 30, cap: 30 })
  })

  it('旧 AGE III 档经验超过新上限：读档按已买常规科技算上限并把值夹紧，不往回补数', () => {
    const base = age3Save(100)
    const noTech = createGameWorld({
      save: {
        ...base,
        tech: null,
        experience: { ...base.experience!, age: 3, value: 100 },
      },
    })
    expect(noTech.view().experience).toMatchObject({ value: 20, cap: 20 })
    expect(noTech.save().experience?.value).toBe(20)

    const withBricks = createGameWorld({
      save: {
        ...base,
        tech: { owned: ['bricks', 'land1'], lastTaxAt: 0 },
        experience: { ...base.experience!, age: 3, value: 100 },
      },
    })
    expect(withBricks.view().experience).toMatchObject({ value: 30, cap: 30 })
    expect(withBricks.save().experience?.value).toBe(30)
  })
})
