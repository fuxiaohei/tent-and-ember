/**
 * 重新开始 modal：「是否重新开始游戏？」—— 保存并重新开始 / 直接重新开始 / 放弃。
 * 前两个都拆场景回启动页，只差写不写自动存档；壳与读档弹窗同一套（backdrop + 卡片、Esc 收），
 * 开着时游戏暂停由壳负责。
 */
import { onCleanup, onMount } from 'solid-js'
import { strings } from '@src/strings'
import { IconRestart, IconSave, IconX } from '@src/ui/icons'

export interface RestartModalProps {
  readonly onSaveRestart: () => void
  readonly onRestart: () => void
  readonly onClose: () => void
}

export function RestartModal(props: RestartModalProps) {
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
    <div class="home_modal" role="dialog" aria-modal="true" aria-label={strings.restart.title}>
      <div class="home_modal-backdrop" onClick={() => props.onClose()} />
      <div class="home_modal-card" ref={card} tabIndex={-1}>
        <h2 class="save_slot-title">{strings.restart.title}</h2>
        <div class="home_modal-confirm">
          <button
            type="button"
            class="save_slot-btn home_modal-btn-go"
            onClick={() => props.onSaveRestart()}
          >
            <IconSave size={16} />
            {strings.restart.saveRestart}
          </button>
          <button type="button" class="save_slot-btn" onClick={() => props.onRestart()}>
            <IconRestart size={16} />
            {strings.restart.restart}
          </button>
          <button type="button" class="save_slot-btn" onClick={() => props.onClose()}>
            <IconX size={16} />
            {strings.restart.cancel}
          </button>
        </div>
      </div>
    </div>
  )
}
