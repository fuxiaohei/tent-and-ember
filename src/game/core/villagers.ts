/**
 * 村民：4 个短名的人，住营地；采集任务挂在人身上。
 *
 * 名字与外貌由「地图种子 + 营地格」派生：同一局同一批人，名字不重复。
 * 走动与姿态是画面的事（`render/sceneVillagers.ts`），不在这里。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import { GATHER_HOURS } from '@src/game/core/balance'
import {
  neighbors,
  sameCoord,
  tileCenter,
  type TileCoord,
} from '@src/game/core/hex/coords'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import type { TileMap } from '@src/game/core/hex/tiles'
import { hashUnit, mixSeed, mulberry32, shuffle } from '@src/game/core/random'
import type { GatherResource } from '@src/game/core/resources'

/** 村民人数 */
export const VILLAGER_COUNT = 4

/**
 * 村民的动作名：素材与渲染端的关节树共用这一份词表。
 * 站着待机、走路，以及干活的三样（伐木 / 采石 / 钓鱼）。
 */
export type VillagerAction = 'idle' | 'walk' | 'chop' | 'quarry' | 'fish'

/**
 * 这一刻人该不该在外面：`hours` 用时钟读数（10 分钟整点），
 * 工作时段（`GATHER_HOURS`，07:00–19:00）出门，其余在帐篷里。
 * 19:00 整就算在家里，18:50 还在外面。
 */
export function villagersOutAt(hours: number): boolean {
  return hours >= GATHER_HOURS.start && hours < GATHER_HOURS.end
}

/** 名字表：短、常见、不分性别；洗牌后取前 `VILLAGER_COUNT` 个 */
export const VILLAGER_NAMES = [
  'Ada', 'Bram', 'Cora', 'Drew', 'Elsie', 'Finn', 'Greta', 'Hugo',
  'Iris', 'Jory', 'Kira', 'Leo', 'Mabel', 'Nell', 'Otto', 'Pia',
  'Quin', 'Rosa', 'Seth', 'Tess', 'Ulla', 'Vera', 'Wade', 'Wren',
  'Yara', 'Zane', 'Alma', 'Bo', 'Cleo', 'Dara', 'Emil', 'Fran',
  'Gil', 'Hana', 'Ines', 'Jon', 'Kit', 'Lena', 'Milo', 'Nora',
] as const

/** 名字洗牌与外貌种子各用一档盐，换一档不会把名字和长相连在一起 */
export const NAME_SALT = 6151
export const SEED_SALT = 9157

/** 一个人：住处是营地那一格 */
export interface Villager {
  readonly id: number
  readonly name: string
  /** 外貌种子，喂给 `villagerRecipe` */
  readonly seed: number
  readonly home: TileCoord
}

/** 一条派工采集的任务：一格一人，采完才结束；召回只放人，进度留着 */
export interface GatherTask {
  /** 在这格干活的人；`null` = 召回后空着，再派人接着采 */
  readonly villagerId: number | null
  readonly target: TileCoord
  readonly resource: GatherResource
  /** 目标格挑定时的总量，派工那一刻算一次 */
  readonly amount: number
  /** 已采点数（小数累计，进随身） */
  readonly taken: number
}

/** 营地里的这批人：名字按 id 取洗好的名字表，外貌种子互不相同 */
export function villagersAt(
  home: TileCoord,
  mapSeed: number,
  count = VILLAGER_COUNT,
  startId = 0,
): readonly Villager[] {
  const names = shuffle(VILLAGER_NAMES, mulberry32(mixSeed(mapSeed, NAME_SALT)))
  return Array.from({ length: count }, (_, index) => {
    const id = startId + index
    return {
      id,
      name: names[id % names.length]!,
      seed: mixSeed(mapSeed, home.col, home.row, SEED_SALT, id),
      home,
    }
  })
}

/** 站位圈的半径（世界单位）：格半径是 1，站开一点不碰肩 */
export const VILLAGER_SPOT_RADIUS = 0.4

/** 站位圈的角度（45° 起步，四等分） */
export const SLOT_START_ANGLE = Math.PI / 4
export const SLOT_ANGLE_STEP = Math.PI / 2

/** 每档抖动的盐 */
export const SLOT_TURN_SALT = 3319
export const SLOT_RADIUS_SALT = 4423
export const SLOT_YAW_SALT = 5527

/** 一格里的第几个站位（0~3）：站一圈，按种子微转、半径微抖、朝向随机 */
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
 * 营地周围的闲逛格：六邻里没有资源覆盖（不长树石矿）的空地格，按固定邻序排。
 * 营地自己不算 —— 那格上是帐篷；采完腾出来的格子自动进圈。
 */
export function homeSpots(camp: TileCoord, tiles: TileMap): readonly TileCoord[] {
  return neighbors(camp.col, camp.row).filter((coord) => {
    const tile = tiles.get(coord)
    return (
      tile !== undefined &&
      tile.inside &&
      !isWaterTerrain(tile.terrain) &&
      tile.element === undefined
    )
  })
}

/**
 * 从这一格能走到的闲逛格：只收它的邻格 —— 相邻两格的直线不穿过营地，
 * 对角的两个格不从中间直穿。
 */
export function walkTargets(
  spots: readonly TileCoord[],
  at: TileCoord | null,
): readonly TileCoord[] {
  if (at === null) return spots
  const around = neighbors(at.col, at.row)
  return spots.filter((coord) => around.some((next) => sameCoord(next, coord)))
}

/** 干活站位离格心多远：树石格往里站，水格退到岸边 */
export const WORK_STAND_OFFSET = 0.5
export const FISHING_STAND_OFFSET = 0.85

/** 朝向：从站位看向目标格心 */
function facingYaw(x: number, z: number, center: { x: number; z: number }): number {
  return Math.atan2(center.x - x, center.z - z)
}

/**
 * 干活站位：格心向营地一侧偏一点、面朝格心 —— 水格站岸边朝水面。
 * 目标格就是营地时朝 +z。
 */
export function workSpot(
  target: TileCoord,
  camp: TileCoord,
  resource: GatherResource,
): { readonly x: number; readonly z: number; readonly yaw: number } {
  const center = tileCenter(target.col, target.row)
  const from = tileCenter(camp.col, camp.row)
  const dx = from.x - center.x
  const dz = from.z - center.z
  const length = Math.hypot(dx, dz)
  const ux = length > 0 ? dx / length : 0
  const uz = length > 0 ? dz / length : 1
  const offset = resource === 'fish' ? FISHING_STAND_OFFSET : WORK_STAND_OFFSET
  const x = center.x + ux * offset
  const z = center.z + uz * offset
  return { x, z, yaw: facingYaw(x, z, center) }
}

/** 任务是不是这个人的 */
export function taskOf(
  tasks: readonly GatherTask[],
  villagerId: number,
): GatherTask | undefined {
  return tasks.find((task) => task.villagerId === villagerId)
}

/** 这一格上在干活的任务 */
export function taskAt(
  tasks: readonly GatherTask[],
  coord: TileCoord,
): GatherTask | undefined {
  return tasks.find((task) => sameCoord(task.target, coord))
}
