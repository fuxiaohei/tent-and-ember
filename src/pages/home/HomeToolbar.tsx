/**
 * 左下角工具栏：视角控制（平移 / 旋转 / 复原 / 拍照）、时间控制（暂停 / 倍率）。
 *
 * 只负责显示当前状态、把点击转成回调；相机怎么动由场景里的 `CameraRig` 决定。
 */
import { For } from 'solid-js'
import { GAME_SPEEDS, type GameSpeed } from '@src/game/core/gameTime'
import { MIN_ZOOM, MAX_ZOOM, type CameraMode } from '@src/game/driver'
import { strings } from '@src/strings'
import {
  IconCamera,
  IconPause,
  IconPan,
  IconPlay,
  IconReset,
  IconRotate,
} from '@src/ui/icons'

interface HomeToolbarProps {
  readonly mode: CameraMode
  readonly zoom: number
  readonly speed: GameSpeed
  readonly onPickMode: (mode: CameraMode) => void
  readonly onReset: () => void
  readonly onTogglePause: () => void
  readonly onPickSpeed: (speed: GameSpeed) => void
  readonly onPhoto: () => void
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
          title={strings.toolbar.zoomHint(MIN_ZOOM, MAX_ZOOM)}
          aria-label={`${strings.toolbar.zoom} ${strings.toolbar.zoomValue(props.zoom)}`}
        >
          {strings.toolbar.zoomValue(props.zoom)}
        </span>
        <button
          type="button"
          class="home_tool"
          title={strings.toolbar.photo}
          aria-label={strings.toolbar.photo}
          onClick={props.onPhoto}
        >
          <IconCamera size={18} />
        </button>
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
          {(value) => (
            <button
              type="button"
              class="home_tool home_tool-rate"
              classList={{ 'home_tool-active': props.speed === value }}
              title={strings.timeline.speed(value)}
              aria-label={strings.timeline.speed(value)}
              aria-pressed={props.speed === value ? 'true' : 'false'}
              onClick={() => props.onPickSpeed(value)}
            >
              {strings.timeline.speedValue(value)}
            </button>
          )}
        </For>
      </div>
    </div>
  )
}
