/**
 * 天气下拉：选项来自 `WEATHERS`，标签查 `strings.weather`，图标在这里配。
 */
import type { Component } from 'solid-js'
import { WEATHERS, type Weather } from '@src/game/core/weather'
import { strings } from '@src/strings'
import { Dropdown, type DropdownOption } from '@src/ui/Dropdown'
import { IconCloud, IconRain, IconSnow, IconSun, type IconProps } from '@src/ui/icons'

/** 每种天气一个图标：加档位时这里也要补 */
const WEATHER_ICONS = {
  sunny: IconSun,
  cloudy: IconCloud,
  rain: IconRain,
  snow: IconSnow,
} satisfies Record<Weather, Component<IconProps>>

const OPTIONS: readonly DropdownOption<Weather>[] = WEATHERS.map((value) => ({
  value,
  label: strings.weather.name[value],
  icon: WEATHER_ICONS[value],
}))

interface WeatherSelectProps {
  readonly value: Weather
  readonly onChange: (weather: Weather) => void
}

export function WeatherSelect(props: WeatherSelectProps) {
  return (
    <Dropdown
      options={OPTIONS}
      value={props.value}
      label={strings.weather.label}
      onChange={props.onChange}
    />
  )
}