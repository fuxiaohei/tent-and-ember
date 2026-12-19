import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MAP_SIZE,
  MAP_SIZES,
  globalFrameOf,
  isMapSize,
  mapFrameOf,
  mapSizeOfFrame,
} from '@src/game/core/hex/mapSize'
import { parcelGeometry } from '@src/game/core/hex/parcels'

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

  it('分块几何缓存按尺寸分开：同 seed 同方向，small 与 medium 各自成图、不串缓存', () => {
    const small = parcelGeometry(3, 'cw', 'small')
    const smallAgain = parcelGeometry(3, 'cw', 'small')
    const medium = parcelGeometry(3, 'cw', 'medium')
    expect({
      smallReused: smallAgain === small,
      smallFrame: small.frame,
      mediumFrame: medium.frame,
      distinctBases: small.bases[0] !== medium.bases[0],
    }).toEqual({
      smallReused: true,
      smallFrame: { cols: 48, rows: 60 },
      mediumFrame: { cols: 64, rows: 80 },
      distinctBases: true,
    })
  })
})
