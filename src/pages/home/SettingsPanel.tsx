/**
 * 右上角设置入口：一颗齿轮按钮，点开下方小面板 —— 语言 / 日夜交替 / 地形素材 / 贴边滚屏 / 显示 FPS。
 */
import { Show, createEffect, createSignal, on, onCleanup, type JSX } from 'solid-js'
import { strings } from '@src/strings'
import { LangSelect } from '@src/ui/LangSelect'
import {
  IconFps,
  IconGlobe,
  IconPan,
  IconSettings,
  IconSprout,
  IconSunrise,
} from '@src/ui/icons'

interface SettingsPanelProps {
  readonly dayNightOn: boolean
  readonly onToggleDayNight: () => void
  readonly terrainSurfaceOn: boolean
  readonly onToggleTerrainSurface: () => void
  readonly edgePanOn: boolean
  readonly onToggleEdgePan: () => void
  readonly showFps: boolean
  readonly onToggleFps: () => void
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
        </div>
      </Show>
    </div>
  )
}
