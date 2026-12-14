import { describe, expect, it } from 'vitest'
import {
  CROP_GROW_GAME_SECONDS,
  CROP_SPECS,
  DAYS_PER_SEASON,
  DAY_GAME_SECONDS,
} from '@src/game/core/balance'
import {
  activeFarmSecondsBetween,
  advanceFarm,
  createFarm,
  cropChoicesOf,
  farmFieldViews,
  farmSlots,
  farmWorkSecondsBetween,
  fieldRemainingOf,
  fieldProgressOf,
  fieldStageOf,
  type PlantationFarm,
} from '@src/game/core/farm'
import { neighbors, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import type { TileMap } from '@src/game/core/hex/tiles'

const HOME: TileCoord = { col: 0, row: 0 }
const SLOTS = neighbors(HOME.col, HOME.row)
const SEED = 4242
const WINTER = 3 * DAYS_PER_SEASON * DAY_GAME_SECONDS
const SPRING = 4 * DAYS_PER_SEASON * DAY_GAME_SECONDS

function freshFarm(now = 0, frozen = false): PlantationFarm {
  return createFarm(HOME, SLOTS, now, SEED, frozen)
}

describe('种植园的田', () => {
  it('商队出现点那格不给种田', () => {
    const flat = { inside: true, terrain: 'flat' } as const
    const tiles: TileMap = {
      get: () => flat,
      withoutElement: () => tiles,
      withElement: () => tiles,
    }
    const post = neighbors(HOME.col, HOME.row)[0]!
    expect({
      plantedOnPost: farmSlots(HOME, tiles, [], new Set(), post).some((coord) =>
        sameCoord(coord, post),
      ),
      slotsWithoutPost: farmSlots(HOME, tiles, [], new Set(), null).length,
    }).toEqual({ plantedOnPost: false, slotsWithoutPost: 6 })
  })

  it('开局先种一格、产量 30~60；18h 成熟时种下一格；生长进度从 0 长到 1 封顶', () => {
    const farm = freshFarm()
    const planted = farm.fields.filter((field) => field.plantedAt !== null)
    expect(planted).toHaveLength(1)
    expect(planted[0]!.yield).toBeGreaterThanOrEqual(CROP_SPECS.berry.yieldMin)
    expect(planted[0]!.yield).toBeLessThanOrEqual(CROP_SPECS.berry.yieldMax)

    const coord = planted[0]!.coord
    const progressOf = (state: PlantationFarm) =>
      fieldProgressOf(
        state.fields.find((field) => field.coord.col === coord.col && field.coord.row === coord.row)!,
      )
    expect(progressOf(farm)).toBe(0)

    const half = advanceFarm(farm, CROP_GROW_GAME_SECONDS / 2, SEED, false)
    expect(progressOf(half)).toBeCloseTo(0.5)

    const next = advanceFarm(half, CROP_GROW_GAME_SECONDS, SEED, false)
    expect(progressOf(next)).toBe(1)
    expect(next.fields.filter((field) => fieldStageOf(field) === 'ripe')).toHaveLength(1)
    expect(next.fields.filter((field) => field.plantedAt !== null)).toHaveLength(2)
  })

  it('08:00~18:00 才采，每小时采一份先进场地库存', () => {
    let farm = freshFarm()
    farm = advanceFarm(farm, CROP_GROW_GAME_SECONDS, SEED, false)
    // 18:00 不采，等到第二天 08:00
    farm = advanceFarm(farm, 32 * 3600, SEED, false)
    expect(farm.harvest).not.toBeNull()
    const before = farm.stored
    farm = advanceFarm(farm, 33 * 3600, SEED, false)
    expect(farm.stored).toBeCloseTo(before + CROP_SPECS.berry.harvestPerHour)
    expect(farm.fields[farm.harvest?.field ?? 0]!.collected).toBeGreaterThan(0)
  })

  it('冬天：未熟的停止生长，成熟 / 在采的枯萎归 0，库存不倒退；跨冬只算解冻后的时间', () => {
    const growing = advanceFarm(
      freshFarm(WINTER - 10 * 3600),
      WINTER,
      SEED,
      true,
    )
    const field = growing.fields.find((candidate) => candidate.plantedAt !== null)!
    expect(field.grownSeconds).toBeCloseTo(10 * 3600)
    expect(fieldStageOf(field)).toBe('growing')
    expect(field.harvestedAt).toBeNull()

    const frozen = advanceFarm(growing, WINTER + 3600, SEED, true)
    expect(frozen.fields.find((candidate) => candidate.coord === field.coord)?.grownSeconds).toBeCloseTo(
      10 * 3600,
    )

    const thawed = advanceFarm(frozen, SPRING + 3600, SEED, false)
    expect(
      thawed.fields.find((candidate) => candidate.coord === field.coord)?.grownSeconds,
    ).toBeCloseTo(11 * 3600)
    expect(farmWorkSecondsBetween(WINTER, SPRING)).toBe(0)
    expect(activeFarmSecondsBetween(WINTER - 3600, WINTER + 3600)).toBeCloseTo(3600)

    // 到点成熟的直接枯萎：田里产量归 0、库存不倒退
    let ripe = freshFarm(WINTER - 20 * 3600)
    ripe = { ...ripe, stored: 7 }
    ripe = advanceFarm(ripe, WINTER, SEED, true)
    const withered = ripe.fields.find((candidate) => candidate.plantedAt !== null)!
    expect(withered.harvestedAt).toBe(WINTER)
    expect(withered.yield).toBe(0)
    expect(fieldRemainingOf(withered)).toBe(0)
    expect(ripe.stored).toBe(7)
    expect(ripe.harvest).toBeNull()

    const views = farmFieldViews([ripe])
    expect(
      views.find(
        (view) => view.coord.col === withered.coord.col && view.coord.row === withered.coord.row,
      )?.stage,
    ).toBe('harvested')
  })
})

describe('玉米田', () => {
  it('玉米比莓果多一半：产量区间与采摘速度都放大 1.5 倍', () => {
    const berry = CROP_SPECS.berry
    const corn = CROP_SPECS.corn
    expect({
      yieldMin: corn.yieldMin / berry.yieldMin,
      yieldMax: corn.yieldMax / berry.yieldMax,
      harvestPerHour: corn.harvestPerHour / berry.harvestPerHour,
    }).toEqual({ yieldMin: 1.5, yieldMax: 1.5, harvestPerHour: 1.5 })
  })

  it('玉米田的产量与采摘速度都按玉米算，成熟时间与莓果一样', () => {
    let farm = createFarm(HOME, SLOTS, 0, SEED, false, 'corn')
    const first = farm.fields.find((field) => field.plantedAt !== null)!
    expect(first.crop).toBe('corn')
    expect(first.yield).toBeGreaterThanOrEqual(CROP_SPECS.corn.yieldMin)
    expect(first.yield).toBeLessThanOrEqual(CROP_SPECS.corn.yieldMax)

    farm = advanceFarm(farm, CROP_GROW_GAME_SECONDS, SEED, false)
    expect(fieldStageOf(farm.fields.find((field) => field.coord === first.coord)!)).toBe('ripe')

    // 第二天 08:00 开始采，采一小时的量按玉米算
    farm = advanceFarm(farm, 32 * 3600, SEED, false)
    expect(farm.harvest).not.toBeNull()
    const before = farm.stored
    farm = advanceFarm(farm, 33 * 3600, SEED, false)
    expect(farm.stored - before).toBeCloseTo(CROP_SPECS.corn.harvestPerHour)
  })

  it('改成玉米只管以后新种的田：已种下的莓果田作物、产量、采摘速度都不动', () => {
    let farm = freshFarm()
    farm = advanceFarm(farm, CROP_GROW_GAME_SECONDS, SEED, false)
    const berry = farm.fields.find((field) => field.plantedAt !== null)!
    const berryYield = berry.yield

    // 换成玉米：这座园以后新种的田是玉米
    farm = { ...farm, crop: 'corn' }
    farm = advanceFarm(farm, 32 * 3600, SEED, false)
    const before = farm.stored
    farm = advanceFarm(farm, 33 * 3600, SEED, false)
    // 旧田照旧按莓果的速度采
    expect(farm.stored - before).toBeCloseTo(CROP_SPECS.berry.harvestPerHour)
    const after = farm.fields.find((field) => field.coord === berry.coord)!
    expect({ crop: after.crop, yield: after.yield }).toEqual({ crop: 'berry', yield: berryYield })

    // 下一茬成熟后新种的田按玉米来
    farm = advanceFarm(farm, 37 * 3600, SEED, false)
    const corn = farm.fields.find((field) => field.crop === 'corn')
    expect(corn).toBeDefined()
    expect(corn!.yield).toBeGreaterThanOrEqual(CROP_SPECS.corn.yieldMin)
    expect(corn!.yield).toBeLessThanOrEqual(CROP_SPECS.corn.yieldMax)
  })

  it('没买下科技就只给莓果；每种新作物各要自己的卡，都买就四种', () => {
    expect({
      plain: cropChoicesOf([]),
      corn: cropChoicesOf(['corn']),
      cabbage: cropChoicesOf(['cabbage-head']),
      wheat: cropChoicesOf(['wheat-ear']),
      all: cropChoicesOf(['wheat-ear', 'cabbage-head', 'corn']),
    }).toEqual({
      plain: ['berry'],
      corn: ['berry', 'corn'],
      cabbage: ['berry', 'cabbage'],
      wheat: ['berry', 'wheat'],
      all: ['berry', 'corn', 'cabbage', 'wheat'],
    })
  })
})

describe('包菜田', () => {
  it('包菜是莓果 0.8 倍产量，生长与采摘都是 1.2 倍速', () => {
    const berry = CROP_SPECS.berry
    const cabbage = CROP_SPECS.cabbage
    expect({
      yieldMin: cabbage.yieldMin / berry.yieldMin,
      yieldMax: cabbage.yieldMax / berry.yieldMax,
      harvestPerHour: cabbage.harvestPerHour / berry.harvestPerHour,
      grow: berry.growGameSeconds / cabbage.growGameSeconds,
    }).toEqual({ yieldMin: 0.8, yieldMax: 0.8, harvestPerHour: 1.2, grow: 1.2 })
  })

  it('包菜 15 小时就熟、莓果还在长；采一小时的量按 1.2 倍速算', () => {
    const cabbageFarm = createFarm(HOME, SLOTS, 0, SEED, false, 'cabbage')
    const at = CROP_SPECS.cabbage.growGameSeconds
    const cabbageGrown = advanceFarm(cabbageFarm, at, SEED, false)
    const berryGrown = advanceFarm(freshFarm(), at, SEED, false)
    const stageOf = (state: PlantationFarm) =>
      fieldStageOf(state.fields.find((field) => field.plantedAt !== null)!)

    // 第二天 08:00 起采，采一小时的量按包菜算
    let farm = advanceFarm(cabbageGrown, 32 * 3600, SEED, false)
    expect(farm.harvest).not.toBeNull()
    const before = farm.stored
    farm = advanceFarm(farm, 33 * 3600, SEED, false)
    expect({
      cabbageStage: stageOf(cabbageGrown),
      berryStage: stageOf(berryGrown),
    }).toEqual({ cabbageStage: 'ripe', berryStage: 'growing' })
    expect(farm.stored - before).toBeCloseTo(CROP_SPECS.cabbage.harvestPerHour)
  })
})

describe('小麦田', () => {
  it('小麦是莓果 2 倍产量、1.5 倍采摘，生长 0.8 倍速', () => {
    const berry = CROP_SPECS.berry
    const wheat = CROP_SPECS.wheat
    expect({
      yieldMin: wheat.yieldMin / berry.yieldMin,
      yieldMax: wheat.yieldMax / berry.yieldMax,
      harvestPerHour: wheat.harvestPerHour / berry.harvestPerHour,
      grow: berry.growGameSeconds / wheat.growGameSeconds,
    }).toEqual({ yieldMin: 2, yieldMax: 2, harvestPerHour: 1.5, grow: 0.8 })
  })

  it('小麦比莓果晚熟 4.5 小时；采一小时的量按 1.5 倍速算', () => {
    const wheatFarm = createFarm(HOME, SLOTS, 0, SEED, false, 'wheat')
    const at = CROP_SPECS.berry.growGameSeconds
    const wheatGrown = advanceFarm(wheatFarm, at, SEED, false)
    const berryGrown = advanceFarm(freshFarm(), at, SEED, false)
    const stageOf = (state: PlantationFarm) =>
      fieldStageOf(state.fields.find((field) => field.plantedAt !== null)!)

    // 熟在 22:30，那晚已下班；第二天 08:00 起采，采一小时的量按小麦算
    let farm = advanceFarm(wheatGrown, 32 * 3600, SEED, false)
    expect(farm.harvest).not.toBeNull()
    const before = farm.stored
    farm = advanceFarm(farm, 33 * 3600, SEED, false)
    expect({
      wheatStage: stageOf(wheatGrown),
      berryStage: stageOf(berryGrown),
    }).toEqual({ wheatStage: 'growing', berryStage: 'ripe' })
    expect(farm.stored - before).toBeCloseTo(CROP_SPECS.wheat.harvestPerHour)
  })
})

describe('倒春寒的生长倍率', () => {
  it('生长工时除以 growTime：1.2 = 慢两成，与采摘无关', () => {
    const farm = freshFarm()
    const coord = farm.fields.find((field) => field.plantedAt !== null)!.coord
    const progressOf = (state: PlantationFarm): number =>
      fieldProgressOf(state.fields.find((field) => sameCoord(field.coord, coord))!)
    const plain = advanceFarm(farm, CROP_GROW_GAME_SECONDS / 2, SEED, false)
    const slow = advanceFarm(farm, CROP_GROW_GAME_SECONDS / 2, SEED, false, false, true, 1, 1.2)
    expect(progressOf(plain)).toBeCloseTo(0.5)
    expect(progressOf(slow)).toBeCloseTo(0.5 / 1.2)
  })
})
