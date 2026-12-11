/**
 * 天气下拉的选项：图标在这里配，顺序取自 `WEATHERS`，标签查 `strings.weather`。
 */
import { WEATHERS, type Weather } from '@src/game/core/weather'
import { strings } from '@src/strings'
import type { DropdownOption } from '@src/ui/Dropdown'
import { WEATHER_ICONS } from '@src/ui/weatherIcon'
import { IconPause, IconRotate } from '@src/ui/icons'

/** 每次调用现取文案：模块顶层读一次会钉在加载时的语种，切换后不跟着换 */
export function weatherOptions(): readonly DropdownOption<Weather | 'auto' | 'paused'>[] {
  return [
    { value: 'auto', label: strings.weather.auto, icon: IconRotate },
    { value: 'paused', label: strings.weather.paused, icon: IconPause },
    ...WEATHERS.map((value) => ({
      value,
      label: strings.weather.name[value],
      icon: WEATHER_ICONS[value],
    })),
  ]
}
