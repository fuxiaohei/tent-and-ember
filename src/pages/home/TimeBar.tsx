/**
 * 左上角时间栏：地图名字 + 游戏时钟 + 天气 + 日历（季节 / 天数 / 年）+ 存读档 / 声音 / 语种 / 菜单。
 * 折叠态只留名字 / 时钟 / 天气 / 季节年份 / 保存 / 展开钮，其余收起。
 *
 * 时钟按 10 分钟整点显示；1× 下现实 1 秒跳一格。
 */
import { Show } from 'solid-js'
import { DAYS_PER_SEASON } from '@src/game/core/balance'
import type { GameCalendar, GameClock } from '@src/game/core/gameTime'
import type { Weather } from '@src/game/core/weather'
import { strings } from '@src/strings'
import { LangSelect } from '@src/ui/LangSelect'
import { WeatherIcon } from '@src/ui/weatherIcon'
import {
  IconAlert,
  IconCheck,
  IconClock,
  IconCloud,
  IconCloudOff,
  IconExpand,
  IconLoad,
  IconMenu,
  IconMusic,
  IconMusicOff,
  IconSave,
  IconShrink,
  IconSound,
  IconSoundOff,
  IconSunrise,
  IconSunriseOff,
} from '@src/ui/icons'

/** Save 按钮的反馈态:闪一下对勾 / 警告色 */
export type SaveFlash = 'idle' | 'saved' | 'failed'

interface TimeBarProps {
  /** 时间栏开头的地图名字 */
  readonly name: string
  readonly clock: GameClock
  readonly calendar: GameCalendar
  /** 当前天气：时刻与日期之间那枚图标 */
  readonly weather: Weather
  readonly saveFlash: SaveFlash
  readonly musicOn: boolean
  readonly sfxOn: boolean
  /** 日夜交替开关：关 = 画面定格白天 */
  readonly dayNightOn: boolean
  /** 天气变化开关：关 = 画面定格晴天 */
  readonly weatherFlowOn: boolean
  /** 折叠态：只留名字 / 时钟 / 天气 / 季节年份 / 保存 / 展开钮 */
  readonly collapsed: boolean
  readonly onSave: () => void
  readonly onLoad: () => void
  readonly onRestart: () => void
  readonly onToggleMusic: () => void
  readonly onToggleSfx: () => void
  readonly onToggleDayNight: () => void
  readonly onToggleWeatherFlow: () => void
  readonly onToggleCollapsed: () => void
}

