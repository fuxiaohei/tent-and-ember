/**
 * 左下角视角工具栏：平移 / 旋转 / 复原 + 缩放读数。
 *
 * 只负责显示当前模式与倍数、把点击转成回调 —— 相机怎么动由场景里的 `CameraRig` 决定。
 */
import type { CameraMode } from '@src/game/render/hexGridScene'
import { strings } from '@src/strings'
import { IconPan, IconReset, IconRotate } from '@src/ui/icons'

interface ViewToolbarProps {
  readonly mode: CameraMode
  readonly zoom: number
  readonly onPickMode: (mode: CameraMode) => void
  readonly onReset: () => void
}

export function ViewToolbar(props: ViewToolbarProps) {
  return (
    <div class="home_toolbar" role="group" aria-label={strings.toolbar.label}>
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
  )
}
