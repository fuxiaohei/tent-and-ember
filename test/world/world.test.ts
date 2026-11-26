import { describe, expect, it } from 'vitest'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { createGameWorld } from '@src/game/world/gameWorld'

describe('游戏世界', () => {
  it('时间按现实秒推进，realSeconds 读完清零：漏清会让同一段推进两次', () => {
    const world = createGameWorld({ frame: GRID_FRAME, startSeconds: 10 })

    world.input.realSeconds = 0.5
    world.tick()
    expect(world.view().seconds).toBeCloseTo(10.5)

    world.tick()
    expect(world.view().seconds).toBeCloseTo(10.5)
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
