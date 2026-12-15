import { describe, expect, it } from 'vitest'
import { START_GAME_SECONDS, DAYS_PER_SEASON, DAY_GAME_SECONDS } from '@src/game/core/balance'
import { gameSecondsOf } from '@src/game/core/gameTime'
import { omenOf } from '@src/game/core/omen'
import { weatherAt, type WeatherSpell } from '@src/game/core/weather'
import { createGameWorld, type GameWorld } from '@src/game/world/gameWorld'
import { campSave } from './fixtures'
import { advanceTo } from './harness'

/** 找一场「后面那场不下雪」的雪：升雪段与化雪段的天气都是确定的（雪只在冬，逐年找） */
function calmSnowOf(world: GameWorld): { snow: WeatherSpell; after: WeatherSpell } {
  const { seed } = world.view().grid
  for (let year = 1; year <= 6; year++) {
    const winterStart = gameSecondsOf(year, 'winter', 1, 0)
    const winterEnd = winterStart + DAYS_PER_SEASON * DAY_GAME_SECONDS
    const omen = omenOf(seed, year)
    for (let at = winterStart; at < winterEnd; at = weatherAt(seed, at, omen).end) {
      const snow = weatherAt(seed, at, omen)
      const after = weatherAt(seed, snow.end, omen)
      if (snow.weather === 'snow' && after.weather !== 'snow') return { snow, after }
    }
  }
  throw new Error('snow: 这个种子连找六年都没有雪后放晴的冬天')
}

describe('积雪（世界）', () => {
  it('下雪的整点雪量往上走、停雪化回 0；存档把雪量原样带回来', () => {
    const { save } = campSave(START_GAME_SECONDS)
    const world = createGameWorld({ save })
    const initial = world.view().snow.level
    const { snow, after } = calmSnowOf(world)

    // 雪过程里推两个整点：雪量涨起来
    advanceTo(world, snow.start + 2 * 3600)
    const covered = world.view().snow.level
    const revived = createGameWorld({ save: world.save() })

    // 停雪后 8 个整点（下一场是晴 / 多云 / 雨）：化回 0
    advanceTo(world, after.start + 8 * 3600)

    expect({
      initial,
      accumulating: covered > 0 && covered <= 0.2,
      revived: revived.view().snow.level,
      melted: world.view().snow.level,
    }).toEqual({ initial: 0, accumulating: true, revived: covered, melted: 0 })
  })

  it('调试栏钉住天气：钉雪雪量直接到位、钉晴清零，松开回自动按规则', () => {
    const { save } = campSave(START_GAME_SECONDS)
    const world = createGameWorld({ save })
    world.input.weatherPin = 'snow'
    world.tick()
    const pinned = world.view().snow.level
    world.input.weatherPin = 'sunny'
    world.tick()
    const cleared = world.view().snow.level
    world.input.weatherPin = null
    world.tick()
    expect({ pinned, cleared, auto: world.view().snow.level }).toEqual({
      pinned: 0.2,
      cleared: 0,
      auto: 0,
    })
  })
})
