/**
 * 商队的年度行程：春天 D2 10:00 从商队出现点进岛、走到市场边歇脚，出场当天 18:00 扎营，
 * 秋天 D4 16:00 收摊走回出现点消失。市场是春 / 夏落成的，落成次日 10:00 补一场（次日入秋不补）；秋 / 冬落成今年不来。
 *
 * 行程只存「年 + 出场时刻 + 落脚格 + 路线」，走到哪一步一律按游戏时刻现算 —— 读档不跳格，
 * 停暂停走都跟世界时钟一致。落脚格按「地图种子 + 年份」抽，同一年定死，年年可以不同。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import {
  CARAVAN_ARRIVE,
  CARAVAN_CAMP_HOUR,
  CARAVAN_DEPART,
  CARAVAN_TILE_GAME_SECONDS,
  DAY_GAME_SECONDS,
  DAYS_PER_SEASON,
} from '@src/game/core/balance'
import { siteCovers } from '@src/game/core/construction'
import { calendarAt } from '@src/game/core/gameTime'
import {
  neighbors,
  sameCoord,
  tileCenter,
  tileKey,
  type TileCoord,
} from '@src/game/core/hex/coords'
import { isWalkable } from '@src/game/core/hex/reach'
import type { TileMap } from '@src/game/core/hex/tiles'
import { fnv1a, hashUnit, mixSeed } from '@src/game/core/random'
import { SEASON_ORDER, type SeasonKind } from '@src/game/core/season'

/** 一次来访的行程：出场时刻与路线定死，走到哪一步按时刻现算 */
export interface CaravanTrip {
  readonly year: number
  /** 出场时刻（游戏秒）：常规春 D2 10:00，补场是落成次日 10:00 */
  readonly startAt: number
  /** 落脚格：市场边那一格 */
  readonly target: TileCoord
  /** 路线：出现点 → 落脚格的格子串（含两端） */
  readonly route: readonly TileCoord[]
}

/** 商队在场的四段：走去程 / 歇脚 / 扎营 / 走回程 */
export type CaravanStage = 'walking' | 'resting' | 'camped' | 'returning'

/** 某年某季某日某点的游戏总秒数 */
export function gameSecondsOf(
  year: number,
  season: SeasonKind,
  day: number,
  hour: number,
): number {
  const dayIndex =
    (year - 1) * SEASON_ORDER.length * DAYS_PER_SEASON +
    SEASON_ORDER.indexOf(season) * DAYS_PER_SEASON +
    (day - 1)
  return dayIndex * DAY_GAME_SECONDS + hour * 3600
}

/**
 * 这一年商队的出场时刻；`null` = 今年不来。
 * 春 D2 10:00 前落成的走常规场；春 / 夏落成但晚于出场的，落成次日 10:00 补一场（次日入秋就不补）；
 * 秋 / 冬落成今年不来。
 */
export function caravanStartAt(year: number, placedAt: number): number | null {
  const regular = gameSecondsOf(year, CARAVAN_ARRIVE.season, CARAVAN_ARRIVE.day, CARAVAN_ARRIVE.hour)
  const placed = calendarAt(placedAt)
  if (placed.year > year) return null
  if (placed.year < year || placedAt <= regular) return regular
  if (placed.season === 'autumn' || placed.season === 'winter') return null
  const makeup =
    Math.floor(placedAt / DAY_GAME_SECONDS) * DAY_GAME_SECONDS +
    DAY_GAME_SECONDS +
    CARAVAN_ARRIVE.hour * 3600
  // 商队只在春 / 夏进场：夏天最后一天落成的，次日已入秋，今年不补
  const season = calendarAt(makeup).season
  return season === 'spring' || season === 'summer' ? makeup : null
}

/** 一次行程走一趟能要多少游戏秒：按格数算，来回一样长 */
function walkSecondsOf(trip: CaravanTrip): number {
  return Math.max(trip.route.length - 1, 0) * CARAVAN_TILE_GAME_SECONDS
}

/** 扎营时刻：出场当天 18:00 */
function caravanCampAt(trip: CaravanTrip): number {
  return Math.floor(trip.startAt / DAY_GAME_SECONDS) * DAY_GAME_SECONDS + CARAVAN_CAMP_HOUR * 3600
}

/** 收摊时刻：秋 D4 16:00 */
export function caravanDepartAt(trip: CaravanTrip): number {
  return gameSecondsOf(trip.year, CARAVAN_DEPART.season, CARAVAN_DEPART.day, CARAVAN_DEPART.hour)
}

