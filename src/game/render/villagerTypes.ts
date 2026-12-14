/**
 * 村民层与场景之间共享的数据类型。
 */
import type { PlaceableBuilding, SiteStage } from '@src/game/core/construction'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { HomeCartProgress } from '@src/game/core/supplies'

/** 居民层要读的工地状态：世界快照里的 `sites` 直接传进来 */
export interface WorkSite {
  readonly coord: TileCoord
  readonly building: PlaceableBuilding
  readonly stage: SiteStage
  readonly working: boolean
  /** 生产建筑暂停：采集动作停下，推车的照旧把这一趟走完 */
  readonly paused: boolean
  /** 现在在不在这一座的工作时段里：工人出没按它，不跟全村作息 */
  readonly workNow: boolean
  /** 多格建筑的附属格：住址门口按主 → 附方位摆 */
  readonly annexes?: readonly TileCoord[]
  /** 建成的伐木场带采集读值：砍树动画跟这一格走，满仓就收工 */
  readonly harvest?: {
    readonly target: TileCoord | null
    readonly full: boolean
  }
  /** 建成的种植园：正在采哪一块田、场里有没有活 */
  readonly farm?: {
    readonly target: TileCoord | null
    readonly harvesting: boolean
  }
  /** 有车在路上：第二个工人推车往返仓储，进度由世界算 */
  readonly cart?: {
    readonly load: number
    readonly dest: TileCoord
    readonly phase: number
    readonly returning: boolean
  }
  /** 仓库送货小车当前路段：仓库小人推车逐户送货（货已结算，只是动画） */
  readonly supplyCart?: HomeCartProgress
}
