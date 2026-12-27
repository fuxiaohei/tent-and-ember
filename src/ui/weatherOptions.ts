/**
 * 天气下拉的选项：图标在这里配，顺序取自 `WEATHERS`，标签查 `strings.weather`。
 */
import { WEATHERS, type Weather } from '@src/game/core/weather'
import { strings } from '@src/strings'
import type { DropdownOption } from '@src/ui/Dropdown'
import { WEATHER_ICONS } from '@src/ui/weatherIcon'

/** 各天气的选项表：图标 + 当前语种的文案 */
export function weatherOptions(): readonly DropdownOption<Weather>[] {
  return WEATHERS.map((value) => ({
    value,
    label: strings.weather.name[value],
    icon: WEATHER_ICONS[value],
  }))
}
