/**
 * 顶部居中 HUD 的第一张 card：两行性能读数。
 * 第一行 FPS + drawcall，分隔线下面第二行三角形数。
 */
import type { SceneStats } from '@src/game/driver'
import { strings } from '@src/strings'
import { IconDrawcall, IconFps, IconTriangles } from '@src/ui/icons'

interface FpsCardProps {
  readonly stats: SceneStats | null
}

export function FpsCard(props: FpsCardProps) {
  const fps = (): string => strings.debug.fpsValue(props.stats?.fps)
  const drawCalls = (): string => strings.debug.countValue(props.stats?.drawCalls)
  const triangles = (): string => strings.debug.triangleValue(props.stats?.triangles)

  return (
    <div class="home_hub-card home_fpscard" role="group" aria-label={strings.debug.label}>
      <div class="home_fpscard-row home_fpscard-row-split">
        <span class="home_hub-stat" title={strings.debug.fps} aria-label={`${strings.debug.fps} ${fps()}`}>
          <IconFps size={16} />
          <span class="home_hub-value">{fps()}</span>
        </span>
        <span
          class="home_hub-stat"
          title={strings.debug.drawcall}
          aria-label={`${strings.debug.drawcall} ${drawCalls()}`}
        >
          <IconDrawcall size={16} />
          <span class="home_hub-value">{drawCalls()}</span>
        </span>
      </div>
      <span class="home_fpscard-sep" aria-hidden="true" />
      <div class="home_fpscard-row home_fpscard-row-center">
        <span
          class="home_hub-stat"
          title={strings.debug.triangles}
          aria-label={`${strings.debug.triangles} ${triangles()}`}
        >
          <IconTriangles size={16} />
          <span class="home_hub-value">{triangles()}</span>
        </span>
      </div>
    </div>
  )
}
