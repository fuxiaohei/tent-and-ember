import { describe, expect, it } from 'vitest'
import {
  caravanEndAt,
  type CaravanTrip,
} from '@src/game/core/caravan'
import { gameSecondsOf } from '@src/game/core/gameTime'
import { CARAVAN_TILE_GAME_SECONDS } from '@src/game/core/balance'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { sameCoord } from '@src/game/core/hex/coords'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { parseSave, serializeSave } from '@src/game/core/save'
import { createGameWorld } from '@src/game/world/gameWorld'
import { advanceTo, freeSpot, placeCamp } from './harness'

/** 开一局并把市场落在第一块空地上（此刻还没商队） */
function town(startSeconds: number): ReturnType<typeof createGameWorld> {
  const world = createGameWorld({
    frame: GRID_FRAME,
    startSeconds,
    resources: { ...EMPTY_RESOURCES, wood: 200, stone: 100, food: 100 },
  })
  placeCamp(world)
  const market = freeSpot(world.view(), 'market')!
  world.input.place = { building: 'market', coord: market }
  world.tick()
  return world
}

/** 当次行程（世界存档里那份） */
function tripOf(world: ReturnType<typeof createGameWorld>): CaravanTrip {
  return world.save().caravanTrip!
}

describe('商队来访（世界）', () => {
  it('春 D2 前落成走常规场：10:00 出场、当天扎营、秋 D4 16:00 收摊走人', () => {
    const world = town(gameSecondsOf(1, 'spring', 1, 8))
    expect({ idle: world.view().caravan }).toEqual({ idle: null })

    advanceTo(world, gameSecondsOf(1, 'spring', 2, 10) + 300)
    const trip = tripOf(world)
    const onRoad = world.view().caravan
    const walk = (trip.route.length - 1) * CARAVAN_TILE_GAME_SECONDS

    // 走到就歇脚，出场当天 18:00 扎营（晚到就走到再扎）
    advanceTo(world, Math.max(trip.startAt + walk, gameSecondsOf(1, 'spring', 2, 18)) + 60)
    const camped = world.view().caravan
    advanceTo(world, gameSecondsOf(1, 'autumn', 4, 16) + 60)
    const leaving = world.view().caravan
    advanceTo(world, caravanEndAt(trip) + 60)
    // 走完就归零：再推几帧也不能把行程又建出来（否则清了又建每帧翻状态）
    advanceTo(world, caravanEndAt(trip) + 120)
    expect({
      appeared: onRoad !== null,
      walking: onRoad?.stage === 'walking',
      camped: camped?.stage === 'camped',
      packing: leaving?.stage === 'returning',
      gone: world.view().caravan,
      settled: world.save().caravanTrip,
    }).toEqual({
      appeared: true,
      walking: true,
      camped: true,
      packing: true,
      gone: null,
      settled: null,
    })
  })

  it('夏天落成次日 10:00 补一场；秋天落成今年不来，等下一年', () => {
    // 夏 D3 下午落成：当天不来，次日 10:00 来
    const summer = town(gameSecondsOf(1, 'summer', 3, 15))
    advanceTo(summer, gameSecondsOf(1, 'summer', 3, 23))
    const before = summer.view().caravan
    advanceTo(summer, gameSecondsOf(1, 'summer', 4, 10) + 300)
    const catchUp = summer.view().caravan
    // 秋 D2 落成：今年空窗，次年春 D2 10:00 才来
    const autumn = town(gameSecondsOf(1, 'autumn', 2, 8))
    advanceTo(autumn, gameSecondsOf(1, 'autumn', 5, 12))
    const thisYear = autumn.view().caravan
    advanceTo(autumn, gameSecondsOf(2, 'spring', 2, 10) + 300)
    const nextYear = autumn.view().caravan
    expect({
      summerNight: before,
      summerNextDay: catchUp?.stage === 'walking',
      autumnYear: thisYear,
      nextSpring: nextYear?.stage === 'walking',
    }).toEqual({
      summerNight: null,
      summerNextDay: true,
      autumnYear: null,
      nextSpring: true,
    })
  })

  it('读档落在行程中间：存档走一遍 JSON，时刻 / 落脚格 / 路线不换，位置按时刻推', () => {
    const world = town(gameSecondsOf(1, 'spring', 1, 8))
    advanceTo(world, gameSecondsOf(1, 'spring', 2, 10) + 300)
    const trip = tripOf(world)
    const walk = (trip.route.length - 1) * CARAVAN_TILE_GAME_SECONDS
    advanceTo(world, Math.max(trip.startAt + walk, gameSecondsOf(1, 'spring', 2, 18)) + 60)
    const before = world.view().caravan
    const saved = parseSave(serializeSave(world.save()))!
    const restored = createGameWorld({ frame: GRID_FRAME, save: saved })
    const after = tripOf(restored)
    const afterView = restored.view().caravan
    expect({
      sameStartAt: after.startAt === trip.startAt,
      sameTarget: sameCoord(after.target, trip.target),
      sameRoute: JSON.stringify(after.route) === JSON.stringify(trip.route),
      sameStage: afterView?.stage === before?.stage,
      sameProgress: afterView?.progress === before?.progress,
      camped: afterView?.stage === 'camped',
    }).toEqual({
      sameStartAt: true,
      sameTarget: true,
      sameRoute: true,
      sameStage: true,
      sameProgress: true,
      camped: true,
    })
  })
})
