/**
 * 经验：涨跌规则、读数与变动通知。
 *
 * 只做涨跌，不做消费：有人的平安日 +3（空镇没村民不发），断粮 / 维护欠费按小时扣，值域 [0, 当前上限]。
 * 上限跟着纪元与解锁项走（`experienceCapOf`）：AGE I 满格，AGE II 按解锁项（市场 / 科技）抬。
 * 每小时跟着消耗的节拍结算一次（`settleExperienceHour`），凌晨 4 点发日奖励。
 * 每一次实际生效的涨跌都排进变动队列（`notices`），顶部 toast 按它报消息；队列瞬时，不入档。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import {
  DAY_GAME_SECONDS,
  EXPERIENCE_AGE2_MAX,
  EXPERIENCE_DAILY_GAIN,
  EXPERIENCE_MAX,
  EXPERIENCE_SETTLE_HOUR,
  EXPERIENCE_STARVE_HOURS,
  EXPERIENCE_UNLOCK_CAP,
  EXPERIENCE_UPKEEP_HOURS,
  type MilestoneId,
} from '@src/game/core/balance'
import type { BuildSite } from '@src/game/core/construction'
import type { ResourceKind } from '@src/game/core/resources'
import type { TechState } from '@src/game/world/schema'

/**
 * 当前纪元的经验上限：AGE I 是总最大值；AGE II 从 `EXPERIENCE_AGE2_MAX` 起，
 * 每解锁一项（`age2Unlocks`）抬 `EXPERIENCE_UNLOCK_CAP`，封在总最大值；
 * AGE III 起平推总最大值，不再看解锁项。
 * 这是上限的唯一来源：上限不入档，由世界状态派生，规则与 UI 都跟着走。
 * 新纪元的规则在这里加分支；没写到分支的纪元按 AGE II 的算法算。
 */
export function experienceCapOf(age: number, unlocks: number): number {
  if (age < 2) return EXPERIENCE_MAX
  if (age >= 3) return EXPERIENCE_MAX
  return Math.min(EXPERIENCE_AGE2_MAX + unlocks * EXPERIENCE_UNLOCK_CAP, EXPERIENCE_MAX)
}

/** AGE II 的解锁项数：已落位的市场（全场至多一座）+ 已买下的科技 */
export function age2Unlocks(sites: readonly BuildSite[], tech: TechState | null): number {
  return (sites.some((site) => site.building === 'market') ? 1 : 0) + (tech?.owned.length ?? 0)
}

/** 经验条读数：当前值 / 当前上限 / 总最大值 / 当前纪元 + 还没被事件流取走的变动 */
export interface ExperienceView {
  readonly value: number
  readonly cap: number
  readonly max: number
  readonly age: number
  readonly notices: readonly ExperienceNotice[]
}

/** 变动的原因：各一句 toast 文案，里程碑那条带目标名、订单那条带货名 */
export type ExperienceReason =
  | 'camp'
  | 'daily'
  | 'starve'
  | 'upkeep'
  | 'market'
  | 'tech'
  | 'milestone'
  | 'festival'
  | 'petition'
  | 'order'

/** 一次经验变动：`delta` 是实际生效的量（封顶 / 托底后，正涨负跌）；里程碑带哪一条、订单带哪几种货 */
export interface ExperienceChange {
  readonly reason: ExperienceReason
  readonly delta: number
  readonly goal?: MilestoneId
  readonly order?: readonly ResourceKind[]
}

/** 入了队的经验变动：`id` 自增，事件流按它认新旧 */
export interface ExperienceNotice extends ExperienceChange {
  readonly id: number
}

/** 经验的运行时：状态随存档走，变动队列瞬时（只留最近几条） */
export interface ExperienceRuntime {
  readonly state: ExperienceState
  readonly notices: readonly ExperienceNotice[]
}

/** 经验状态：随存档走 */
export interface ExperienceState {
  /** 当前值 */
  readonly value: number
  /** 当前纪元（1 起）：升级换代，上限跟着 `experienceCapOf` 走 */
  readonly age: number
  /** 上一次 04:00 结算点；同一个结算点只发一次奖 */
  readonly settledAt: number
  /** 这个日里出过事（断粮 / 维护欠费）：出过就不发当天的 +3 */
  readonly incident: boolean
  /** 断粮累计小时，满 `EXPERIENCE_STARVE_HOURS` 扣 1 清零 */
  readonly starveHours: number
  /** 维护欠费累计小时，满 `EXPERIENCE_UPKEEP_HOURS` 扣 1 清零 */
  readonly upkeepHours: number
}

/** 初始状态：AGE I、值 0、无事、两个计数 0；`settledAt` 记开局那一刻（还没发过奖） */
export function initialExperience(settledAt: number): ExperienceState {
  return { value: 0, age: 1, settledAt, incident: false, starveHours: 0, upkeepHours: 0 }
}

/** `at` 这一刻之前、最近的 04:00 结算点 */
function settleGateAt(at: number): number {
  const day = Math.floor(at / DAY_GAME_SECONDS) * DAY_GAME_SECONDS
  const gate = day + EXPERIENCE_SETTLE_HOUR * 3600
  return at >= gate ? gate : gate - DAY_GAME_SECONDS
}