/** 回到出现点、整队消失的时刻 */
export function caravanEndAt(trip: CaravanTrip): number {
  return caravanDepartAt(trip) + walkSecondsOf(trip)
}

/**
 * 这一刻商队走到哪一段：出场后走去程 → 歇脚 → 扎营 → 收摊回程；两头都是空窗。
 * 18:00 还在路上就走到再扎营；进度去程涨、回程落，0~1。
 */
export function caravanVisitAt(
  seconds: number,
  trip: CaravanTrip,
): { readonly stage: CaravanStage; readonly progress: number } | null {
  const walk = walkSecondsOf(trip)
  const arriveAt = trip.startAt + walk
  const departAt = caravanDepartAt(trip)
  if (seconds < trip.startAt) return null
  if (seconds < arriveAt) {
    return { stage: 'walking', progress: walk > 0 ? (seconds - trip.startAt) / walk : 1 }
  }
  if (seconds < caravanCampAt(trip)) return { stage: 'resting', progress: 1 }
  if (seconds < departAt) return { stage: 'camped', progress: 1 }
  if (seconds < departAt + walk) {
    return { stage: 'returning', progress: 1 - (seconds - departAt) / (walk || 1) }
  }
  return null
}

/**
 * 落脚格：市场六邻里走得过、没被占的一格，按「地图种子 + 年份」抽 —— 同一年永远同一格，
 * 年年可以不同。六邻都站不下就退二环；二环也没有就回 `null`（今年在市场边上没处落脚）。
 * `taken` 是站着东西的格（田 / 旗标），`sites` 是工地（含附属格）：六邻本来不许盖建筑，
 * 田却可能长过来，退二环时工地也会进候选。
 */
export function caravanRestTileOf(
  market: TileCoord,
  tiles: TileMap,
  seed: number,
  year: number,
  taken: readonly TileCoord[] = [],
  sites: readonly { readonly coord: TileCoord; readonly annex?: TileCoord }[] = [],
): TileCoord | null {
  /** 距离恰为 distance 的一圈格子（BFS 第 N 层），按行 / 列序排 */
  const ring = (distance: number): TileCoord[] => {
    const seen = new Set<string>([tileKey(market)])
    let frontier = [market]
    for (let step = 0; step < distance; step++) {
      const next: TileCoord[] = []
      for (const cell of frontier) {
        for (const around of neighbors(cell.col, cell.row)) {
          const key = tileKey(around)
          if (seen.has(key)) continue
          seen.add(key)
          next.push(around)
        }
      }
      frontier = next
    }
    return frontier.sort((a, b) => a.row - b.row || a.col - b.col)
  }
  const eligible = (distance: number): TileCoord[] =>
    ring(distance).filter(
      (coord) =>
        isWalkable(tiles.get(coord)) &&
        !siteCovers(sites, coord) &&
        !taken.some((field) => sameCoord(field, coord)),
    )
  const near = eligible(1)
  const candidates = near.length > 0 ? near : eligible(2)
  if (candidates.length === 0) return null
  const unit = hashUnit(mixSeed(seed, year), fnv1a('caravan-rest'))
  return candidates[Math.floor(unit * candidates.length) % candidates.length]!
}

/**
 * 路线上的位置与朝向：`progress` 0~1 沿格心连线走，回程反着走。
 * 朝向按当地一段的走向给，转角不抹圆 —— 队形整体跟着转。
 */
export function caravanSpotOf(
  route: readonly TileCoord[],
  progress: number,
  returning: boolean,
): { readonly x: number; readonly z: number; readonly yaw: number } {
  const points = route.map((coord) => tileCenter(coord.col, coord.row))
  const first = points[0] ?? { x: 0, z: 0 }
  if (points.length < 2) return { x: first.x, z: first.z, yaw: 0 }
  const t = Math.min(Math.max(progress, 0), 1) * (points.length - 1)
  const index = Math.min(Math.floor(t), points.length - 2)
  const frac = t - index
  const a = points[index]!
  const b = points[index + 1]!
  const dx = returning ? a.x - b.x : b.x - a.x
  const dz = returning ? a.z - b.z : b.z - a.z
  return {
    x: a.x + (b.x - a.x) * frac,
    z: a.z + (b.z - a.z) * frac,
    yaw: Math.atan2(dx, dz),
  }
}
