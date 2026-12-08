/**
 * 照片模式浮条：季节 / 天气 / 时段三枚下拉 + 拍照 / 退出。
 * 只显示当前取景、把选择转成回调；时钟覆盖与截图在 `HomeView` 之外完成。
 */
import { Show, type Component } from 'solid-js'
import type { DayPhase } from '@src/game/core/dayPhase'
import type { SeasonKind } from '@src/game/core/season'
import { WEATHERS, type Weather } from '@src/game/core/weather'
import { strings } from '@src/strings'
import { Dropdown, type DropdownOption } from '@src/ui/Dropdown'
import {
  IconCamera,
  IconMoon,
  IconSun,
  IconSunrise,
  IconSunset,
  IconX,
  type IconProps,
} from '@src/ui/icons'
import { seasonOptions } from '@src/ui/seasonOptions'
import { WEATHER_ICONS } from '@src/ui/weatherIcon'

interface PhotoBarProps {
  readonly phase: DayPhase
  readonly season: SeasonKind
  readonly weather: Weather
  readonly capturing: boolean
  /** 浮条内的提示（存不下时 2 秒自收），空串收起 */
  readonly hint: string
  readonly onPickPhase: (phase: DayPhase) => void
  readonly onPickSeason: (season: SeasonKind) => void
  readonly onPickWeather: (weather: Weather) => void
  readonly onCapture: () => void
  readonly onExit: () => void
}

const PHASES: readonly DayPhase[] = ['dawn', 'day', 'dusk', 'night']

const PHASE_ICONS: Readonly<Record<DayPhase, Component<IconProps>>> = {
  dawn: IconSunrise,
  day: IconSun,
  dusk: IconSunset,
  night: IconMoon,
}

function phaseOptions(): readonly DropdownOption<DayPhase>[] {
  return PHASES.map((phase) => ({
    value: phase,
    label: strings.photo.phaseName[phase],
    icon: PHASE_ICONS[phase],
  }))
}

/** 照片模式不给自动档：天气四档钉住 */
function photoWeatherOptions(): readonly DropdownOption<Weather>[] {
  return WEATHERS.map((weather) => ({
    value: weather,
    label: strings.weather.name[weather],
    icon: WEATHER_ICONS[weather],
  }))
}

export function PhotoBar(props: PhotoBarProps) {
  return (
    <div class="home_photo-bar" role="group" aria-label={strings.photo.label}>
      <Dropdown
        options={seasonOptions()}
        value={props.season}
        label={strings.season.label}
        onChange={props.onPickSeason}
      />
      <Dropdown
        options={photoWeatherOptions()}
        value={props.weather}
        label={strings.weather.label}
        onChange={props.onPickWeather}
      />
      <Dropdown
        options={phaseOptions()}
        value={props.phase}
        label={strings.photo.phase}
        onChange={props.onPickPhase}
      />
      <button
        type="button"
        class="home_photo-capture"
        disabled={props.capturing}
        title={strings.photo.capture}
        onClick={props.onCapture}
      >
        <IconCamera size={16} />
        <span>{strings.photo.capture}</span>
      </button>
      <button type="button" class="home_photo-exit" title={strings.photo.exit} onClick={props.onExit}>
        <IconX size={16} />
        <span>{strings.photo.exit}</span>
      </button>
      <Show when={props.hint !== ''}>
        <span class="home_photo-hint" role="status">
          {props.hint}
        </span>
      </Show>
    </div>
  )
}
