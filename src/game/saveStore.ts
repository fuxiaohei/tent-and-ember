/**
 * 存档槽:localStorage 两个槽 —— 手动槽被 Save 随时覆盖,自动槽只归每日自动存档。
 * 解析 / 序列化在 `core/save`,这里只管读写;没有 / 坏了都当空槽。
 */
import { parseSave, serializeSave, type GameSave } from '@src/game/core/save'

export type SaveSlot = 'manual' | 'auto'

const SLOT_KEYS: Record<SaveSlot, string> = {
  manual: 'tiny-town/save/manual',
  auto: 'tiny-town/save/auto',
}

export function readSave(slot: SaveSlot): GameSave | null {
  try {
    const raw = localStorage.getItem(SLOT_KEYS[slot])
    return raw === null ? null : parseSave(raw)
  } catch {
    return null
  }
}

/** 写槽;失败(隐私模式 / 满)返回 false */
export function writeSave(slot: SaveSlot, save: GameSave): boolean {
  try {
    localStorage.setItem(SLOT_KEYS[slot], serializeSave(save))
    return true
  } catch {
    return false
  }
}
