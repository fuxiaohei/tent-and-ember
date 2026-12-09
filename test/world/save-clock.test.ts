import { describe, expect, it } from 'vitest'

import { localKey, sameCoord } from '@src/game/core/hex/coords'

import { GRID_FRAME } from '@src/game/core/hex/grid'

import { EMPTY_RESOURCES, FLAT_TREND, storageTotal } from '@src/game/core/resources'
import { parseSave, serializeSave } from '@src/game/core/save'

import { createGameWorld } from '@src/game/world/gameWorld'

describe('存档与时钟', () => {
  it('存档恢复：时间 / 仓储 / 建筑 / 采掉的格照存档来，再存不丢', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 11,
      name: 'Test Hollow',
      startSeconds: 3000,
    })
    const view = world.view()
    const spot = view.grid.cells.find((cell) => {
      const tile = view.tiles.get(cell)
      return tile?.terrain === 'flat' && tile.element === undefined
    })!
    world.input.place = { building: 'base-camp', coord: spot }
    world.tick()
    expect(world.view().sites).toHaveLength(1)

    const tree = world.view().props.trees[0]!
    const treeKey = localKey(GRID_FRAME, tree.col, tree.row)
    const base = world.save()
    const saved = {
      ...base,
      seconds: 200_000,
      storage: {
        ...base.storage,
        camp: { ...EMPTY_RESOURCES, wood: 5, stone: 1, food: 2, fish: 3 },
      },
      cleared: [treeKey],
    }
    const restored = createGameWorld({ frame: GRID_FRAME, save: saved })
    const view2 = restored.view()
    expect(view2.seconds).toBe(200_000)
    expect(view2.storage).toEqual({ ...EMPTY_RESOURCES, wood: 5, stone: 1, food: 2, fish: 3 })
    expect(view2.sites.map((site) => site.building)).toEqual(['base-camp'])
    expect(sameCoord(view2.sites[0]!.coord, spot)).toBe(true)
    expect(view2.props.trees).toHaveLength(base.props.trees.length)
    // 采掉的格不再有元素；再存这份痕迹不丢
    expect(view2.tiles.get(tree)?.element).toBeUndefined()
    expect(restored.save().cleared).toContain(treeKey)
    expect(restored.save().seconds).toBe(200_000)
  })
  it('旧档的存量与趋势只有老四项：缺的键补 0 / 补平，存一次再读照旧', () => {
    const world = createGameWorld({ frame: GRID_FRAME, startSeconds: 0 })
    const base = world.save()
    // 老格式是故意的：JSON 一趟回来就是磁盘上只有四项的旧档
    const oldSave = parseSave(
      JSON.stringify({
        ...base,
        storage: {
          ...base.storage,
          camp: { wood: 5, stone: 1, food: 2, fish: 3 },
          past: { wood: 5, stone: 1, food: 2, fish: 3 },
          trends: { wood: FLAT_TREND, stone: FLAT_TREND, food: FLAT_TREND, fish: FLAT_TREND },
        },
      }),
    )!
    const restored = createGameWorld({ frame: GRID_FRAME, save: oldSave })
    const view = restored.view()
    expect(view.storage).toEqual({ ...EMPTY_RESOURCES, wood: 5, stone: 1, food: 2, fish: 3 })
    expect(view.resourceTrends.plank).toEqual(FLAT_TREND)
    expect(storageTotal(view.storage)).toBe(11)

    // 存一次再读回：七项都在，数值照旧
    const again = createGameWorld({
      frame: GRID_FRAME,
      save: parseSave(serializeSave(restored.save()))!,
    })
    expect(again.view().storage).toEqual({
      ...EMPTY_RESOURCES,
      wood: 5,
      stone: 1,
      food: 2,
      fish: 3,
    })
    expect(again.view().resourceTrends.coin).toEqual(FLAT_TREND)
  })
  it('时间与倍率跟着宿主输入走，暂停与非法时长都不推进', () => {
    const world = createGameWorld({ frame: GRID_FRAME, startSeconds: 10 })

    world.input.realSeconds = 0.5
    world.tick()
    expect(world.view().seconds).toBeCloseTo(10 + 0.5 * 10 * 60)
    // realSeconds 读完清零：不再推进
    world.tick()
    expect(world.view().seconds).toBeCloseTo(10 + 0.5 * 10 * 60)

    // 倍率：2× / 4× 按倍率推进，输入应用后清空
    world.input.speed = 2
    world.input.realSeconds = 1
    world.tick()
    expect(world.view().speed).toBe(2)
    expect(world.view().seconds).toBeCloseTo(10 + 0.5 * 10 * 60 + 2 * 10 * 60)
    // 视图里的时钟按 10 分钟整点向下取
    expect(world.view().clock).toEqual({ hours: 0, minutes: 20 })
    expect(world.input.speed).toBeUndefined()

    world.input.speed = 4
    world.tick()
    expect(world.view().speed).toBe(4)
    expect(world.view().seconds).toBeCloseTo(10 + 0.5 * 10 * 60 + 2 * 10 * 60)

    // 暂停（倍率 0）不推进时间，恢复倍率后继续走
    const paused = world.view().seconds
    world.input.speed = 0
    world.input.realSeconds = 1
    world.tick()
    expect(world.view().speed).toBe(0)
    expect(world.view().seconds).toBe(paused)

    world.input.speed = 2
    world.input.realSeconds = 0.5
    world.tick()
    expect(world.view().speed).toBe(2)
    expect(world.view().seconds).toBeCloseTo(paused + 0.5 * 10 * 60 * 2)

    // 非法的现实时长不推进时间
    const settled = world.view().seconds
    world.input.realSeconds = Number.NaN
    world.tick()
    expect(world.view().seconds).toBe(settled)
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
