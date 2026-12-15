/**
 * 积雪覆盖：下雪天逐件给地图的树、石、铁矿盖雪（素材页「冬雪」档同一套盖法）。
 *
 * 雪量是「盖雪件数占总数的比例」，每游戏整点按天气步进（`stepSnowLevel`）；
 * 盖哪件不落名单 —— 每件摇一个带年份的确定性哈希序，`hash < 雪量` 就盖：
 * 同一年里盖哪件是固定的，换一年重新摇。生长中的幼林不参与。
 */
import { SNOW_ACCUM_PER_HOUR, SNOW_MAX, SNOW_MELT_PER_HOUR } from '@src/game/core/balance'
import { hashUnit, mixSeed } from '@src/game/core/random'

/** 参与盖雪的件种类：树 / 石 / 铁矿（黏土不参与） */
export type SnowCoverKind = 'tree' | 'rock' | 'iron'

/** 一件的盖雪判定点：世界位置与豁免标 */
export interface SnowCoverItem {
  readonly x: number
  readonly z: number
  /** 幼林标：生长中的小树不参与盖雪 */
  readonly young?: boolean
}

/** 盖雪上下文：地图种子、当前年份与雪量 */
export interface SnowCoverStamp {
  readonly seed: number
  readonly year: number
  readonly level: number
}

/** 摇号盐 */
const SNOW_SALT = 17491

const KIND_INDEX: Record<SnowCoverKind, number> = { tree: 0, rock: 1, iron: 2 }

/** 一个游戏整点的雪量步进：下雪积、其余天气化；下雪不化，封顶与归零都不越界 */
export function stepSnowLevel(level: number, snowing: boolean): number {
  if (snowing) return Math.min(SNOW_MAX, level + SNOW_ACCUM_PER_HOUR)
  return Math.max(0, level - SNOW_MELT_PER_HOUR)
}

/** 一件盖不盖雪：幼林不参与，其余按哈希序 < 雪量判（`hash == level` 不盖） */
export function snowCoveredAt(
  stamp: SnowCoverStamp,
  kind: SnowCoverKind,
  item: SnowCoverItem,
): boolean {
  if (item.young === true || stamp.level <= 0) return false
  const roll = hashUnit(
    mixSeed(
      stamp.seed,
      SNOW_SALT,
      stamp.year,
      KIND_INDEX[kind],
      Math.round(item.x * 256),
      Math.round(item.z * 256),
    ),
    SNOW_SALT,
  )
  return roll < stamp.level
}
