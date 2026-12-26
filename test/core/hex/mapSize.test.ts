import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MAP_SIZE,
  MAP_SIZES,
  globalFrameOf,
  isMapSize,
  mapFrameOf,
  mapSizeOfFrame,
} from '@src/game/core/hex/mapSize'

describe('地图尺寸档', () => {
  it('默认 small 24×30，medium 保留 32×40；单块帧与 2×2 总图帧都认得出尺寸档', () => {
    expect({
      defaultSize: DEFAULT_MAP_SIZE,
      small: MAP_SIZES.small,
      medium: MAP_SIZES.medium,
      smallGlobal: globalFrameOf('small'),
      mediumGlobal: globalFrameOf('medium'),
      localSmall: mapSizeOfFrame(mapFrameOf('small')),
      localMedium: mapSizeOfFrame(mapFrameOf('medium')),
      globalSmall: mapSizeOfFrame(globalFrameOf('small')),
      globalMedium: mapSizeOfFrame(globalFrameOf('medium')),
      unknown: mapSizeOfFrame({ cols: 10, rows: 10 }),
      missing: mapSizeOfFrame(undefined),
      bad: [true, 'huge', 1].every((value) => !isMapSize(value)),
    }).toEqual({
      defaultSize: 'small',
      small: { cols: 24, rows: 30 },
      medium: { cols: 32, rows: 40 },
      smallGlobal: { cols: 48, rows: 60 },
      mediumGlobal: { cols: 64, rows: 80 },
      localSmall: 'small',
      localMedium: 'medium',
      globalSmall: 'small',
      globalMedium: 'medium',
      unknown: null,
      missing: null,
      bad: true,
    })
  })
})
