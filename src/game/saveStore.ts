/**
 * 存档槽:localStorage 三个槽 —— 手动槽跟着 seed 走(同 seed 覆盖同槽),
 * 自动槽只归每日自动存档。解析 / 归槽规则在 `core/save`,这里只管读写;
 * 没有 / 坏了都当空槽。
 */
import {
  manualSlotFor,
  parseSave,
  serializeSave,
  type GameSave,
  type SaveSlot,
} from '@src/game/core/save'

const SLOT_KEYS: Record<SaveSlot, string> = {
  manual: 'tiny-town/save/manual',
  manual2: 'tiny-town/save/manual2',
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

/** 三个槽各读一份(载入列表用) */
export function readSaves(): Record<SaveSlot, GameSave | null> {
  return { manual: readSave('manual'), manual2: readSave('manual2'), auto: readSave('auto') }
}

/** 手动存档:按 seed 归槽写;失败(隐私模式 / 满)返回 false */
export function writeManualSave(save: GameSave): boolean {
  return writeSave(manualSlotFor(save, readSave('manual'), readSave('manual2')), save)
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
