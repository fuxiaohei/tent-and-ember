/**
 * 回启动页 modal：确认后写自动存档、拆场景回启动页。
 * 壳与读档弹窗同一套（backdrop + 卡片、Esc 收）；开着时游戏暂停由壳负责。
 */
import { onCleanup, onMount } from 'solid-js'
import { strings } from '@src/strings'

export interface ExitModalProps {
  readonly onConfirm: () => void
  readonly onClose: () => void
}

export function ExitModal(props: ExitModalProps) {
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

  return (
    <div class="home_modal" role="dialog" aria-modal="true" aria-label={strings.exit.title}>
      <div class="home_modal-backdrop" onClick={() => props.onClose()} />
      <div class="home_modal-card" ref={card} tabIndex={-1}>
        <h2 class="save_slot-title">{strings.exit.title}</h2>
        <div class="home_modal-confirm">
          <button
            type="button"
            class="save_slot-btn home_modal-btn-go"
            onClick={() => props.onConfirm()}
          >
            {strings.exit.confirm}
          </button>
          <button type="button" class="save_slot-btn" onClick={() => props.onClose()}>
            {strings.exit.stay}
          </button>
        </div>
      </div>
    </div>
  )
}
