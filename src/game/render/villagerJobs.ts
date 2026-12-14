/**
 * 村民的上工 / 采集 / 推车 / 仓库待机：由工地状态决定走、等、敲、砍、进屋。
 *
 * 只改 Walker 的状态；门口与闲逛在 `villagerWander`，围欢在 `villagerFestival`。
 */
import { sameCoord, tileAt, type TileCoord } from '@src/game/core/hex/coords'
import { accessTileOf } from '@src/game/core/hex/coverage'
import { routeBetween, type RoadLink } from '@src/game/core/hex/roads'
import type { TileMap } from '@src/game/core/hex/tiles'
import type { MapProps } from '@src/game/core/hex/props'
import type { PlaceableBuilding } from '@src/game/core/construction'
import {
  fishingSpot,
  harvestSpot,
  harvestVillager,
  workerSpot,
  VILLAGER_WORK_SLOTS,
  type Villager,
} from '@src/game/core/villagers'
import { centerOf } from '@src/game/render/villagerMotion'
import { placeWalker, type Walker } from '@src/game/render/villagerWalker'
import {
  edgeSecondsOf,
  gatherPoseOf,
  harvestRoute,
  leaveSitePoint,
  targetsOf,
  workRoute,
} from '@src/game/render/villagerRoutes'
import type { WorkSite } from '@src/game/render/villagerTypes'

/** 建成后走进建筑的最后一小步 */
const ENTER_SECONDS = 0.45

export interface JobsDeps {
  readonly walkers: Map<number, Walker>
  sites(): readonly WorkSite[]
  roads(): readonly RoadLink[]
  stoneRoads(): boolean
  tiles(): TileMap
  props(): MapProps
  viewYaw(): number
  firstSync(): boolean
  doorPoint(
    walker: Walker,
    toward: { readonly x: number; readonly z: number },
  ): {
    readonly x: number
    readonly z: number
  }
  siteOf(coord: TileCoord | null): WorkSite | undefined
  spawn(villager: Villager): Walker
  swapTool(walker: Walker, action: 'build' | 'chop' | 'quarry' | 'fish' | 'harvest' | null): void
  detachCart(walker: Walker): void
  beginCart(walker: Walker): void
}

