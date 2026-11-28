/**
 * 居民：从哪来、叫什么、住哪、站成一圈时各自站在哪儿。
 *
 * 全部由「地图种子 + 营地格」派生：同一张图同一座营地永远长出同一批人，
 * 名字不重复、外貌种子互不相同。走动与姿态是画面的事，不在这里。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import { BASE_CAMP_POPULATION, VILLAGER_DAY_END_HOUR, VILLAGER_DAY_START_HOUR } from '@src/game/core/balance'
import { facingAt, facingYaw } from '@src/game/core/construction'
import { neighbors, sameCoord, tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import type { BuildingId } from '@src/game/core/hex/specimens'
import { isWalkable } from '@src/game/core/hex/reach'
import type { TileMap } from '@src/game/core/hex/tiles'
import { mixSeed, mulberry32, hashUnit, shuffle } from '@src/game/core/random'
import type { BuildSite } from '@src/game/core/construction'

/** 名字表：一局最多 4 个，短、常见、不分性别 */
export const VILLAGER_NAMES = [
  'Ada', 'Bram', 'Cora', 'Drew', 'Elsie', 'Finn', 'Greta', 'Hugo',
  'Iris', 'Jory', 'Kira', 'Leo', 'Mabel', 'Nell', 'Otto', 'Pia',
  'Quin', 'Rosa', 'Seth', 'Tess', 'Ulla', 'Vera', 'Wade', 'Wren',
  'Yara', 'Zane', 'Alma', 'Bo', 'Cleo', 'Dara', 'Emil', 'Fran',
  'Gil', 'Hana', 'Ines', 'Jon', 'Kit', 'Lena', 'Milo', 'Nora',
] as const

/** 一个人的数据：住址是营地，工作地这一步还空着 */
export interface Villager {
  /** 从 0 起的序号，也是站位的圈号：同格的人不会站到同一个点 */
  readonly id: number
  readonly name: string
  /** 外貌种子，喂给 `villagerRecipe` */
  readonly seed: number
  /** 住址：营地那一格 */
  readonly home: TileCoord
  /** 工作地：还没实现，恒 null */
  readonly workplace: TileCoord | null
}

/** 名字洗牌与外貌种子各用一档盐，换一档不会把名字和长相连在一起 */
const NAME_SALT = 6151
const SEED_SALT = 9157

/** 营地建成后这批人：名字、外貌种子、住址都由营地格与地图种子决定 */
export function villagersAt(camp: TileCoord, mapSeed: number): readonly Villager[] {
  const rng = mulberry32(mixSeed(mapSeed, camp.col, camp.row, NAME_SALT))
  const names = shuffle(VILLAGER_NAMES, rng)
  return Array.from({ length: BASE_CAMP_POPULATION }, (_, id) => ({
    id,
    name: names[id]!,
    seed: mixSeed(mapSeed, camp.col, camp.row, SEED_SALT, id),
    home: camp,
    workplace: null,
  }))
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
 * 营地门口：门朝 +z，叠上建筑本体的朝向。人从这里出门 / 回家，不穿帐篷壁。
 */
export function campDoor(camp: TileCoord): { readonly x: number; readonly z: number } {
  const center = tileCenter(camp.col, camp.row)
  const yaw = facingYaw(facingAt(camp, 'base-camp'))
  return {
    x: center.x + Math.sin(yaw) * VILLAGER_DOOR_RADIUS,
    z: center.z + Math.cos(yaw) * VILLAGER_DOOR_RADIUS,
  }
}

/**
 * 营地周围的站位格：六邻里走得过、又还没盖东西的格子，按固定邻序排。
 * 营地自己不算 —— 那格上是帐篷。一格都没空时返回空数组，场景就不挂人。
 */
export function campSpots(
  camp: TileCoord,
  tiles: TileMap,
  sites: readonly BuildSite[],
): readonly TileCoord[] {
  return neighbors(camp.col, camp.row).filter(
    (coord) =>
      isWalkable(tiles.get(coord)) && !sites.some((site) => sameCoord(site.coord, coord)),
  )
}

/** 一格最多站几个人 = 圈上的位置数；人数上限由 `BASE_CAMP_POPULATION` 决定 */
export const VILLAGER_SPOT_SLOTS = 4

/** 站位圈的半径（世界单位）：格半径是 1，站开一点不碰肩 */
export const VILLAGER_SPOT_RADIUS = 0.4

/** 站位圈的角度（45° 起步，四等分） */
const SLOT_START_ANGLE = Math.PI / 4
const SLOT_ANGLE_STEP = Math.PI / 2

/** 每档抖动的盐 */
const SLOT_TURN_SALT = 3319
const SLOT_RADIUS_SALT = 4423
const SLOT_YAW_SALT = 5527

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
 * 绕着营地那一格走：从 `from` 沿营地的六格邻位走到 `to`，先走近的一边、那边不通再绕远的一边。
 * 两端不在营地邻位上、或者两边都有格子走不过去，交回空 —— 调用方退回直接走。
 */
export function campRingWalk(
  camp: TileCoord,
  from: TileCoord,
  to: TileCoord,
  tiles: TileMap,
): readonly TileCoord[] {
  if (sameCoord(from, to)) return [from]
  const ring = neighbors(camp.col, camp.row)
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
 * 还空着的人，按 id 升序：分队系统按岗位缺口取前几个。
 * `count` 不是上限之外的补贴，取不到就少派几个。
 */
export function idleVillagers(
  villagers: readonly Villager[],
  count: number,
): readonly Villager[] {
  if (count <= 0) return []
  return villagers
    .filter((villager) => villager.workplace === null)
    .sort((a, b) => a.id - b.id)
    .slice(0, count)
}

/** 工地上的干活位置数 */
export const VILLAGER_WORK_SLOTS = 2

/** 工位：格子前半边一左一右，离格心多远 */
const WORK_SLOT_SIDE = 0.26
const WORK_SLOT_FRONT = 0.38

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
