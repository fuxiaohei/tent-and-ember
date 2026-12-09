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
import { Group, type BufferGeometry, type Scene } from 'three/webgpu'
import { clamp01 } from '@src/game/core/math'
import {
  GAME_SECONDS_PER_REAL_SECOND,
  VILLAGER_CART_WALK_MULTIPLIER,
  VILLAGER_TILE_GAME_SECONDS,
  VILLAGER_WORK_WALK_MULTIPLIER,
} from '@src/game/core/balance'
import type { PlaceableBuilding, SiteStage } from '@src/game/core/construction'
import {
  hexDistance,
  neighbors,
  sameCoord,
  tileAt,
  tileCenter,
  tileKey,
  type TileCoord,
} from '@src/game/core/hex/coords'
import { accessTileOf } from '@src/game/core/hex/coverage'
import { festivalSpotsOf, type FestivalSpot } from '@src/game/core/hex/festivalTile'
import { routeBetween, type RoadLink } from '@src/game/core/hex/roads'
import { buildVillagerCart, type VillagerCart } from '@src/game/models/villager/villagerCart'
import { isWalkable } from '@src/game/core/hex/reach'
import type { MapProps } from '@src/game/core/hex/props'
import type { TileMap } from '@src/game/core/hex/tiles'
import { hashUnit, mixSeed, mulberry32 } from '@src/game/core/random'
import {
  fishingSpot,
  homeDoor,
  homeRingWalk,
  harvestSpot,
  harvestVillager,
  slotOffset,
  VILLAGER_DOOR_RADIUS,
  VILLAGER_SPOT_SLOTS,
  VILLAGER_WORK_SLOTS,
  walkTargets,
  workerSpot,
  type HomeSpots,
  type Villager,
} from '@src/game/core/villagers'
import { buildVillagerGeometry } from '@src/game/models/villager/villagerModel'
import { villagerRecipe } from '@src/game/models/villager/villagerRecipe'
import { buildVillagerTool } from '@src/game/models/villager/villagerTool'
import { createBuildingShadowMaterial } from '@src/game/render/buildingMount'
import { createVillagerBodyMaterial, mountVillager } from '@src/game/render/villagerMount'
import type { SceneTint } from '@src/game/render/treeMaterial'

/** 走路速度（世界单位 / 场景秒）：闲逛时相邻两格一跳一秒半上下，按人微差 */
const WALK_SPEED = 1.2
/** 上工路线每走一格用多少场景秒：跟世界的到岗时间同一个来源，赶路比闲逛快 */
const EDGE_SECONDS =
  VILLAGER_TILE_GAME_SECONDS / GAME_SECONDS_PER_REAL_SECOND / VILLAGER_WORK_WALK_MULTIPLIER
/** 建成后走进建筑的最后一小步 */
const ENTER_SECONDS = 0.45
/** 到站歇多久（场景秒） */
const IDLE_MIN = 2
const IDLE_MAX = 10
/** 出门错峰（场景秒）：同一批人先后出来，不齐步涌出 */
const EXIT_DELAY_MAX = 2
/** 走路快慢的个性：同一跳长短不一，不整排同起同停 */
const PACE_MIN = 0.85
const PACE_MAX = 1.15
/** 走路时往一侧让开的幅度：同一条边上来回的人不叠在一起 */
const LANE = 0.12
/** 上工路线上的横向车道：两个工人一左一右，半路上不叠在一条线上 */
const WORK_LANE = 0.16
/** 门口并排的间距：四个人从门里出来时各占一条线 */
const DOOR_GAP = 0.15
/** 伐木场出门点：离场子格心多远（站在帐篷外、朝目标那一侧） */
const SITE_EXIT_RADIUS = 0.6
/** 背面开口：目标方向与门朝向的余弦小于它才从背面出来（开口半宽约 55°） */
const BACK_EXIT_COS = -0.5
/** 各自相位的盐：同一批人不同步 */
const WALK_SALT = 7717
const LANE_SALT = 8819
const PHASE_SALT = 9901
const PACE_SALT = 4451
/** 住址没有空位时交回同一份空表 */
const NO_SPOTS: readonly TileCoord[] = []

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
}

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

  /** 门外客人：世界给进度与门口坐标，场景只摆位 */
