/**
 * 工地头顶的建造进度：外圈一道圆环（浅灰底 + 苔绿弧），中间一把来回抡的锤子。
 *
 * 进度来自世界读模型（`view().sites[].progress`），这里只负责画；
 * 锤子绕自身中心转，动画与游戏时间无关（暂停时也继续抡）。
 */
import { Show } from 'solid-js'
import { strings } from '@src/strings'
import { IconHammer } from '@src/ui/icons'

/** 画在 36×36 的 SVG 里：半径 15、描边 3，外沿正好落在框内 */
const RADIUS = 15
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

interface BuildProgressProps {
  /** 0~1，两段建造合起来算 */
  readonly progress: number
  readonly x: number
  readonly y: number
}

export function BuildProgress(props: BuildProgressProps) {
  return (
    <div
      class="home_progress"
      style={{ left: `${props.x}px`, top: `${props.y}px` }}
      role="progressbar"
      aria-label={strings.build.building}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(props.progress * 100)}
    >
      <span class="home_progress-ring" aria-hidden="true">
        <svg viewBox="0 0 36 36" width="36" height="36">
          <circle cx="18" cy="18" r={RADIUS} fill="none" stroke="#e4e4e7" stroke-width="3" />
          {/* 进度为 0 时不画弧：round 线帽会在 12 点留下一个点 */}
          <Show when={props.progress > 0.004}>
            <circle
              cx="18"
              cy="18"
              r={RADIUS}
              fill="none"
              stroke="#7f9c74"
              stroke-width="3"
              stroke-linecap="round"
              stroke-dasharray={`${props.progress * CIRCUMFERENCE} ${CIRCUMFERENCE}`}
              transform="rotate(-90 18 18)"
            />
          </Show>
        </svg>
        <span class="home_progress-hammer">
          <IconHammer size={18} />
        </span>
      </span>
    </div>
  )
}
