/**
 * 天气图标：晴 / 多云 / 雨 / 雪，时间栏与天气下拉共用同一份映射。
 */
import type { Component } from 'solid-js'
import { Dynamic } from 'solid-js/web'
import type { Weather } from '@src/game/core/weather'
import { IconCloud, IconRain, IconSnow, IconSun, type IconProps } from '@src/ui/icons'

export const WEATHER_ICONS: Record<Weather, Component<IconProps>> = {
  sunny: IconSun,
  cloudy: IconCloud,
  rain: IconRain,
  snow: IconSnow,
}

export function WeatherIcon(props: {
  readonly weather: Weather
  readonly size?: number
}) {
  return <Dynamic component={WEATHER_ICONS[props.weather]} size={props.size ?? 16} />
}
