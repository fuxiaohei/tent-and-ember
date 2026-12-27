/**
 * 右上角设置入口：一颗齿轮按钮，点开下方小面板 —— 语言 / 日夜交替 / 地形素材 / 贴边滚屏 / 显示 FPS / 扩大地图 / 季节 / 天气。
 */
import { Show, createEffect, createSignal, on, onCleanup, type JSX } from 'solid-js'
import type { SeasonKind } from '@src/game/core/season'
import type { Weather } from '@src/game/core/weather'
import { strings } from '@src/strings'
import { Dropdown } from '@src/ui/Dropdown'
import { LangSelect } from '@src/ui/LangSelect'
import {
  IconCloud,
  IconExpand,
  IconFps,
  IconGlobe,
  IconLeaf,
  IconPan,
  IconSettings,
  IconSprout,
  IconSunrise,
} from '@src/ui/icons'
import { seasonOptions } from '@src/ui/seasonOptions'
import { weatherOptions } from '@src/ui/weatherOptions'

interface SettingsPanelProps {
  readonly dayNightOn: boolean
  readonly onToggleDayNight: () => void
  readonly terrainSurfaceOn: boolean
  readonly onToggleTerrainSurface: () => void
  readonly edgePanOn: boolean
  readonly onToggleEdgePan: () => void
  readonly showFps: boolean
  readonly onToggleFps: () => void
  /** 当前扩大档 / 最大档：没到最大才给「扩大」 */
  readonly tier: number
  readonly maxTier: number
  readonly onExpand: () => void
  readonly season: SeasonKind
  readonly onPickSeason: (season: SeasonKind) => void
  readonly weather: Weather
  readonly onPickWeather: (weather: Weather) => void
}

function SettingsSwitch(props: {
  readonly checked: boolean
  readonly label: string
  readonly onToggle: () => void
}) {
  return (
    <button
      type="button"
      class="home_switch"
      classList={{ 'home_switch-on': props.checked }}
      role="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      onClick={() => props.onToggle()}
    >
      <span class="home_switch-knob" />
    </button>
  )
}

/** 一行：图标 + 文案，右边控件 */
function SettingsRow(props: {
  readonly icon: typeof IconGlobe
  readonly label: string
  readonly control: JSX.Element
}) {
  return (
    <div class="home_settings-row">
      <span class="home_settings-label">
        <span class="home_settings-icon">
          <props.icon size={16} />
        </span>
        {props.label}
      </span>
      {props.control}
    </div>
  )
}

export function SettingsPanel(props: SettingsPanelProps) {
  const [open, setOpen] = createSignal(false)
  let root: HTMLDivElement | undefined

  createEffect(
    on(open, (isOpen) => {
      if (!isOpen) return
      const onKeyDown = (event: KeyboardEvent): void => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          setOpen(false)
        }
      }
      const onPointerDown = (event: PointerEvent): void => {
        if (root === undefined || root.contains(event.target as Node)) return
        setOpen(false)
      }
      window.addEventListener('keydown', onKeyDown, true)
      window.addEventListener('pointerdown', onPointerDown, true)
      onCleanup(() => {
        window.removeEventListener('keydown', onKeyDown, true)
        window.removeEventListener('pointerdown', onPointerDown, true)
      })
    }),
  )

  return (
    <div class="home_topright" ref={root}>
      <button
        type="button"
        class="home_settings"
        title={strings.settings.label}
        aria-label={strings.settings.label}
        aria-expanded={open() ? 'true' : 'false'}
        onClick={() => setOpen((value) => !value)}
      >
        <IconSettings size={18} />
      </button>
      <Show when={open()}>
        <div class="home_settings-pop" role="group" aria-label={strings.settings.title}>
          <SettingsRow
            icon={IconGlobe}
            label={strings.lang.label}
            control={<LangSelect />}
          />
          <SettingsRow
            icon={IconSunrise}
            label={strings.settings.dayNight}
            control={
              <SettingsSwitch
                checked={props.dayNightOn}
                label={strings.settings.dayNight}
                onToggle={props.onToggleDayNight}
              />
            }
          />
          <SettingsRow
            icon={IconSprout}
            label={strings.settings.terrainSurface}
            control={
              <SettingsSwitch
                checked={props.terrainSurfaceOn}
                label={strings.settings.terrainSurface}
                onToggle={props.onToggleTerrainSurface}
              />
            }
          />
          <SettingsRow
            icon={IconPan}
            label={strings.settings.edgePan}
            control={
              <SettingsSwitch
                checked={props.edgePanOn}
                label={strings.settings.edgePan}
                onToggle={props.onToggleEdgePan}
              />
            }
          />
          <SettingsRow
            icon={IconFps}
            label={strings.settings.showFps}
            control={
              <SettingsSwitch
                checked={props.showFps}
                label={strings.settings.showFps}
                onToggle={props.onToggleFps}
              />
            }
          />
          <Show when={props.tier < props.maxTier}>
            <button
              type="button"
              class="home_settings-row home_settings-action"
              onClick={() => props.onExpand()}
            >
              <span class="home_settings-label">
                <span class="home_settings-icon">
                  <IconExpand size={16} />
                </span>
                {strings.toolbar.expand}
              </span>
            </button>
          </Show>
          <SettingsRow
            icon={IconLeaf}
            label={strings.season.label}
            control={
              <Dropdown
                options={seasonOptions()}
                value={props.season}
                label={strings.season.label}
                class="dropdown-up"
                onChange={props.onPickSeason}
              />
            }
          />
          <SettingsRow
            icon={IconCloud}
            label={strings.weather.label}
            control={
              <Dropdown
                options={weatherOptions()}
                value={props.weather}
                label={strings.weather.label}
                class="dropdown-up"
                onChange={props.onPickWeather}
              />
            }
          />
        </div>
      </Show>
    </div>
  )
}
