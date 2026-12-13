import { describe, expect, it } from 'vitest'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { createGameDriver } from '@src/game/driver'

describe('买地飞镜', () => {
  it('扣费成功即暂停，飞镜期间不接受打断、时钟不动，放完回到买入前倍率', () => {
    const driver = createGameDriver({
      frame: GRID_FRAME,
      seed: 3,
      resources: { ...EMPTY_RESOURCES, coin: 400 },
    })
    driver.setSpeed(2)
    driver.buyTech('land1')
    driver.step(0.1)
    const paused = driver.speed()
    const at = driver.view().seconds
    driver.setSpeed(4) // 动画中：不接受打断
    driver.step(1)
    const during = { speed: driver.speed(), clockStill: driver.view().seconds === at }
    driver.step(6) // 显形放完（6 秒，前快后慢）
    return expect({
      paused,
      during,
      resumed: driver.speed(),
      land: driver.view().parcels,
    }).toEqual({
      paused: 0,
      during: { speed: 0, clockStill: true },
      resumed: 2,
      land: [0, 1],
    })
  })
})
