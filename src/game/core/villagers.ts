/**
 * 居民：从哪来、叫什么、住哪、站成一圈时各自站在哪儿。
 *
 * 全部由「地图种子 + 住址格 + 建造顺序」派生：同一局同一座住址长出同一批人，
 * 名字与 id 不重复、外貌种子互不相同。走动与姿态是画面的事，不在这里。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import {
  VILLAGERS_PER_HOME,
  BUILD_SPECS,
  MOOD_BASE,
  TRAIT_SPECS,
  VILLAGER_DAY_END_HOUR,
  VILLAGER_DAY_START_HOUR,
  VILLAGER_PICK_DISTANCE_WEIGHT,
  VILLAGER_PICK_TRAIT_WEIGHT,
  type TraitId,
} from '@src/game/core/balance'
import {
  annexYawAt,
  facingAt,
  facingYaw,
  siteCovers,
  type PlaceableBuilding,
} from '@src/game/core/construction'
import { neighbors, sameCoord, tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import type { BuildingId } from '@src/game/core/hex/specimens'
import { isWalkable } from '@src/game/core/hex/reach'
import type { TileMap } from '@src/game/core/hex/tiles'
import { mixSeed, mulberry32, hashUnit, shuffle } from '@src/game/core/random'
import type { BuildSite } from '@src/game/core/construction'

/** 名字表：40 个，够十座住址；短、常见、不分性别 */
export const VILLAGER_NAMES = [
  'Ada', 'Bram', 'Cora', 'Drew', 'Elsie', 'Finn', 'Greta', 'Hugo',
  'Iris', 'Jory', 'Kira', 'Leo', 'Mabel', 'Nell', 'Otto', 'Pia',
  'Quin', 'Rosa', 'Seth', 'Tess', 'Ulla', 'Vera', 'Wade', 'Wren',
  'Yara', 'Zane', 'Alma', 'Bo', 'Cleo', 'Dara', 'Emil', 'Fran',
  'Gil', 'Hana', 'Ines', 'Jon', 'Kit', 'Lena', 'Milo', 'Nora',
] as const

/** 一个人的数据：住址是营地或居住营地，工作地由岗位系统写 */
export interface Villager {
  /** 从 0 起的序号，也是站位的圈号：同格的人不会站到同一个点 */
  readonly id: number
  readonly name: string
  /** 外貌种子，喂给 `villagerRecipe` */
  readonly seed: number
  /** 住址：营地或居住营地那一格 */
  readonly home: TileCoord
  /** 工作地：闲人是 null，派工后是工地那一格 */
  readonly workplace: TileCoord | null
  /** 心情 0~100，开局 `MOOD_BASE`；结算与档位在 `core/mood.ts` */
  readonly mood: number
  /** 离乡计时起点（游戏秒）：心情挂进想走档的那一刻起，回升清 `null`；旧档没这字段按没挂读 */
  readonly leavingSince?: number | null
}

/** 名字洗牌与外貌种子各用一档盐，换一档不会把名字和长相连在一起 */
export const NAME_SALT = 6151
export const SEED_SALT = 9157
/** 特质摇取的盐：与名字 / 外貌分开，互不牵动 */
export const TRAIT_SALT = 4231

/** 缺人摇号的盐：与名字 / 外貌分开 */
export const ARRIVAL_SALT = 3313

/** 缺人档摇号：0 位不来、1 位来 1、2~3 位摇 1~2、≥4 位摇 2~3（同 salt 同结果） */
export function arrivalCountOf(vacancies: number, salt: number): number {
  if (vacancies <= 0) return 0
  if (vacancies === 1) return 1
  const [low, high] = vacancies <= 3 ? [1, 2] : [2, 3]
  return low + Math.floor(hashUnit(salt, ARRIVAL_SALT) * (high - low + 1))
}

/** 这个人的特质：同种子永远同一种，不入档 */
export function traitOf(seed: number): TraitId {
  return TRAIT_SPECS[Math.floor(hashUnit(seed, TRAIT_SALT) * TRAIT_SPECS.length)]!.id
}

