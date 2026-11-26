/**
 * 天气档位：目前是晴天与多云。
 */
export const WEATHERS = ['sunny', 'cloudy'] as const

export type Weather = (typeof WEATHERS)[number]

/** 开局天气 */
export const DEFAULT_WEATHER: Weather = 'sunny'