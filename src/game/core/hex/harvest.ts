/**
 * 生产建筑的采集：在服务范围里由近到远采目标格，采完一格把树 / 石头与地面元素一起抹掉。
 *
 * 伐木场与采石场共用一个循环，差别只在 `GATHER_SPECS` 里那份规格：
 * 采什么资源、目标格是哪种元素、这一格有多少点、白夜速率、采完怎么抹掉。
 *
 * 全是纯函数：世界系统每帧把新的「场子状态 / 格子表 / 树与石头」写回去。
 * 时间按游戏时钟分档，跨档时分段累加。
 */
import {
  DAY_GAME_SECONDS,
  GATHER_CAPACITY,
  LUMBER_GATHER_GAME_SECONDS_DAY,
  LUMBER_GATHER_GAME_SECONDS_NIGHT,
  QUARRY_GATHER_GAME_SECONDS_DAY,
  QUARRY_GATHER_GAME_SECONDS_NIGHT,
  VILLAGER_DAY_END_HOUR,
  VILLAGER_DAY_START_HOUR,
} from '@src/game/core/balance'
import type { PlaceableBuilding } from '@src/game/core/construction'
import { coverageCells } from '@src/game/core/hex/coverage'
import { hexDistance, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { clockAt } from '@src/game/core/gameTime'
import {
  tileStoneOf,
  tileWoodOf,
  withoutRocks,
  withoutTrees,
  type MapProps,
} from '@src/game/core/hex/props'
import { isForestElement, isStoneElement, type TileMap } from '@src/game/core/hex/tiles'
import type { GroundElement } from '@src/game/core/hex/tiles'
import type { ResourceKind } from '@src/game/core/resources'

/** 一座生产建筑的采集状态：目标格、这一格已采多少、场里存了多少 */
export interface SiteHarvest {
  readonly camp: TileCoord
  readonly target: TileCoord | null
  /** 目标格的总量，挑中时算一次 */
  readonly targetAmount: number
  /** 目标格已采多少点 */
  readonly taken: number
  /** 场里存了多少点（不交给资源栏） */
  readonly stored: number
  /** 上次结算的游戏秒：满仓时也往前推，不把停采的时间补成产量 */
  readonly lastAt: number
}

/** 一种生产建筑的采集规格：伐木场与采石场只差这几项 */
export interface GatherSpec {
  /** 采出来的是哪种资源 */
  readonly resource: ResourceKind
  /** 白天 / 夜里各多少游戏秒 1 点 */
  readonly daySeconds: number
  readonly nightSeconds: number
  /** 目标格元素：树是 forest、石头是 stone */
  readonly isTarget: (element: GroundElement | undefined) => boolean
  /** 这一格有多少点 */
  readonly amountOf: (props: MapProps, coord: TileCoord) => number
  /** 采完一格：元素消失，这一格的树 / 石头也消失 */
  readonly withoutTarget: (
    tiles: TileMap,
    props: MapProps,
    coord: TileCoord,
  ) => { readonly tiles: TileMap; readonly props: MapProps }
}

/** 按建筑查规格：没登记的（营地、仓库、渔场…）不采集 */
export const GATHER_SPECS: Readonly<Partial<Record<PlaceableBuilding, GatherSpec>>> = {
  'lumber-camp': {
    resource: 'wood',
    daySeconds: LUMBER_GATHER_GAME_SECONDS_DAY,
    nightSeconds: LUMBER_GATHER_GAME_SECONDS_NIGHT,
    isTarget: isForestElement,
    amountOf: tileWoodOf,
    withoutTarget: (tiles, props, coord) => ({
      tiles: tiles.withoutElement(coord),
      props: withoutTrees(props, coord),
    }),
  },
  quarry: {
    resource: 'stone',
    daySeconds: QUARRY_GATHER_GAME_SECONDS_DAY,
    nightSeconds: QUARRY_GATHER_GAME_SECONDS_NIGHT,
    isTarget: isStoneElement,
    amountOf: tileStoneOf,
    withoutTarget: (tiles, props, coord) => ({
      tiles: tiles.withoutElement(coord),
      props: withoutRocks(props, coord),
    }),
  },
}

/** 结算一帧的结果：三份状态原样交回没变的那几份 */
export interface HarvestStep {
  readonly harvest: SiteHarvest
  readonly tiles: TileMap
  readonly props: MapProps
}

/** 这个钟点下每游戏秒采多少点：白天 1 份 / 夜里 1 份 */
export function gatherRateAt(spec: GatherSpec, hours: number): number {
  const day = hours >= VILLAGER_DAY_START_HOUR && hours < VILLAGER_DAY_END_HOUR
  return 1 / (day ? spec.daySeconds : spec.nightSeconds)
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
export function gatherPointsBetween(spec: GatherSpec, from: number, to: number): number {
  if (!(to > from)) return 0
  let cursor = from
  let points = 0
  while (cursor < to) {
    const end = Math.min(to, nextRateSwitch(cursor))
    points += (end - cursor) * gatherRateAt(spec, clockAt(cursor).hours)
    cursor = end
  }
  return points
}

/** 没有别座场子占格时的空集合 */
const NO_CLAIMS: ReadonlySet<string> = new Set()

/**
 * 范围里最近的一格目标：距离相同按 row、再按 col 排。
 * 采完的格子在格子表里已经没有目标元素，自然进不了候选；
 * 别座场子这一帧占着的格子（`claimed`）也不进候选 —— 一格只归一座场子采。
 */
export function nextGatherTile(
  camp: TileCoord,
  spec: GatherSpec,
  tiles: TileMap,
  radius: number,
  claimed: ReadonlySet<string> = NO_CLAIMS,
): TileCoord | null {
  const cells = coverageCells(camp, radius, tiles).filter(
    (cell) => spec.isTarget(tiles.get(cell)?.element) && !claimed.has(tileKey(cell)),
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
 * 结算一帧：目标没了就重挑，按当时钟点加产量，采满一格就抹掉换下一格。
 *
 * `claimed` 是这一帧已经归别座场子的格子：自己的目标被占了也当没了，丢掉进度重挑。
 * `taken` / `stored` 保留小数，界面按整数显示；满仓时目标与 `taken` 原样留着，
 * 等以后有搬运再接着采。这一刻什么都没变（同一时刻的重复结算）就原样交回同一份状态。
 */
export function gatherResource(
  harvest: SiteHarvest,
  spec: GatherSpec,
  tiles: TileMap,
  props: MapProps,
  now: number,
  radius: number,
  claimed: ReadonlySet<string> = NO_CLAIMS,
): HarvestStep {
  let nextTiles = tiles
  let nextProps = props
  let target = harvest.target
  let targetAmount = harvest.targetAmount
  let taken = harvest.taken
  let stored = harvest.stored

  // 目标被另一座场子先采掉 / 占着了：丢掉进度重挑
  if (
    target !== null &&
    (claimed.has(tileKey(target)) || !spec.isTarget(nextTiles.get(target)?.element))
  )
    target = null
  if (target === null) {
    target = nextGatherTile(harvest.camp, spec, nextTiles, radius, claimed)
    targetAmount = target === null ? 0 : spec.amountOf(nextProps, target)
    taken = 0
  }

  if (target !== null && stored < GATHER_CAPACITY) {
    const gain = Math.min(
      gatherPointsBetween(spec, harvest.lastAt, now),
      targetAmount - taken,
      GATHER_CAPACITY - stored,
    )
    taken += gain
    stored += gain
  }

  if (target !== null && targetAmount > 0 && taken >= targetAmount - 1e-9) {
    const stripped = spec.withoutTarget(nextTiles, nextProps, target)
    nextTiles = stripped.tiles
    nextProps = stripped.props
    // 立刻挑下一格：这一帧交回的元素与树石已经是采完之后的样子
    target = nextGatherTile(harvest.camp, spec, nextTiles, radius, claimed)
    targetAmount = target === null ? 0 : spec.amountOf(nextProps, target)
    taken = 0
  }

  const unchanged =
    now === harvest.lastAt &&
    target === harvest.target &&
    targetAmount === harvest.targetAmount &&
    taken === harvest.taken &&
    stored === harvest.stored
  return {
    harvest: unchanged
      ? harvest
      : { ...harvest, target, targetAmount, taken, stored, lastAt: now },
    tiles: nextTiles,
    props: nextProps,
  }
}

/** 满仓了没有：界面据此挂常驻气泡 */
export function isHarvestFull(harvest: SiteHarvest): boolean {
  return harvest.stored >= GATHER_CAPACITY
}
