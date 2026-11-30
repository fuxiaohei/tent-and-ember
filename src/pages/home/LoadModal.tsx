/**
 * 载入 modal:两个存档槽各一行,点 Load 进确认行,确认才换局。
 * 槽内容在打开时由壳读好传进来;这里只管展示与确认流。
 */
import { Show, createSignal, onCleanup, onMount, type JSX } from 'solid-js'
import { calendarAt, clockAt } from '@src/game/core/gameTime'
import { DAYS_PER_SEASON } from '@src/game/core/balance'
import type { GameSave } from '@src/game/core/save'
import { strings } from '@src/strings'

export interface LoadModalProps {
  readonly manual: GameSave | null
  readonly auto: GameSave | null
  readonly onLoad: (slot: 'manual' | 'auto') => void
  readonly onClose: () => void
}

export function LoadModal(props: LoadModalProps) {
  /** 进确认态的行:换行 / 取消都回普通态 */
  const [confirming, setConfirming] = createSignal<'manual' | 'auto' | null>(null)
  let card!: HTMLDivElement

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

  const dateTextOf = (save: GameSave): string => {
    const calendar = calendarAt(save.seconds)
    const clock = clockAt(save.seconds)
    return `${strings.timeline.calendarValue(
      strings.season.name[calendar.season],
      calendar.day,
      DAYS_PER_SEASON,
      calendar.year,
    )} · ${strings.timeline.clockValue(clock.hours, clock.minutes)}`
  }

  const row = (slot: 'manual' | 'auto', save: GameSave | null): JSX.Element => {
    const title = slot === 'manual' ? strings.save.slotManual : strings.save.slotAuto
    return (
      <div class="home_modal-row" classList={{ 'home_modal-row-empty': save === null }}>
        <div class="home_modal-info">
          <span class="home_modal-slot">{title}</span>
          <Show when={save !== null} fallback={<span class="home_modal-empty">{strings.save.empty}</span>}>
            <span class="home_modal-name">{save?.name}</span>
            <span class="home_modal-date">{save === null ? '' : dateTextOf(save)}</span>
          </Show>
        </div>
        <Show
          when={save !== null}
          fallback={
            <button type="button" class="home_modal-btn" disabled>
              {strings.save.loadAction}
            </button>
          }
        >
          <Show
            when={confirming() !== slot}
            fallback={
              <div class="home_modal-confirm">
                <span class="home_modal-hint">{strings.save.confirmHint}</span>
                <button
                  type="button"
                  class="home_modal-btn home_modal-btn-go"
                  onClick={() => props.onLoad(slot)}
                >
                  {strings.save.confirm}
                </button>
                <button
                  type="button"
                  class="home_modal-btn"
                  onClick={() => setConfirming(null)}
                >
                  {strings.save.cancel}
                </button>
              </div>
            }
          >
            <button
              type="button"
              class="home_modal-btn"
              onClick={() => setConfirming(slot)}
            >
              {strings.save.loadAction}
            </button>
          </Show>
        </Show>
      </div>
    )
  }

  return (
    <div class="home_modal" role="dialog" aria-modal="true" aria-label={strings.save.modalTitle}>
      <div class="home_modal-backdrop" onClick={() => props.onClose()} />
      <div class="home_modal-card" ref={card} tabIndex={-1}>
        <h2 class="home_modal-title">{strings.save.modalTitle}</h2>
        {row('manual', props.manual)}
        {row('auto', props.auto)}
      </div>
    </div>
  )
}
