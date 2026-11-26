/**
 * 右上角调试栏：FPS / 三角形 / drawcall，图标 + 数值，每秒刷一次。
 */
import type { SceneStats } from '@src/game/render/hexGridScene'
import { IconDrawcall, IconFps, IconTriangles } from '@src/ui/icons'

interface DebugBarProps {
  readonly stats: SceneStats | null
}

const countText = (value?: number): string =>
  value === undefined ? '--' : value.toLocaleString('en-US')

export function DebugBar(props: DebugBarProps) {
  return (
    <div class="home_debug" role="group" aria-label="调试统计">
      <span
        class="home_stat"
        title="FPS"
        aria-label={`FPS ${props.stats === null ? '--' : Math.round(props.stats.fps)}`}
      >
        <IconFps size={16} />
        <span class="home_stat-value">
          {props.stats === null ? '--' : Math.round(props.stats.fps)}
        </span>
      </span>
      <span
        class="home_stat"
        title="三角形"
        aria-label={`三角形 ${countText(props.stats?.triangles)}`}
      >
        <IconTriangles size={16} />
        <span class="home_stat-value">{countText(props.stats?.triangles)}</span>
      </span>
      <span
        class="home_stat"
        title="Drawcall"
        aria-label={`Drawcall ${countText(props.stats?.drawCalls)}`}
      >
        <IconDrawcall size={16} />
        <span class="home_stat-value">{countText(props.stats?.drawCalls)}</span>
      </span>
    </div>
  )
}