/**
 * 建城总结弹框：自动拍下的镇子照片 + 镇况数字 + 已达成的里程碑与日期。
 * 建城达成那一拍弹一次；收起后目标条的镇志按钮可再开。
 */
import { For, Show, onCleanup, onMount } from 'solid-js'
import { DAYS_PER_SEASON, DAY_GAME_SECONDS } from '@src/game/core/balance'
import { calendarAt } from '@src/game/core/gameTime'
import type { ChronicleView, FoundedView } from '@src/game/driver'
import { strings } from '@src/strings'
import { formatResource } from '@src/game/core/resources'
import { IconCheck } from '@src/ui/icons'

interface CityReportPanelProps {
  readonly founded: FoundedView
  /** 建城达成时刻 */
  readonly completedAt: number
  readonly chronicle: ChronicleView
  /** 镇名 */
  readonly name: string
  /** 自动拍下的镇子照片；这一局里没拍到是 null，显示占位块 */
  readonly image: string | null
  readonly onClose: () => void
}

export function CityReportPanel(props: CityReportPanelProps) {
  let card!: HTMLDivElement

  const dateText = (at: number): string => {
    const calendar = calendarAt(at)
    return strings.timeline.calendarValue(
      strings.season.name[calendar.season],
      calendar.day,
      DAYS_PER_SEASON,
      calendar.year,
    )
  }

  const achieved = (): ChronicleView['entries'] =>
    props.chronicle.entries.filter((entry) => entry.at !== null)

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      props.onClose()
    }
  }
  onMount(() => {
    window.addEventListener('keydown', onKeyDown)
    card.focus()
  })
  onCleanup(() => window.removeEventListener('keydown', onKeyDown))

  return (
    <div
      class="home_modal home_report"
      role="dialog"
      aria-modal="true"
      aria-label={strings.cityReport.title}
    >
      <div class="home_modal-backdrop" onClick={() => props.onClose()} />
      <div class="home_modal-card home_report-card" ref={card} tabIndex={-1}>
        <div class="home_report-heading">
          <h2 class="save_slot-title">{strings.cityReport.title}</h2>
          <span class="home_report-subtitle">{props.name}</span>
        </div>
        <p class="home_report-date">
          {strings.cityReport.completed(
            dateText(props.completedAt),
            Math.floor(props.completedAt / DAY_GAME_SECONDS) + 1,
          )}
        </p>

        <Show
          when={props.image !== null}
          fallback={
            <div
              class="home_report-photo home_report-photo-empty"
              role="img"
              aria-label={strings.cityReport.placeholder}
            >
              {strings.cityReport.placeholder}
            </div>
          }
        >
          <img class="home_report-photo" src={props.image!} alt={strings.cityReport.imageAlt} />
        </Show>

        <div class="home_report-stats">
          <div class="home_report-stat">
            <span class="home_report-key">{strings.cityReport.population}</span>
            <span class="home_report-value">
              {strings.cityReport.populationValue(props.founded.population)}
            </span>
          </div>
          <div class="home_report-stat">
            <span class="home_report-key">{strings.cityReport.trade}</span>
            <span class="home_report-value">
              {strings.cityReport.tradeValue(formatResource(props.founded.tradeValue))}
            </span>
          </div>
          <div class="home_report-stat">
            <span class="home_report-key">{strings.cityReport.festivals}</span>
            <span class="home_report-value">
              {strings.cityReport.festivalsValue(props.founded.festivals)}
            </span>
          </div>
          <div class="home_report-stat">
            <span class="home_report-key">{strings.cityReport.departures}</span>
            <span class="home_report-value">
              {strings.cityReport.departuresValue(props.founded.departures)}
            </span>
          </div>
        </div>

        <div class="home_report-block home_report-buildings">
          <span class="home_report-head">{strings.cityReport.buildings}</span>
          <ul class="home_report-chips">
            <For each={props.founded.buildings}>
              {(entry) => (
                <li class="home_report-chip">
                  {strings.cityReport.buildingCount(
                    strings.assets.buildings[entry.building],
                    entry.count,
                  )}
                </li>
              )}
            </For>
          </ul>
        </div>

        <details class="home_report-milestones">
          <summary>
            <span>{strings.cityReport.milestones}</span>
            <span class="home_report-count">
              {strings.chronicle.count(achieved().length, props.chronicle.entries.length)}
            </span>
          </summary>
          <ul class="home_report-list home_report-milestone-list">
            <For each={achieved()}>
              {(entry) => (
                <li class="home_report-row">
                  <span class="home_report-key">{strings.goals.name[entry.id]}</span>
                  <span class="home_report-value">{dateText(entry.at!)}</span>
                </li>
              )}
            </For>
          </ul>
        </details>

        <div class="home_modal-confirm">
          <button type="button" class="save_slot-btn home_modal-btn-go" onClick={() => props.onClose()}>
            <IconCheck size={16} />
            {strings.cityReport.continue}
          </button>
        </div>
      </div>
    </div>
  )
}
