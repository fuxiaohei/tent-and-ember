/**
 * 镇志面板：列出还没走完的阶段 —— AGE I / II / III 的里程碑（达成带日期、没达成带经验），
 * 已达成的阶段归档进标题计数。挂在目标条正下方，由目标条开合。
 */
import { For, Show, type JSX } from 'solid-js'
import { DAYS_PER_SEASON } from '@src/game/core/balance'
import { calendarAt } from '@src/game/core/gameTime'
import type { ChronicleView } from '@src/game/driver'
import { strings } from '@src/strings'
import { signedDelta } from '@src/strings/format'
import { IconCheck } from '@src/ui/icons'

interface ChroniclePanelProps {
  /** 当前纪元：还没到的 AGE III 条目不参与计数与展示 */
  readonly age: number
  /** 全部里程碑按表序，没达成的 `at` 是 null */
  readonly entries: ChronicleView['entries']
  /** 大事记：离乡 / 迁入，时间正序 */
  readonly events: ChronicleView['events']
}

export function ChroniclePanel(props: ChroniclePanelProps) {
  /** 这一纪元的里程碑全达成没：达成就退出清单，归档进标题计数 */
  const ageDone = (age: number): boolean =>
    props.entries.filter((entry) => entry.age === age).every((entry) => entry.at !== null)

  /** AGE I / II 都走完了：清单可以开始展示 AGE III 条目 */
  const archived = (): boolean => ageDone(1) && ageDone(2)

  /** 当前纪元看得到的条目：AGE III 之前的建城条目只在 AGE III / 归档后进标题计数 */
  const visible = (): ChronicleView['entries'] =>
    props.entries.filter(
      (entry) =>
        entry.age <= Math.min(props.age, 3) ||
        (entry.age === 3 && (props.age >= 3 || archived())),
    )
  const done = (): number => visible().filter((entry) => entry.at !== null).length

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

  const column = (age: number, label: string): JSX.Element => (
    <div class="home_chron-col">
      <div class="home_chron-head">{label}</div>
      <ul class="home_chron-list">
        <For each={props.entries.filter((entry) => entry.age === age)}>
          {(entry) => (
            <li
              class="home_chron-row"
              classList={{ 'home_chron-row-done': entry.at !== null }}
              aria-label={`${strings.goals.name[entry.id]} ${
                entry.at !== null ? strings.chronicle.done : strings.chronicle.pending
              }`}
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
            </li>
          )}
        </For>
      </ul>
    </div>
  )

  return (
    <div class="home_chron" role="group" aria-label={strings.chronicle.title}>
      <div class="home_chron-title">
        {strings.chronicle.title} · {strings.chronicle.count(done(), visible().length)}
      </div>
      <div class="home_chron-cols">
        {ageDone(1) ? null : column(1, strings.chronicle.age1)}
        {ageDone(2) ? null : column(2, strings.chronicle.age2)}
        {(props.age >= 3 || archived()) && !ageDone(3)
          ? column(3, strings.chronicle.age3)
          : null}
      </div>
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
  )
}
