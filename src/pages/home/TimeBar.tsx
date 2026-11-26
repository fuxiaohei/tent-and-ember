/**
 * 左上角时间栏：游戏时钟。
 *
 * 时钟按 10 分钟整点显示；1× 下现实 1 秒跳一格。
 */
import type { GameClock } from '@src/game/core/gameTime'
import { strings } from '@src/strings'
import { IconClock } from '@src/ui/icons'

interface TimeBarProps {
  readonly clock: GameClock
}

export function TimeBar(props: TimeBarProps) {
  const clockText = (): string =>
    strings.timeline.clockValue(props.clock.hours, props.clock.minutes)

  return (
    <div class="home_time" role="group" aria-label={strings.timeline.label}>
      <span
        class="home_time-clock"
        title={strings.timeline.clock}
        aria-label={strings.timeline.clockAria(clockText())}
      >
        <IconClock size={16} />
        <span class="home_time-value">{clockText()}</span>
      </span>
    </div>
  )
}
