/**
 * 启动页 New Game 的状态转移:种子、地图名字与地形档。
 * 只产数据,不碰 DOM。
 */
import type { TerrainKind } from '@src/game/core/balance'

export interface NewGameState {
  readonly seed: number
  readonly name: string
  /** 地形档 */
  readonly terrain: TerrainKind
}

/** 地图名字的长度上限(与地名词表的约束一致) */
export const MAP_NAME_MAX = 16

/** 掷一个随机种子(32 位) */
export function randomSeed(): number {
  return Math.floor(Math.random() * 0x1_0000_0000) >>> 0
}

/** 换种子:只动 seed,名字与地形档一字不动 */
export function refreshSeed(state: NewGameState, seed: number): NewGameState {
  return { seed, name: state.name, terrain: state.terrain }
}

/** 改名:截到 `MAP_NAME_MAX` 个字符 */
export function rename(state: NewGameState, name: string): NewGameState {
  return { seed: state.seed, name: name.slice(0, MAP_NAME_MAX), terrain: state.terrain }
}

/** 名字能不能开局:trim 后非空才算 */
export function hasName(state: NewGameState): boolean {
  return state.name.trim() !== ''
}
