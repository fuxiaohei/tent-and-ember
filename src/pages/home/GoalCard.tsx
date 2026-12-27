/**
 * 目标卡：本纪收口的四条勾着看，齐了「升营」亮 —— 点了开窗进下一纪。
 */
import { For } from 'solid-js'
import type { GoalId } from '@src/game/driver'
import { strings } from '@src/strings'
import { IconCheck } from '@src/ui/icons'

interface GoalCardProps {
  readonly goals: Readonly<Record<GoalId, boolean>>
  readonly canPromote: boolean
  readonly onPromote: () => void
}

/** 清单的摆序 */
const GOAL_ORDER: readonly GoalId[] = ['wood', 'stone', 'needs', 'crew']

export function GoalCard(props: GoalCardProps) {
  return (
    <div class="home_hub-card home_goals" role="status">
      <span class="home_goals-title">{strings.goals.title}</span>
      <For each={GOAL_ORDER}>
        {(id) => (
          <span class="home_goals-item" classList={{ 'home_goals-done': props.goals[id] }}>
            <i class="home_goals-mark" aria-hidden="true">
              <IconCheck size={13} />
            </i>
            {strings.goals[id]}
          </span>
        )}
      </For>
      <button
        type="button"
        class="home_goals-cta"
        disabled={!props.canPromote}
        onClick={props.onPromote}
      >
        {strings.goals.promote}
      </button>
    </div>
  )
}
