/**
 * 目标条：时间栏与资源栏之间的一条按钮，始终写着下一个目标。
 * 整条是一颗按钮，点开正下方的镇志面板（与底部面板互斥，Esc 收起）；
 * 建镇后主行跟踪 AGE III 里程碑与建城进度，末尾镇志图标开建镇 / 建城总结弹框。
 */
import { Show } from 'solid-js'
import { DAY_GAME_SECONDS } from '@src/game/core/balance'
import type { ChronicleView, GoalView, PetitionView } from '@src/game/driver'
import { strings } from '@src/strings'
import { signedDelta } from '@src/strings/format'
import { IconChronicle, IconWish } from '@src/ui/icons'
import { ChroniclePanel } from '@src/pages/home/ChroniclePanel'
import { wishText } from '@src/pages/home/petitionText'

interface GoalBarProps {
  readonly goal: GoalView
  /** 当前纪元：收尾句按它选 */
  readonly age: number
  /** 已建镇：标题切 AGE III，末尾显示镇志 / 总结按钮 */
  readonly founded: boolean
  readonly chronicle: ChronicleView
  /** 这条愿望（还在等的那条）：第二行按它写 */
  readonly petition: PetitionView | null
  readonly open: boolean
  readonly onOpen: (open: boolean) => void
  /** 镇志图标：点开建镇总结弹框 */
  readonly onOpenReport: () => void
}

export function GoalBar(props: GoalBarProps) {
  /** 主行标题：建镇后换成 AGE III 标题 */
  const label = (): string =>
    props.founded ? strings.goals.age3.title : strings.goals.label

  /** 一句目标文字 */
  const text = (): string => {
    const goal = props.goal
    if (goal.kind === 'camp') return strings.goals.camp
    if (goal.kind === 'founded') return strings.goals.age3.done
    if (goal.kind === 'milestone') return strings.goals.name[goal.id]
    if (props.age >= 3) return strings.goals.age[3]
    return props.age >= 2 ? strings.goals.age[2] : strings.goals.age[1]
  }

  /** 进度读数，如 "12 / 16"：没有进度、目标不超过 1 时不显示 */
  const progressText = (): string | null => {
    const goal = props.goal
    if (goal.kind === 'camp' || goal.kind === 'founded') return null
    const progress = goal.progress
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

  /** 愿望第二行：只写还在等的那条 */
  const activeWish = (): PetitionView | null => {
    const info = props.petition
    return info !== null && info.result === null ? info : null
  }

  /** 愿望行的文案；没有愿望是 `null` */
  const wishLine = (): string | null => {
    const info = activeWish()
    return info === null
      ? null
      : strings.petition.want(
          info.name,
          wishText(info),
          strings.petition.left(Math.ceil(info.left / DAY_GAME_SECONDS)),
        )
  }

  return (
    <div class="home_goal">
      <div class="home_goal-pill">
        <button
          type="button"
          class="home_goal-btn"
          aria-expanded={props.open}
          aria-label={`${strings.goals.aria(text(), progressText(), xpOf())}${
            wishLine() === null ? '' : ` · ${wishLine()}`
          }`}
          onClick={() => props.onOpen(!props.open)}
        >
          <span class="home_goal-row">
            <span class="home_goal-label">{label()}</span>
            <span class="home_goal-text">{text()}</span>
            <Show when={progressText() !== null}>
              <span class="home_goal-progress">{progressText()}</span>
            </Show>
            <Show when={xpText() !== null}>
              <span class="home_goal-xp">{xpText()}</span>
            </Show>
          </span>
          <Show when={activeWish() !== null}>
            <span class="home_goal-petition">
              <IconWish size={15} />
              <span>{wishLine()}</span>
            </span>
          </Show>
        </button>
        <Show when={props.founded}>
          <button
            type="button"
            class="home_goal-report"
            aria-label={strings.goals.founded}
            title={strings.goals.founded}
            onClick={() => props.onOpenReport()}
          >
            <IconChronicle size={16} />
          </button>
        </Show>
      </div>
      <Show when={props.open}>
        <div class="home_goal-popups">
          <ChroniclePanel
            age={props.age}
            current={props.goal.kind === 'milestone' ? props.goal.id : null}
            entries={props.chronicle.entries}
            events={props.chronicle.events}
          />
        </div>
      </Show>
    </div>
  )
}
