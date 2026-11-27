import { describe, expect, it } from 'vitest'
import { BUILD_STAGE_GAME_SECONDS } from '@src/game/core/balance'
import { campBuildBlock } from '@src/game/core/construction'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { createGameWorld } from '@src/game/world/gameWorld'

describe('游戏世界', () => {
  it('时间按现实秒推进：1× 每秒 10 游戏分钟，realSeconds 读完清零', () => {
    const world = createGameWorld({ frame: GRID_FRAME, startSeconds: 10 })

    world.input.realSeconds = 0.5
    world.tick()
    expect(world.view().seconds).toBeCloseTo(10 + 0.5 * 10 * 60)

    world.tick()
    expect(world.view().seconds).toBeCloseTo(10 + 0.5 * 10 * 60)
  })

  it('倍率来自宿主输入，应用后清空；2× / 4× 按倍率推进', () => {
    const world = createGameWorld({ frame: GRID_FRAME })

    world.input.speed = 2
    world.input.realSeconds = 1
    world.tick()
    expect(world.view().speed).toBe(2)
    expect(world.view().seconds).toBeCloseTo(2 * 10 * 60)
    expect(world.input.speed).toBeUndefined()

    world.input.speed = 4
    world.tick()
    expect(world.view().speed).toBe(4)
    expect(world.view().seconds).toBeCloseTo(2 * 10 * 60)
  })

  it('暂停（倍率 0）不推进时间，恢复倍率后继续走', () => {
    const world = createGameWorld({ frame: GRID_FRAME, startSeconds: 60 })

    world.input.speed = 0
    world.input.realSeconds = 1
    world.tick()
    expect(world.view().speed).toBe(0)
    expect(world.view().seconds).toBe(60)

    world.input.speed = 2
    world.input.realSeconds = 0.5
    world.tick()
    expect(world.view().speed).toBe(2)
    expect(world.view().seconds).toBeCloseTo(60 + 0.5 * 10 * 60 * 2)
  })

  it('时钟按 10 分钟整点展示，从 08:00 开局', () => {
    const world = createGameWorld({ frame: GRID_FRAME, startSeconds: 8 * 3600 })

    world.input.realSeconds = 1
    world.tick()
    expect(world.view().clock).toEqual({ hours: 8, minutes: 10 })

    world.input.realSeconds = 1
    world.tick()
    expect(world.view().clock).toEqual({ hours: 8, minutes: 20 })
  })

  it('非法或非正的现实时长不推进时间', () => {
    const world = createGameWorld({ frame: GRID_FRAME })

    world.input.realSeconds = Number.NaN
    world.tick()
    expect(world.view().seconds).toBe(0)
    world.input.realSeconds = -1
    world.tick()
    expect(world.view().seconds).toBe(0)
  })

  it('落营地：只有第一次生效，阶段随游戏时间从地基走到建成', () => {
    const world = createGameWorld({ frame: GRID_FRAME })
    const open = world
      .view()
      .grid.cells.filter((cell) => campBuildBlock(world.view().tiles.get(cell), false) === null)
    const first = open[0]!
    const second = open[1]!

    world.input.place = { col: -1, row: -1 }
    world.tick()
    expect(world.view().sites).toHaveLength(0)

    world.input.place = first
    world.tick()
    expect(world.view().sites).toHaveLength(1)
    expect(world.view().sites[0]).toMatchObject({
      coord: first,
      building: 'base-camp',
      stage: 'foundation',
    })

    world.input.place = second
    world.tick()
    expect(world.view().sites).toHaveLength(1)

    world.input.realSeconds = (BUILD_STAGE_GAME_SECONDS * 2) / (10 * 60)
    world.tick()
    expect(world.view().sites[0]?.stage).toBe('finished')
  })

  it('世界没动时 view() 交回同一个对象，推进后换新的；形状与格子表原样带出', () => {
    const world = createGameWorld({ frame: GRID_FRAME })
    const first = world.view()
    expect(world.view()).toBe(first)

    world.input.realSeconds = 1
    world.tick()
    const next = world.view()
    expect(next).not.toBe(first)
    expect(next.grid).toBe(first.grid)
    expect(next.tiles).toBe(first.tiles)
    expect(next.props).toBe(first.props)
    expect(next.grid.frame).toEqual(GRID_FRAME)
    expect(next.tiles.get(next.grid.cells[0]!)?.inside).toBe(true)
    expect(world.view()).toBe(next)
  })
})
