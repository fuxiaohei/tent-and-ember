/**
 * 启动页 Load Game 面板:存档两槽,点 Load 直接开局,不走确认。
 * 槽内容由壳在打开时读好传进来;这里只管展示与直载回调。
 */
import type { GameSave } from '@src/game/core/save'
import { strings } from '@src/strings'
import { SaveSlotRow } from '@src/ui/SaveSlotRow'

export interface LoadGamePanelProps {
  readonly manual: GameSave | null
  readonly auto: GameSave | null
  readonly onLoad: (slot: 'manual' | 'auto') => void
}

function LoadButton(props: { readonly save: GameSave | null; readonly onLoad: () => void }) {
  return (
    <button
      type="button"
      class="save_slot-btn"
      disabled={props.save === null}
      onClick={() => props.onLoad()}
    >
      {strings.save.loadAction}
    </button>
  )
}

export function LoadGamePanel(props: LoadGamePanelProps) {
  return (
    <div class="start_panel">
      <h2 class="save_slot-title">{strings.save.modalTitle}</h2>
      <SaveSlotRow slot="manual" save={props.manual}>
        <LoadButton save={props.manual} onLoad={() => props.onLoad('manual')} />
      </SaveSlotRow>
      <SaveSlotRow slot="auto" save={props.auto}>
        <LoadButton save={props.auto} onLoad={() => props.onLoad('auto')} />
      </SaveSlotRow>
    </div>
  )
}
