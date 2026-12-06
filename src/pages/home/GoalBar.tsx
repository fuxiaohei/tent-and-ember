/**
 * 目标条：时间栏与资源栏之间的一条按钮，始终写着下一个目标。
 * 整条是一颗按钮，点开正下方的镇志面板（与底部面板互斥，Esc 收起）。
 */
import { Show } from 'solid-js'
import type { ChronicleView, GoalView } from '@src/game/driver'
import { strings } from '@src/strings'
import { signedDelta } from '@src/strings/format'
import { ChroniclePanel } from '@src/pages/home/ChroniclePanel'

interface GoalBarProps {
  readonly goal: GoalView
  /** 当前纪元：收尾句按它选 */
  readonly age: number
  readonly chronicle: ChronicleView
  readonly open: boolean
  readonly onOpen: (open: boolean) => void
}

export function GoalBar(props: GoalBarProps) {
  /** 一句目标文字 */
  const text = (): string => {
    const goal = props.goal
    if (goal.kind === 'camp') return strings.goals.camp
    if (goal.kind === 'milestone') return strings.goals.name[goal.id]
    return props.age >= 2 ? strings.goals.age[2] : strings.goals.age[1]
  }

  /** 进度读数，如 "12 / 16"：没有进度、目标不超过 1 时不显示 */
  const progressText = (): string | null => {
    const goal = props.goal
    const progress = goal.kind === 'camp' ? null : goal.progress
    return progress === null || progress.target <= 1
      ? null
      : `${progress.current} / ${progress.target}`
  }

  /** 里程碑给的经验：只有里程碑才有 */
  const xpOf = (): number | null => (props.goal.kind === 'milestone' ? props.goal.xp : null)

  /** 经验读数，如 "+4" */
  const xpText = (): string | null => {
    const xp = xpOf()
    return xp === null ? null : signedDelta(xp)
  }

  return (
    <div class="home_goal">
      <button
        type="button"
        class="home_goal-btn"
        aria-expanded={props.open}
        aria-label={strings.goals.aria(text(), progressText(), xpOf())}
        onClick={() => props.onOpen(!props.open)}
      >
        <span class="home_goal-label">{strings.goals.label}</span>
        <span class="home_goal-text">{text()}</span>
        <Show when={progressText() !== null}>
          <span class="home_goal-progress">{progressText()}</span>
        </Show>
        <Show when={xpText() !== null}>
          <span class="home_goal-xp">{xpText()}</span>
        </Show>
      </button>
      <Show when={props.open}>
        <div class="home_goal-popups">
          <ChroniclePanel entries={props.chronicle.entries} />
        </div>
      </Show>
    </div>
  )
}
