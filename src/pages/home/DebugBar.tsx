/**
 * 右上角调试栏：FPS / triangles / draw calls，图标 + 数值，每秒刷一次。
 */
import type { SceneStats } from '@src/game/render/hexGridScene'
import { strings } from '@src/strings'
import { IconDrawcall, IconFps, IconLayers, IconTriangles } from '@src/ui/icons'

interface DebugBarProps {
  readonly stats: SceneStats | null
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
    </div>
  )
}
