/**
 * 围欢：沿路走到节庆中心附近的站位，到位举手踊；散场由 `setFestival(null)` 另行处理。
 */
import { tileAt, type TileCoord } from '@src/game/core/hex/coords'
import { routeBetween, type RoadLink } from '@src/game/core/hex/roads'
import type { TileMap } from '@src/game/core/hex/tiles'
import { VILLAGER_WORK_WALK_MULTIPLIER } from '@src/game/core/balance'
import type { FestivalSpot } from '@src/game/core/hex/festivalTile'
import { advanceLane, centerOf, spotPoint } from '@src/game/render/villagerMotion'
import { edgeSecondsOf } from '@src/game/render/villagerRoutes'
import { placeWalker, type Walker } from '@src/game/render/villagerWalker'

export interface FestivalDeps {
  center(): TileCoord | null
  spots(): readonly FestivalSpot[]
  assign: Map<number, FestivalSpot>
  clock(): number
  roads(): readonly RoadLink[]
  stoneRoads(): boolean
  tiles(): TileMap
  swapTool(walker: Walker, action: 'build' | 'chop' | 'quarry' | 'fish' | 'harvest' | null): void
}

export function createFestivalBehavior(deps: FestivalDeps) {
  const { swapTool } = deps

  /** 这一场里他的站位 */
  const festivalSpotOf = (walker: Walker): FestivalSpot | undefined => {
    const assigned = deps.assign.get(walker.id)
    if (assigned !== undefined) return assigned
    const spot = deps.spots()[deps.assign.size]
    if (spot === undefined) return undefined
    deps.assign.set(walker.id, spot)
    return spot
  }

  /** 围欢路线的下一格；最后一段收到站位上，走完交回 `false` */
  const beginFestivalLeg = (walker: Walker, spot: FestivalSpot): boolean => {
    const point = spotPoint(spot.coord, spot.slot, walker.seed)
    const next = walker.route[walker.routeIndex]
    if (next === undefined) {
      // 到位就欢呼：举手踊到散场
      const center = centerOf(deps.center()!)
      walker.mode = 'fest'
      walker.x = point.x
      walker.z = point.z
      walker.yaw = Math.atan2(center.x - walker.x, center.z - walker.z)
      placeWalker(walker)
      walker.mounted.setAction('cheer')
      return false
    }
    walker.mode = 'festWalk'
    walker.timer = 0
    const previous = walker.route[walker.routeIndex - 1] ?? tileAt(walker.x, walker.z)
    walker.duration = edgeSecondsOf(previous, next, deps.roads(), deps.stoneRoads())
    walker.from = { x: walker.x, z: walker.z }
    walker.to = walker.routeIndex === walker.route.length - 1 ? point : centerOf(next)
    walker.group.visible = true
    walker.mounted.setAction('walk')
    return true
  }

  /** 围欢：沿路按上工的速度走到中心附近的站位；散场由 `setFestival(null)` 送回家 */
  const stepFestival = (walker: Walker, spot: FestivalSpot, seconds: number): void => {
    if (walker.mode !== 'fest' && walker.mode !== 'festWalk') {
      walker.at = null
      walker.toSpot = null
      walker.route = routeBetween(
        tileAt(walker.x, walker.z),
        spot.coord,
        deps.roads(),
        deps.tiles(),
      )
      walker.routeIndex = 1
      walker.fishing = false
      swapTool(walker, null)
      beginFestivalLeg(walker, spot)
    }
    if (walker.mode === 'festWalk') {
      const step = advanceLane(walker, seconds, () => 0)
      walker.yaw = step.yaw
      if (step.done) {
        walker.routeIndex += 1
        beginFestivalLeg(walker, spot)
      }
      placeWalker(walker)
      // 赶路的脚步跟上工同一个倍率
      walker.mounted.pose(deps.clock() * VILLAGER_WORK_WALK_MULTIPLIER + walker.phase)
      return
    }
    placeWalker(walker)
    walker.mounted.pose(deps.clock() + walker.phase)
  }

  return { festivalSpotOf, stepFestival }
}
