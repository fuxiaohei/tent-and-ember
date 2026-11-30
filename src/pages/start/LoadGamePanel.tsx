/**
 * 启动页 Load Game 面板:存档两槽,点 Load 直接开局,不走确认;
 * 槽行带 Export 导出 JSON,底部 Load local 从本地 JSON 开局(不经槽)。
 * 槽内容由壳在打开时读好传进来;这里只管展示与回调。
 */
import { Show, createSignal } from 'solid-js'
import type { GameSave } from '@src/game/core/save'
import { downloadSave, pickLocalSave } from '@src/pages/start/saveFile'
import { strings } from '@src/strings'
import { SaveSlotRow } from '@src/ui/SaveSlotRow'

export interface LoadGamePanelProps {
  readonly manual: GameSave | null
  readonly auto: GameSave | null
  readonly onLoad: (slot: 'manual' | 'auto') => void
  /** 本地 JSON 开局:不经槽 */
  readonly onLoadSave: (save: GameSave) => void
}

function RowActions(props: {
  readonly slot: 'manual' | 'auto'
  readonly save: GameSave | null
  readonly onLoad: () => void
}) {
  return (
    <div class="save_slot-actions">
      <button
        type="button"
        class="save_slot-btn"
        disabled={props.save === null}
        onClick={() => {
          if (props.save !== null) downloadSave(props.save, props.slot)
        }}
      >
        {strings.save.export}
      </button>
      <button
        type="button"
        class="save_slot-btn"
        disabled={props.save === null}
        onClick={() => props.onLoad()}
      >
        {strings.save.loadAction}
      </button>
    </div>
  )
}

export function LoadGamePanel(props: LoadGamePanelProps) {
  /** 本地文件不是有效存档:红字提示,重新选时收起 */
  const [badFile, setBadFile] = createSignal(false)

  const handleLocal = async (): Promise<void> => {
    const save = await pickLocalSave()
    if (save === undefined) return
    if (save === null) {
      setBadFile(true)
      return
    }
    setBadFile(false)
    props.onLoadSave(save)
  }

  return (
    <div class="start_panel">
      <h2 class="save_slot-title">{strings.save.modalTitle}</h2>
      <SaveSlotRow slot="manual" save={props.manual}>
        <RowActions slot="manual" save={props.manual} onLoad={() => props.onLoad('manual')} />
      </SaveSlotRow>
      <SaveSlotRow slot="auto" save={props.auto}>
        <RowActions slot="auto" save={props.auto} onLoad={() => props.onLoad('auto')} />
      </SaveSlotRow>
      <button type="button" class="start_loadlocal" onClick={() => void handleLocal()}>
        {strings.save.loadLocal}
      </button>
      <Show when={badFile()}>
        <p class="start_loadlocal-hint" role="alert">
          {strings.save.badFile}
        </p>
      </Show>
    </div>
  )
}
