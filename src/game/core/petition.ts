/**
 * 请愿：村民隔一阵提一个愿望 —— 进池筛、摇人摇题、实现判定、落空时机都在这里。
 *
 * 纯数据与纯函数：世界状态从外面传，同种子同提出时刻永远同一份结果。
 */
import {
  DAY_GAME_SECONDS,
  PETITION_HOUR,
  PETITION_LIFE_GAME_SECONDS,
} from '@src/game/core/balance'
import {
  buildMenuOf,
  upgradeFamilyOf,
  type PlaceableBuilding,
} from '@src/game/core/construction'
import type { MealKind } from '@src/game/core/consumption'
import {
  calendarAt,
  festivalDeadlineAt,
  nextFestivalAt,
} from '@src/game/core/gameTime'
import type { CropId } from '@src/game/core/hex/specimens'
import { mixSeed, mulberry32 } from '@src/game/core/random'

export type PetitionKind = 'building' | 'smoked-fish' | 'festival' | 'corn'

/** 一条愿望：想要什么 */
export interface PetitionWish {
  readonly kind: PetitionKind
  /** `building` 愿望带的那一座 */
  readonly building?: PlaceableBuilding
}

/** 当前这条愿望：提的人、提什么、什么时候提、什么时候到期 */
export interface Petition extends PetitionWish {
  readonly villagerId: number
  readonly raisedAt: number
  readonly dueAt: number
}

/** 愿望池的筛选用状态：四类愿望各自够不够格都从这里读 */
export interface PetitionPoolState {
  /** 当前纪元：决定 `building` 愿望能提哪些建筑 */
  readonly age: number
  /** 已买下的科技卡：科技没解锁的建筑不进愿望池 */
  readonly techs: readonly string[]
  /** 镇上已经有的建筑（含在建）：升级系归一后有的不进池 */
  readonly present: readonly PlaceableBuilding[]
  /** 小镇口粮勾选 */
  readonly mealChoices: readonly MealKind[]
  /** 营地 + 仓库的熏鱼存货 */
  readonly smokedFish: number
  /** 下一场节：`until` 是到开席还有多少游戏秒 */
  readonly festival: {
    readonly until: number
    readonly confirmed: boolean
    readonly open: boolean
  }
  /** 买了 Corn 科技没有 */
  readonly cornOwned: boolean
  /** 还在种莓果的种植园座数 */
  readonly berryFarms: number
}

/**
 * 现在做得成的愿望池：`building` 每座缺的建筑各一条，其余三类够格各一条。
 * 摇不出就是空池（这一期空着，到下一个节点再试）。
 */
export function petitionPoolOf(state: PetitionPoolState): readonly PetitionWish[] {
  const present = state.present.map(upgradeFamilyOf)
  const pool: PetitionWish[] = buildMenuOf(state.age, state.techs)
    .filter((building) => !present.includes(building))
    .map((building) => ({ kind: 'building', building }))
  if (!state.mealChoices.includes('smoked-fish') && state.smokedFish > 0) {
    pool.push({ kind: 'smoked-fish' })
  }
  const festival = state.festival
  // AGE II 起、一年只开一次窗：2 天内有节、还没确认、还在截止前
  if (
    state.age >= 2 &&
    festival.open &&
    !festival.confirmed &&
    festival.until <= 2 * DAY_GAME_SECONDS
  ) {
    pool.push({ kind: 'festival' })
  }
  if (state.cornOwned && state.berryFarms > 0) pool.push({ kind: 'corn' })
  return pool
}

/** 从池子里摇下一条：愿望等概率、提的人在名单里等概率；池子或名单空交 `null` */
export function petitionOf(
  mapSeed: number,
  at: number,
  pool: readonly PetitionWish[],
  villagerIds: readonly number[],
): Petition | null {
  if (pool.length === 0 || villagerIds.length === 0) return null
  const rng = mulberry32(mixSeed(mapSeed, at))
  const wish = pool[Math.floor(rng() * pool.length)]!
  const villagerId = villagerIds[Math.floor(rng() * villagerIds.length)]!
  return { ...wish, villagerId, raisedAt: at, dueAt: at + PETITION_LIFE_GAME_SECONDS }
}

/** `festival` 愿望指向的那场节：提出时刻后的第一场 */
export function petitionFestivalAt(petition: Petition, seed: number): number {
  return nextFestivalAt(petition.raisedAt, seed)
}

/** 实现判定的世界读面 */
export interface PetitionWorld {
  /** 已经建成的建筑：升级系在判定里归一 */
  readonly built: readonly PlaceableBuilding[]
  /** 小镇口粮勾选 */
  readonly mealChoices: readonly MealKind[]
  /** 各种植园现在种什么 */
  readonly crops: readonly CropId[]
  /** 最近一场节庆的记录 */
  readonly festival: {
    readonly lastFestivalAt: number | null
    readonly lastResult: 'grand' | 'missed' | null
  }
  /** 地图种子：定位「那场节」 */
  readonly seed: number
}

/** 愿望实现了没有：四种判定各一条 */
export function petitionFulfilled(petition: Petition, world: PetitionWorld): boolean {
  switch (petition.kind) {
    case 'building':
      return (
        petition.building !== undefined &&
        world.built.some((entry) => upgradeFamilyOf(entry) === petition.building)
      )
    case 'smoked-fish':
      return world.mealChoices.includes('smoked-fish')
    case 'festival': {
      const at = petitionFestivalAt(petition, world.seed)
      return world.festival.lastFestivalAt === at && world.festival.lastResult === 'grand'
    }
    case 'corn':
      return world.crops.includes('corn')
  }
}

/**
 * 这条愿望到点落空的时刻：普通愿望到 `dueAt`；`festival` 愿望等不到期 ——
 * 那场节的截止没确认（`confirmedFor` 不是那场）就当场落空。
 */
export function petitionFallAt(
  petition: Petition,
  seed: number,
  confirmedFor: number | null,
): number {
  if (petition.kind !== 'festival') return petition.dueAt
  const at = petitionFestivalAt(petition, seed)
  const deadline = festivalDeadlineAt(calendarAt(at).year, seed)
  return confirmedFor === at ? petition.dueAt : Math.min(petition.dueAt, deadline)
}

/** 提出节点：`after` 之后第一个到点的提出钟点（正好卡在钟点上算到了） */
export function petitionNodeAfter(after: number): number {
  const day = Math.floor(after / DAY_GAME_SECONDS) * DAY_GAME_SECONDS
  const node = day + PETITION_HOUR * 3600
  return node >= after ? node : node + DAY_GAME_SECONDS
}
