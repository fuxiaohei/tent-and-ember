/**
 * 住处占位读数：`WorldView.homes` 的映射与人口恒等式。
 */
import { describe, expect, it } from 'vitest'
import {
  CAMP_UPGRADE_POP,
  EXPERIENCE_MAX,
  GAME_SECONDS_PER_REAL_SECOND,
  VILLAGERS_PER_HOME,
} from '@src/game/core/balance'
import { totalGameSecondsOf } from '@src/game/core/construction'
import { sameCoord } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { createGameWorld, type GameWorld, type WorldView } from '@src/game/world/gameWorld'
import { freeSpot, openCamp, placeCamp } from './harness'

/** 恒等式：住处人数之和就是人口（`people` 与 `villagers.length` 同表达式，当回归留着） */
function checkInvariant(view: WorldView): void {
  const total = view.homes.reduce((sum, home) => sum + home.residents, 0)
  expect(total).toBe(view.villagers.length)
  expect(view.population.people).toBe(view.villagers.length)
}

/** 换一份「经验到顶 + 付得起」的世界 */
function fedWorld(world: GameWorld): GameWorld {
  const save = world.save()
  return createGameWorld({
    frame: GRID_FRAME,
    save: {
      ...save,
      experience: { ...save.experience!, value: EXPERIENCE_MAX },
      storage: {
        ...save.storage,
        camp: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 200, fish: 0 },
      },
    },
  })
}

/** 落一座居住营地并推到建成 */
function placeResidence(world: GameWorld): void {
  const at = freeSpot(world.view(), 'residence')!
  world.input.place = { building: 'residence', coord: at }
  world.tick()
  const siteOf = () => world.view().sites.find((site) => sameCoord(site.coord, at))
  for (let hour = 0; hour < 12 && siteOf()?.stage !== 'finished'; hour++) {
    world.input.realSeconds = 3600 / GAME_SECONDS_PER_REAL_SECOND
    world.tick()
  }
}

describe('住处占位读数', () => {
  it('营地一条 4/4；大营两格按主格一条、容量是两批之和；人数之和等于人口', () => {
    const plain = createGameWorld({ frame: GRID_FRAME, seed: 1 })
    expect(plain.view().homes).toEqual([])
    checkInvariant(plain.view())
    // 营地挑空位多的格：大营升级要边上留得出附格
    placeCamp(plain, openCamp(plain.view()))
    const single = plain.view()
    expect(single.homes).toHaveLength(1)
    expect(single.homes[0]).toMatchObject({
      building: 'base-camp',
      residents: VILLAGERS_PER_HOME,
      capacity: VILLAGERS_PER_HOME,
    })
    checkInvariant(single)

    // 升级那刻 +4 人同址迁入：大营仍是一条、读主格、8/8
    const upgraded = fedWorld(plain)
    upgraded.input.upgradeCamp = true
    upgraded.tick()
    const view = upgraded.view()
    expect(view.homes).toHaveLength(1)
    expect(view.homes[0]).toMatchObject({
      building: 'grand-camp',
      residents: VILLAGERS_PER_HOME + CAMP_UPGRADE_POP,
      capacity: VILLAGERS_PER_HOME + CAMP_UPGRADE_POP,
    })
    checkInvariant(view)
  })

  it('多住处按 (col, row) 升序各一条；读档后读数与恒等式照常', () => {
    const world = fedWorld(createGameWorld({ frame: GRID_FRAME, seed: 1 }))
    placeCamp(world, openCamp(world.view()))
    placeResidence(world)
    const view = world.view()
    expect(view.homes).toHaveLength(2)
    const order = view.homes.map((home) => home.coord)
    expect(order).toEqual([...order].sort((a, b) => a.col - b.col || a.row - b.row))
    expect(view.homes.map((home) => home.residents)).toEqual([
      VILLAGERS_PER_HOME,
      VILLAGERS_PER_HOME,
    ])
    checkInvariant(view)

    const reloaded = createGameWorld({ frame: GRID_FRAME, save: world.save() })
    checkInvariant(reloaded.view())
  })
})
