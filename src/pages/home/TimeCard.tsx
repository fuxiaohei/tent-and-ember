/**
 * 顶部居中 HUD 的时间 card：第一行地图名字 + 时钟，第二行日历 + 天气。
 * 时钟按 10 分钟整点显示；1× 下现实 1 秒跳一格。
 */
import { DAYS_PER_SEASON } from '@src/game/core/balance'
import type { GameCalendar, GameClock } from '@src/game/core/gameTime'
import type { Weather } from '@src/game/core/weather'
import { strings } from '@src/strings'
import { WeatherIcon } from '@src/ui/weatherIcon'
import { IconClock } from '@src/ui/icons'

interface TimeCardProps {
  /** 地图名字 */
  readonly name: string
  readonly clock: GameClock
  readonly calendar: GameCalendar
  readonly weather: Weather
}

export function TimeCard(props: TimeCardProps) {
  const clockText = (): string =>
    strings.timeline.clockValue(props.clock.hours, props.clock.minutes)

  /** 日历读数：季节 / 第几天 / 年份 */
  const dateText = (): string =>
    strings.timeline.calendarValue(
      strings.season.name[props.calendar.season],
      props.calendar.day,
      DAYS_PER_SEASON,
      props.calendar.year,
    )

  return (
    <div class="home_hub-card home_timecard" role="group" aria-label={strings.timeline.label}>
      <div class="home_timecard-row">
        <span
          class="home_time-name"
          title={strings.timeline.mapName}
          aria-label={strings.timeline.mapNameAria(props.name)}
        >
          {props.name}
        </span>
        <span
          class="home_time-clock"
          title={strings.timeline.clock}
          aria-label={strings.timeline.clockAria(clockText())}
        >
          <IconClock size={16} />
          <span class="home_time-value">{clockText()}</span>
        </span>
      </div>
      <span class="home_timecard-sep" aria-hidden="true" />
      <div class="home_timecard-row">
        <span
          class="home_time-date"
          title={strings.timeline.calendar}
          aria-label={strings.timeline.calendarAria(dateText())}
        >
          {dateText()}
        </span>
        <span
          class="home_time-weather"
          title={strings.weather.name[props.weather]}
          aria-label={strings.weather.name[props.weather]}
        >
          <WeatherIcon weather={props.weather} size={16} />
        </span>
      </div>
    </div>
  )
}
