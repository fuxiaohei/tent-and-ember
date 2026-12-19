import { describe, expect, it } from 'vitest'
import { globalFrameOf } from '@src/game/core/hex/mapSize'
import { savedMapSizeOf } from '@src/game/core/save'
import { createGameWorld } from '@src/game/world/gameWorld'

describe('世界地图尺寸档', () => {
  it('新局默认 small；显式 medium 给 2×2 64×80；新档写 mapSize、旧档缺省按 medium', () => {
    const small = createGameWorld({ seed: 3 })
    const medium = createGameWorld({ seed: 3, mapSize: 'medium' })
    const saved = small.save()
    const restored = createGameWorld({ save: saved })
    const legacy = createGameWorld({
      save: { ...saved, mapSize: undefined, frame: globalFrameOf('medium') },
    })
    expect({
      smallFrame: small.view().grid.frame,
      smallSize: saved.mapSize,
      smallSavedFrame: saved.frame,
      mediumFrame: medium.view().grid.frame,
      mediumSize: medium.save().mapSize,
      restoredFrame: restored.view().grid.frame,
      legacyFrame: legacy.view().grid.frame,
      legacySize: legacy.save().mapSize,
      defaultFromEmpty: savedMapSizeOf({}),
    }).toEqual({
      smallFrame: globalFrameOf('small'),
      smallSize: 'small',
      smallSavedFrame: undefined,
      mediumFrame: globalFrameOf('medium'),
      mediumSize: 'medium',
      restoredFrame: globalFrameOf('small'),
      legacyFrame: globalFrameOf('medium'),
      legacySize: 'medium',
      defaultFromEmpty: 'medium',
    })
  })
})
