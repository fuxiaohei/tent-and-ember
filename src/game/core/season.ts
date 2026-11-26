/**
 * 四季：季节下拉里按这个顺序排。
 *
 * 这一层只管「有哪几季」；颜色是表现层的事（`render/treeSeasons.ts` 与
 * `render/terrainPalette.ts`），所以顺序放在 core，render 反过来依赖它。
 */
export const SEASON_ORDER = ['spring', 'summer', 'autumn', 'winter'] as const

export type SeasonKind = (typeof SEASON_ORDER)[number]

/** 开局季节：与天气一样由调试栏切换，不进世界状态 */
export const DEFAULT_SEASON: SeasonKind = 'spring'

/** 换季过渡按现实秒走（和天气淡入淡出一样）：暂停时也把过渡走完 */
export const SEASON_FADE_SECONDS = 1
