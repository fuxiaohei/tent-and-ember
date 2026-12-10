import { describe, expect, it } from 'vitest'
import {
  DAY_GAME_SECONDS,
  DAYS_PER_SEASON,
  GAME_SECONDS_PER_REAL_SECOND,
  PLANTATION_CART_LOAD,
} from '@src/game/core/balance'
import { buildBlock, totalGameSecondsOf } from '@src/game/core/construction'

import { neighbors, sameCoord } from '@src/game/core/hex/coords'

import { DEFAULT_SPEED } from '@src/game/core/gameTime'
import { GRID_FRAME } from '@src/game/core/hex/grid'

import { isWalkable } from '@src/game/core/hex/reach'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { type GameSave } from '@src/game/core/save'

import { createGameWorld } from '@src/game/world/gameWorld'

import { advanceTo, placeCamp } from './harness'

describe('种植园', () => {
  it('种植园：扣费、六邻长田，冬天枯萎 / 停产但存货照常发车，春天补种', () => {
    const season = DAYS_PER_SEASON * DAY_GAME_SECONDS
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      resources: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 0, fish: 0 },
    })
    placeCamp(world)

    const tiles = world.view().tiles
    const freeAround = (cell: { col: number; row: number }): number =>
      neighbors(cell.col, cell.row).filter(
        (next) =>
          isWalkable(tiles.get(next)) &&
          !world.view().sites.some((site) => sameCoord(site.coord, next)),
      ).length
    const plantation = world
      .view()
      .grid.cells.filter(
        (cell) => buildBlock('plantation', cell, tiles, world.view().sites) === null,
      )
      .sort((a, b) => freeAround(b) - freeAround(a))[0]!
    world.input.place = { building: 'plantation', coord: plantation }
    world.tick()
    expect(world.view().sites).toHaveLength(2)
    expect(world.view().storage).toMatchObject({ wood: 70, stone: 10 })

    const jumpTo = (target: number): void => advanceTo(world, target)
    const site = world.view().sites.find((candidate) => candidate.building === 'plantation')!
    jumpTo(site.startedAt! + totalGameSecondsOf('plantation'))
    expect(world.view().fields).toHaveLength(1)
    const first = world.view().fields[0]!
    expect(first.stage).toBe('sown')
    expect(first.progress).toBe(0)

    // 田格不能再落建筑
    world.input.place = { building: 'residence', coord: first.coord }
    world.tick()
    expect(world.view().sites).toHaveLength(2)

    // 成熟：进度到 1
    jumpTo(world.view().seconds + 24 * 3600)
    const ripe = world
      .view()
      .fields.find(
        (field) => field.coord.col === first.coord.col && field.coord.row === first.coord.row,
      )!
    expect(ripe.stage).toBe('ripe')
    expect(ripe.progress).toBe(1)

    // 入冬：成熟 / 在采的田枯萎，田里归 0
    jumpTo(3 * season)
    const withered = world
      .view()
      .fields.find(
        (field) => field.coord.col === first.coord.col && field.coord.row === first.coord.row,
      )!
    expect(withered.stage).toBe('harvested')
    expect(withered.remaining).toBe(0)

    // 春天补种下一格
    jumpTo(4 * season + 3600)
    world.tick()
    expect(world.view().fields.length).toBeGreaterThan(1)

    // 白天开始采摘：攒够一车就发车，送到仓储食物栏
    const foodBefore = world.view().storage.food
    let cart = false
    for (let hour = 0; hour < 72 && !cart; hour++) {
      jumpTo(world.view().seconds + 3600)
      cart = world.view().sites.find((site) => site.building === 'plantation')!.cart !== undefined
    }
    expect(cart).toBe(true)
    jumpTo(world.view().seconds + 8 * 3600)
    expect(world.view().storage.food).toBeGreaterThan(foodBefore)

    {
      const world = createGameWorld({
        frame: GRID_FRAME,
        seed: 77,
        resources: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 0, fish: 0 },
      })
      placeCamp(world)

      const tiles = world.view().tiles
      const freeAround = (cell: { col: number; row: number }): number =>
        neighbors(cell.col, cell.row).filter(
          (next) =>
            isWalkable(tiles.get(next)) &&
            !world.view().sites.some((site) => sameCoord(site.coord, next)),
        ).length
      const plantation = world
        .view()
        .grid.cells.filter(
          (cell) => buildBlock('plantation', cell, tiles, world.view().sites) === null,
        )
        .sort((a, b) => freeAround(b) - freeAround(a))[0]!
      world.input.place = { building: 'plantation', coord: plantation }
      world.tick()
      const jumpTo = (target: number): void => advanceTo(world, target)
      const siteOf = () => world.view().sites.find((site) => site.building === 'plantation')!
      jumpTo(siteOf().startedAt! + totalGameSecondsOf('plantation'))

      // 入冬后的白天 10:30：田停产了，存货照常发车；旧档的 sendAt 按 10 点存，要按一车量归一
      const season = DAYS_PER_SEASON * DAY_GAME_SECONDS
      const at = 3 * season + 10 * 3600 + 1800
      jumpTo(at)
      const base = world.save()
      const cartAt = (stored: number) => {
        const saved: GameSave = {
          ...base,
          carts: [],
          plantations: base.plantations.map((farm) => ({ ...farm, stored, sendAt: 10 })),
          consumption: { ...base.consumption, lastMealAt: at - (at % 3600) },
        }
        const restored = createGameWorld({ frame: GRID_FRAME, save: saved })
        restored.input.realSeconds = 60 / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
        restored.tick()
        return restored.view().sites.find((site) => site.building === 'plantation')!.cart
      }
      // 一车 20 点：存量 15 不够发
      expect(cartAt(15)).toBeUndefined()
      expect(cartAt(25)?.load).toBe(PLANTATION_CART_LOAD)
    }
  })
})
