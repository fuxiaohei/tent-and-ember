/**
 * 存档文件的进出:导出下载 JSON、选本地 JSON 开局。
 * 浏览器 DOM 胶水;格式与校验在 `core/save`。
 */
import { parseSave, type GameSave, type SaveSlot } from '@src/game/core/save'

/** 下载这一槽的存档 JSON(缩进两格),文件名 `tent-and-ember-<槽名>-<地图名>.json` */
export function downloadSave(save: GameSave, slot: SaveSlot): void {
  const name = save.name.trim().replace(/[\\/:*?"<>|\s]+/g, '-') || 'save'
  const blob = new Blob([JSON.stringify(save, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `tent-and-ember-${slot}-${name}.json`
  link.click()
  URL.revokeObjectURL(url)
}

/**
 * 选一个本地 JSON 存档。
 * `undefined` = 取消选择;`null` = 坏档;否则是存档。
 */
export function pickLocalSave(): Promise<GameSave | null | undefined> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.onchange = () => {
      const file = input.files?.[0]
      if (file === undefined) {
        resolve(undefined)
        return
      }
      file.text().then((text) => resolve(parseSave(text)), () => resolve(null))
    }
    input.addEventListener('cancel', () => resolve(undefined))
    input.click()
  })
}
