/**
 * 建镇总结弹框：一张纪念图位 + 镇况数字 + 已达成的里程碑与日期。
 * 升级成功立即弹；「继续经营」收起，目标条的「镇志」可再开。
 */
import { For, Show, createSignal, onCleanup, onMount } from 'solid-js'
import { DAYS_PER_SEASON } from '@src/game/core/balance'
import { calendarAt } from '@src/game/core/gameTime'
import type { ChronicleView, FoundedView } from '@src/game/driver'
import { strings } from '@src/strings'
import { formatResource } from '@src/game/core/resources'
import { IconCheck } from '@src/ui/icons'

/**
 * 建镇纪念图组：HomeView 在建镇那一拍随机抽一张，重开「镇志」沿用。
 * `黄昏河湾` 不在里面。
 */
const FOUND_TOWN_IMAGES = [
  '/images/found-town/01-day-town.webp',
  '/images/found-town/02-dawn-lake.webp',
  '/images/found-town/03-bright-day.webp',
  '/images/found-town/04-dusk-fire.webp',
  '/images/found-town/05-growth-panorama.webp',
  '/images/found-town/06-great-tent-day.webp',
  '/images/found-town/07-great-tent-dusk.webp',
  '/images/found-town/08-great-tent-relit.webp',
  '/images/found-town/09-great-tent-day-toned.webp',
  '/images/found-town/10-bright-day-toned.webp',
] as const

/** 随机抽一张纪念图 */
export function pickFoundTownImage(): string {
  return FOUND_TOWN_IMAGES[Math.floor(Math.random() * FOUND_TOWN_IMAGES.length)]
}

interface ReportPanelProps {
  readonly founded: FoundedView
  readonly chronicle: ChronicleView
  /** 镇名 */
  readonly name: string
  /** 纪念图：建镇那一拍随机抽定，重开镇志沿用 */
  readonly image: string
  readonly onClose: () => void
}

export function ReportPanel(props: ReportPanelProps) {
  let card!: HTMLDivElement
  const [imageFailed, setImageFailed] = createSignal(false)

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
    <div class="home_modal home_report" role="dialog" aria-modal="true" aria-label={strings.report.title}>
      <div class="home_modal-backdrop" onClick={() => props.onClose()} />
      <div class="home_modal-card home_report-card" ref={card} tabIndex={-1}>
        <div class="home_report-heading">
          <h2 class="save_slot-title">{strings.report.title}</h2>
          <span class="home_report-subtitle">{strings.report.subtitle(props.name)}</span>
        </div>
        <p class="home_report-date">
          {strings.report.founded(dateText(props.founded.at), props.founded.days)}
        </p>

        <Show
          when={!imageFailed()}
          fallback={
            <div class="home_report-photo home_report-photo-empty" role="img" aria-label={strings.report.placeholder}>
              {strings.report.placeholder}
            </div>
          }
        >
          <img
            class="home_report-photo"
            src={props.image}
            alt={strings.report.imageAlt}
            onError={() => setImageFailed(true)}
          />
        </Show>

        <div class="home_report-stats">
          <div class="home_report-stat">
            <span class="home_report-key">{strings.report.population}</span>
            <span class="home_report-value">
              {strings.report.populationValue(props.founded.population)}
            </span>
          </div>
          <div class="home_report-stat">
            <span class="home_report-key">{strings.report.trade}</span>
            <span class="home_report-value">
              {strings.report.tradeValue(formatResource(props.founded.tradeValue))}
            </span>
          </div>
          <div class="home_report-stat">
            <span class="home_report-key">{strings.report.festivals}</span>
            <span class="home_report-value">
              {strings.report.festivalsValue(props.founded.festivals)}
            </span>
          </div>
          <div class="home_report-stat">
            <span class="home_report-key">{strings.report.departures}</span>
            <span class="home_report-value">
              {strings.report.departuresValue(props.founded.departures)}
            </span>
          </div>
        </div>

        <div class="home_report-block home_report-buildings">
          <span class="home_report-head">{strings.report.buildings}</span>
          <ul class="home_report-chips">
            <For each={props.founded.buildings}>
              {(entry) => (
                <li class="home_report-chip">
                  {strings.report.buildingCount(strings.assets.buildings[entry.building], entry.count)}
                </li>
              )}
            </For>
          </ul>
        </div>

        <details class="home_report-milestones">
          <summary>
            <span>{strings.report.milestones}</span>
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
            {strings.report.continue}
          </button>
        </div>
      </div>
    </div>
  )
}
