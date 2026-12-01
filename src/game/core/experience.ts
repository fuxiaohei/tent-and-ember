/**
 * 经验：涨跌规则与读数。
 *
 * 只做涨跌，不做消费 / 解锁：平安日 +3，断粮 / 维护欠费按小时扣，值域 [0, 当前上限]。
 * 每小时跟着消耗的节拍结算一次（`settleExperienceHour`），凌晨 4 点发日奖励。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import {
  DAY_GAME_SECONDS,
  EXPERIENCE_DAILY_GAIN,
  EXPERIENCE_MAX,
  EXPERIENCE_SETTLE_HOUR,
  EXPERIENCE_STARVE_HOURS,
  EXPERIENCE_UPKEEP_HOURS,
} from '@src/game/core/balance'

/**
 * 当前上限：现在没有科技限制，恒等于总最大值。
 * 这是上限的唯一来源：将来科技解锁出现后在这里返回更小的值（如 40），
 * 规则与 UI 都跟着走，不用再动经验其它部分。
 */
export function experienceCapOf(): number {
  return EXPERIENCE_MAX
}

/** 经验条读数：当前值 / 当前上限 / 总最大值 */
export interface ExperienceView {
  readonly value: number
  readonly cap: number
  readonly max: number
}

/** 经验状态：随存档走 */
export interface ExperienceState {
  /** 当前值 */
  readonly value: number
  /** 上一次 04:00 结算点；同一个结算点只发一次奖 */
  readonly settledAt: number
  /** 这个日里出过事（断粮 / 维护欠费）：出过就不发当天的 +3 */
  readonly incident: boolean
  /** 断粮累计小时，满 `EXPERIENCE_STARVE_HOURS` 扣 1 清零 */
  readonly starveHours: number
  /** 维护欠费累计小时，满 `EXPERIENCE_UPKEEP_HOURS` 扣 1 清零 */
  readonly upkeepHours: number
}

/** 初始状态：值 0、无事、两个计数 0；`settledAt` 记开局那一刻（还没发过奖） */
export function initialExperience(settledAt: number): ExperienceState {
  return { value: 0, settledAt, incident: false, starveHours: 0, upkeepHours: 0 }
}

/** `at` 这一刻之前、最近的 04:00 结算点 */
function settleGateAt(at: number): number {
  const day = Math.floor(at / DAY_GAME_SECONDS) * DAY_GAME_SECONDS
  const gate = day + EXPERIENCE_SETTLE_HOUR * 3600
  return at >= gate ? gate : gate - DAY_GAME_SECONDS
}

/** 状态 → 条的读数 */
export function experienceViewOf(state: ExperienceState): ExperienceView {
  return { value: state.value, cap: experienceCapOf(), max: EXPERIENCE_MAX }
}

/**
 * 加经验（扣就传负数）：托底 0、封顶在当前上限，涨不过去就丢掉、不攒。
 * `cap` 缺省按 `experienceCapOf()`；显式传是给「上限小于总最大值」的场景留的口子。
 */
export function addExperience(
  state: ExperienceState,
  delta: number,
  cap = experienceCapOf(),
): ExperienceState {
  const value = Math.min(Math.max(state.value + delta, 0), cap)
  return value === state.value ? state : { ...state, value }
}

/**
 * 一小时的经验结算：先按事件记事 / 累计 / 扣分，再在 04:00 结算点发日奖励
 * （这一小时出的事也算这个日里的，先记事再发奖；同一个结算点只发一次）。
 * `at` 是这一小时结束时刻的游戏秒。
 */
export function settleExperienceHour(
  state: ExperienceState,
  events: { readonly starved: boolean; readonly upkeepShort: boolean },
  at: number,
  cap = experienceCapOf(),
): ExperienceState {
  let next = state
  const incident = next.incident || events.starved || events.upkeepShort
  if (incident !== next.incident) next = { ...next, incident }
  if (events.starved) {
    const starveHours = next.starveHours + 1
    next =
      starveHours >= EXPERIENCE_STARVE_HOURS
        ? addExperience({ ...next, starveHours: 0 }, -1, cap)
        : { ...next, starveHours }
  }
  if (events.upkeepShort) {
    const upkeepHours = next.upkeepHours + 1
    next =
      upkeepHours >= EXPERIENCE_UPKEEP_HOURS
        ? addExperience({ ...next, upkeepHours: 0 }, -1, cap)
        : { ...next, upkeepHours }
  }
  const gate = settleGateAt(at)
  if (gate <= next.settledAt) return next
  return addExperience(
    { ...next, settledAt: gate, incident: false },
    next.incident ? 0 : EXPERIENCE_DAILY_GAIN,
    cap,
  )
}