/** 状态 → 条的读数；`unlocks` 见 `age2Unlocks`，上限按它算 */
export function experienceViewOf(
  state: ExperienceState,
  unlocks: number,
  notices: readonly ExperienceNotice[] = [],
): ExperienceView {
  return {
    value: state.value,
    cap: experienceCapOf(state.age, unlocks),
    max: EXPERIENCE_MAX,
    age: state.age,
    notices,
  }
}

/** 升级换代：经验清零、age 进一位。清零不是七类变动，不排 notice */
export function upgradeExperience(state: ExperienceState): ExperienceState {
  return { ...state, value: 0, age: state.age + 1 }
}

/** 加经验（扣就传负数）：托底 0、封顶在 `cap`（`experienceCapOf` 派生），涨不过去就丢掉、不攒 */
export function addExperience(state: ExperienceState, delta: number, cap: number): ExperienceState {
  const value = Math.min(Math.max(state.value + delta, 0), cap)
  return value === state.value ? state : { ...state, value }
}

/** 队列只留最近几条：够事件流认新旧就行 */
const NOTICE_KEEP = 8

/**
 * 换上新状态、把变动排进队列：`id` 接着队尾自增（事件流按它认新旧），
 * `delta` 为 0 的（顶格 / 触底没真变）不进队。
 */
export function noticeExperience(
  runtime: ExperienceRuntime,
  state: ExperienceState,
  changes: readonly ExperienceChange[],
): ExperienceRuntime {
  let notices = runtime.notices
  for (const change of changes) {
    if (change.delta === 0) continue
    notices = [...notices, { ...change, id: (notices[notices.length - 1]?.id ?? 0) + 1 }]
  }
  if (notices.length > NOTICE_KEEP) notices = notices.slice(-NOTICE_KEEP)
  return state === runtime.state && notices === runtime.notices
    ? runtime
    : { state, notices }
}

/**
 * 送一笔经验（营地 / 市场 / 科技的赠送）并排进变动队列：上限按此刻的解锁项现算，
 * 调用方先把解锁项写进世界（市场落位、科技进 `owned`）再调，抬过的上限才接得住这一笔。
 * 里程碑的传 `goal`，变动原样带上（没有时不带这个键）。
 */
export function grantExperience(
  runtime: ExperienceRuntime,
  sites: readonly BuildSite[],
  tech: TechState | null,
  change: {
    readonly reason: ExperienceReason
    readonly amount: number
    readonly goal?: MilestoneId
    readonly order?: readonly ResourceKind[]
  },
): ExperienceRuntime {
  const cap = experienceCapOf(runtime.state.age, age2Unlocks(sites, tech))
  const state = addExperience(runtime.state, change.amount, cap)
  return noticeExperience(runtime, state, [
    {
      reason: change.reason,
      delta: state.value - runtime.state.value,
      ...(change.goal === undefined ? {} : { goal: change.goal }),
      ...(change.order === undefined ? {} : { order: change.order }),
    },
  ])
}

/**
 * 一小时的经验结算：先按事件记事 / 累计 / 扣分，再在 04:00 结算点发日奖励
 * （这一小时出的事也算这个日里的，先记事再发奖；同一个结算点只发一次）。
 * 日奖励是「有人的平安日」：`inhabited` 是这一小时镇上有没有村民，空镇不发。
 * `at` 是这一小时结束时刻的游戏秒，`cap` 是 `experienceCapOf` 派生的当前上限。
 * 这一小时的实际涨跌按发生顺序排进变动队列。
 */
export function settleExperienceHour(
  runtime: ExperienceRuntime,
  events: {
    readonly starved: boolean
    readonly upkeepShort: boolean
    readonly inhabited: boolean
  },
  at: number,
  cap: number,
): ExperienceRuntime {
  let state = runtime.state
  const changes: ExperienceChange[] = []
  /** 换新状态；值真变了就记一条变动（扣到 0 / 涨到顶都算没真变） */
  const commit = (next: ExperienceState, reason: ExperienceReason): void => {
    if (next.value !== state.value) changes.push({ reason, delta: next.value - state.value })
    state = next
  }
  const incident = state.incident || events.starved || events.upkeepShort
  if (incident !== state.incident) state = { ...state, incident }
  if (events.starved) {
    const starveHours = state.starveHours + 1
    if (starveHours >= EXPERIENCE_STARVE_HOURS) {
      commit(addExperience({ ...state, starveHours: 0 }, -1, cap), 'starve')
    } else {
      state = { ...state, starveHours }
    }
  }
  if (events.upkeepShort) {
    const upkeepHours = state.upkeepHours + 1
    if (upkeepHours >= EXPERIENCE_UPKEEP_HOURS) {
      commit(addExperience({ ...state, upkeepHours: 0 }, -1, cap), 'upkeep')
    } else {
      state = { ...state, upkeepHours }
    }
  }
  const gate = settleGateAt(at)
  if (gate > state.settledAt) {
    commit(
      addExperience(
        { ...state, settledAt: gate, incident: false },
        state.incident || !events.inhabited ? 0 : EXPERIENCE_DAILY_GAIN,
        cap,
      ),
      'daily',
    )
  }
  return noticeExperience(runtime, state, changes)
}
