/**
 * 村民的闲逛与回家：出门错峰、站位圈、门口落点、收工回住址。
 *
 * 只改 Walker 的状态；层同步与工地行为在 `sceneVillagers` / `villagerJobs`。
 */
import { sameCoord, tileAt, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import type { RoadLink } from '@src/game/core/hex/roads'
import type { TileMap } from '@src/game/core/hex/tiles'
import {
  homeDoor,
  slotOffset,
  VILLAGER_DOOR_RADIUS,
  VILLAGER_SPOT_SLOTS,
  walkTargets,
} from '@src/game/core/villagers'
import { centerOf, spotPoint } from '@src/game/render/villagerMotion'
import { placeWalker } from '@src/game/render/villagerWalker'
import { edgeSecondsOf, homeRoute } from '@src/game/render/villagerRoutes'
import type { WorkSite } from '@src/game/render/villagerTypes'
import type { Walker } from '@src/game/render/villagerWalker'

/** 走路速度（世界单位 / 场景秒）：闲逛时相邻两格一跳一秒半上下，按人微差 */
const WALK_SPEED = 1.2
/** 到站歇多久（场景秒） */
const IDLE_MIN = 2
const IDLE_MAX = 10
/** 出门错峰（场景秒）：同一批人先后出来，不齐步涌出 */
const EXIT_DELAY_MAX = 2
/** 门口并排的间距：四个人从门里出来时各占一条线 */
const DOOR_GAP = 0.15
/** 背面开口：目标方向与门朝向的余弦小于它才从背面出来（开口半宽约 55°） */
const BACK_EXIT_COS = -0.5
/** 住址没有空位时交回同一份空表 */
const NO_SPOTS: readonly TileCoord[] = []

export interface WanderDeps {
  spotMap(): ReadonlyMap<string, readonly TileCoord[]>
  sites(): readonly WorkSite[]
  roads(): readonly RoadLink[]
  stoneRoads(): boolean
  tiles(): TileMap
}

export function createWanderBehavior(deps: WanderDeps) {
  const idleFor = (walker: Walker): number => IDLE_MIN + walker.rng() * (IDLE_MAX - IDLE_MIN)

  const siteOf = (coord: TileCoord | null): WorkSite | undefined =>
    coord === null ? undefined : deps.sites().find((site) => sameCoord(site.coord, coord))

  const homeSpotsOf = (home: TileCoord): readonly TileCoord[] =>
    deps.spotMap().get(tileKey(home)) ?? NO_SPOTS

  /**
   * 出门 / 回家的落点：目标在背面开口里就从背面出来，其余走正门。
   * 站位序号沿这一侧的边并排，再叠一点自己的车道。
   */
  const doorPoint = (
    walker: Walker,
    toward: { readonly x: number; readonly z: number },
  ): { readonly x: number; readonly z: number } => {
    const center = centerOf(walker.home)
    const site = siteOf(walker.home)
    const building = site?.building ?? 'base-camp'
    const door = homeDoor(walker.home, building, site?.annexes)
    const dxDoor = door.x - center.x
    const dzDoor = door.z - center.z
    const doorLength = Math.hypot(dxDoor, dzDoor) || 1
    const dx = toward.x - center.x
    const dz = toward.z - center.z
    const length = Math.hypot(dx, dz)
    const back = length > 0 && (dxDoor * dx + dzDoor * dz) / (doorLength * length) < BACK_EXIT_COS
    const ux = (back ? -dxDoor : dxDoor) / doorLength
    const uz = (back ? -dzDoor : dzDoor) / doorLength
    const side = (walker.slot - (VILLAGER_SPOT_SLOTS - 1) / 2) * DOOR_GAP + walker.lane * 0.5
    return {
      x: center.x + ux * VILLAGER_DOOR_RADIUS - uz * side,
      z: center.z + uz * VILLAGER_DOOR_RADIUS + ux * side,
    }
  }

  /** 从当前位置走到一点；`toSpot` 为 null = 回门口 */
  const beginWalk = (
    walker: Walker,
    to: { readonly x: number; readonly z: number },
    toSpot: TileCoord | null,
  ): void => {
    walker.mode = 'walk'
    walker.at = null
    walker.toSpot = toSpot
    walker.from = { x: walker.x, z: walker.z }
    walker.to = to
    walker.timer = 0
    walker.duration = Math.max(
      0.4,
      Math.hypot(to.x - walker.x, to.z - walker.z) / (WALK_SPEED * walker.pace),
    )
    walker.mounted.setAction('walk')
    walker.group.visible = true
  }

  /** 站在空位上歇够了：去相邻的另一个空位；没有相邻的就再歇一会儿 */
  const beginWander = (walker: Walker): void => {
    if (walker.at === null) return
    const options = walkTargets(homeSpotsOf(walker.home), walker.at)
    if (options.length === 0) {
      walker.timer = idleFor(walker)
      return
    }
    const target = options[Math.floor(walker.rng() * options.length)]!
    beginWalk(walker, spotPoint(target, walker.slot, walker.seed), target)
  }

  /** 该出门了：先在屋里错峰等一小会儿，到点由 `advance` 从门口放出来 */
  const beginOut = (walker: Walker): void => {
    walker.mode = 'hidden'
    walker.at = null
    walker.toSpot = null
    walker.group.visible = false
    walker.exitDelay = walker.rng() * EXIT_DELAY_MAX
  }

  /** 错峰到点：在朝空位那一侧的门口露面，走过去 */
  const stepOut = (walker: Walker): void => {
    walker.exitDelay = 0
    const spots = homeSpotsOf(walker.home)
    if (spots.length === 0) return
    const spot = spots[walker.slot % spots.length]!
    const target = spotPoint(spot, walker.slot, walker.seed)
    const start = doorPoint(walker, target)
    walker.x = start.x
    walker.z = start.z
    placeWalker(walker)
    beginWalk(walker, target, spot)
  }

  /** 回家：走回同一侧的门口，到了就藏起来 */
  const beginHome = (walker: Walker): void => {
    beginWalk(walker, doorPoint(walker, { x: walker.x, z: walker.z }), null)
  }

  /** 收工走回住址的下一格；走完了就进屋、白天再出来 */
  const beginGoHomeLeg = (walker: Walker): boolean => {
    const next = walker.route[walker.routeIndex]
    if (next === undefined) {
      walker.route = []
      walker.mode = 'hidden'
      walker.group.visible = false
      beginOut(walker)
      return false
    }
    walker.mode = 'backHome'
    walker.timer = 0
    const previous = walker.route[walker.routeIndex - 1] ?? tileAt(walker.x, walker.z)
    walker.duration = edgeSecondsOf(previous, next, deps.roads(), deps.stoneRoads())
    walker.from = { x: walker.x, z: walker.z }
    walker.to = centerOf(next)
    walker.group.visible = true
    walker.mounted.setAction('walk')
    return true
  }

  /** 被调回闲人：沿路从当前格走回自己的住址；渔场的桥面先收到岸边 */
  const beginGoHome = (walker: Walker, startTile: TileCoord): void => {
    walker.route = homeRoute(startTile, walker.home, deps.roads(), deps.tiles())
    walker.routeIndex = 1
    walker.at = null
    walker.toSpot = null
    if (walker.route.length < 2) {
      walker.mode = 'hidden'
      walker.group.visible = false
      beginOut(walker)
      return
    }
    beginGoHomeLeg(walker)
  }

  const settle = (walker: Walker, spot: TileCoord): void => {
    walker.mode = 'idle'
    walker.at = spot
    walker.toSpot = null
    walker.timer = idleFor(walker)
    walker.yaw = slotOffset(walker.slot, walker.seed).yaw
    walker.mounted.setAction('idle')
  }

  return {
    idleFor,
    siteOf,
    homeSpotsOf,
    doorPoint,
    beginWalk,
    beginWander,
    beginOut,
    stepOut,
    beginHome,
    beginGoHomeLeg,
    beginGoHome,
    settle,
  }
}
