/**
 * 天气下拉的选项：图标在这里配，顺序取自 `WEATHERS`，标签查 `strings.weather`。
 */
import type { Component } from 'solid-js'
import { WEATHERS, type Weather } from '@src/game/core/weather'
import { strings } from '@src/strings'
import type { DropdownOption } from '@src/ui/Dropdown'
import { IconCloud, IconRain, IconRotate, IconSnow, IconSun, type IconProps } from '@src/ui/icons'

/** 每种天气一个图标：加档位时这里也要补 */
const WEATHER_ICONS = {
  sunny: IconSun,
  cloudy: IconCloud,
  rain: IconRain,
  snow: IconSnow,
} satisfies Record<Weather, Component<IconProps>>

/** 每次调用现取文案：模块顶层读一次会钉在加载时的语种，切换后不跟着换 */
export function weatherOptions(): readonly DropdownOption<Weather | 'auto'>[] {
  return [
    { value: 'auto', label: strings.weather.auto, icon: IconRotate },
    ...WEATHERS.map((value) => ({
      value,
      label: strings.weather.name[value],
      icon: WEATHER_ICONS[value],
    })),
  ]
}
