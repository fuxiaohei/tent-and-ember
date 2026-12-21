/**
 * 营地周围的居民：挂人、出门 / 闲逛 / 回家；分工之后沿路去工地、干活、进屋。
 * 伐木场建成后，白天留一个人在它正在采的那一格边上砍树；采完一格跟到下一格，
 * 入夜 / 满仓就回屋（这一层只做动画，采集本身由世界算）。
 *
 * 走位全在这一层算，不写世界 —— 人口 / 住址 / 工作地那些数据在 `Game/Villagers`。
 * 分工与到岗时刻由世界按路网算好，这里用同一条路线走，所以倍率下两边不会对不上。
 * 载入存档时已在岗的人直接站到工位，不从家重走通勤。
 * 工地状态（`working` / `stage`）由世界快照给：人到了、岗满了才出来敲。
 */
import { Group, type Scene } from 'three/webgpu'

import {
  VILLAGER_CART_WALK_MULTIPLIER,
  VILLAGER_WORK_WALK_MULTIPLIER,
} from '@src/game/core/balance'
import { sameCoord, tileAt, tileKey, type TileCoord } from '@src/game/core/hex/coords'

import { festivalSpotsOf, type FestivalSpot } from '@src/game/core/hex/festivalTile'
import { routeBetween, type RoadLink } from '@src/game/core/hex/roads'

import { isWalkable } from '@src/game/core/hex/reach'
import type { MapProps } from '@src/game/core/hex/props'
import type { TileMap } from '@src/game/core/hex/tiles'

import { type HomeSpots, type Villager } from '@src/game/core/villagers'

import { createBuildingShadowMaterial } from '@src/game/render/buildingMount'
import { createGuestLayer } from '@src/game/render/sceneGuests'
import { createWalkerKit, placeWalker, type Walker } from '@src/game/render/villagerWalker'
import type { WorkSite } from '@src/game/render/villagerTypes'
import { createWanderBehavior } from '@src/game/render/villagerWander'
import { createJobsBehavior } from '@src/game/render/villagerJobs'
import { createFestivalBehavior } from '@src/game/render/villagerFestival'
import type { GuestScene } from '@src/game/render/sceneGuests'
import { advanceLane, centerOf, spotPoint } from '@src/game/render/villagerMotion'
import { pathPointAt, workLaneOf } from '@src/game/render/villagerRoutes'
import { createVillagerBodyMaterial } from '@src/game/render/villagerMount'
import type { SceneTint } from '@src/game/render/treeMaterial'

/** 出门错峰（场景秒）：同一批人先后出来，不齐步涌出 */
/** 走路快慢的个性：同一跳长短不一，不整排同起同停 */
/** 走路时往一侧让开的幅度：同一条边上来回的人不叠在一起 */
/** 上工路线上的横向车道：两个工人一左一右，半路上不叠在一条线上 */
/** 门口并排的间距：四个人从门里出来时各占一条线 */
/** 伐木场出门点：离场子格心多远（站在帐篷外、朝目标那一侧） */
/** 背面开口：目标方向与门朝向的余弦小于它才从背面出来（开口半宽约 55°） */
/** 各自相位的盐：同一批人不同步 */
/** 住址没有空位时交回同一份空表 */

export type { WorkSite } from '@src/game/render/villagerTypes'
export type { GuestScene } from '@src/game/render/sceneGuests'

