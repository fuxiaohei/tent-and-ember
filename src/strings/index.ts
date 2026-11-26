/**
 * 语种选择点：目前只有英文。将来加 zh.ts 后在这里按 locale 导出对应字典，
 * 组件只 import { strings }，不感知语种。
 */
export { en as strings } from '@src/strings/en'
export type { Strings } from '@src/strings/en'