/** 这人对不对这座的口 */
export function traitMatches(trait: TraitId, building: PlaceableBuilding): boolean {
  return TRAIT_SPECS.find((spec) => spec.id === trait)?.buildings.includes(building) ?? false
}

/** 下一个可用 id：从现存最大 id 续号，离乡后人数缩水也不会撞号 */
export function nextVillagerId(villagers: readonly Villager[]): number {
  return villagers.reduce((max, villager) => Math.max(max, villager.id), -1) + 1
}

/**
 * 一座住址的这批人：名字按全局 id 取洗好的名字表，多座住址之间不会重名；
 * `startId` 让每座住址的 id 接着上一座排。
 */
export function villagersAt(
  home: TileCoord,
  mapSeed: number,
  startId = 0,
  count = VILLAGERS_PER_HOME,
): readonly Villager[] {
  const names = shuffle(VILLAGER_NAMES, mulberry32(mixSeed(mapSeed, NAME_SALT)))
  return Array.from({ length: count }, (_, index) => {
    const id = startId + index
    return {
      id,
      name: names[id % names.length]!,
      seed: mixSeed(mapSeed, home.col, home.row, SEED_SALT, id),
      home,
      workplace: null,
      mood: MOOD_BASE,
    }
  })
}

/**
 * 门外客人：按「地图种子 + 预分 id」给名字与外貌种子（住址还没定，种子挂旗标格）。
 * id 不消耗 —— 被请回的人下一波同 id 同人。
 */
export function guestOf(
  at: TileCoord,
  mapSeed: number,
  startId: number,
  count: number,
): readonly { readonly name: string; readonly seed: number }[] {
  return villagersAt(at, mapSeed, startId, count).map(({ name, seed }) => ({ name, seed }))
}

/** 一座住址周围的空位圈 */
export interface HomeSpots {
  readonly home: TileCoord
  readonly spots: readonly TileCoord[]
}

/**
 * 这一刻人该不该在外面：`hours` 用时钟读数（10 分钟整点）。
 * 18:00 整就算在屋里，17:50 还在外面。
 */
export function villagersOutAt(hours: number): boolean {
  return hours >= VILLAGER_DAY_START_HOUR && hours < VILLAGER_DAY_END_HOUR
}

/** 门口离格心多远：帐篷前沿在 0.1 前后、栅栏 0.78 且正前方开口，取中间靠外一点 */
export const VILLAGER_DOOR_RADIUS = 0.7

/**
 * 住址门口：门朝 +z，叠上建筑本体的朝向。人从这里出门 / 回家，不穿帐篷壁。
 * 多格建筑的模型按主 → 第一附格方位摆，门口跟着同一方位。
 */
export function homeDoor(
  home: TileCoord,
  building: BuildingId,
  annexes?: readonly TileCoord[],
): { readonly x: number; readonly z: number } {
  const center = tileCenter(home.col, home.row)
  const annex = annexes?.[0]
  const yaw = annex === undefined ? facingYaw(facingAt(home, building)) : annexYawAt(home, annex)
  return {
    x: center.x + Math.sin(yaw) * VILLAGER_DOOR_RADIUS,
    z: center.z + Math.cos(yaw) * VILLAGER_DOOR_RADIUS,
  }
}

/**
 * 住址周围的站位格：六邻里走得过、又还没盖东西的格子，按固定邻序排。
 * 住址自己不算 —— 那格上是帐篷。一格都没空时返回空数组，场景就不挂人。
 */
export function homeSpots(
  home: TileCoord,
  tiles: TileMap,
  sites: readonly BuildSite[],
): readonly TileCoord[] {
  return neighbors(home.col, home.row).filter(
    (coord) => isWalkable(tiles.get(coord)) && !siteCovers(sites, coord),
  )
}

/** 一格最多站几个人 = 圈上的位置数；一座住址住 `VILLAGERS_PER_HOME` 个 */
export const VILLAGER_SPOT_SLOTS = VILLAGERS_PER_HOME

/** 站位圈的半径（世界单位）：格半径是 1，站开一点不碰肩 */
export const VILLAGER_SPOT_RADIUS = 0.4

/** 站位圈的角度（45° 起步，四等分） */
export const SLOT_START_ANGLE = Math.PI / 4
export const SLOT_ANGLE_STEP = Math.PI / 2

