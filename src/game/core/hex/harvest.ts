/**
 * 伐木场采伐：在服务范围里由近到远砍林地，采完一格把树与地面元素一起抹掉。
 *
 * 全是纯函数：世界系统每帧把新的「场子状态 / 格子表 / 树」写回去。
 * 时间按游戏时钟分档：08:00~18:00 每游戏小时 1 点，其余每 2 小时 1 点。
 */
import {
  DAY_GAME_SECONDS,
  LUMBER_CAPACITY,
  LUMBER_GATHER_GAME_SECONDS_DAY,
  LUMBER_GATHER_GAME_SECONDS_NIGHT,
  VILLAGER_DAY_END_HOUR,
  VILLAGER_DAY_START_HOUR,
} from '@src/game/core/balance'
import { coverageCells } from '@src/game/core/hex/coverage'
import { hexDistance, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { clockAt } from '@src/game/core/gameTime'
import { tileWoodOf, withoutTrees, type MapProps } from '@src/game/core/hex/props'
import { isForestElement, type TileMap } from '@src/game/core/hex/tiles'

/** 一座伐木场的采集状态：目标格、这一格已采多少、场里存了多少 */
export interface LumberHarvest {
  readonly camp: TileCoord
  readonly target: TileCoord | null
  /** 目标格的总量，挑中时算一次 */
  readonly targetWood: number
  /** 目标格已采多少点 */
  readonly taken: number
  /** 场里存了多少点（不交给资源栏） */
  readonly stored: number
  /** 上次结算的游戏秒：满仓时也往前推，不把停采的时间补成木头 */
  readonly lastAt: number
}

/** 结算一帧的结果：三份状态原样交回没变的那几份 */
export interface HarvestStep {
  readonly harvest: LumberHarvest
  readonly tiles: TileMap
  readonly props: MapProps
}

/** 这个钟点下每游戏秒采多少点：白天 1 小时 1 点，夜里 2 小时 1 点 */
export function gatherRateAt(hours: number): number {
  const day = hours >= VILLAGER_DAY_START_HOUR && hours < VILLAGER_DAY_END_HOUR
  return 1 / (day ? LUMBER_GATHER_GAME_SECONDS_DAY : LUMBER_GATHER_GAME_SECONDS_NIGHT)
}

/** 下一次换档（08:00 / 18:00）的绝对游戏秒 */
function nextRateSwitch(seconds: number): number {
  const day = Math.floor(seconds / DAY_GAME_SECONDS) * DAY_GAME_SECONDS
  const ofDay = seconds - day
  const dayStart = VILLAGER_DAY_START_HOUR * 3600
  const dayEnd = VILLAGER_DAY_END_HOUR * 3600
  if (ofDay < dayStart) return day + dayStart
  if (ofDay < dayEnd) return day + dayEnd
  return day + DAY_GAME_SECONDS + dayStart
}

/** 从 `from` 到 `to` 采到多少点：跨 08:00 / 18:00 时分段按各自速率算 */
export function gatherPointsBetween(from: number, to: number): number {
  if (!(to > from)) return 0
  let cursor = from
  let points = 0
  while (cursor < to) {
    const end = Math.min(to, nextRateSwitch(cursor))
    points += (end - cursor) * gatherRateAt(clockAt(cursor).hours)
    cursor = end
  }
  return points
}

/** 没有别座场子占格时的空集合 */
const NO_CLAIMS: ReadonlySet<string> = new Set()

/**
 * 范围里最近的一格林地：距离相同按 row、再按 col 排。
 * 采完的格子在格子表里已经没有树林元素，自然进不了候选；
 * 别座伐木场这一帧占着的格子（`claimed`）也不进候选 —— 一格只归一座场子采。
 */
export function nextHarvestTile(
  camp: TileCoord,
  tiles: TileMap,
  radius: number,
  claimed: ReadonlySet<string> = NO_CLAIMS,
): TileCoord | null {
  const cells = coverageCells(camp, radius, tiles).filter(
    (cell) => isForestElement(tiles.get(cell)?.element) && !claimed.has(tileKey(cell)),
  )
  if (cells.length === 0) return null
  cells.sort((a, b) => {
    const distance = hexDistance(camp, a) - hexDistance(camp, b)
    if (distance !== 0) return distance
    if (a.row !== b.row) return a.row - b.row
    return a.col - b.col
  })
  return cells[0]!
}

/**
 * 结算一帧：目标没了就重挑，按当时钟点加木头，采满一格就抹树换下一格。
 *
 * `claimed` 是这一帧已经归别座场子的格子：自己的目标被占了也当没了，丢掉进度重挑。
 * `taken` / `stored` 保留小数，界面按整数显示；满仓时目标与 `taken` 原样留着，
 * 等以后有搬运再接着采。这一刻什么都没变（同一时刻的重复结算）就原样交回同一份状态。
 */
export function gatherWood(
  harvest: LumberHarvest,
  tiles: TileMap,
  props: MapProps,
  now: number,
  radius: number,
  claimed: ReadonlySet<string> = NO_CLAIMS,
): HarvestStep {
  let nextTiles = tiles
  let nextProps = props
  let target = harvest.target
  let targetWood = harvest.targetWood
  let taken = harvest.taken
  let stored = harvest.stored

  // 目标被另一座伐木场先采掉 / 占着了：丢掉进度重挑
  if (
    target !== null &&
    (claimed.has(tileKey(target)) || !isForestElement(nextTiles.get(target)?.element))
  )
    target = null
  if (target === null) {
    target = nextHarvestTile(harvest.camp, nextTiles, radius, claimed)
    targetWood = target === null ? 0 : tileWoodOf(nextProps, target)
    taken = 0
  }

  if (target !== null && stored < LUMBER_CAPACITY) {
    const gain = Math.min(
      gatherPointsBetween(harvest.lastAt, now),
      targetWood - taken,
      LUMBER_CAPACITY - stored,
    )
    taken += gain
    stored += gain
  }

  if (target !== null && targetWood > 0 && taken >= targetWood - 1e-9) {
    nextTiles = nextTiles.withoutElement(target)
    nextProps = withoutTrees(nextProps, target)
    // 立刻挑下一格：这一帧交回去的树与元素已经是采完之后的样子
    target = nextHarvestTile(harvest.camp, nextTiles, radius, claimed)
    targetWood = target === null ? 0 : tileWoodOf(nextProps, target)
    taken = 0
  }

  const unchanged =
    now === harvest.lastAt &&
    target === harvest.target &&
    targetWood === harvest.targetWood &&
    taken === harvest.taken &&
    stored === harvest.stored
  return {
    harvest: unchanged
      ? harvest
      : { ...harvest, target, targetWood, taken, stored, lastAt: now },
    tiles: nextTiles,
    props: nextProps,
  }
}

/** 满仓了没有：界面据此挂常驻气泡 */
export function isHarvestFull(harvest: LumberHarvest): boolean {
  return harvest.stored >= LUMBER_CAPACITY
}
