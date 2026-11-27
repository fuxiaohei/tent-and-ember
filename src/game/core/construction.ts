/**
 * 建造规则：哪一格能落营地、落下去之后画到哪一步、朝向是哪一档。
 *
 * 世界只存「哪一格、什么时候动工」；阶段由当前游戏时间现算，所以暂停自然冻住、
 * 倍率自然快进，不需要逐帧推进的系统。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import type { TileCoord } from '@src/game/core/hex/coords'
import type { BuildingId } from '@src/game/core/hex/specimens'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import type { TileInfo } from '@src/game/core/hex/tiles'
import { fnv1a, hashUnit, mixSeed } from '@src/game/core/random'

/** 地基 / 骨架各画多久：1× 下各 6 秒，换阶段看得清 */
export const CAMP_STAGE_SECONDS = 3600
/** 从动工到建成：两段 */
export const CAMP_BUILD_SECONDS = CAMP_STAGE_SECONDS * 2

/**
 * 这一版「放置」只造这一座：`placeCamp` 那一条命令、画面上的虚影都读它。
 * 往 BuildDock 加第二座时改这里，别在两边各写一遍 id。
 */
export const PLACEABLE_BUILDING: BuildingId = 'base-camp'

/** 工地上的三态：地基 → 立骨架 → 建成 */
export type SiteStage = 'foundation' | 'construction' | 'finished'

/** 建造过程的先后顺序：地基 → 骨架 → 建成 */
export const SITE_STAGES: readonly SiteStage[] = ['foundation', 'construction', 'finished']

/** 建筑朝向：六边形绕心转 60° 仍是同一块地，所以只有六档 */
export type BuildFacing = 0 | 1 | 2 | 3 | 4 | 5

/** 一档朝向转多少：60° */
export const FACING_YAW = Math.PI / 3

/** 一座建筑：记格子、哪一座、动工时刻；阶段全部派生 */
export interface BuildSite {
  readonly building: BuildingId
  readonly coord: TileCoord
  /** 动工时的游戏总秒数 */
  readonly startedAt: number
}

/** 不能落营地的原因（顺序即提示优先级：先看地，再看地上有什么，最后看占没占） */
export type CampBlock = 'outside' | 'water' | 'trees' | 'stones' | 'occupied'

/**
 * 这一格为什么不能落营地；能落返回 `null`。
 *
 * 看的是**看得见的东西**：树林 / 石滩的格子有树有石头，不能盖；水面、地图外、
 * 已经有营地（这一版只允许一座）都不能。
 */
export function campBuildBlock(tile: TileInfo | undefined, occupied: boolean): CampBlock | null {
  if (tile === undefined || !tile.inside) return 'outside'
  if (isWaterTerrain(tile.terrain)) return 'water'
  if (tile.element === 'dense-forest' || tile.element === 'sparse-forest') return 'trees'
  if (tile.element === 'many-stones' || tile.element === 'few-stones') return 'stones'
  if (occupied) return 'occupied'
  return null
}

/** 这一刻这一座画到哪一步了 */
export function stageAt(site: BuildSite, now: number): SiteStage {
  const elapsed = now - site.startedAt
  if (elapsed < CAMP_STAGE_SECONDS) return 'foundation'
  if (elapsed < CAMP_BUILD_SECONDS) return 'construction'
  return 'finished'
}

/** 这一刻建到几成：0~1，时钟回跳按 0 算，建成后钉在 1 */
export function progressAt(site: BuildSite, now: number): number {
  const elapsed = now - site.startedAt
  if (!(elapsed > 0)) return 0
  return Math.min(elapsed / CAMP_BUILD_SECONDS, 1)
}

/**
 * 这一格上的这一座朝哪边（0~5）：只由「格子 + 建筑」决定，与时间无关。
 * 虚影与落成后的建筑读同一个函数，所以落位前后朝向一致。
 */
export function facingAt(coord: TileCoord, building: BuildingId): BuildFacing {
  const unit = hashUnit(mixSeed(coord.col, coord.row), fnv1a(building))
  return (Math.floor(unit * 6) % 6) as BuildFacing
}

/** 朝向（0~5）→ 绕 y 轴的弧度 */
export function facingYaw(facing: BuildFacing): number {
  return facing * FACING_YAW
}