export function TimeBar(props: TimeBarProps) {
  const clockText = (): string =>
    strings.timeline.clockValue(props.clock.hours, props.clock.minutes)

  /** 日历读数：折叠态不带天数，只留季节 · 年份 */
  const dateText = (): string =>
    props.collapsed
      ? strings.timeline.calendarShort(
          strings.season.name[props.calendar.season],
          props.calendar.year,
        )
      : strings.timeline.calendarValue(
          strings.season.name[props.calendar.season],
          props.calendar.day,
          DAYS_PER_SEASON,
          props.calendar.year,
        )

  return (
    <div class="home_time" role="group" aria-label={strings.timeline.label}>
      <span
        class="home_time-name"
        title={strings.timeline.mapName}
        aria-label={strings.timeline.mapNameAria(props.name)}
      >
        {props.name}
      </span>
      <span class="home_sep" aria-hidden="true" />
      <span
        class="home_time-clock"
        title={strings.timeline.clock}
        aria-label={strings.timeline.clockAria(clockText())}
      >
        <IconClock size={16} />
        <span class="home_time-value">{clockText()}</span>
      </span>
      <span class="home_sep" aria-hidden="true" />
      <span
        class="home_time-weather"
        title={strings.weather.name[props.weather]}
        aria-label={strings.weather.name[props.weather]}
      >
        <WeatherIcon weather={props.weather} size={16} />
      </span>
      <span class="home_sep" aria-hidden="true" />
      <span
        class="home_time-date"
        title={strings.timeline.calendar}
        aria-label={strings.timeline.calendarAria(dateText())}
      >
        {dateText()}
      </span>
      <span class="home_sep" aria-hidden="true" />
      <button
        type="button"
        class="home_time-btn"
        classList={{
          'home_time-btn-ok': props.saveFlash === 'saved',
          'home_time-btn-bad': props.saveFlash === 'failed',
        }}
        title={strings.save.save}
        aria-label={strings.save.save}
        onClick={() => props.onSave()}
      >
        {props.saveFlash === 'saved' ? (
          <IconCheck size={16} />
        ) : props.saveFlash === 'failed' ? (
          <IconAlert size={16} />
        ) : (
          <IconSave size={16} />
        )}
      </button>
      <Show when={!props.collapsed}>
          <button
          type="button"
          class="home_time-btn"
          title={strings.save.load}
          aria-label={strings.save.load}
          onClick={() => props.onLoad()}
        >
          <IconLoad size={16} />
        </button>
        <span class="home_sep" aria-hidden="true" />
        <button
          type="button"
          class="home_time-btn"
          classList={{ 'home_time-btn-off': !props.musicOn }}
          aria-pressed={props.musicOn}
          title={props.musicOn ? strings.timeline.musicOn : strings.timeline.musicOff}
          aria-label={props.musicOn ? strings.timeline.musicOn : strings.timeline.musicOff}
          onClick={() => props.onToggleMusic()}
        >
          {props.musicOn ? <IconMusic size={16} /> : <IconMusicOff size={16} />}
        </button>
        <button
          type="button"
          class="home_time-btn"
          classList={{ 'home_time-btn-off': !props.sfxOn }}
          aria-pressed={props.sfxOn}
          title={props.sfxOn ? strings.timeline.soundOn : strings.timeline.soundOff}
          aria-label={props.sfxOn ? strings.timeline.soundOn : strings.timeline.soundOff}
          onClick={() => props.onToggleSfx()}
        >
          {props.sfxOn ? <IconSound size={16} /> : <IconSoundOff size={16} />}
        </button>
        <span class="home_sep" aria-hidden="true" />
        <LangSelect compact />
        <span class="home_sep" aria-hidden="true" />
        <button
          type="button"
          class="home_time-btn"
          classList={{ 'home_time-btn-off': !props.dayNightOn }}
          aria-pressed={props.dayNightOn}
          title={props.dayNightOn ? strings.timeline.dayNightOn : strings.timeline.dayNightOff}
          aria-label={props.dayNightOn ? strings.timeline.dayNightOn : strings.timeline.dayNightOff}
          onClick={() => props.onToggleDayNight()}
        >
          {props.dayNightOn ? <IconSunrise size={16} /> : <IconSunriseOff size={16} />}
        </button>
        <button
          type="button"
          class="home_time-btn"
          classList={{ 'home_time-btn-off': !props.weatherFlowOn }}
          aria-pressed={props.weatherFlowOn}
          title={
            props.weatherFlowOn ? strings.timeline.weatherFlowOn : strings.timeline.weatherFlowOff
          }
          aria-label={
            props.weatherFlowOn ? strings.timeline.weatherFlowOn : strings.timeline.weatherFlowOff
          }
          onClick={() => props.onToggleWeatherFlow()}
        >
          {props.weatherFlowOn ? <IconCloud size={16} /> : <IconCloudOff size={16} />}
        </button>
        <span class="home_sep" aria-hidden="true" />
        <button
          type="button"
          class="home_time-btn"
          title={strings.restart.menu}
          aria-label={strings.restart.menu}
          onClick={() => props.onRestart()}
        >
          <IconMenu size={16} />
        </button>
      </Show>
      <span class="home_sep" aria-hidden="true" />
      <button
        type="button"
        class="home_time-btn"
        aria-expanded={!props.collapsed}
        title={props.collapsed ? strings.timeline.expand : strings.timeline.collapse}
        aria-label={props.collapsed ? strings.timeline.expand : strings.timeline.collapse}
        onClick={() => props.onToggleCollapsed()}
      >
        {props.collapsed ? <IconExpand size={16} /> : <IconShrink size={16} />}
      </button>
    </div>
  )
}
