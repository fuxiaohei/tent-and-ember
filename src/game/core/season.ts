/**
 * 四季：季节下拉里按这个顺序排。
 *
 * 这一层只管「有哪几季」；颜色是表现层的事（`render/treeSeasons.ts` 与
 * `render/terrainPalette.ts`），所以顺序放在 core，render 反过来依赖它。
 */
import { isWaterTerrain, type Terrain } from '@src/game/core/hex/terrain'

export const SEASON_ORDER = ['spring', 'summer', 'autumn', 'winter'] as const

export type SeasonKind = (typeof SEASON_ORDER)[number]

/** 开局季节：季节跟着日历换（5 天一季），调试栏下拉可临时预览别的季节 */
export const DEFAULT_SEASON: SeasonKind = 'spring'

/** 换季过渡按现实秒走（和天气淡入淡出一样）：暂停时也把过渡走完 */
export const SEASON_FADE_SECONDS = 1

/** 这一季水冻上：湖面整格换成冰色，波光与深浅翻色也停 */
export function isFrozenSeason(season: SeasonKind): boolean {
  return season === 'winter'
}

/** 这一格在这一季是不是冻住的水面：地块信息卡的 Frozen 与冰面共用这一条 */
export function isFrozenTile(terrain: Terrain, season: SeasonKind): boolean {
  return isFrozenSeason(season) && isWaterTerrain(terrain)
}