/** 每档抖动的盐 */
export const SLOT_TURN_SALT = 3319
export const SLOT_RADIUS_SALT = 4423
export const SLOT_YAW_SALT = 5527

/**
 * 从这一格能走到的空位：只收它的邻格 —— 相邻两格的直线不会穿过营地或其他格子，
 * 对角的两个空位不从中间直穿。
 */
export function walkTargets(
  spots: readonly TileCoord[],
  at: TileCoord,
): readonly TileCoord[] {
  const around = neighbors(at.col, at.row)
  return spots.filter((coord) => around.some((next) => sameCoord(next, coord)))
}

/**
 * 绕着住址那一格走：从 `from` 沿住址的六格邻位走到 `to`，先走近的一边、那边不通再绕远的一边。
 * 两端不在住址邻位上、或者两边都有格子走不过去，交回空 —— 调用方退回直接走。
 */
export function homeRingWalk(
  home: TileCoord,
  from: TileCoord,
  to: TileCoord,
  tiles: TileMap,
): readonly TileCoord[] {
  if (sameCoord(from, to)) return [from]
  const ring = neighbors(home.col, home.row)
  const fromIndex = ring.findIndex((coord) => sameCoord(coord, from))
  const toIndex = ring.findIndex((coord) => sameCoord(coord, to))
  if (fromIndex < 0 || toIndex < 0) return []
  const forward = (toIndex - fromIndex + ring.length) % ring.length
  const backward = ring.length - forward
  const directions =
    forward <= backward
      ? [
          { steps: forward, step: 1 },
          { steps: backward, step: -1 },
        ]
      : [
          { steps: backward, step: -1 },
          { steps: forward, step: 1 },
        ]
  for (const direction of directions) {
    const path: TileCoord[] = [from]
    let blocked = false
    for (let index = 1; index <= direction.steps; index++) {
      const at =
        ring[
          (((fromIndex + direction.step * index) % ring.length) + ring.length) % ring.length
        ]!
      if (!isWalkable(tiles.get(at))) {
        blocked = true
        break
      }
      path.push(at)
    }
    if (!blocked) return path
  }
  return []
}

/**
 * 还空着的人：按 `scoreOf` 的分升序取前 `count` 个（同分按 id 升序），
 * `scoreOf` 不给就只按 id；`count` 不是上限之外的补贴，取不到就少派几个。
 */
export function idleVillagers(
  villagers: readonly Villager[],
  count: number,
  scoreOf?: (villager: Villager) => number,
): readonly Villager[] {
  if (count <= 0) return []
  return villagers
    .filter((villager) => villager.workplace === null)
    .sort((a, b) => (scoreOf?.(a) ?? 0) - (scoreOf?.(b) ?? 0) || a.id - b.id)
    .slice(0, count)
}

/**
 * 派工挑人的分数：距离 60% + 特质 40%，低者先上。
 * 距离按候选群最远的一人归一到 0~1（分只在同一工地的候选之间排序，跨工地不可比）；
 * 特质对口当 0、不对口当 1。
 */
export function jobPickScore(
  distance: number,
  maxDistance: number,
  matched: boolean,
  sameParcel = false,
): number {
  const far = Math.max(1, maxDistance)
  // 同地块优先：距离项折半（不改满编与特质语义）
  const near = sameParcel ? distance / 2 : distance
  return (
    VILLAGER_PICK_DISTANCE_WEIGHT * (near / far) +
    VILLAGER_PICK_TRAIT_WEIGHT * (matched ? 0 : 1)
  )
}

/** 工地上的干活位置数：取所有建筑里最多的岗位数，工位圈不会重叠 */
export const VILLAGER_WORK_SLOTS = Math.max(
  ...Object.values(BUILD_SPECS).map((spec) => spec.jobs ?? 0),
)

/** 工位：格子前半边一左一右，离格心多远 */
export const WORK_SLOT_SIDE = 0.26
export const WORK_SLOT_FRONT = 0.38

/**
 * 工地的第 `slot` 个干活位置：按工地朝向转到同一侧，人朝着格心。
 * 两个位置都在本格内、互不重叠。
 */
