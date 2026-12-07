import { describe, expect, it } from 'vitest'
import { gameSecondsOf } from '@src/game/core/gameTime'
import { totalGameSecondsOf } from '@src/game/core/construction'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { createGameWorld, type GameWorld } from '@src/game/world/gameWorld'
import { advanceTo, freeSpot, placeCamp } from './harness'

/** 开一局：营地 + `homes - 1` 座居住营地（每座 4 人），金币按参数给 */
function town(homes: number, coin = 100): GameWorld {
  const world = createGameWorld({
    frame: GRID_FRAME,
    startSeconds: gameSecondsOf(1, 'summer', 2, 8),
    resources: { ...EMPTY_RESOURCES, wood: 1000, stone: 1000, food: 1000, fish: 1000, coin },
  })
  // 这批用例跨过夏 D3 的夏湖祭：钉成简办，节庆只动口粮不动金币
  world.input.festivalChoice = 'simple'
  placeCamp(world)
  for (let index = 1; index < homes; index++) {
    const spot = freeSpot(world.view(), 'residence')!
    world.input.place = { building: 'residence', coord: spot }
    world.tick()
    advanceTo(world, world.view().seconds + totalGameSecondsOf('residence') + 60)
  }
  return world
}

/** 第 3 天 11:00 买下 Taxation */
function buyAtEleven(world: GameWorld): void {
  advanceTo(world, gameSecondsOf(1, 'summer', 3, 11))
  world.input.buyTech = 'tax'
  world.tick()
}

describe('税收（世界）', () => {
  it('买下扣 80 金币，之后每天 12:00 按每 5 人 2 金币入账', () => {
    const world = town(2)
    advanceTo(world, gameSecondsOf(1, 'summer', 3, 11))
    const before = world.view()
    world.input.buyTech = 'tax'
    world.tick()
    const bought = world.view()
    advanceTo(world, gameSecondsOf(1, 'summer', 3, 12) + 60)
    const firstNoon = world.view()
    advanceTo(world, gameSecondsOf(1, 'summer', 3, 20))
    const sameDay = world.view()
    advanceTo(world, gameSecondsOf(1, 'summer', 4, 12) + 60)
    const nextDay = world.view()
    expect({
      people: before.population.people,
      spent: before.storage.coin - bought.storage.coin,
      owned: bought.trade.tech.owned.includes('tax'),
      firstNoon: firstNoon.storage.coin - bought.storage.coin,
      sameDay: sameDay.storage.coin - bought.storage.coin,
      nextDay: nextDay.storage.coin - bought.storage.coin,
    }).toEqual({ people: 8, spent: 80, owned: true, firstNoon: 2, sameDay: 2, nextDay: 4 })
  })

  it('金币不够 80 不扣不解锁；买过再提交不二次扣款', () => {
    const poor = town(1, 10)
    buyAtEleven(poor)
    const rich = town(1)
    buyAtEleven(rich)
    const bought = rich.view().storage.coin
    rich.input.buyTech = 'tax'
    rich.tick()
    expect({
      poorCoins: poor.view().storage.coin,
      poorOwned: poor.view().trade.tech.owned.includes('tax'),
      richCoins: bought,
      afterSecond: rich.view().storage.coin,
    }).toEqual({ poorCoins: 10, poorOwned: false, richCoins: 20, afterSecond: 20 })
  })

  it('不足 5 人的余数不收：只有营地 4 人时两个正午都不加金币', () => {
    const world = town(1)
    buyAtEleven(world)
    const bought = world.view().storage.coin
    advanceTo(world, gameSecondsOf(1, 'summer', 3, 12) + 60)
    advanceTo(world, gameSecondsOf(1, 'summer', 4, 12) + 60)
    expect({ bought, after: world.view().storage.coin }).toEqual({ bought: 20, after: 20 })
  })

  it('读档接着上次的正午算：同一个正午不重复发，下一个正午照发；0.2.10-2 的 tax 字段读成已买', () => {
    const world = town(2)
    buyAtEleven(world)
    advanceTo(world, gameSecondsOf(1, 'summer', 3, 12) + 60)
    const saved = world.save()
    const loaded = createGameWorld({ frame: GRID_FRAME, save: saved })
    advanceTo(loaded, saved.seconds + 30 * 60)
    const sameDay = loaded.view().storage.coin
    advanceTo(loaded, gameSecondsOf(1, 'summer', 4, 12) + 60)
    const legacy = createGameWorld({
      frame: GRID_FRAME,
      save: { ...saved, tech: undefined, tax: { lastTaxAt: saved.tech!.lastTaxAt } },
    })
    expect({
      savedCoins: saved.storage.camp.coin,
      sameDay,
      nextDay: loaded.view().storage.coin,
      legacyOwned: legacy.view().trade.tech.owned.includes('tax'),
    }).toEqual({ savedCoins: 22, sameDay: 22, nextDay: 24, legacyOwned: true })
  })
})
