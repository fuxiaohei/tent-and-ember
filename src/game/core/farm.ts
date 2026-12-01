/**
 * 种植园的莓果田：种下 → 生长 → 成熟 → 采摘 → 收获完，再等下一轮。
 *
 * 纯数据与纯函数；冬天、时刻、库存都从外面传进来。田按固定顺序轮转，
 * 成熟时种下一格，采摘与生长可以并行。
 */
import {
  BERRY_GROW_GAME_SECONDS,
  BERRY_HARVEST_PER_HOUR,
  BERRY_SPROUT_GAME_SECONDS,
  BERRY_YIELD_MAX,
  BERRY_YIELD_MIN,
  DAYS_PER_SEASON,
  GATHER_CAPACITY,
  VILLAGER_DAY_END_HOUR,
  VILLAGER_DAY_START_HOUR,
} from '@src/game/core/balance'
import { calendarAt, clockAt } from '@src/game/core/gameTime'
import { neighbors, sameCoord, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { isWalkable } from '@src/game/core/hex/reach'
import type { TileMap } from '@src/game/core/hex/tiles'
import type { CropId, CropStage } from '@src/game/core/hex/specimens'
import { hashUnit, mixSeed } from '@src/game/core/random'
import { isFrozenSeason } from '@src/game/core/season'

/** 一种田里的一格：没种过时 `plantedAt` 为 null；收获完保留 `harvestedAt` */
export interface FarmField {
  readonly coord: TileCoord
  readonly home: TileCoord
  readonly plantedAt: number | null
  /** 这一轮的总产量，30~60；冬天枯萎后归 0 */
  readonly yield: number
  /** 已经长过多少游戏秒（冬天不累加） */
  readonly grownSeconds: number
  /** 第一次长到 18h 的时刻；null = 还没熟 */
  readonly ripenedAt: number | null
  /** 采完 / 冬天枯萎的时刻 */
  readonly harvestedAt: number | null
  /** 已经从田里采进种植园库存的量 */
  readonly collected: number
}

/** 正在采哪一块田、这一帧从什么时候算起 */
export interface FarmHarvest {
  readonly field: number
  readonly lastAt: number
}

/** 一座种植园的状态 */
export interface PlantationFarm {
  readonly coord: TileCoord
  /** 六格固定轮转顺序；只有可种的邻格进来 */
  readonly order: readonly TileCoord[]
  readonly fields: readonly FarmField[]
  readonly nextIndex: number
  readonly plantSeq: number
  /** 种植园库存（食物） */
  readonly stored: number
  /** 下一次发车的门槛（CART_LOAD..CART_LOAD+2 里挑）；旧档没有这个字段，按 CART_LOAD 读 */
  readonly sendAt?: number
  /** 到了种下一格的时刻，但可能还没找到可种的格子 */
  readonly pendingPlant: boolean
  readonly harvest: FarmHarvest | null
  /** 上一次结算的生长 / 采摘时刻 */
  readonly lastAt: number
}

/** 种植园种的作物：现在只有莓果；加作物从这里改，田的视图与地块卡都读它 */
export const PLANTATION_CROP: CropId = 'berry'

/** 喂给场景 / 地块卡：只包含已经种下的田 */
export interface FarmFieldView {
  readonly coord: TileCoord
  readonly home: TileCoord
  readonly crop: CropId
  readonly stage: CropStage
  /** 长到熟的进度 0~1 */
  readonly progress: number
  readonly yield: number
  readonly collected: number
  readonly remaining: number
  readonly harvesting: boolean
}

const FIELD_SEED_SALT = 2411
const FIELD_YIELD_SALT = 3527
const FIELD_FIRST_SALT = 4639

const DAY_SECONDS = 24 * 3600
const SEASON_SECONDS = DAYS_PER_SEASON * DAY_SECONDS
const WORK_START = VILLAGER_DAY_START_HOUR * 3600
const WORK_END = VILLAGER_DAY_END_HOUR * 3600

/** 这一格田现在处在哪一茬；没种过交回 null */
export function fieldStageOf(field: FarmField): CropStage | null {
  if (field.plantedAt === null) return null
  if (field.harvestedAt !== null) return 'harvested'
  if (field.grownSeconds < BERRY_SPROUT_GAME_SECONDS) return 'sown'
  if (field.grownSeconds < BERRY_GROW_GAME_SECONDS) return 'growing'
  return 'ripe'
}

/** 田里还剩多少能采；没熟、已收完都是 0 */
export function fieldRemainingOf(field: FarmField): number {
  if (field.plantedAt === null || field.harvestedAt !== null) return 0
  return Math.max(0, field.yield - field.collected)
}

/** 田长到熟的进度 0~1：从种下算起，熟了封顶 */
export function fieldProgressOf(field: FarmField): number {
  return Math.min(1, field.grownSeconds / BERRY_GROW_GAME_SECONDS)
}

/** 一座种植园能种的邻格：走得过、没树石、没建筑、没别家田 */
export function farmSlots(
  home: TileCoord,
  tiles: TileMap,
  sites: readonly { readonly coord: TileCoord }[],
  claimed: ReadonlySet<string> = new Set(),
): readonly TileCoord[] {
  return neighbors(home.col, home.row).filter(
    (coord) =>
      isWalkable(tiles.get(coord)) &&
      !sites.some((site) => sameCoord(site.coord, coord)) &&
      !claimed.has(tileKey(coord)),
  )
}

function emptyField(coord: TileCoord, home: TileCoord): FarmField {
  return {
    coord,
    home,
    plantedAt: null,
    yield: 0,
    grownSeconds: 0,
    ripenedAt: null,
    harvestedAt: null,
    collected: 0,
  }
}

/** 一格的产量：地图种子 + 种植园格 + 田格 + 第几轮 */
function yieldOf(
  seed: number,
  home: TileCoord,
  coord: TileCoord,
  plantSeq: number,
): number {
  const unit = hashUnit(
    mixSeed(seed, home.col, home.row, coord.col, coord.row, FIELD_YIELD_SALT, plantSeq),
    FIELD_YIELD_SALT,
  )
  return BERRY_YIELD_MIN + Math.floor(unit * (BERRY_YIELD_MAX - BERRY_YIELD_MIN + 1))
}

/** 种下一格：重置这一轮的生长与采摘状态 */
function plantField(
  field: FarmField,
  now: number,
  seed: number,
  plantSeq: number,
): FarmField {
  return {
    ...field,
    plantedAt: now,
    yield: yieldOf(seed, field.home, field.coord, plantSeq),
    grownSeconds: 0,
    ripenedAt: null,
    harvestedAt: null,
    collected: 0,
  }
}

/** 从 `nextIndex` 往后找第一块能种的田（没种过 / 收获完） */
function nextPlantable(fields: readonly FarmField[], nextIndex: number): number | null {
  if (fields.length === 0) return null
  for (let step = 0; step < fields.length; step++) {
    const index = (nextIndex + step) % fields.length
    const field = fields[index]!
    if (field.plantedAt === null || field.harvestedAt !== null) return index
  }
  return null
}

function winterAt(seconds: number): boolean {
  return isFrozenSeason(calendarAt(seconds).season)
}

function nextSeasonSwitch(seconds: number): number {
  return (Math.floor(seconds / SEASON_SECONDS) + 1) * SEASON_SECONDS
}

function nextWorkSwitch(seconds: number): number {
  const day = Math.floor(seconds / DAY_SECONDS) * DAY_SECONDS
  const ofDay = seconds - day
  if (ofDay < WORK_START) return day + WORK_START
  if (ofDay < WORK_END) return day + WORK_END
  return day + DAY_SECONDS + WORK_START
}

/** `from → to` 里不在冬天的秒数：冬天不生长 */
export function activeFarmSecondsBetween(from: number, to: number): number {
  if (!(to > from)) return 0
  let cursor = from
  let seconds = 0
  while (cursor < to) {
    const end = Math.min(to, nextSeasonSwitch(cursor))
    if (!winterAt(cursor)) seconds += end - cursor
    cursor = end
  }
  return seconds
}

/** `from → to` 里既不在冬天、又在 08:00~18:00 的秒数 */
export function farmWorkSecondsBetween(from: number, to: number): number {
  if (!(to > from)) return 0
  let cursor = from
  let seconds = 0
  while (cursor < to) {
    const end = Math.min(to, nextWorkSwitch(cursor), nextSeasonSwitch(cursor))
    if (!winterAt(cursor) && clockAt(cursor).hours >= VILLAGER_DAY_START_HOUR && clockAt(cursor).hours < VILLAGER_DAY_END_HOUR) {
      seconds += end - cursor
    }
    cursor = end
  }
  return seconds
}

/** 工作时段内：08:00 整到 18:00 整 */
function workTime(seconds: number): boolean {
  const hours = clockAt(seconds).hours
  return hours >= VILLAGER_DAY_START_HOUR && hours < VILLAGER_DAY_END_HOUR
}

/** 新建一座种植园：不是冬天就先随机种一格；冬天先空着，等春天 */
export function createFarm(
  home: TileCoord,
  slots: readonly TileCoord[],
  now: number,
  seed: number,
  frozen: boolean,
): PlantationFarm {
  const fields = slots.map((coord) => emptyField(coord, home))
  if (fields.length === 0) {
    return {
      coord: home,
      order: slots,
      fields,
      nextIndex: 0,
      plantSeq: 0,
      stored: 0,
      pendingPlant: false,
      harvest: null,
      lastAt: now,
    }
  }
  if (frozen) {
    return {
      coord: home,
      order: slots,
      fields,
      nextIndex: 0,
      plantSeq: 0,
      stored: 0,
      pendingPlant: true,
      harvest: null,
      lastAt: now,
    }
  }
  const first = Math.floor(
    hashUnit(mixSeed(seed, home.col, home.row, FIELD_FIRST_SALT), FIELD_FIRST_SALT) *
      fields.length,
  )
  const planted = fields.map((field, index) =>
    index === first ? plantField(field, now, seed, 0) : field,
  )
  return {
    coord: home,
    order: slots,
    fields: planted,
    nextIndex: (first + 1) % fields.length,
    plantSeq: 1,
    stored: 0,
    pendingPlant: false,
    harvest: null,
    lastAt: now,
  }
}

/**
 * 这一帧种田、生长、采摘；冬天先结算枯萎，再冻结未熟的田。
 * `paused` = 整座暂停：生长照旧，不采、不补种；`staffed` = 场里有工人，没工人也不采。
 */
export function advanceFarm(
  farm: PlantationFarm,
  now: number,
  seed: number,
  frozen: boolean,
  paused = false,
  staffed = true,
): PlantationFarm {
  if (farm.fields.length === 0) {
    return farm.lastAt === now ? farm : { ...farm, lastAt: now }
  }

  if (frozen) {
    // 入冬这一帧先把入冬前那一段长完，再把成熟 / 在采的田冻掉
    const preWinter = activeFarmSecondsBetween(farm.lastAt, now)
    const fields = farm.fields.map((field, index) => {
      if (field.plantedAt === null || field.harvestedAt !== null) return field
      const grown = Math.min(BERRY_GROW_GAME_SECONDS, field.grownSeconds + preWinter)
      const harvesting = farm.harvest?.field === index
      if (!harvesting && grown < BERRY_GROW_GAME_SECONDS) {
        return { ...field, grownSeconds: grown }
      }
      return {
        ...field,
        yield: 0,
        collected: 0,
        harvestedAt: now,
        ripenedAt: null,
        grownSeconds: grown,
      }
    })
    return {
      ...farm,
      fields,
      stored: farm.stored,
      pendingPlant: false,
      harvest: null,
      lastAt: now,
    }
  }

  const growSeconds = activeFarmSecondsBetween(farm.lastAt, now)
  let pendingPlant = farm.pendingPlant
  let fields = farm.fields.map((field) => {
    if (field.plantedAt === null || field.harvestedAt !== null) return field
    const grown = Math.min(BERRY_GROW_GAME_SECONDS, field.grownSeconds + growSeconds)
    if (grown === field.grownSeconds) return field
    const justRipe = grown >= BERRY_GROW_GAME_SECONDS && field.ripenedAt === null
    if (justRipe) pendingPlant = true
    return {
      ...field,
      grownSeconds: grown,
      ripenedAt: field.ripenedAt ?? (justRipe ? now : null),
    }
  })

  let nextIndex = farm.nextIndex
  let plantSeq = farm.plantSeq
  // 春天回来时如果六格全空 / 都已收完，先补种下一格
  if (!pendingPlant && fields.every((field) => field.plantedAt === null || field.harvestedAt !== null)) {
    pendingPlant = true
  }
  if (!paused && pendingPlant) {
    const index = nextPlantable(fields, nextIndex)
    if (index !== null) {
      fields = fields.map((field, at) =>
        at === index ? plantField(field, now, seed, plantSeq) : field,
      )
      nextIndex = (index + 1) % fields.length
      plantSeq += 1
      pendingPlant = false
    }
  }

  let stored = farm.stored
  let harvest = paused || !staffed ? null : farm.harvest
  if (harvest !== null) {
    const field = fields[harvest.field]
    if (
      field === undefined ||
      field.plantedAt === null ||
      field.harvestedAt !== null ||
      fieldStageOf(field) !== 'ripe'
    ) {
      harvest = null
    } else {
      const workSeconds = farmWorkSecondsBetween(harvest.lastAt, now)
      const room = Math.max(0, GATHER_CAPACITY - stored)
      const gain = Math.min(
        (workSeconds / 3600) * BERRY_HARVEST_PER_HOUR,
        fieldRemainingOf(field),
        room,
      )
      if (gain > 0) {
        fields = fields.map((current, index) =>
          index === harvest!.field
            ? { ...current, collected: current.collected + gain }
            : current,
        )
        stored += gain
      }
      const current = fields[harvest.field]!
      if (current.collected >= current.yield - 1e-9) {
        fields = fields.map((fieldAt, index) =>
          index === harvest!.field ? { ...fieldAt, harvestedAt: now } : fieldAt,
        )
        harvest = null
      } else {
        harvest = { ...harvest, lastAt: now }
      }
    }
  }

  if (!paused && staffed && harvest === null && workTime(now) && stored < GATHER_CAPACITY) {
    let picked: number | null = null
    for (let index = 0; index < fields.length; index++) {
      const field = fields[index]!
      if (fieldStageOf(field) !== 'ripe' || fieldRemainingOf(field) <= 0) continue
      if (
        picked === null ||
        (field.ripenedAt ?? Infinity) < (fields[picked]!.ripenedAt ?? Infinity)
      ) {
        picked = index
      }
    }
    if (picked !== null) harvest = { field: picked, lastAt: now }
  }

  return {
    ...farm,
    fields,
    nextIndex,
    plantSeq,
    stored,
    pendingPlant,
    harvest,
    lastAt: now,
  }
}

/** 从所有种植园收集田的读模型；只交已经种下的 */
export function farmFieldViews(
  farms: readonly PlantationFarm[],
): readonly FarmFieldView[] {
  const views: FarmFieldView[] = []
  for (const farm of farms) {
    farm.fields.forEach((field, index) => {
      const stage = fieldStageOf(field)
      if (stage === null) return
      views.push({
        coord: field.coord,
        home: farm.coord,
        crop: PLANTATION_CROP,
        stage,
        progress: fieldProgressOf(field),
        yield: field.yield,
        collected: Math.floor(field.collected),
        remaining: Math.ceil(fieldRemainingOf(field)),
        harvesting: farm.harvest?.field === index,
      })
    })
  }
  return views
}
