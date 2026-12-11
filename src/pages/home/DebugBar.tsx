/**
 * 右上角调试栏：FPS / triangles / draw calls + 季节 / 天气下拉，图标 + 数值，每秒刷一次。
 */
import { Show } from 'solid-js'
import type { SeasonKind } from '@src/game/core/season'
import type { Weather } from '@src/game/core/weather'
import type { SceneStats } from '@src/game/driver'
import { WeatherSelect } from '@src/pages/home/WeatherSelect'
import { strings } from '@src/strings'
import { Dropdown } from '@src/ui/Dropdown'
import { IconDrawcall, IconFps, IconLayers, IconMap, IconTriangles } from '@src/ui/icons'
import { seasonOptions } from '@src/ui/seasonOptions'

interface DebugBarProps {
  readonly stats: SceneStats | null
  readonly season: SeasonKind
  readonly onPickSeason: (season: SeasonKind) => void
  readonly weather: Weather | 'auto' | 'paused'
  readonly onPickWeather: (weather: Weather | 'auto' | 'paused') => void
  /** 自动档的预告：还要多久换、下一个是什么天气 */
  readonly weatherHint: string
  /** 地图页自身不显示跳地图的入口 */
  readonly hideMapLink?: boolean
}

export function DebugBar(props: DebugBarProps) {
  const fps = (): string => strings.debug.fpsValue(props.stats?.fps)
  const triangles = (): string => strings.debug.triangleValue(props.stats?.triangles)
  const drawCalls = (): string => strings.debug.countValue(props.stats?.drawCalls)

  return (
    <div class="home_debug" role="group" aria-label={strings.debug.label}>
      <span class="home_stat" title={strings.debug.fps} aria-label={`${strings.debug.fps} ${fps()}`}>
        <IconFps size={16} />
        <span class="home_stat-value">{fps()}</span>
      </span>
      <span
        class="home_stat"
        title={strings.debug.triangles}
        aria-label={`${strings.debug.triangles} ${triangles()}`}
      >
        <IconTriangles size={16} />
        <span class="home_stat-value">{triangles()}</span>
      </span>
      <span
        class="home_stat"
        title={strings.debug.drawcall}
        aria-label={`${strings.debug.drawcall} ${drawCalls()}`}
      >
        <IconDrawcall size={16} />
        <span class="home_stat-value">{drawCalls()}</span>
      </span>
      {/* 季节：春夏秋冬，地面与森林跟着换色 */}
      <div class="home_pick">
        <Dropdown
          options={seasonOptions()}
          value={props.season}
          label={strings.season.label}
          onChange={props.onPickSeason}
        />
      </div>
      {/* 天气：晴天 / 多云 / 雨 / 雪；下拉自绘，不用系统 select */}
      <div class="home_pick">
        <WeatherSelect value={props.weather} onChange={props.onPickWeather} />
      </div>
      {/* 自动档的下一换天气预告：还要多久、下一个是什么 */}
      <Show when={props.weather === 'auto' && props.weatherHint !== ''}>
        <span class="home_stat home_stat-weather" aria-label={props.weatherHint}>
          {props.weatherHint}
        </span>
      </Show>
      {/* 素材页入口：调试栏的最后一项，新标签页打开 */}
      <a
        class="home_stat home_stat-link"
        href="/assets.html"
        target="_blank"
        rel="noreferrer"
        title={strings.assets.open}
        aria-label={strings.assets.open}
      >
        <IconLayers size={16} />
      </a>
      {/* 地图展示页入口：调试栏最后一项，新标签页打开 */}
      <Show when={!props.hideMapLink}>
        <a
          class="home_stat home_stat-link"
          href="/map.html"
          target="_blank"
          rel="noreferrer"
          title={strings.debug.mapPage}
          aria-label={strings.debug.mapPage}
        >
          <IconMap size={16} />
        </a>
      </Show>
    </div>
  )
}