export interface GuestScene {
  readonly phase: 'walking' | 'waiting'
  /** 走到哪一步 0~1（`walking` 用） */
  readonly progress: number
  /** 入口点 → 中心的路线（含两端） */
  readonly route: readonly TileCoord[]
  /** 中心主格与门口世界坐标 */
  readonly center: TileCoord
  readonly door: { readonly x: number; readonly z: number }
  readonly people: readonly { readonly seed: number }[]
}

/** 门外客人：摆位由世界进度给；请回后沿路走回入口点再拆 */
interface Guest {
  readonly index: number
  readonly seed: number
  readonly group: Group
  readonly geometries: BufferGeometry[]
  readonly mounted: ReturnType<typeof mountVillager>
  /** 这一波的路线世界坐标（含两端）：折返也走它 */
  readonly points: readonly { readonly x: number; readonly z: number }[]
  /** 沿路线 0~1：走到中心是 1，请回往 0 走，走完拆 */
  phase: number
  leaving: boolean
  x: number
  z: number
  yaw: number
}

interface Walker {
  readonly id: number
  readonly seed: number
  /** 住址：营地或居住营地 */
  readonly home: TileCoord
  /** 圈上的第几个位置：同一格里的四个人各站一处，门口也按它排 */
  readonly slot: number
  /** 走路时往哪边让 */
  readonly lane: number
  /** 姿态相位：四个人不同步 */
  readonly phase: number
  readonly group: Group
  readonly geometries: BufferGeometry[]
  readonly mounted: ReturnType<typeof mountVillager>
  readonly rng: () => number
  /** hidden = 在屋里 / gone = 建完进屋；idle = 站在空位上；walk = 闲逛；
   *  backHome = 收工沿路回家；toWork / atWork / enter = 上工；
   *  toGather / gather = 去采集格 / 在采集格边上干活；staff = 站在仓库边上待机 */
  mode:
    | 'hidden'
    | 'idle'
    | 'walk'
    | 'backHome'
    | 'toWork'
    | 'atWork'
    | 'enter'
    | 'gone'
    | 'toGather'
    | 'gather'
    | 'cart'
    | 'staff'
    | 'fest'
    | 'festWalk'
  /** 站着的格子：在屋里时为 null */
  at: TileCoord | null
  /** 走到空位后站在哪儿；回门口时为 null */
  toSpot: TileCoord | null
  /** 这一段路的两头（世界坐标）与进度、时长 */
  from: { readonly x: number; readonly z: number }
  to: { readonly x: number; readonly z: number }
  /** 待机剩余 / 走路已走 / 进建筑已走（场景秒） */
  timer: number
  duration: number
  /** 出门倒计时（场景秒）：>0 时在屋里等着，到点从门口出来 */
  exitDelay: number
  /** 走路快慢的个性：同一批人每跳长短不一 */
  pace: number
  yaw: number
  /** 这一帧人在哪儿：回门口、改道时从这里接着走 */
  x: number
  z: number
  /** 工作地：null = 闲人 */
  workplace: TileCoord | null
  /** 工地上的第几个工位 */
  workSlot: number
  /** 上班路线（含起点）与当前走向第几个点 */
  route: readonly TileCoord[]
  routeIndex: number
  /** 手里那把家伙：派工挂上锤子 / 砍树换成斧子，调回闲人、进屋时摘掉 */
  tool: BufferGeometry | null
  /** 这一趟去砍哪一格（null = 正在走回去收工） */
  harvest: TileCoord | null
  /** 推车的几何：发车时挂上、回到场里摘掉 */
  cart: VillagerCart | null
  /** 正在往回走：收工路上不再重算路线，免得每帧把一段路重置 */
  returning: boolean
  /** 站在栈桥上钓鱼（`gather` 里的一种）：每次同步不重摆姿势、不重挂钓竿 */
  fishing: boolean
}