export interface VillagerLayer {
  /** 同步人名单、空位、作息与工地：多的人挂上、少的人拆掉，到点出门 / 回家，分工的去工地 */
  setVillagers(
    villagers: readonly Villager[],
    spots: readonly HomeSpots[],
    out: boolean,
    sites: readonly WorkSite[],
  ): void
  /** 最新路网：分工时按它算上班路线 */
  setRoads(roads: readonly RoadLink[]): void
  /** 石板路科技：路面上的路线走得更快 */
  setStoneRoads(stone: boolean): void
  /** 最新格子表：砍树 / 采石会改可走范围，路线兜底按新表算 */
  setTiles(tiles: TileMap): void
  /** 最新树表：砍树的人要对着目标格里的某棵树站 */
  setProps(props: MapProps): void
  /** 相机方位角：砍树的人站到树朝镜头那一侧，别被树冠挡住 */
  setViewYaw(yaw: number): void
  /** 推进走位与姿态（场景秒）；返回这一帧有没有动 */
  advance(seconds: number): boolean
  /** 挂着的人（按 id 排）：截图 / 测试读位姿用 */
  villagerGroups(): readonly Group[]
  /** 在场小人的实时位置：找人拾取与选中光环用；`visible` false = 在屋里 / 已收工 */
  villagerPoints(): readonly { id: number; x: number; z: number; visible: boolean }[]
  /** 围欢：今晚有节，人沿路聚到中心附近的站位（`null` 散场回家；`post` 是商队旗标格，不站人） */
  setFestival(center: TileCoord | null, post: TileCoord | null): void
  /**
   * 门外的客人：世界给进度与门口坐标，场景只摆位。
   * `null` = 人没了 —— `leaving` 为真就沿路走回入口点再拆（请回 / 超时），
   * 为假就地拆（收下，人转成镇民由 `setVillagers` 挂）。
   */
  setGuests(guests: GuestScene | null, leaving?: boolean): void
  dispose(): void
}

export interface VillagerLayerDeps {
  readonly scene: Scene
  readonly sceneTint: SceneTint
  /** 路网断了时的兜底：空地最短路 */
  readonly tiles: TileMap
}

