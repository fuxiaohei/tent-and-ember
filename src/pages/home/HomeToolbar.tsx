/**
 * 左下角工具栏：视角控制（平移 / 旋转 / 复原 / 缩放）+ 时间控制（暂停 / 倍率）。
 *
 * 只负责显示当前状态、把点击转成回调；相机怎么动由场景里的 `CameraRig` 决定。
 */
import { For } from 'solid-js'
import { GAME_SPEEDS, type GameSpeed } from '@src/game/core/gameTime'
import type { CameraMode } from '@src/game/render/hexGridScene'
import { strings } from '@src/strings'
import {
  IconPause,
  IconPan,
  IconPlay,
  IconReset,
  IconRotate,
  IconSpeed1,
  IconSpeed2,
  IconSpeed4,
} from '@src/ui/icons'

/** 三档速度各用一个 1 / 2 / 3 个三角的图标 */
const SPEED_ICONS = {
  1: IconSpeed1,
  2: IconSpeed2,
  4: IconSpeed4,
} as const

interface HomeToolbarProps {
  readonly mode: CameraMode
  readonly zoom: number
  readonly speed: GameSpeed
  readonly onPickMode: (mode: CameraMode) => void
  readonly onReset: () => void
  readonly onTogglePause: () => void
  readonly onPickSpeed: (speed: GameSpeed) => void
}

export function HomeToolbar(props: HomeToolbarProps) {
  const paused = (): boolean => props.speed === 0

  return (
    <div class="home_toolbar">
      <div class="home_toolbar-group" role="group" aria-label={strings.toolbar.label}>
        <button
          type="button"
          class="home_tool"
          classList={{ 'home_tool-active': props.mode === 'pan' }}
          title={strings.toolbar.pan}
          aria-label={strings.toolbar.pan}
          aria-pressed={props.mode === 'pan' ? 'true' : 'false'}
          onClick={() => props.onPickMode('pan')}
        >
          <IconPan size={18} />
        </button>
        <button
          type="button"
          class="home_tool"
          classList={{ 'home_tool-active': props.mode === 'rotate' }}
          title={strings.toolbar.rotate}
          aria-label={strings.toolbar.rotate}
          aria-pressed={props.mode === 'rotate' ? 'true' : 'false'}
          onClick={() => props.onPickMode('rotate')}
        >
          <IconRotate size={18} />
        </button>
        <button
          type="button"
          class="home_tool"
          title={strings.toolbar.reset}
          aria-label={strings.toolbar.reset}
          onClick={props.onReset}
        >
          <IconReset size={18} />
        </button>
        <span
          class="home_zoom"
          title={strings.toolbar.zoomHint}
          aria-label={`${strings.toolbar.zoom} ${strings.toolbar.zoomValue(props.zoom)}`}
        >
          {strings.toolbar.zoomValue(props.zoom)}
        </span>
      </div>

      <span class="home_toolbar-sep" aria-hidden="true" />

      <div class="home_toolbar-group" role="group" aria-label={strings.timeline.label}>
        <button
          type="button"
          class="home_tool"
          title={paused() ? strings.timeline.resume : strings.timeline.pause}
          aria-label={paused() ? strings.timeline.resume : strings.timeline.pause}
          aria-pressed={paused() ? 'true' : 'false'}
          onClick={props.onTogglePause}
        >
          {paused() ? <IconPlay size={18} /> : <IconPause size={18} />}
        </button>
        <For each={GAME_SPEEDS}>
          {(value) => {
            const Icon = SPEED_ICONS[value]
            return (
              <button
                type="button"
                class="home_tool"
                classList={{ 'home_tool-active': props.speed === value }}
                title={strings.timeline.speed(value)}
                aria-label={strings.timeline.speed(value)}
                aria-pressed={props.speed === value ? 'true' : 'false'}
                onClick={() => props.onPickSpeed(value)}
              >
                <Icon size={18} />
              </button>
            )
          }}
        </For>
      </div>
    </div>
  )
}
