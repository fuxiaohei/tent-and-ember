/**
 * 素材页的地址栏状态：看得见的开关全写在 query 里 ——
 * 刷新、分享、收藏都回到同一屏。
 *
 * 参数：`asset` 哪一件（`icons-<档>` 是图标墙，不对应样张）、`season` 哪一季（多一档只在素材页有的 `winter-snow`）、
 * `time` 白天还是夜里、`stage` 建造到哪一步或 `animation` 施工动画、
 * `crop` 田里长到哪一茬、`young` 树林是不是看幼林。认不出的值当作没给，落回缺省。
 */
import { SITE_STAGES } from '@src/game/core/construction'
import {
  CROP_STAGES,
  DEFAULT_CROP_STAGE,
  type AssetStage,
  type CropStage,
} from '@src/game/core/hex/specimens'
import {
  DEFAULT_SEASON,
  SEASON_ORDER,
  type SeasonKind,
} from '@src/game/core/season'
import { ICON_GROUP_IDS, type IconGroupId } from '@src/ui/iconCatalog'

/** 素材页的季节档：游戏的四季 + 只在素材页有的「冬雪」（冬季 + 雪盖） */
export type AssetSeason = SeasonKind | 'winter-snow'

/** 素材页的季节档顺序：游戏四季之后是「冬雪」 */
export const ASSET_SEASON_ORDER: readonly AssetSeason[] = [...SEASON_ORDER, 'winter-snow']

/** 季节档对应的游戏季节：「冬雪」落在冬季上（地面与树色同冬季） */
export function assetSeasonKind(season: AssetSeason): SeasonKind {
  return season === 'winter-snow' ? 'winter' : season
}

/** 季节档带不带雪盖：只有「冬雪」带 */
export function assetSeasonSnow(season: AssetSeason): boolean {
  return season === 'winter-snow'
}

/** 昼夜在 query 里的写法 */
export type TimeOfDay = 'day' | 'night'

/** 烟在 query 里的写法 */
export type SmokeMode = 'play' | 'stop'

export interface AssetView {
  /** 哪一件素材：id 认不认得出由调用方判（样张表与 `icons-<档>` 都在页面里） */
  readonly asset: string | null
  readonly season: AssetSeason
  readonly time: TimeOfDay
  readonly stage: AssetStage
  readonly crop: CropStage
  /** 烟的播 / 停：只对有烟的样张有意义 */
  readonly smoke: SmokeMode
  /** 幼林预览：只对地面样张的树有意义 */
  readonly young: boolean
}

/** 地址栏什么都没给时的缺省状态 */
export const DEFAULT_ASSET_VIEW: AssetView = {
  asset: null,
  season: DEFAULT_SEASON,
  time: 'day',
  stage: 'finished',
  crop: DEFAULT_CROP_STAGE,
  smoke: 'play',
  young: false,
}

/** 读地址栏：认不出的值落回缺省 */
export function parseAssetView(search: string): AssetView {
  const params = new URLSearchParams(search)
  const asset = params.get('asset')
  const season = params.get('season')
  const time = params.get('time')
  const stage = params.get('stage')
  const crop = params.get('crop')
  const smoke = params.get('smoke')
  const young = params.get('young')
  return {
    // 空串跟没给一样
    asset: asset !== null && asset !== '' ? asset : null,
    season: ASSET_SEASON_ORDER.find((value) => value === season) ?? DEFAULT_ASSET_VIEW.season,
    time: time === 'night' ? 'night' : 'day',
    stage:
      stage === 'animation'
        ? 'animation'
        : (SITE_STAGES.find((value) => value === stage) ?? DEFAULT_ASSET_VIEW.stage),
    crop: CROP_STAGES.find((value) => value === crop) ?? DEFAULT_ASSET_VIEW.crop,
    smoke: smoke === 'stop' ? 'stop' : 'play',
    young: young === '1',
  }
}

/** 地址栏里图标墙的写法：`icons-<档>` */
export const ICONS_ASSET_PREFIX = 'icons-'

/** 读 `asset=icons-<档>`：不是图标墙、或者档位认不出，都交回 `null` */
export function parseIconGroup(asset: string | null): IconGroupId | null {
  if (asset === null || !asset.startsWith(ICONS_ASSET_PREFIX)) return null
  const name = asset.slice(ICONS_ASSET_PREFIX.length)
  return ICON_GROUP_IDS.find((group) => group === name) ?? null
}

/** 写地址栏：参数顺序固定，复制出来一眼能读 */
export function buildAssetSearch(view: AssetView): string {
  const params = new URLSearchParams()
  if (view.asset !== null) params.set('asset', view.asset)
  params.set('season', view.season)
  params.set('time', view.time)
  params.set('stage', view.stage)
  params.set('crop', view.crop)
  params.set('smoke', view.smoke)
  if (view.young) params.set('young', '1')
  return params.toString()
}
