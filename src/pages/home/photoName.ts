/**
 * 照片文件名与下载：`<镇名>-y<年>-<季>-d<日>.png`。
 * 镇名净化与存档导出同一套字符（`game/saveFile.ts`），季用 id，不随语种变。
 */

/** 拍照文件名：年 / 日不补零，空名回 `town` */
export function photoFileName(name: string, year: number, season: string, day: number): string {
  const clean = name.trim().replace(/[\\/:*?"<>|\s]+/g, '-') || 'town'
  return `${clean}-y${year}-${season}-d${day}.png`
}

/** 把这张照片存下来 */
export function downloadPhoto(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
