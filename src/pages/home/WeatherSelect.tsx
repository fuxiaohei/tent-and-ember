/**
 * 天气下拉：选项（图标 + 文案）见 `ui/weatherOptions.ts`。
 */
import type { Weather } from '@src/game/core/weather'
import { strings } from '@src/strings'
import { Dropdown } from '@src/ui/Dropdown'
import { weatherOptions } from '@src/ui/weatherOptions'

interface WeatherSelectProps {
  /** `'auto'` = 天气自己滚；四档里任一档是钉住 */
  readonly value: Weather | 'auto'
  readonly onChange: (weather: Weather | 'auto') => void
}

export function WeatherSelect(props: WeatherSelectProps) {
  return (
    <Dropdown
      options={weatherOptions()}
      value={props.value}
      label={strings.weather.label}
      onChange={props.onChange}
    />
  )
}