export function workerSpot(
  slot: number,
  coord: TileCoord,
  building: BuildingId,
): { readonly x: number; readonly z: number; readonly yaw: number } {
  const center = tileCenter(coord.col, coord.row)
  const yaw = facingYaw(facingAt(coord, building))
  const side = slot === 0 ? -WORK_SLOT_SIDE : WORK_SLOT_SIDE
  const x = center.x + side * Math.cos(yaw) + WORK_SLOT_FRONT * Math.sin(yaw)
  const z = center.z - side * Math.sin(yaw) + WORK_SLOT_FRONT * Math.cos(yaw)
  return { x, z, yaw: Math.atan2(center.x - x, center.z - z) }
}

/** 一格里的第几个位置（0~3）：站一圈，再按种子微转、半径微抖、朝向随机 */
export function slotOffset(
  slot: number,
  seed: number,
): { readonly x: number; readonly z: number; readonly yaw: number } {
  const turn = (hashUnit(seed, SLOT_TURN_SALT) - 0.5) * 0.5
  const angle = SLOT_START_ANGLE + slot * SLOT_ANGLE_STEP + turn
  const radius = VILLAGER_SPOT_RADIUS * (0.86 + hashUnit(seed, SLOT_RADIUS_SALT) * 0.28)
  return {
    x: Math.cos(angle) * radius,
    z: Math.sin(angle) * radius,
    yaw: hashUnit(seed, SLOT_YAW_SALT) * Math.PI * 2,
  }
}

/**
 * 建成的伐木场派谁出门砍树：这座场在岗的人里 id 最小的那个。
 * 另一人留在屋里 —— 一座场只动一个人，多座场各派各的。
 */
export function harvestVillager(
  villagers: readonly Villager[],
  camp: TileCoord,
): Villager | null {
  let picked: Villager | null = null
  for (const villager of villagers) {
    if (villager.workplace === null || !sameCoord(villager.workplace, camp)) continue
    if (picked === null || villager.id < picked.id) picked = villager
  }
  return picked
}

/** 砍树站位离目标格格心多远（目标格没有树时的兜底） */
export const HARVEST_STAND_RADIUS = 0.44

/** 砍树站位离树干多远：树冠最下一层半径 0.36，站到冠外才不被枝叶挡住 */
export const HARVEST_STAND_GAP = 0.5

/** 站位相对「树 → 镜头」方向再偏多少弧度：偏一点才不是正背影 */
export const HARVEST_STAND_TURN = Math.PI / 6

/** 站位最多离格心多远：向外收着，别站到隔壁格去（格内切圆 0.866） */
export const HARVEST_STAND_EDGE = 0.72

/** 钓鱼站位朝水面偏多少：帐篷占着格心，站到帐篷外、栈桥面板靠水的一边 */
export const FISHING_EDGE = 0.5

/** 树在地面上的一个点（`MapProps.trees` 里挑出来的那几棵） */
export interface TreeSpot {
  readonly x: number
  readonly z: number
}

/**
 * 目标格里的树挑一棵来砍：离镜头最近的那棵（同距按树表顺序，结果确定）。
 * 挑最前面那棵，人站到它前头，别的树都在身后，谁也挡不住。
 */
function chopTree(
  coord: TileCoord,
  trees: readonly TreeSpot[],
  viewYaw: number,
): TreeSpot | null {
  const center = tileCenter(coord.col, coord.row)
  const camera = { x: Math.sin(viewYaw), z: Math.cos(viewYaw) }
  let picked: TreeSpot | null = null
  let best = -Infinity
  for (const tree of trees) {
    const front = (tree.x - center.x) * camera.x + (tree.z - center.z) * camera.z
    if (front > best) {
      picked = tree
      best = front
    }
  }
  return picked
}

/**
 * 砍树站哪、朝哪：对着格子里那棵树 —— 站在**朝镜头**那一侧、离树干一臂，面朝树干。
 *
 * 树在人身后：从镜头看过去人不会被树冠挡住，斧子抡起来的动作也看得清。
 * 再往边上偏一点（`HARVEST_STAND_TURN`），免得只是个背影。
 * `viewYaw` 是相机方位角（镜头在格心 → `(sin, cos)` 方向）；两侧各算一次，
 * 选离格心近的那边（格子边上的树也能站得住），再收到格内。
 * 目标格没有树（还没长出来 / 已经被采掉）就退回来路那一侧的格边，朝格心。
 */
