/**
 * 左下角视角工具栏：平移 / 旋转 / 复原 + 缩放读数。
 *
 * 只负责显示当前模式与倍数、把点击转成回调 —— 相机怎么动由场景里的 `CameraRig` 决定。
 */
import type { CameraMode } from '@src/game/render/hexGridScene'
import { IconPan, IconReset, IconRotate } from '@src/ui/icons'

interface ViewToolbarProps {
  readonly mode: CameraMode
  readonly zoom: number
  readonly onPickMode: (mode: CameraMode) => void
  readonly onReset: () => void
}

/** 缩放读数，如 "1.0×" */
function zoomText(zoom: number): string {
  return `${zoom.toFixed(1)}×`
}

export function ViewToolbar(props: ViewToolbarProps) {
  return (
    <div class="home_toolbar" role="group" aria-label="视角">
      <button
        type="button"
        class="home_tool"
        classList={{ 'home_tool-active': props.mode === 'pan' }}
        title="平移"
        aria-label="平移"
        aria-pressed={props.mode === 'pan' ? 'true' : 'false'}
        onClick={() => props.onPickMode('pan')}
      >
        <IconPan size={18} />
      </button>
      <button
        type="button"
        class="home_tool"
        classList={{ 'home_tool-active': props.mode === 'rotate' }}
        title="旋转"
        aria-label="旋转"
        aria-pressed={props.mode === 'rotate' ? 'true' : 'false'}
        onClick={() => props.onPickMode('rotate')}
      >
        <IconRotate size={18} />
      </button>
      <button type="button" class="home_tool" title="复原视角" aria-label="复原视角" onClick={props.onReset}>
        <IconReset size={18} />
      </button>
      <span
        class="home_zoom"
        title="缩放倍数（滚轮缩放，0.5×–3×）"
        aria-label={`缩放倍数 ${zoomText(props.zoom)}`}
      >
        {zoomText(props.zoom)}
      </span>
    </div>
  )
}