export interface VillagerLayerDeps {
  readonly scene: Scene
  readonly sceneTint: SceneTint
  /** 路网断了时的兜底：空地最短路 */
  readonly tiles: TileMap
}

/** 一格里的站位 → 世界坐标 */
function spotPoint(
  coord: TileCoord,
  slot: number,
  seed: number,
): { readonly x: number; readonly z: number } {
  const center = tileCenter(coord.col, coord.row)
  const offset = slotOffset(slot, seed)
  return { x: center.x + offset.x, z: center.z + offset.z }
}

/** 路线 `t`（0~1）那一段的位置与朝向：按段均分 */
function routePointAt(
  points: readonly { readonly x: number; readonly z: number }[],
  t: number,
): { readonly x: number; readonly z: number; readonly yaw: number } {
  const head = points[0] ?? { x: 0, z: 0 }
  if (points.length < 2) return { x: head.x, z: head.z, yaw: 0 }
  const scaled = Math.min(0.999999, Math.max(0, t)) * (points.length - 1)
  const at = Math.floor(scaled)
  const f = scaled - at
  const a = points[at]!
  const b = points[at + 1] ?? a
  return {
    x: a.x + (b.x - a.x) * f,
    z: a.z + (b.z - a.z) * f,
    yaw: Math.atan2(b.x - a.x, b.z - a.z),
  }
}

/** 格心 */
function centerOf(coord: TileCoord): { readonly x: number; readonly z: number } {
  const center = tileCenter(coord.col, coord.row)
  return { x: center.x, z: center.z }
}

/** 把这个人摆到当前走位（yaw 缺省用他自己的朝向） */
function placeWalker(walker: Walker, yaw = walker.yaw): void {
  walker.group.position.set(walker.x, 0, walker.z)
  walker.group.rotation.y = yaw
}

/**
 * 沿 `from → to` 走一小段，`sideOf` 给这一段的横向让位。
 * 交回走完没有与这一段的朝向；位置写回 walker，朝向由调用方决定何时落到 group 上。
 */
function advanceLane(
  walker: Walker,
  seconds: number,
  sideOf: (t: number, last: boolean) => number,
): { readonly done: boolean; readonly yaw: number } {
  walker.timer += seconds
  const t = Math.min(1, walker.timer / walker.duration)
  const dx = walker.to.x - walker.from.x
  const dz = walker.to.z - walker.from.z
  const length = Math.hypot(dx, dz) || 1
  const side = sideOf(t, walker.routeIndex === walker.route.length - 1)
  walker.x = walker.from.x + dx * t + (-dz / length) * side
  walker.z = walker.from.z + dz * t + (dx / length) * side
  return { done: t >= 1, yaw: Math.atan2(dx, dz) }
}

