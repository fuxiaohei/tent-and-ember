/**
 * 镇志面板：左栏是选中任务的介绍（默认当前任务），右栏是当前纪元的任务清单 —— 上一 age
 * 没达成的顺延排头，达成带日期、没达成带经验；标题计数与清单同源。挂在目标条正下方，由目标条开合。
 */
import { createSignal, For, Show } from 'solid-js'
import { DAYS_PER_SEASON, type MilestoneId } from '@src/game/core/balance'
import { chronicleListOf } from '@src/game/core/milestones'
import { calendarAt } from '@src/game/core/gameTime'
import type { ChronicleView } from '@src/game/driver'
import { strings } from '@src/strings'
import { signedDelta } from '@src/strings/format'
import { IconCheck } from '@src/ui/icons'

type ChronicleEntry = ChronicleView['entries'][number]

interface ChroniclePanelProps {
  /** 当前纪元：清单 = 它这一列 + 上一 age 的漏网顺延 */
  readonly age: number
  /** 当前任务（目标条那条）：左栏默认展示它，没有就清单第一条 */
  readonly current: MilestoneId | null
  /** 全部里程碑按表序，没达成的 `at` 是 null */
  readonly entries: ChronicleView['entries']
  /** 大事记：离乡 / 迁入，时间正序 */
  readonly events: ChronicleView['events']
}

export function ChroniclePanel(props: ChroniclePanelProps) {
  /** 清单：当前 age 全列 + 上一 age 漏网（顺延排头），选条见 `chronicleListOf` */
  const list = (): ChronicleView['entries'] => chronicleListOf(props.entries, props.age)
  /** 计数与清单同源 */
  const done = (): number => list().filter((entry) => entry.at !== null).length

  /** 左栏选中条：点选 → 当前任务 → 清单第一条 */
  const [selected, setSelected] = createSignal<MilestoneId | null>(null)
  const active = (): ChronicleEntry | null =>
    list().find((entry) => entry.id === (selected() ?? props.current)) ?? list()[0] ?? null

  /** 左栏三段：名字、状态（日期或经验）、介绍行 */
  const detail = (): { name: string; value: string; intro: readonly string[] } => {
    const entry = active()
    return entry === null
      ? { name: '', value: '', intro: [] }
      : {
          name: strings.goals.name[entry.id],
          value: entry.at !== null ? dateText(entry.at) : signedDelta(entry.xp),
          intro: strings.goals.intro[entry.id],
        }
  }

  /** 列名 = 当前纪元 */
  const label = (): string =>
    props.age >= 3
      ? strings.chronicle.age3
      : props.age >= 2
        ? strings.chronicle.age2
        : strings.chronicle.age1

  /** 达成日期，如 "Spring D2/5 · Y1" */
  const dateText = (at: number): string => {
    const calendar = calendarAt(at)
    return strings.timeline.calendarValue(
      strings.season.name[calendar.season],
      calendar.day,
      DAYS_PER_SEASON,
      calendar.year,
    )
  }

  return (
    <div class="home_chron" role="group" aria-label={strings.chronicle.title}>
      <div class="home_chron-title">
        {strings.chronicle.title} · {strings.chronicle.count(done(), list().length)}
      </div>
      <div class="home_chron-cols">
        <div class="home_chron-detail">
          <div class="home_chron-detail-head">
            <span class="home_chron-detail-name">{detail().name}</span>
            <span class="home_chron-detail-value">{detail().value}</span>
          </div>
          <For each={detail().intro}>
            {(line) => <p class="home_chron-detail-line">{line}</p>}
          </For>
        </div>
        <div class="home_chron-col">
          <div class="home_chron-head">{label()}</div>
          <ul class="home_chron-list">
            <For each={list()}>
              {(entry) => (
                <li>
                  <button
                    type="button"
                    class="home_chron-row"
                    classList={{
                      'home_chron-row-done': entry.at !== null,
                      'home_chron-row-selected': entry.id === active()?.id,
                    }}
                    aria-pressed={entry.id === active()?.id}
                    aria-label={`${strings.goals.name[entry.id]} ${
                      entry.at !== null ? strings.chronicle.done : strings.chronicle.pending
                    }`}
                    onClick={() => setSelected(entry.id)}
                  >
                    {entry.at !== null ? (
                      <IconCheck size={14} />
                    ) : (
                      <span class="home_chron-dot" aria-hidden="true" />
                    )}
                    <span class="home_chron-name">{strings.goals.name[entry.id]}</span>
                    <span class="home_chron-value">
                      {entry.at !== null ? dateText(entry.at) : signedDelta(entry.xp)}
                    </span>
                  </button>
                </li>
              )}
            </For>
          </ul>
          <Show when={props.events.length > 0}>
            <div>
              <div class="home_chron-head">{strings.chronicle.events}</div>
              <ul class="home_chron-list">
                <For each={props.events}>
                  {(entry) => (
                    <li class="home_chron-row home_chron-row-done">
                      <span class="home_chron-value">{dateText(entry.at)}</span>
                      <span class="home_chron-name">
                        {entry.type === 'departure'
                          ? strings.chronicle.departure(entry.name)
                          : strings.chronicle.arrival(entry.name)}
                      </span>
                    </li>
                  )}
                </For>
              </ul>
            </div>
          </Show>
        </div>
      </div>
    </div>
  )
}