export function harvestSpot(
  coord: TileCoord,
  from: { readonly x: number; readonly z: number },
  trees: readonly TreeSpot[] = [],
  viewYaw = 0,
): { readonly x: number; readonly z: number; readonly yaw: number } {
  const center = tileCenter(coord.col, coord.row)
  const tree = chopTree(coord, trees, viewYaw)
  if (tree !== null) {
    const camera = { x: Math.sin(viewYaw), z: Math.cos(viewYaw) }
    const cos = Math.cos(HARVEST_STAND_TURN)
    const sin = Math.sin(HARVEST_STAND_TURN)
    const sides = [
      { x: camera.x * cos - camera.z * sin, z: camera.x * sin + camera.z * cos },
      { x: camera.x * cos + camera.z * sin, z: -camera.x * sin + camera.z * cos },
    ]
    let best = { x: tree.x, z: tree.z }
    let bestDistance = Infinity
    for (const side of sides) {
      const dx = tree.x + side.x * HARVEST_STAND_GAP - center.x
      const dz = tree.z + side.z * HARVEST_STAND_GAP - center.z
      const distance = Math.hypot(dx, dz)
      const scale = distance > HARVEST_STAND_EDGE ? HARVEST_STAND_EDGE / distance : 1
      const x = center.x + dx * scale
      const z = center.z + dz * scale
      const spotDistance = Math.hypot(x - center.x, z - center.z)
      if (spotDistance < bestDistance) {
        best = { x, z }
        bestDistance = spotDistance
      }
    }
    return { x: best.x, z: best.z, yaw: Math.atan2(tree.x - best.x, tree.z - best.z) }
  }

  const dx = from.x - center.x
  const dz = from.z - center.z
  const length = Math.hypot(dx, dz)
  const ux = length > 0 ? dx / length : 0
  const uz = length > 0 ? dz / length : 1
  const x = center.x + ux * HARVEST_STAND_RADIUS
  const z = center.z + uz * HARVEST_STAND_RADIUS
  return { x, z, yaw: Math.atan2(center.x - x, center.z - z) }
}

/**
 * 渔场上的钓鱼位：格心往背离岸边（`away`）的方向偏一点，站到帐篷外靠水的一侧，
 * 人面朝开阔水面。`away` 跟格心重合时朝负 z。
 */
export function fishingSpot(
  coord: TileCoord,
  away: { readonly x: number; readonly z: number },
): { readonly x: number; readonly z: number; readonly yaw: number } {
  const center = tileCenter(coord.col, coord.row)
  const dx = center.x - away.x
  const dz = center.z - away.z
  const length = Math.hypot(dx, dz)
  const ux = length > 0 ? dx / length : 0
  const uz = length > 0 ? dz / length : -1
  return {
    x: center.x + ux * FISHING_EDGE,
    z: center.z + uz * FISHING_EDGE,
    yaw: Math.atan2(ux, uz),
  }
}

/** 屏幕上的一个可选小人：`visible` 为 false 的（在屋里 / 已收工）不进候选 */
export interface VillagerPick {
  readonly id: number
  readonly x: number
  readonly y: number
  readonly visible: boolean
}

/**
 * 指针 `radius` 像素以内最近的小人：超距 / 没有候选交回 `null`，
 * 并列取 id 小的。屏幕坐标由调用方投影好再送进来。
 */
export function pickVillagerAt(
  candidates: readonly VillagerPick[],
  x: number,
  y: number,
  radius: number,
): number | null {
  let picked: number | null = null
  let best = radius * radius
  for (const candidate of candidates) {
    if (!candidate.visible) continue
    const dx = candidate.x - x
    const dy = candidate.y - y
    const distance = dx * dx + dy * dy
    if (distance > best) continue
    if (distance === best && picked !== null && candidate.id >= picked) continue
    picked = candidate.id
    best = distance
  }
  return picked
}
