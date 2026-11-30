/**
 * 载入 modal:两个存档槽各一行,点 Load 进确认行,确认才换局。
 * 槽内容在打开时由壳读好传进来;这里只管展示与确认流。
 */
import { Show, createSignal, onCleanup, onMount, type JSX } from 'solid-js'
import type { GameSave } from '@src/game/core/save'
import { downloadSave } from '@src/game/saveFile'
import { strings } from '@src/strings'
import { SaveSlotRow } from '@src/ui/SaveSlotRow'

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

  const row = (slot: 'manual' | 'auto', save: GameSave | null): JSX.Element => (
    <SaveSlotRow slot={slot} save={save}>
      <Show
        when={save !== null}
        fallback={
          <button type="button" class="save_slot-btn" disabled>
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
                class="save_slot-btn home_modal-btn-go"
                onClick={() => props.onLoad(slot)}
              >
                {strings.save.confirm}
              </button>
              <button
                type="button"
                class="save_slot-btn"
                onClick={() => setConfirming(null)}
              >
                {strings.save.cancel}
              </button>
            </div>
          }
        >
          <div class="save_slot-actions">
            <button
              type="button"
              class="save_slot-btn"
              onClick={() => {
                if (save !== null) downloadSave(save, slot)
              }}
            >
              {strings.save.export}
            </button>
            <button type="button" class="save_slot-btn" onClick={() => setConfirming(slot)}>
              {strings.save.loadAction}
            </button>
          </div>
        </Show>
      </Show>
    </SaveSlotRow>
  )

  return (
    <div class="home_modal" role="dialog" aria-modal="true" aria-label={strings.save.modalTitle}>
      <div class="home_modal-backdrop" onClick={() => props.onClose()} />
      <div class="home_modal-card" ref={card} tabIndex={-1}>
        <h2 class="save_slot-title">{strings.save.modalTitle}</h2>
        {row('manual', props.manual)}
        {row('auto', props.auto)}
      </div>
    </div>
  )
}
