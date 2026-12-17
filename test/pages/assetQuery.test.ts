import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ASSET_VIEW,
  assetSeasonKind,
  assetSeasonSnow,
  buildAssetSearch,
  parseAssetView,
  parseIconGroup,
} from '@src/pages/assets/assetQuery'

describe('素材页地址栏', () => {
  it('认得出的值照读、坏值落缺省；写回顺序固定且没素材时不写 asset；icons-<档> 只认四档', () => {
    expect(
      parseAssetView('?asset=base-camp&season=winter&time=night&stage=construction&smoke=stop'),
    ).toEqual({
      asset: 'base-camp',
      season: 'winter',
      time: 'night',
      stage: 'construction',
      crop: 'ripe',
      smoke: 'stop',
      young: false,
    })
    expect(parseAssetView('?asset=berry-field&crop=harvested&young=1')).toMatchObject({
      crop: 'harvested',
      young: true,
    })
    expect(parseAssetView('?asset=quarry&stage=animation')).toMatchObject({ stage: 'animation' })
    // 「冬雪」是素材页多出来的一档：落冬季、带雪盖
    expect(parseAssetView('?season=winter-snow')).toMatchObject({ season: 'winter-snow' })
    expect({
      kind: assetSeasonKind('winter-snow'),
      snow: assetSeasonSnow('winter-snow'),
      winterSnow: assetSeasonSnow('winter'),
    }).toEqual({ kind: 'winter', snow: true, winterSnow: false })
    expect(
      parseAssetView('?asset=&season=monsoon&time=dawn&stage=ruined&crop=burnt'),
    ).toEqual(DEFAULT_ASSET_VIEW)
    expect(parseAssetView('')).toEqual(DEFAULT_ASSET_VIEW)

    expect(
      buildAssetSearch({
        asset: 'dense-forest',
        season: 'autumn',
        time: 'day',
        stage: 'finished',
        crop: 'ripe',
        smoke: 'play',
        young: true,
      }),
    ).toBe('asset=dense-forest&season=autumn&time=day&stage=finished&crop=ripe&smoke=play&young=1')
    expect(buildAssetSearch({ ...DEFAULT_ASSET_VIEW })).toBe(
      'season=spring&time=day&stage=finished&crop=ripe&smoke=play',
    )
    expect(buildAssetSearch({ ...DEFAULT_ASSET_VIEW, stage: 'animation' })).toBe(
      'season=spring&time=day&stage=animation&crop=ripe&smoke=play',
    )

    expect({
      tech: parseIconGroup('icons-tech'),
      yolo: parseIconGroup('icons-yolo'),
      building: parseIconGroup('base-camp'),
      missing: parseIconGroup(null),
    }).toEqual({ tech: 'tech', yolo: null, building: null, missing: null })
  })
})
