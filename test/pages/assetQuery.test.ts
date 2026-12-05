import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ASSET_VIEW,
  buildAssetSearch,
  parseAssetView,
  parseIconGroup,
} from '@src/pages/assets/assetQuery'

describe('素材页地址栏', () => {
  it('认得出的值照读，认不出的与空地址栏都落回缺省', () => {
    const view = parseAssetView(
      '?asset=base-camp&season=winter&time=night&stage=construction&smoke=stop',
    )
    expect(view).toEqual({
      asset: 'base-camp',
      season: 'winter',
      time: 'night',
      stage: 'construction',
      crop: 'ripe',
      smoke: 'stop',
      young: false,
    })
    const field = parseAssetView('?asset=berry-field&crop=harvested&young=1')
    expect(field.crop).toBe('harvested')
    expect(field.young).toBe(true)
    const bad = parseAssetView('?asset=&season=monsoon&time=dawn&stage=ruined&crop=burnt')
    expect(bad).toEqual(DEFAULT_ASSET_VIEW)
    expect(parseAssetView('')).toEqual(DEFAULT_ASSET_VIEW)
  })

  it('写回去的参数顺序固定，没素材时不写 asset', () => {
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
  })

  it('icons-<档>：认得出的档照读，认不出的档与不是图标墙的都交回 null', () => {
    expect(parseIconGroup('icons-tech')).toBe('tech')
    expect(parseIconGroup('icons-yolo')).toBeNull()
    expect(parseIconGroup('base-camp')).toBeNull()
    expect(parseIconGroup(null)).toBeNull()
  })
})
