import { describe, expect, it } from 'vitest'
import { mapNameOf } from '@src/game/core/mapName'
import {
  MAP_NAME_MAX,
  hasName,
  refreshSeed,
  rename,
  type NewGameState,
} from '@src/pages/start/startState'

describe('启动页 New Game 状态', () => {
  it('换种子只动 seed、名字与地形档一字不动；改名截到 16 个字符且地形档不动', () => {
    const state: NewGameState = { seed: 111, name: 'My Town', terrain: 'lake' }
    expect(refreshSeed(state, 222)).toEqual({ seed: 222, name: 'My Town', terrain: 'lake' })
    expect(rename(state, 'a'.repeat(30))).toEqual({
      seed: 111,
      name: 'a'.repeat(MAP_NAME_MAX),
      terrain: 'lake',
    })
  })

  it('名字 trim 后非空才算填了,派生名也算', () => {
    expect(hasName({ seed: 1, name: '', terrain: 'standard' })).toBe(false)
    expect(hasName({ seed: 1, name: '   ', terrain: 'standard' })).toBe(false)
    expect(hasName({ seed: 1, name: ' cove ', terrain: 'standard' })).toBe(true)
    expect(hasName({ seed: 1, name: mapNameOf(1), terrain: 'standard' })).toBe(true)
  })
})
