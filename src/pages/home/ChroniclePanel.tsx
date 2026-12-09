/**
 * 镇志面板：两列（AGE I / AGE II）列出全部里程碑，达成的带日期、没达成的带经验。
 * 挂在目标条正下方，由目标条开合。
 */
import { For, Show, type JSX } from 'solid-js'
import { DAYS_PER_SEASON } from '@src/game/core/balance'
import { calendarAt } from '@src/game/core/gameTime'
import type { ChronicleView } from '@src/game/driver'
import { strings } from '@src/strings'
import { signedDelta } from '@src/strings/format'
import { IconCheck } from '@src/ui/icons'

interface ChroniclePanelProps {
  /** 全部里程碑按表序，没达成的 `at` 是 null */
  readonly entries: ChronicleView['entries']
  /** 大事记：离乡 / 迁入，时间正序 */
  readonly events: ChronicleView['events']
}

export function ChroniclePanel(props: ChroniclePanelProps) {
  const done = (): number => props.entries.filter((entry) => entry.at !== null).length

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
        {strings.chronicle.title} · {strings.chronicle.count(done(), props.entries.length)}
      </div>
      <div class="home_chron-cols">
        {column(1, strings.chronicle.age1)}
        {column(2, strings.chronicle.age2)}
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
