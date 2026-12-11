/**
 * 首帧对齐与天气开关：读档 / 换局的第一帧只记基线，不弹「+N」泡；
 * 关天气 = 定住，再开不算立刻变，这轮过程到点后才从下一个变档起跟。
 */
import { describe, expect, it } from 'vitest'
import { createHomeSnapshot, type HomeSnapshotDeps } from '@src/pages/home/homeSnapshot'
import { GAME_SECONDS_PER_REAL_SECOND } from '@src/game/core/balance'
import { calendarAt } from '@src/game/core/gameTime'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { omenOf } from '@src/game/core/omen'
import { weatherAt } from '@src/game/core/weather'
import { createGameWorld } from '@src/game/world/gameWorld'
import { campSave, fedSave } from '../world/fixtures'

function makeDeps() {
  const bubbles: { kind: string; text: string }[] = []
  const applied: string[] = []
  const deps = {
    showToast: () => {},
    showBubble: (kind, text) => void bubbles.push({ kind, text }),
    currentBubble: () => null,
    clearBubble: () => {},
    syncSites: () => {},
    setAmbience: () => {},
    setFestivalHolding: () => {},
    pickSeason: () => {},
    applyWeather: (next) => void applied.push(next),
  } satisfies HomeSnapshotDeps
  return { bubbles, applied, deps }
}

describe('首帧对齐与天气开关', () => {
  it('读档第一帧不弹人口气泡，人真的涨了才弹「+N」；换局重新对齐也不弹', () => {
    const { bubbles, deps } = makeDeps()
    const world = createGameWorld({ frame: GRID_FRAME, save: fedSave(campSave().save) })
    const snapshot = createHomeSnapshot(deps)
    const view = world.view()
    snapshot.prime(view)
    snapshot.handleFrame(view)
    const onFirstFrame = bubbles.map((entry) => entry.text)
    // 人真的涨了才弹：升营送 4 人
    world.input.upgradeCamp = true
    world.tick()
    snapshot.handleFrame(world.view())
    const onGrowth = bubbles.map((entry) => entry.text)
    // 换局（读档）重新对齐基线：首帧照旧不弹
    bubbles.length = 0
    snapshot.prime(world.view())
    snapshot.handleFrame(world.view())
    const onReload = bubbles.map((entry) => entry.text)
    return expect({ onFirstFrame, onGrowth, onReload }).toEqual({
      onFirstFrame: [],
      onGrowth: ['+4'],
      onReload: [],
    })
  })

  it('关天气定住不跟；再开不算立刻变，这轮过程到点后才从下一个变档起跟', () => {
    const { applied, deps } = makeDeps()
    const world = createGameWorld({ frame: GRID_FRAME, save: campSave().save })
    const snapshot = createHomeSnapshot(deps)
    const view = world.view()
    snapshot.prime(view)
    snapshot.handleFrame(view)
    // 关掉：跟随之停（切晴天由按钮层负责）
    snapshot.setWeatherFlowOn(false)
    applied.length = 0
    snapshot.handleFrame(view)
    const whileOff = [...applied]
    // 再开：这轮过程不算数，不立刻换天
    snapshot.setWeatherFlowOn(true)
    snapshot.handleFrame(view)
    const onReenable = [...applied]
    // 这轮到点：从下一个变档起跟
    const omen = omenOf(view.grid.seed, calendarAt(view.seconds).year)
    const spell = weatherAt(view.grid.seed, view.seconds, omen)
    world.input.realSeconds =
      (spell.end - view.seconds) / (GAME_SECONDS_PER_REAL_SECOND * world.view().speed)
    world.tick()
    snapshot.handleFrame(world.view())
    return expect({
      whileOff,
      onReenable,
      atSpellEnd: applied.length > 0,
    }).toEqual({ whileOff: [], onReenable: [], atSpellEnd: true })
  })
})