export function createJobsBehavior(deps: JobsDeps) {
  const { walkers, doorPoint, siteOf, spawn, swapTool, detachCart, beginCart } = deps
  /** 这一座的人和车站在哪一格：渔场立在水上，用岸边那一格 */
  const standTileOf = (coord: TileCoord): TileCoord => {
    const building = siteOf(coord)?.building
    return building === undefined ? coord : accessTileOf(coord, building, deps.tiles())
  }

  /** 到站：站到自己那一侧工位，敲不敲由 `working` 决定 */
  const arriveAtWork = (walker: Walker): void => {
    const site = siteOf(walker.workplace)
    if (site === undefined) {
      walker.mode = 'hidden'
      walker.group.visible = false
      return
    }
    const spot = workerSpot(walker.workSlot, standTileOf(site.coord), site.building)
    walker.mode = 'atWork'
    walker.route = []
    walker.at = null
    walker.x = spot.x
    walker.z = spot.z
    walker.yaw = spot.yaw
    placeWalker(walker)
    walker.mounted.setAction('build')
  }

  /** 走上路线上的下一格；最后一段直接奔自己的工位 */
  const beginRouteLeg = (walker: Walker): boolean => {
    const next = walker.route[walker.routeIndex]
    if (next === undefined) {
      arriveAtWork(walker)
      return false
    }
    const site = siteOf(walker.workplace)
    const last = walker.routeIndex === walker.route.length - 1
    walker.mode = 'toWork'
    walker.at = null
    walker.toSpot = null
    walker.timer = 0
    const previous = walker.route[walker.routeIndex - 1] ?? tileAt(walker.x, walker.z)
    walker.duration = edgeSecondsOf(previous, next, deps.roads(), deps.stoneRoads())
    walker.from = { x: walker.x, z: walker.z }
    if (last && site !== undefined) {
      const spot = workerSpot(walker.workSlot, standTileOf(site.coord), site.building)
      walker.to = { x: spot.x, z: spot.z }
    } else {
      walker.to = centerOf(next)
    }
    walker.group.visible = true
    walker.mounted.setAction('walk')
    return true
  }

  const beginRoute = (walker: Walker, home: TileCoord, target: TileCoord): void => {
    const start = tileAt(walker.x, walker.z)
    walker.route = workRoute(start, home, standTileOf(target), deps.roads(), deps.tiles())
    walker.routeIndex = 1
    // 从家里起步（夜里派工）：站到朝下一格那一侧的门口，人还没露面
    if (sameCoord(start, home)) {
      const next = walker.route[1]
      if (next !== undefined) {
        const at = doorPoint(walker, centerOf(next))
        walker.x = at.x
        walker.z = at.z
        walker.group.position.set(at.x, 0, at.z)
      }
    }
    beginRouteLeg(walker)
  }

  /** 建完：走一步进建筑，到了就藏起来 */
  const beginEnter = (walker: Walker): void => {
    const site = siteOf(walker.workplace)
    if (site === undefined) {
      walker.mode = 'gone'
      walker.group.visible = false
      return
    }
    walker.mode = 'enter'
    walker.from = { x: walker.x, z: walker.z }
    walker.to = centerOf(site.coord)
    walker.timer = 0
    walker.duration = ENTER_SECONDS
    walker.group.visible = true
    // 进屋就撂下家伙：建完的锤子、收工的斧子都不带进去
    walker.fishing = false
    swapTool(walker, null)
    walker.mounted.setAction('walk')
  }

  /** 推车路线：场子边缘 → 沿路 → 营地边缘，折线按格心连；路网 / 坐标变了才重算 */
  const cartPaths = new Map<string, readonly { readonly x: number; readonly z: number }[]>()
  /** 仓库送货小车的分段路线：两格中心之间沿路连 */
  const supplyPaths = new Map<string, readonly { readonly x: number; readonly z: number }[]>()

  const pathOf = (
    camp: TileCoord,
    base: TileCoord,
  ): readonly { readonly x: number; readonly z: number }[] => {
    const key = `${camp.col},${camp.row}|${base.col},${base.row}`
    const cached = cartPaths.get(key)
    if (cached !== undefined) return cached
    const line = routeBetween(camp, base, deps.roads(), deps.tiles())
    const start = leaveSitePoint(camp, centerOf(base))
    const end = leaveSitePoint(base, centerOf(camp))
    const middle = line.slice(1, -1).map((coord) => centerOf(coord))
    const points = [{ x: start.x, z: start.z }, ...middle, { x: end.x, z: end.z }]
    cartPaths.set(key, points)
    return points
  }

  /** 仓库送货小车一段路：起点格心 → 沿路 → 终点格心 */
  const supplyPathOf = (
    from: TileCoord,
    to: TileCoord,
  ): readonly { readonly x: number; readonly z: number }[] => {
    const key = `${from.col},${from.row}|${to.col},${to.row}`
    const cached = supplyPaths.get(key)
    if (cached !== undefined) return cached
    const line = routeBetween(from, to, deps.roads(), deps.tiles())
    const points = line.map((coord) => centerOf(coord))
    supplyPaths.set(key, points)
    return points
  }

  /** 走到采集位（或走回场子）就收尾：目标还在就开工，不在了就进屋 */
  const arriveAtHarvestPoint = (walker: Walker): void => {
    walker.route = []
    const target = walker.harvest
    if (target === null) {
      walker.mode = 'gone'
      walker.group.visible = false
      walker.returning = false
      swapTool(walker, null)
      return
    }
    const site = siteOf(walker.workplace)
    const pose = gatherPoseOf(site?.building ?? 'lumber-camp')
    const spot = harvestSpot(
      target,
      { x: walker.x, z: walker.z },
      targetsOf(target, site?.building ?? 'lumber-camp', deps.props()),
      deps.viewYaw(),
    )
    walker.mode = 'gather'
    walker.at = null
    walker.x = spot.x
    walker.z = spot.z
    walker.yaw = spot.yaw
    placeWalker(walker)
    walker.mounted.setAction(pose)
  }

  /** 走上采集路线的下一格；最后一段收到采集位（回家则收到场子格心） */
  const beginHarvestLeg = (walker: Walker): boolean => {
    const next = walker.route[walker.routeIndex]
    if (next === undefined) {
      arriveAtHarvestPoint(walker)
      return false
    }
    const last = walker.routeIndex === walker.route.length - 1
    walker.mode = 'toGather'
    walker.at = null
    walker.toSpot = null
    walker.timer = 0
    const previous = walker.route[walker.routeIndex - 1] ?? tileAt(walker.x, walker.z)
    walker.duration = edgeSecondsOf(previous, next, deps.roads(), deps.stoneRoads())
    walker.from = { x: walker.x, z: walker.z }
    if (last && walker.harvest !== null) {
      const site = siteOf(walker.workplace)
      const building = site?.building ?? 'lumber-camp'
      const spot = harvestSpot(
        walker.harvest,
        walker.from,
        targetsOf(walker.harvest, building, deps.props()),
        deps.viewYaw(),
      )
      walker.to = { x: spot.x, z: spot.z }
    } else {
      walker.to = centerOf(next)
    }
    walker.group.visible = true
    walker.mounted.setAction('walk')
    return true
  }

  /** 出门去采这一格：从屋里出来的先站到朝目标那一侧的场子边缘 */
  const beginHarvest = (walker: Walker, camp: TileCoord, target: TileCoord): void => {
    if (walker.mode === 'hidden' || walker.mode === 'gone' || walker.mode === 'enter') {
      const start = leaveSitePoint(camp, centerOf(target))
      walker.x = start.x
      walker.z = start.z
      walker.yaw = start.yaw
      placeWalker(walker)
    }
    walker.harvest = target
    walker.returning = false
    walker.fishing = false
    swapTool(walker, gatherPoseOf(siteOf(camp)?.building ?? 'lumber-camp'))
    walker.route = harvestRoute(tileAt(walker.x, walker.z), target, deps.roads(), deps.tiles())
    walker.routeIndex = 1
    beginHarvestLeg(walker)
  }

  /** 收工：从采集格沿路走回场子，进了场子那一格就藏起来 */
  const beginHarvestReturn = (walker: Walker, camp: TileCoord): void => {
    walker.harvest = null
    walker.returning = true
    walker.route = harvestRoute(tileAt(walker.x, walker.z), camp, deps.roads(), deps.tiles())
    walker.routeIndex = 1
    beginHarvestLeg(walker)
  }

  /** 渔场钓鱼位：站在栈桥面上朝开阔水面，两人左右各一档 */
  const standFishing = (walker: Walker, coord: TileCoord): void => {
    if (walker.mode === 'gather' && walker.fishing) return
    const shore = centerOf(accessTileOf(coord, 'fishery', deps.tiles()))
    const spot = fishingSpot(coord, shore)
    walker.mode = 'gather'
    walker.fishing = true
    walker.harvest = null
    walker.returning = false
    walker.route = []
    walker.routeIndex = 1
    walker.at = null
    walker.toSpot = null
    walker.x = spot.x
    walker.z = spot.z
    walker.yaw = spot.yaw
    placeWalker(walker)
    walker.group.visible = true
    swapTool(walker, 'fish')
    walker.mounted.setAction('fish')
  }

  /** 仓库工人：站在仓库边上的工位待机，空着手 */
  const standAtStaffPoint = (
    walker: Walker,
    coord: TileCoord,
    building: PlaceableBuilding,
  ): void => {
    if (walker.mode === 'staff') return
    const spot = workerSpot(walker.workSlot, standTileOf(coord), building)
    walker.mode = 'staff'
    walker.harvest = null
    walker.returning = false
    walker.route = []
    walker.routeIndex = 1
    walker.at = null
    walker.toSpot = null
    walker.x = spot.x
    walker.z = spot.z
    walker.yaw = spot.yaw
    placeWalker(walker)
    walker.group.visible = true
    swapTool(walker, null)
    walker.mounted.setAction('idle')
  }

  /** 渔场收工：栈桥外面没地方走，就在栈桥上"回屋" */
  const stopFishing = (walker: Walker): void => {
    if (walker.cart !== null) detachCart(walker)
    if (walker.mode === 'gone') return
    swapTool(walker, null)
    walker.mode = 'gone'
    walker.fishing = false
    walker.harvest = null
    walker.route = []
    walker.group.visible = false
  }

  /** 这个人在这一座工地上排第几：按上岗的 id 顺序分工位 */
  const workSlotOf = (crew: readonly Villager[], villager: Villager): number => {
    const index = crew.findIndex((member) => member.id === villager.id)
    return index < 0 ? 0 : index % VILLAGER_WORK_SLOTS
  }

  /** 工人的同步：先挂上家伙，然后按工地 / 采集状态走 / 等 / 敲 / 砍 / 进屋 */
  const syncWorker = (villager: Villager, villagers: readonly Villager[]): void => {
    const coord = villager.workplace
    if (coord === null) return
    let walker = walkers.get(villager.id)
    /** 载入后的第一帧：人早已到岗，摆到工位就地干活 */
    let arrived = false

    if (walker !== undefined && walker.workplace === null) {
      // 刚从闲人转成工人：只补一把锤子，人不用重挂
      swapTool(walker, 'build')
      // 还没出门就被派工：人还停在 spawn 的 (0,0)，先摆到自家门口再算上班路线
      if (walker.mode === 'hidden') {
        const start = doorPoint(walker, centerOf(coord))
        walker.x = start.x
        walker.z = start.z
        walker.group.position.set(walker.x, 0, walker.z)
      }
    } else if (walker === undefined) {
      walker = spawn(villager)
      swapTool(walker, 'build')
      if (deps.firstSync()) {
        arrived = true
      } else {
        // 运行中才出现的人（出生当帧就派了工）：仍从自家门口出门
        const start = doorPoint(walker, centerOf(coord))
        walker.x = start.x
        walker.z = start.z
        walker.group.position.set(walker.x, 0, walker.z)
      }
      walkers.set(villager.id, walker)
    }

    walker.workplace = coord
    const crew = villagers.filter(
      (member) => member.workplace !== null && sameCoord(member.workplace, coord),
    )
    walker.workSlot = workSlotOf(crew, villager)
    if (arrived) arriveAtWork(walker)

    // 围欢与散场路上不按工地状态改道：回建筑由散场流程走完，到岗后照常收工进屋
    if (walker.mode === 'fest' || walker.mode === 'festWalk' || walker.mode === 'toWork') return

    const site = siteOf(coord)
    // 渔场立在水上：采的湖在水里，人只站在栈桥上钓，不走采集路线
    if (site !== undefined && site.stage === 'finished' && site.building === 'fishery') {
      const harvester = harvestVillager(villagers, coord)
      const picked = harvester?.id === villager.id
      const carrier = harvester !== null && !picked && crew.length >= 2
      if (site.cart !== undefined && carrier) {
        if (walker.mode !== 'cart') beginCart(walker)
        return
      }
      // 只有捞鱼的那个人在栈桥上钓；车夫在屋里等，送完货回来也回屋。
      // 冬天冻住 / 湖里没鱼时没有目标，也收竿回屋。
      if (
        !picked ||
        !site.workNow ||
        site.paused ||
        site.harvest?.full === true ||
        site.harvest?.target == null
      ) {
        stopFishing(walker)
        return
      }
      standFishing(walker, coord)
      return
    }
    // 仓库没有采集：送货小车在外时当车夫；空闲时工作时段站边上待机，收工进屋
    if (site !== undefined && site.stage === 'finished' && site.building === 'warehouse') {
      if (site.supplyCart !== undefined) {
        if (walker.mode !== 'cart') beginCart(walker)
        return
      }
      if (walker.mode === 'cart') {
        detachCart(walker)
        walker.mode = 'hidden'
        walker.group.visible = false
      }
      if (!site.workNow) {
        if (walker.mode !== 'enter' && walker.mode !== 'gone') beginEnter(walker)
        return
      }
      standAtStaffPoint(walker, coord, 'warehouse')
      return
    }
    if (site !== undefined && site.stage === 'finished' && site.building === 'plantation') {
      const harvester = harvestVillager(villagers, coord)
      const picked = harvester?.id === villager.id
      const carrier = harvester !== null && !picked && crew.length >= 2
      if (site.cart !== undefined && carrier) {
        if (walker.mode !== 'cart') beginCart(walker)
        return
      }
      const target = site.farm?.target ?? null
      const working =
        !site.paused && site.workNow && target !== null && site.farm?.harvesting === true
      if (picked && working && target !== null) {
        const already = walker.mode === 'toGather' || walker.mode === 'gather'
        if (!already || !sameCoord(walker.harvest, target)) {
          beginHarvest(walker, coord, target)
        }
        return
      }
      if (walker.mode === 'toGather' || walker.mode === 'gather') {
        if (!walker.returning) beginHarvestReturn(walker, coord)
        return
      }
      if (!site.workNow) {
        if (walker.mode !== 'enter' && walker.mode !== 'gone') beginEnter(walker)
        return
      }
      if (walker.mode === 'cart') detachCart(walker)
      if (picked || carrier) standAtStaffPoint(walker, coord, 'plantation')
      return
    }
    if (site !== undefined && site.stage === 'finished') {
      const harvest = site.harvest
      const target = harvest?.target ?? null
      const working = !site.paused && site.workNow && target !== null && harvest?.full !== true
      const harvester = harvestVillager(villagers, coord)
      const picked = harvester?.id === villager.id
      // 两个工人里不砍树的那一个推车；只有一个人手时没人送
      const carrier = harvester !== null && !picked && crew.length >= 2
      if (site.cart !== undefined && carrier) {
        if (walker.mode !== 'cart') beginCart(walker)
        return
      }
      if (walker.mode === 'cart') {
        // 车回到场里了：撂下车，走一步进屋
        detachCart(walker)
        beginEnter(walker)
        return
      }
      if (picked && working && target !== null) {
        // 这一格砍完 / 换到下一格：从脚下重新算路，不回家
        const already = walker.mode === 'toGather' || walker.mode === 'gather'
        if (!already || !sameCoord(walker.harvest, target)) beginHarvest(walker, coord, target)
        return
      }
      // 收工（入夜 / 满仓 / 没得砍）：在外面就先沿路走回场子（只改道一次）
      if (walker.mode === 'toGather' || walker.mode === 'gather') {
        if (!walker.returning) beginHarvestReturn(walker, coord)
        return
      }
      if (walker.mode !== 'enter' && walker.mode !== 'gone') beginEnter(walker)
      return
    }
    if (walker.mode === 'hidden' || walker.mode === 'idle' || walker.mode === 'walk') {
      // 绕自家外圈要从**这个人自己的**住址起步：多座住址各绕各的
      beginRoute(walker, villager.home, coord)
    }
  }

  const clearPathCache = (): void => {
    cartPaths.clear()
    supplyPaths.clear()
  }

  return {
    clearPathCache,
    standTileOf,
    arriveAtWork,
    beginRouteLeg,
    beginRoute,
    beginEnter,
    pathOf,
    supplyPathOf,
    arriveAtHarvestPoint,
    beginHarvestLeg,
    beginHarvest,
    beginHarvestReturn,
    standFishing,
    standAtStaffPoint,
    stopFishing,
    workSlotOf,
    syncWorker,
  }
}