export function createVillagerLayer(deps: VillagerLayerDeps): VillagerLayer {
  const { scene, sceneTint } = deps
  let tiles = deps.tiles
  const bodyMaterial = createVillagerBodyMaterial(sceneTint)
  const shadowMaterial = createBuildingShadowMaterial()
  const root = new Group()
  scene.add(root)

  const walkers = new Map<number, Walker>()
  /** 门外的客人：走来 / 等答复 / 请回折返的小人 */
  let guests: Guest[] = []
  /** 请回折返的脚速：每场景秒走这么多路线进度 */
  const GUEST_LEAVE_RATE = 0.25
  let spots: readonly HomeSpots[] = []
  let spotMap = new Map<string, readonly TileCoord[]>()
  let sites: readonly WorkSite[] = []
  let roads: readonly RoadLink[] = []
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

  /** 这一场里他的站位 */
  const festivalSpotOf = (walker: Walker): FestivalSpot | undefined => {
    const assigned = festivalAssign.get(walker.id)
    if (assigned !== undefined) return assigned
    const spot = festivalSpots[festivalAssign.size]
    if (spot === undefined) return undefined
    festivalAssign.set(walker.id, spot)
    return spot
  }

  /** 围欢路线的下一格；最后一段收到站位上，走完交回 `false` */
  const beginFestivalLeg = (walker: Walker, spot: FestivalSpot): boolean => {
    const point = spotPoint(spot.coord, spot.slot, walker.seed)
    const next = walker.route[walker.routeIndex]
    if (next === undefined) {
      // 到位就欢呼：举手踊到散场
      const center = centerOf(festivalCenter!)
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
    walker.duration = EDGE_SECONDS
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
      walker.route = routeBetween(tileAt(walker.x, walker.z), spot.coord, roads, tiles)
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
      walker.mounted.pose(clock * VILLAGER_WORK_WALK_MULTIPLIER + walker.phase)
      return
    }
    placeWalker(walker)
    walker.mounted.pose(clock + walker.phase)
  }

  const idleFor = (walker: Walker): number => IDLE_MIN + walker.rng() * (IDLE_MAX - IDLE_MIN)

  const siteOf = (coord: TileCoord | null): WorkSite | undefined =>
    coord === null ? undefined : sites.find((site) => sameCoord(site.coord, coord))

  const homeSpotsOf = (home: TileCoord): readonly TileCoord[] =>
    spotMap.get(tileKey(home)) ?? NO_SPOTS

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
    const back =
      length > 0 && (dxDoor * dx + dzDoor * dz) / (doorLength * length) < BACK_EXIT_COS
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

  /** 收工回家走的路：沿路网从 `start` 回住址；路网断了就直连 */
  const homeRoute = (start: TileCoord, home: TileCoord): readonly TileCoord[] => {
    if (sameCoord(start, home)) return [home]
    const route = routeBetween(start, home, roads, tiles, false)
    return route.length > 0 ? route : [start, home]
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
    walker.duration = EDGE_SECONDS
    walker.from = { x: walker.x, z: walker.z }
    walker.to = centerOf(next)
    walker.group.visible = true
    walker.mounted.setAction('walk')
    return true
  }

  /** 被调回闲人：沿路从当前格走回自己的住址；渔场的桥面先收到岸边 */
  const beginGoHome = (walker: Walker, startTile: TileCoord): void => {
    walker.route = homeRoute(startTile, walker.home)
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

  const drop = (walker: Walker): void => {
    root.remove(walker.group)
    for (const geometry of walker.geometries) geometry.dispose()
  }

  const dropGuest = (guest: Guest): void => {
    root.remove(guest.group)
    for (const geometry of guest.geometries) geometry.dispose()
  }

  /** 门外客人挂一个小人：与 `spawn` 同一套素材，不进闲人名册 */
  const spawnGuest = (
    seed: number,
    index: number,
    points: readonly { readonly x: number; readonly z: number }[],
  ): Guest => {
    const group = new Group()
    group.visible = true
    root.add(group)
    const geometries: BufferGeometry[] = []
    const track = <T extends BufferGeometry>(geometry: T): T => {
      geometries.push(geometry)
      return geometry
    }
    const mounted = mountVillager(
      group,
      buildVillagerGeometry(villagerRecipe(seed)),
      bodyMaterial,
      shadowMaterial,
      { track },
    )
    return {
      index,
      seed,
      group,
      geometries,
      mounted,
      points,
      phase: 1,
      leaving: false,
      x: 0,
      z: 0,
      yaw: 0,
    }
  }

  /** 折返中的客人往入口点走，走完拆；返回这一帧动没动 */
  const advanceGuests = (seconds: number, clock: number): boolean => {
    if (!guests.some((guest) => guest.leaving)) return false
    for (const guest of guests) {
      if (!guest.leaving) continue
      guest.phase = Math.max(0, guest.phase - seconds * GUEST_LEAVE_RATE)
      const at = routePointAt(guest.points, guest.phase)
      guest.x = at.x
      guest.z = at.z
      guest.yaw = at.yaw + Math.PI
      guest.group.position.set(guest.x, 0, guest.z)
      guest.group.rotation.y = guest.yaw
      guest.mounted.setAction('walk')
      guest.mounted.pose(clock + guest.index)
    }
    const gone = guests.filter((guest) => guest.leaving && guest.phase <= 0)
    for (const guest of gone) dropGuest(guest)
    if (gone.length > 0) guests = guests.filter((guest) => !gone.includes(guest))
    return true
  }

  const spawn = (villager: Villager): Walker => {
    const group = new Group()
    group.position.set(0, 0, 0)
    group.visible = false
    root.add(group)
    const geometries: BufferGeometry[] = []
    const track = <T extends BufferGeometry>(geometry: T): T => {
      geometries.push(geometry)
      return geometry
    }
    const yaw = slotOffset(villager.id, villager.seed).yaw
    // 朝向只挂在 group 上：`mountVillager` 的 yaw 是给素材页那种不带 group 旋转的用法留的，
    // 这里再传一次会与逐帧写的 group.rotation 叠成两倍
    const mounted = mountVillager(
      group,
      buildVillagerGeometry(villagerRecipe(villager.seed)),
      bodyMaterial,
      shadowMaterial,
      { track },
    )
    group.rotation.y = yaw
    return {
      id: villager.id,
      seed: villager.seed,
      home: villager.home,
      slot: villager.id % VILLAGER_SPOT_SLOTS,
      lane: (hashUnit(villager.seed, LANE_SALT) - 0.5) * 2 * LANE,
      phase: hashUnit(villager.seed, PHASE_SALT) * Math.PI * 2,
      pace: PACE_MIN + hashUnit(villager.seed, PACE_SALT) * (PACE_MAX - PACE_MIN),
      group,
      geometries,
      mounted,
      rng: mulberry32(mixSeed(villager.seed, WALK_SALT)),
      mode: 'hidden',
      at: null,
      toSpot: null,
      from: { x: 0, z: 0 },
      to: { x: 0, z: 0 },
      timer: 0,
      duration: 1,
      exitDelay: 0,
      yaw,
      x: 0,
      z: 0,
      workplace: villager.workplace,
      workSlot: 0,
      route: [],
      routeIndex: 1,
      tool: null,
      harvest: null,
      returning: false,
      cart: null,
      fishing: false,
    }
  }

  /** 换手里的家伙：旧的摘下来释放，`action` 为空就空着手；几何归这一层管 */
  const swapTool = (
    walker: Walker,
    action: 'build' | 'chop' | 'quarry' | 'fish' | 'harvest' | null,
  ): void => {
    if (walker.tool !== null) {
      walker.mounted.setTool(null)
      const index = walker.geometries.indexOf(walker.tool)
      if (index >= 0) walker.geometries.splice(index, 1)
      walker.tool.dispose()
      walker.tool = null
    }
    if (action === null) return
    const geometry = buildVillagerTool(action)
    if (geometry === null) return
    walker.tool = geometry
    walker.geometries.push(geometry)
    walker.mounted.setTool(geometry)
  }

  /** 给推车的人挂上车；几何只有一份，摘下来时才释放 */
  const attachCart = (walker: Walker): void => {
    if (walker.cart !== null) return
    const cart = buildVillagerCart()
    walker.cart = cart
    walker.geometries.push(cart.body, cart.shadow)
    walker.mounted.setCart(cart)
    walker.mounted.setAction('cart')
  }

  /** 发车：撂下锤子挂上车，位置由 `advance` 按世界给的进度摆 */
  const beginCart = (walker: Walker): void => {
    swapTool(walker, null)
    attachCart(walker)
    walker.mode = 'cart'
    walker.at = null
    walker.route = []
    walker.group.visible = true
  }

  /** 车回到场里：把车摘掉并释放 */
  const detachCart = (walker: Walker): void => {
    if (walker.cart === null) return
    walker.mounted.setCart(null)
    for (const geometry of [walker.cart.body, walker.cart.shadow]) {
      const index = walker.geometries.indexOf(geometry)
      if (index >= 0) walker.geometries.splice(index, 1)
      geometry.dispose()
    }
    walker.cart = null
  }

  /**
   * 上班路线：脚下这一格 → 绕自家外圈 → 沿路到工地。
   * 住址那一格自己不走 —— 相邻两格的直线不穿帐篷，从家里起步也从朝下一格的那一侧出来。
   */
  const workRoute = (
    start: TileCoord,
    home: TileCoord,
    target: TileCoord,
  ): readonly TileCoord[] => {
    if (sameCoord(start, target)) return [start]
    const base = routeBetween(home, target, roads, tiles, false)
    if (base.length === 0) return [start, target]
    // 已经在家里：跳过格心，直接朝路上那一格走
    if (sameCoord(start, home)) return [start, ...base.slice(1)]
    const first = base[1]
    if (first === undefined) return [start, ...base]
    // 住址的邻格之间只走外圈，不从家里穿过去
    const ring = homeRingWalk(home, start, first, tiles)
    return ring.length > 0 ? [...ring, ...base.slice(2)] : [start, ...base]
  }

  /** 这一座的人和车站在哪一格：渔场立在水上，用岸边那一格 */
  const standTileOf = (coord: TileCoord): TileCoord => {
    const building = siteOf(coord)?.building
    return building === undefined ? coord : accessTileOf(coord, building, tiles)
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

  /** 工人走在路线的哪一侧：一左一右，两个工位各占一条车道 */
  const workLaneOf = (walker: Walker): number => (walker.workSlot === 0 ? -WORK_LANE : WORK_LANE)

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
    walker.duration = EDGE_SECONDS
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
    walker.route = workRoute(start, home, standTileOf(target))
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

  /** 伐木场出门点：场子格朝目标那一侧的边缘，人朝外（不穿帐篷） */
  const leaveSitePoint = (
    coord: TileCoord,
    toward: { readonly x: number; readonly z: number },
  ): { readonly x: number; readonly z: number; readonly yaw: number } => {
    const center = centerOf(coord)
    const dx = toward.x - center.x
    const dz = toward.z - center.z
    const length = Math.hypot(dx, dz) || 1
    const x = center.x + (dx / length) * SITE_EXIT_RADIUS
    const z = center.z + (dz / length) * SITE_EXIT_RADIUS
    return { x, z, yaw: Math.atan2(dx, dz) }
  }

  /** 推车路线：场子边缘 → 沿路 → 营地边缘，折线按格心连；路网 / 坐标变了才重算 */
  const cartPaths = new Map<string, readonly { readonly x: number; readonly z: number }[]>()

  const pathOf = (
    camp: TileCoord,
    base: TileCoord,
  ): readonly { readonly x: number; readonly z: number }[] => {
    const key = `${camp.col},${camp.row}|${base.col},${base.row}`
    const cached = cartPaths.get(key)
    if (cached !== undefined) return cached
    const line = routeBetween(camp, base, roads, tiles)
    const start = leaveSitePoint(camp, centerOf(base))
    const end = leaveSitePoint(base, centerOf(camp))
    const middle = line.slice(1, -1).map((coord) => centerOf(coord))
    const points = [{ x: start.x, z: start.z }, ...middle, { x: end.x, z: end.z }]
    cartPaths.set(key, points)
    return points
  }

  /** 折线上 `t` 处的位置与朝向（0 = 场子，1 = 营地） */
  const pathPointAt = (
    points: readonly { readonly x: number; readonly z: number }[],
    t: number,
  ): { readonly x: number; readonly z: number; readonly yaw: number } => {
    if (points.length < 2) {
      const only = points[0] ?? { x: 0, z: 0 }
      return { x: only.x, z: only.z, yaw: 0 }
    }
    const lengths: number[] = []
    let total = 0
    for (let index = 1; index < points.length; index++) {
      const length = Math.hypot(
        points[index]!.x - points[index - 1]!.x,
        points[index]!.z - points[index - 1]!.z,
      )
      lengths.push(length)
      total += length
    }
    let remaining = clamp01(t) * total
    for (let index = 0; index < lengths.length; index++) {
      const length = lengths[index]!
      if (remaining <= length || index === lengths.length - 1) {
        const a = points[index]!
        const b = points[index + 1]!
        const ratio = length > 0 ? Math.min(1, remaining / length) : 0
        return {
          x: a.x + (b.x - a.x) * ratio,
          z: a.z + (b.z - a.z) * ratio,
          yaw: Math.atan2(b.x - a.x, b.z - a.z),
        }
      }
      remaining -= length
    }
    const last = points[points.length - 1]!
    return { x: last.x, z: last.z, yaw: 0 }
  }

  /** 这一格里的树 / 石头：砍树对着树、采石对着石头 */
  const targetsOf = (
    coord: TileCoord,
    building: PlaceableBuilding,
  ): readonly { readonly x: number; readonly z: number }[] =>
    building === 'plantation'
      ? []
      : (building === 'quarry' ? props.rocks : props.trees).filter((item) =>
          sameCoord(item, coord),
        )

  /** 采集动作与手里的家伙：伐木场是斧子、采石场是镐、种植园是莓篓 */
  const gatherPoseOf = (
    building: PlaceableBuilding,
  ): 'chop' | 'quarry' | 'harvest' =>
    building === 'plantation' ? 'harvest' : building === 'quarry' ? 'quarry' : 'chop'

  /**
   * 采集目标格本身站不进去（林地格不算空地），路线先走到它旁边能站的一格，
   * 最后一段再从那儿迈到采集位上。
   */
  const approachTile = (target: TileCoord, from: TileCoord): TileCoord | null => {
    let picked: TileCoord | null = null
    let best = Infinity
    for (const next of neighbors(target.col, target.row)) {
      if (!isWalkable(tiles.get(next))) continue
      const distance = hexDistance(from, next)
      if (distance < best) {
        picked = next
        best = distance
      }
    }
    return picked
  }

  /** 采集路线：先走土路，再退最短空地，实在没路就直连 */
  const harvestRoute = (start: TileCoord, target: TileCoord): readonly TileCoord[] => {
    if (sameCoord(start, target)) return [start]
    const goal = isWalkable(tiles.get(target))
      ? target
      : (approachTile(target, start) ?? target)
    const path = routeBetween(start, goal, roads, tiles)
    return sameCoord(path[path.length - 1]!, target) ? path : [...path, target]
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
      targetsOf(target, site?.building ?? 'lumber-camp'),
      viewYaw,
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
    walker.duration = EDGE_SECONDS
    walker.from = { x: walker.x, z: walker.z }
    if (last && walker.harvest !== null) {
      const site = siteOf(walker.workplace)
      const building = site?.building ?? 'lumber-camp'
      const spot = harvestSpot(
        walker.harvest,
        walker.from,
        targetsOf(walker.harvest, building),
        viewYaw,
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
    walker.route = harvestRoute(tileAt(walker.x, walker.z), target)
    walker.routeIndex = 1
    beginHarvestLeg(walker)
  }

  /** 收工：从采集格沿路走回场子，进了场子那一格就藏起来 */
  const beginHarvestReturn = (walker: Walker, camp: TileCoord): void => {
    walker.harvest = null
    walker.returning = true
    walker.route = harvestRoute(tileAt(walker.x, walker.z), camp)
    walker.routeIndex = 1
    beginHarvestLeg(walker)
  }

  /** 渔场钓鱼位：站在栈桥面上朝开阔水面，两人左右各一档 */
  const standFishing = (walker: Walker, coord: TileCoord): void => {
    if (walker.mode === 'gather' && walker.fishing) return
    const shore = centerOf(accessTileOf(coord, 'fishery', tiles))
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
      if (firstSync) {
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
    // 仓库没有采集：工作时段站在边上待机，收工进屋
    if (site !== undefined && site.stage === 'finished' && site.building === 'warehouse') {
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
      const working = !site.paused && site.workNow && target !== null && site.farm?.harvesting === true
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

  return {
    villagerGroups(): readonly Group[] {
      return [...walkers.values()]
        .sort((a, b) => a.id - b.id)
        .map((walker) => walker.group)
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
          goHomeFrom =
            previous !== null && !isWalkable(tiles.get(at)) ? standTileOf(previous) : at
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
      cartPaths.clear()
    },

    setTiles(next): void {
      if (next === tiles) return
      tiles = next
      cartPaths.clear()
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
      const guestsMoved = advanceGuests(seconds, clock)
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
            walker.group.visible = false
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
          if (site === undefined || cart === undefined) {
            detachCart(walker)
            walker.mode = 'hidden'
            walker.group.visible = false
            continue
          }
          const point = pathPointAt(
            pathOf(standTileOf(site.coord), cart.dest),
            cart.returning ? 1 - cart.phase : cart.phase,
          )
          walker.x = point.x
          walker.z = point.z
          walker.yaw = cart.returning ? point.yaw + Math.PI : point.yaw
          placeWalker(walker)
          walker.group.visible = true
          visible = true
          walker.mounted.pose(clock * VILLAGER_CART_WALK_MULTIPLIER + walker.phase)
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
          const step = advanceLane(walker, seconds, (t, last) =>
            workLaneOf(walker) * (last ? 1 - t : 1),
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
      if (next === null) {
        for (const guest of guests) {
          if (leaving) {
            guest.leaving = true
          } else {
            dropGuest(guest)
          }
        }
        if (!leaving) guests = []
        return
      }
      const points = next.route.map((coord) => centerOf(coord))
      const center = centerOf(next.center)
      const outLength = Math.hypot(next.door.x - center.x, next.door.z - center.z) || 1
      const outX = (next.door.x - center.x) / outLength
      const outZ = (next.door.z - center.z) / outLength
      // 人数对齐只看还在场的：折返中的自会走完拆掉，不占新人的位
      const staying = guests.filter((guest) => !guest.leaving)
      for (const guest of staying.slice(next.people.length)) dropGuest(guest)
      const dropped = new Set(staying.slice(next.people.length))
      guests = guests.filter((guest) => !dropped.has(guest))
      while (guests.filter((guest) => !guest.leaving).length < next.people.length) {
        const index = guests.filter((guest) => !guest.leaving).length
        guests.push(spawnGuest(next.people[index]!.seed, index, points))
      }
      for (const guest of guests) {
        if (guest.leaving) continue
        if (next.phase === 'walking') {
          // 一列纵队拉点距离，免得叠成一个人
          const at = routePointAt(points, Math.max(0, next.progress - guest.index * 0.03))
          guest.x = at.x
          guest.z = at.z
          guest.yaw = at.yaw
          guest.mounted.setAction('walk')
        } else {
          // 门口沿出向散开站定，面朝中心
          const side =
            (guest.index % 2 === 0 ? 1 : -1) * (0.35 + Math.floor(guest.index / 2) * 0.3)
          guest.x = next.door.x + outX * (0.5 + guest.index * 0.55) - outZ * side
          guest.z = next.door.z + outZ * (0.5 + guest.index * 0.55) + outX * side
          guest.yaw = Math.atan2(center.x - guest.x, center.z - guest.z)
          guest.mounted.setAction('idle')
        }
        guest.group.position.set(guest.x, 0, guest.z)
        guest.group.rotation.y = guest.yaw
      }
    },

    dispose(): void {
      for (const walker of walkers.values()) drop(walker)
      walkers.clear()
      for (const guest of guests) dropGuest(guest)
      guests = []
      scene.remove(root)
      bodyMaterial.dispose()
      shadowMaterial.dispose()
    },
  }
}
