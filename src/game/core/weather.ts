/**
 * 天气档位：晴天、多云、雨、雪。
 *
 * lite 只做表现层的天气：页面自己选档，场景按档画云影与降水。
 */
/** 天气档位 */
export const WEATHERS = ['sunny', 'cloudy', 'rain', 'snow'] as const

export type Weather = (typeof WEATHERS)[number]

/** 开局天气 */
export const DEFAULT_WEATHER: Weather = 'sunny'

/** 切天气的淡入 / 淡出时长（现实秒）：云影与降水共用 */
export const WEATHER_FADE_SECONDS = 1.6

/**
 * 云影的覆盖面积倍率：多云是基准 1，雨与雪的影子整体放大，面积 ×1.32；
 * 场景把面积倍率开方后才是每片影子的边长缩放。
 */
export function cloudCoverageOf(weather: Weather): number {
  return weather === 'rain' || weather === 'snow' ? 1.32 : 1
}
