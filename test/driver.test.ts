import { describe, expect, it } from 'vitest'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { createGameDriver, type GameEvent } from '@src/runtime/driver'

function makeDriver(startSeconds = 0) {
  const events: GameEvent[] = []
  const driver = createGameDriver({
    frame: GRID_FRAME,
    startSeconds,
    onEvent: (event) => events.push(event),
  })
  return { driver, events }
}

describe('游戏驱动层', () => {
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

  it('选格点同一格收起、点别的格换过去、点空白保持', () => {
    const { driver, events } = makeDriver()
    const cells = driver.view().grid.cells
    const first = cells[0]!
    const second = cells[cells.length - 1]!

    driver.select(first)
    expect(events.at(-1)).toMatchObject({
      type: 'tile-selected',
      tile: { coord: first },
    })

    // 点空白不收起
    driver.select(null)
    expect(events).toHaveLength(1)

    driver.select(second)
    expect(events.at(-1)).toMatchObject({
      type: 'tile-selected',
      tile: { coord: second },
    })

    driver.select(second)
    expect(events.at(-1)).toEqual({ type: 'tile-selected', tile: null })
  })
})