export function createVillagerLayer(deps: VillagerLayerDeps): VillagerLayer {
  const { scene, sceneTint } = deps
  let tiles = deps.tiles
  const bodyMaterial = createVillagerBodyMaterial(sceneTint)
  const shadowMaterial = createBuildingShadowMaterial()
  const root = new Group()
  scene.add(root)

  const guestLayer = createGuestLayer({ root, bodyMaterial, shadowMaterial })
  const { spawn, drop, swapTool, beginCart, detachCart } = createWalkerKit({
    root,
    bodyMaterial,
    shadowMaterial,
  })

  const walkers = new Map<number, Walker>()
  const wander = createWanderBehavior({
    spotMap: () => spotMap,
    sites: () => sites,
    roads: () => roads,
    stoneRoads: () => stoneRoads,
    tiles: () => tiles,
  })
  const {
    siteOf,
    homeSpotsOf,
    doorPoint,
    beginWander,
    beginOut,
    stepOut,
    beginHome,
    beginGoHomeLeg,
    beginGoHome,
    settle,
  } = wander

  const jobs = createJobsBehavior({
    walkers,
    sites: () => sites,
    roads: () => roads,
    stoneRoads: () => stoneRoads,
    tiles: () => tiles,
    props: () => props,
    viewYaw: () => viewYaw,
    firstSync: () => firstSync,
    doorPoint,
    siteOf,
    spawn,
    swapTool,
    detachCart,
    beginCart,
  })
  const {
    clearPathCache,
    standTileOf,
    beginRouteLeg,
    beginEnter,
    pathOf,
    supplyPathOf,
    beginHarvestLeg,
    syncWorker,
  } = jobs
  let spots: readonly HomeSpots[] = []
  let spotMap = new Map<string, readonly TileCoord[]>()
  let sites: readonly WorkSite[] = []
  let roads: readonly RoadLink[] = []
  let stoneRoads = false
  /** 树表：换样张 / 采完一格时换一份引用，这里只读坐标 */
  let props: MapProps = { trees: [], rocks: [] }
  /** 相机方位角：决定砍树时站在树的哪一侧 */
  let viewYaw = 0
  /** 这一刻人该不该在外面：世界给的作息窗口 */
  let out = true
  /** 这一层刚建好、还没同步过：此时见到的工人都是载入存档时已在岗的人 */
  let firstSync = true
  /** 自己的一根时间轴：跟游戏倍率，暂停不走 */
  let clock = 0
  /** 围欢：今晚有节时的中心格（`null` = 没节） */
  let festivalCenter: TileCoord | null = null
  /** 这一场的站位表与各人分到的站位：先来后到，满了不入伙 */
  let festivalSpots: readonly FestivalSpot[] = []
  const festivalAssign = new Map<number, FestivalSpot>()

  const { festivalSpotOf, stepFestival } = createFestivalBehavior({
    center: () => festivalCenter,
    spots: () => festivalSpots,
    assign: festivalAssign,
    clock: () => clock,
    roads: () => roads,
    stoneRoads: () => stoneRoads,
    tiles: () => tiles,
    swapTool,
  })

  return {
    villagerGroups(): readonly Group[] {
      return [...walkers.values()].sort((a, b) => a.id - b.id).map((walker) => walker.group)
    },
    villagerPoints(): readonly { id: number; x: number; z: number; visible: boolean }[] {
      return [...walkers.values()]
        .sort((a, b) => a.id - b.id)
        .map((walker) => ({
          id: walker.id,
          x: walker.x,
          z: walker.z,
          visible: walker.mode !== 'hidden' && walker.mode !== 'gone',
        }))
    },
    setVillagers(villagers, nextSpots, nextOut, nextSites): void {
      const spotsChanged = nextSpots !== spots
      const outChanged = nextOut !== out
      if (spotsChanged) {
        spotMap = new Map(nextSpots.map((group) => [tileKey(group.home), group.spots]))
      }
      spots = nextSpots
      out = nextOut
      sites = nextSites

      const wanted = new Set(villagers.map((villager) => villager.id))
      for (const [id, walker] of walkers) {
        if (wanted.has(id)) continue
        drop(walker)
        walkers.delete(id)
      }

      for (const villager of villagers) {
        if (villager.workplace !== null) {
          syncWorker(villager, villagers)
          continue
        }

        let walker = walkers.get(villager.id)
        const demoted = walker !== undefined && walker.workplace !== null
        // 被调回闲人：摘工具，白天沿路走回自家，夜里直接回屋
        let goHomeFrom: TileCoord | null = null
        if (walker !== undefined && demoted) {
          const previous = walker.workplace
          swapTool(walker, null)
          if (walker.cart !== null) detachCart(walker)
          walker.workplace = null
          walker.harvest = null
          walker.returning = false
          walker.fishing = false
          const at = tileAt(walker.x, walker.z)
          // 渔场站在水上：从岸边接入格起步
          goHomeFrom = previous !== null && !isWalkable(tiles.get(at)) ? standTileOf(previous) : at
          if (goHomeFrom !== null && !sameCoord(goHomeFrom, at)) {
            const point = centerOf(goHomeFrom)
            walker.x = point.x
            walker.z = point.z
            placeWalker(walker)
          }
          walker.route = []
          walker.at = null
          walker.group.visible = false
        }

        // 自家门口没空位就不挂人：数据还在，只是不出来
        const around = homeSpotsOf(villager.home)
        if (around.length === 0) {
          if (walker !== undefined) {
            drop(walker)
            walkers.delete(villager.id)
          }
          continue
        }

        if (demoted && walker !== undefined) {
          if (out && goHomeFrom !== null) beginGoHome(walker, goHomeFrom)
          else {
            walker.mode = 'hidden'
            walker.group.visible = false
            if (out) beginOut(walker)
          }
          continue
        }

        if (walker === undefined) {
          const created = spawn(villager)
          walkers.set(villager.id, created)
          if (out) beginOut(created)
          continue
        }
        // 空位表变了：站着的 / 要去的那一格没了就退回第一格
        if (spotsChanged && walker.mode === 'idle' && walker.at !== null) {
          if (!around.some((coord) => sameCoord(coord, walker.at!))) settle(walker, around[0]!)
        }
        if (spotsChanged && walker.toSpot !== null && walker.mode === 'walk') {
          if (!around.some((coord) => sameCoord(coord, walker.toSpot))) settle(walker, around[0]!)
        }
        if (!(outChanged || spotsChanged)) continue
        // 到点：出门或者回家，路上的人直接改道
        if (out) {
          if (walker.mode === 'hidden' || (walker.mode === 'walk' && walker.toSpot === null)) {
            beginOut(walker)
          }
        } else if (walker.mode === 'idle' || (walker.mode === 'walk' && walker.toSpot !== null)) {
          beginHome(walker)
        }
      }
      firstSync = false
    },

    setRoads(next: readonly RoadLink[]): void {
      if (next === roads) return
      roads = next
      clearPathCache()
    },

    setStoneRoads(next: boolean): void {
      if (next === stoneRoads) return
      stoneRoads = next
      clearPathCache()
    },

    setTiles(next): void {
      if (next === tiles) return
      tiles = next
      clearPathCache()
    },

    setProps(next: MapProps): void {
      props = next
    },

    setViewYaw(next: number): void {
      viewYaw = next
    },

    setFestival(center, post) {
      if (sameCoord(center, festivalCenter)) return
      festivalCenter = center
      festivalAssign.clear()
      festivalSpots = center === null ? [] : festivalSpotsOf(center, tiles, sites, post)
      if (center === null) {
        // 散场：各回各的建筑 —— 工人沿路回场子、走到就进屋，闲人走回家
        for (const walker of walkers.values()) {
          if (walker.mode !== 'fest' && walker.mode !== 'festWalk') continue
          if (walker.workplace === null) {
            beginHome(walker)
            continue
          }
          swapTool(walker, 'build')
          walker.route = routeBetween(
            tileAt(walker.x, walker.z),
            standTileOf(walker.workplace),
            roads,
            tiles,
          )
          walker.routeIndex = 1
          beginRouteLeg(walker)
        }
      }
    },

    advance(seconds: number): boolean {
      if (seconds <= 0) return false
      clock += seconds
      const guestsMoved = guestLayer.advance(seconds, clock)
      if (walkers.size === 0) return guestsMoved
      let visible = false
      for (const walker of walkers.values()) {
        if (walker.mode === 'gone') continue

        // 围欢：今晚有节，有站位的人去中心那一圈（推车的跑完这一趟再说）
        if (festivalCenter !== null && walker.mode !== 'cart') {
          const spot = festivalSpotOf(walker)
          if (spot !== undefined) {
            stepFestival(walker, spot, seconds)
            visible = true
            continue
          }
        }

        // 工人：到站之后由工地状态决定露面 / 开敲 / 进屋
        if (walker.mode === 'atWork') {
          const site = siteOf(walker.workplace)
          if (site !== undefined && site.stage === 'finished') {
            beginEnter(walker)
          } else if (site?.working !== true) {
            // 停工的场子不露人；等开工闸的人站工位待机——藏起来再弹出会顿挫
            if (site === undefined || site.paused) {
              walker.group.visible = false
              continue
            }
            visible = true
            walker.group.visible = true
            placeWalker(walker)
            walker.mounted.setAction('idle')
            walker.mounted.pose(clock + walker.phase)
            continue
          } else {
            visible = true
            // 早到的人上一帧被藏起来了，动工这一刻要重新露出来
            walker.group.visible = true
            placeWalker(walker)
            walker.mounted.setAction('build')
            walker.mounted.pose(clock + walker.phase)
            continue
          }
        }

        // 推车的人：位置与朝向全按世界给的进度摆，场景不自己计时
        if (walker.mode === 'cart') {
          const site = siteOf(walker.workplace)
          const cart = site?.cart
          const supply = site?.supplyCart
          if (site === undefined || (cart === undefined && supply === undefined)) {
            detachCart(walker)
            walker.mode = 'hidden'
            walker.group.visible = false
            continue
          }
          const phase = supply?.phase ?? cart!.phase
          const returning = supply === undefined && cart!.returning
          let distance = 0
          if (supply?.waiting) {
            const point = centerOf(supply.to)
            walker.x = point.x
            walker.z = point.z
          } else {
            const route = supply !== undefined
              ? supplyPathOf(supply.from, supply.to)
              : pathOf(standTileOf(site.coord), cart!.dest)
            const point = pathPointAt(route, returning ? 1 - phase : phase)
            walker.x = point.x
            walker.z = point.z
            walker.yaw = returning ? point.yaw + Math.PI : point.yaw
            distance = point.length * (returning ? 1 + phase : phase)
          }
          placeWalker(walker)
          walker.group.visible = true
          visible = true
          walker.mounted.pose(supply?.waiting ? 0 : clock * VILLAGER_CART_WALK_MULTIPLIER + walker.phase, distance)
          continue
        }

        if (walker.mode === 'gather' || walker.mode === 'staff') {
          // 站定了就一直挥斧 / 待机：换格 / 收工由 `setVillagers` 改道
          visible = true
          walker.group.visible = true
          placeWalker(walker)
          walker.mounted.pose(clock + walker.phase)
          continue
        }

        // 在屋里等着出门：错峰到点才放出来
        if (walker.mode === 'hidden') {
          if (walker.exitDelay > 0) {
            walker.exitDelay -= seconds
            if (walker.exitDelay <= 0 && out && homeSpotsOf(walker.home).length > 0) {
              stepOut(walker)
              visible = true
            }
          }
          continue
        }
        visible = true
        let yaw = walker.yaw
        if (walker.mode === 'walk') {
          // 中段往一侧让开：两头仍落在各自的站位 / 门口上
          const step = advanceLane(walker, seconds, (t) => walker.lane * Math.sin(Math.PI * t))
          yaw = step.yaw
          if (step.done) {
            if (walker.toSpot === null) {
              // 到家：进屋，不再占场上的位置
              walker.mode = 'hidden'
              walker.group.visible = false
              continue
            }
            settle(walker, walker.toSpot)
          }
        } else if (walker.mode === 'backHome') {
          // 收工回家：车道同闲逛，走完一节接下一节
          const step = advanceLane(walker, seconds, (t) => walker.lane * Math.sin(Math.PI * t))
          yaw = step.yaw
          if (step.done) {
            walker.routeIndex += 1
            if (!beginGoHomeLeg(walker)) continue
          }
        } else if (walker.mode === 'toWork' || walker.mode === 'toGather') {
          // 各走各的车道；最后一段收到工位上，进站不突跳
          const step = advanceLane(
            walker,
            seconds,
            (t, last) => workLaneOf(walker.workSlot) * (last ? 1 - t : 1),
          )
          yaw = step.yaw
          if (step.done) {
            walker.routeIndex += 1
            const advanced =
              walker.mode === 'toGather' ? beginHarvestLeg(walker) : beginRouteLeg(walker)
            if (!advanced) continue
          }
        } else if (walker.mode === 'enter') {
          walker.timer += seconds
          const t = Math.min(1, walker.timer / walker.duration)
          walker.x = walker.from.x + (walker.to.x - walker.from.x) * t
          walker.z = walker.from.z + (walker.to.z - walker.from.z) * t
          if (t >= 1) {
            walker.mode = 'gone'
            walker.group.visible = false
            continue
          }
        } else if (walker.at !== null) {
          const point = spotPoint(walker.at, walker.slot, walker.seed)
          walker.x = point.x
          walker.z = point.z
          walker.timer -= seconds
          if (walker.timer <= 0) beginWander(walker)
        }
        placeWalker(walker, yaw)
        // 赶路时脚步也快一倍，不然脚底打滑
        const poseClock =
          walker.mode === 'toWork' || walker.mode === 'toGather'
            ? clock * VILLAGER_WORK_WALK_MULTIPLIER
            : clock
        walker.mounted.pose(poseClock + walker.phase)
      }
      return visible || guestsMoved
    },

    setGuests(next: GuestScene | null, leaving = false): void {
      guestLayer.set(next, leaving)
    },

    dispose(): void {
      for (const walker of walkers.values()) drop(walker)
      walkers.clear()
      guestLayer.dispose()
      scene.remove(root)
      bodyMaterial.dispose()
      shadowMaterial.dispose()
    },
  }
}
