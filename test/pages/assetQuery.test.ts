import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ASSET_VIEW,
  buildAssetSearch,
  parseAssetView,
} from '@src/pages/assets/assetQuery'

describe('素材页地址栏', () => {
  it('认得出的值照读，认不出的落回缺省', () => {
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
    })
    const field = parseAssetView('?asset=berry-field&crop=harvested')
    expect(field.crop).toBe('harvested')
    const bad = parseAssetView('?asset=&season=monsoon&time=dawn&stage=ruined&crop=burnt')
    expect(bad).toEqual(DEFAULT_ASSET_VIEW)
  })

  it('空地址栏就是缺省状态', () => {
    expect(parseAssetView('')).toEqual(DEFAULT_ASSET_VIEW)
  })

  it('写回去的参数顺序固定，没素材时不写 asset', () => {
    expect(
      buildAssetSearch({ asset: 'dense-forest', season: 'autumn', time: 'day', stage: 'finished', crop: 'ripe', smoke: 'play' }),
    ).toBe('asset=dense-forest&season=autumn&time=day&stage=finished&crop=ripe&smoke=play')
    expect(buildAssetSearch({ ...DEFAULT_ASSET_VIEW })).toBe(
      'season=spring&time=day&stage=finished&crop=ripe&smoke=play',
    )
  })
})
