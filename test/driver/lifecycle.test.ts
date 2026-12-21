import { describe, expect, it, vi } from 'vitest'
import { DAY_GAME_SECONDS, type TechId } from '@src/game/core/balance'

import { neighbors } from '@src/game/core/hex/coords'
import { expansionOf, expansionOrder } from '@src/game/core/hex/parcels'
import { villagersAt } from '@src/game/core/villagers'

import { createGameDriver, type GameEvent, type HexGridScene } from '@src/game/driver'

import { greatCampReady, makeDriver } from './fixtures'
import { age3Save } from '../world/fixtures'

describe('驱动生命周期', () => {
  it('建镇与建城各只发一条一次性事件，后续帧与读档都不再补发', () => {
    {
      const { driver, events } = makeDriver()
      driver.loadGame(greatCampReady())
      driver.upgradeGreatCamp()
      driver.step(0)
      const foundedEvents = (): GameEvent[] => events.filter((event) => event.type === 'town-founded')
      expect(foundedEvents()).toEqual([{ type: 'town-founded', at: driver.view().founded!.at }])
      driver.step(0)
      expect(foundedEvents()).toHaveLength(1)

      const reloaded = makeDriver()
      reloaded.driver.loadGame(driver.saveGame())
      reloaded.driver.step(0)
      expect(reloaded.events.filter((event) => event.type === 'town-founded')).toEqual([])
    }
    {
      const base = age3Save(90)
      const camp = base.sites[0]!.coord
      const second = expansionOrder(base.expansion ?? expansionOf(base.seed))[1]!
      const ready: readonly TechId[] = [
        'cabbage-head',
        'wheat-ear',
        'stone-residence',
        'bricks',
        'dig-stone',
        'tool-forge',
        'stone-roads',
        'land1',
      ]
      const save = {
        ...base,
        parcels: [0, second],
        tech: { owned: ready, lastTaxAt: 0 },
        villagers: villagersAt(camp, base.seed, 0, 30),
        sites: [
          ...base.sites,
          {
            building: 'stone-residence' as const,
            coord: neighbors(camp.col, camp.row)[0]!,
            startedAt: base.seconds - 100000,
            workers: [],
            paused: false,
          },
        ],
      }
      const { driver, events } = makeDriver()
      driver.loadGame(save)
      driver.step(0)
      const completedEvents = (): GameEvent[] =>
        events.filter((event) => event.type === 'city-completed')
      expect(completedEvents()).toEqual([])

      driver.buyTech('machinery')
      driver.step(0)
      expect(completedEvents()).toEqual([
        { type: 'city-completed', at: driver.view().cityGoal.completedAt },
      ])
      expect(driver.view().cityGoal.completedAt).not.toBeNull()
      driver.step(0)
      expect(completedEvents()).toHaveLength(1)

      const reloaded = makeDriver()
      reloaded.driver.loadGame(driver.saveGame())
      reloaded.driver.step(0)
      expect(reloaded.events.filter((event) => event.type === 'city-completed')).toEqual([])
    }
  })
  it('倍率与暂停只改宿主输入，step 后从快照读回；继续回到暂停前倍率', () => {
    const { driver } = makeDriver()

    driver.setSpeed(2)
    expect(driver.speed()).toBe(2)
    driver.step(1)
    expect(driver.view().speed).toBe(2)
    expect(driver.view().seconds).toBeCloseTo(2 * 20 * 60)

    driver.togglePause()
    expect(driver.speed()).toBe(0)
    driver.step(1)
    expect(driver.view().seconds).toBeCloseTo(2 * 20 * 60)

    driver.togglePause()
    expect(driver.speed()).toBe(2)
    driver.step(1)
    expect(driver.view().seconds).toBeCloseTo(4 * 20 * 60)
  })
  it('loadGame 整局换到存档时刻，倍率保留，之后照常推进', () => {
    const source = makeDriver(5000)
    source.driver.setSpeed(2)
    const save = source.driver.saveGame()

    const target = makeDriver(0)
    target.driver.setSpeed(2)
    target.driver.loadGame(save)
    expect(target.driver.view().seconds).toBe(5000)
    expect(target.driver.speed()).toBe(2)

    target.driver.step(1)
    expect(target.driver.view().seconds).toBeCloseTo(5000 + 2 * 20 * 60)
  })
  describe('照片模式', () => {
    it('时钟覆盖只换场景色调、清掉回世界秒数；capturePhoto 原样交回场景的 blob', async () => {
      const times: number[] = []
      const blob = new Blob(['shot'], { type: 'image/png' })
      const noop = (): void => {}
      const scene = {
        setTime: (seconds: number) => times.push(seconds),
        capture: async () => blob,
        setSelected: noop,
        setSelectedVillager: noop,
        setFestival: noop,
        flyToVillager: noop,
        setMode: noop,
        setWeather: noop,
        setSeason: noop,
        setProps: noop,
        setSnow: noop,
        setSites: noop,
        setSheepPens: noop,
        setCaravan: noop,
        setFields: noop,
        setVillagers: noop,
        setGuests: noop,
        setRoads: noop,
        setStoneRoads: noop,
        setTiles: noop,
        setBuildMode: noop,
        advance: noop,
        resetView: noop,
        dispose: noop,
        anchorOf: () => undefined,
      } as unknown as HexGridScene
      const frames: FrameRequestCallback[] = []
      vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
        frames.push(callback)
        return frames.length
      })
      vi.stubGlobal('cancelAnimationFrame', noop)
      const driver = createGameDriver({ createScene: async () => scene })
      // 场景没起来拍不出
      expect(await driver.capturePhoto()).toBeNull()
      driver.mount({} as HTMLElement)
      await new Promise((resolve) => setTimeout(resolve, 0))
      times.length = 0
      driver.setClockOverride(5.5 * 3600)
      frames.splice(0).forEach((tick) => tick(performance.now()))
      expect(times).toEqual([5.5 * 3600])
      driver.setClockOverride(null)
      frames.splice(0).forEach((tick) => tick(performance.now()))
      expect(times.at(-1)).toBe(driver.view().seconds)
      // 越界夹回一天之内
      driver.setClockOverride(DAY_GAME_SECONDS + 100)
      frames.splice(0).forEach((tick) => tick(performance.now()))
      expect(times.at(-1)).toBe(DAY_GAME_SECONDS - 1)
      expect(await driver.capturePhoto()).toBe(blob)
      driver.dispose()
    })
  })
})
