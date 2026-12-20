/**
 * 生产建筑的采集：在服务范围里挑一格目标，按钟点速率往里加产量，采完一格就换下一格。
 *
 * 伐木场 / 采石场 / 渔场共用一个循环，差别只在 `GATHER_SPECS` 里那份规格：
 * 采什么资源、挑哪一格（近的 / 最多的）、这一格有多少点、工作 / 空闲速率、采完怎么改世界。
 *
 * 全是纯函数：世界系统每帧把新的「场子状态 / 格子表 / 树石 / 鱼」一起交进来，
 * 再把变了的那几份写回去。时间按游戏时钟分档，跨档时分段累加。
 */
import {
  CLAY_GATHER_GAME_SECONDS_IDLE,
  CLAY_GATHER_GAME_SECONDS_WORK,
  DAY_GAME_SECONDS,
  DAYS_PER_SEASON,
  FISHERY_GATHER_GAME_SECONDS_IDLE,
  FISHERY_GATHER_GAME_SECONDS_WORK,
  GATHER_CAPACITY,
  isStoneTerrain,
  LUMBER_GATHER_GAME_SECONDS_IDLE,
  LUMBER_GATHER_GAME_SECONDS_WORK,
  QUARRY_GATHER_GAME_SECONDS_IDLE,
  QUARRY_GATHER_GAME_SECONDS_WORK,
  STONE_PIT_FRACTION,
  workHoursOf,
  type WorkHours,
} from '@src/game/core/balance'
import type { PlaceableBuilding } from '@src/game/core/construction'
import { coverageCells } from '@src/game/core/hex/coverage'
import { emptiedFish, type FishStock } from '@src/game/core/hex/fish'
import { hexDistance, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { calendarAt, isWorkHour, workSecondsBetween } from '@src/game/core/gameTime'
import {
  tileDepositOf,
  tileStoneOf,
  tileWoodOf,
  withoutDeposits,
  withoutRocks,
  withoutTrees,
  type MapProps,
} from '@src/game/core/hex/props'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import { isFrozenSeason } from '@src/game/core/season'
import {
  isClayElement,
  isForestElement,
  isIronOreElement,
  isStoneElement,
  type TileMap,
} from '@src/game/core/hex/tiles'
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
  /** 下一次发车的门槛（一车..一车+2 里挑）；旧档没有这个字段，按一车量读 */
  readonly sendAt?: number
  /** 上次结算的游戏秒：满仓时也往前推，不把停采的时间补成产量 */
  readonly lastAt: number
}

/** 采集能碰到的那份世界：格子、树石、鱼。采完一格只改其中一份 */
export interface GatherWorld {
  readonly tiles: TileMap
  readonly props: MapProps
  readonly fish: ReadonlyMap<string, FishStock>
  /** 湖面冻住了：勾了 `pausesWhenFrozen` 的场子这一帧不采 */
  readonly frozen: boolean
}

/** 一种生产建筑的采集规格 */
export interface GatherSpec {
  /** 采出来的是哪种资源 */
  readonly resource: ResourceKind
  /** 工作时段：这一段按 `workSeconds` 速度采，其余按 `idleSeconds` */
  readonly workHours: WorkHours
  /** 工作时段 / 非工作时段各多少游戏秒 1 点 */
  readonly workSeconds: number
  readonly idleSeconds: number
  /** 挑哪一格：`nearest` 由近到远（木 / 石）、`fullest` 剩得最多（鱼） */
  readonly order: 'nearest' | 'fullest'
  /** 冬天湖面冻住时停产：只有渔场写 true */
  readonly pausesWhenFrozen?: boolean
  /** 这一格还能不能采：树石看元素，鱼看存量 > 0 */
  readonly isTarget: (world: GatherWorld, coord: TileCoord) => boolean
  /** 采完不会再长：范围里挑不到目标就是这一带采空了；鱼会回补，不写 */
  readonly exhaustible?: boolean
  /** 这一格有多少点 */
  readonly amountOf: (world: GatherWorld, coord: TileCoord) => number
  /** 采完一格：树石抹掉元素与活物，鱼把存量写 0、恢复从这一刻起算 */
  readonly withoutTarget: (world: GatherWorld, coord: TileCoord, now: number) => GatherWorld
}

/** 计时三件套：采集与锯木厂加工共用一份「多少秒一点」的口径 */
export type ProcessTiming = Pick<
  GatherSpec,
  'workHours' | 'workSeconds' | 'idleSeconds' | 'pausesWhenFrozen'
>

/** 这一格的鱼：没这一格就是 0 */
export function fishOf(world: GatherWorld, coord: TileCoord): number {
  return world.fish.get(tileKey(coord))?.current ?? 0
}

/** 伐木场与它升级后的 timber camp 共用一份采集规格 */
export const LUMBER_GATHER: GatherSpec = {
  resource: 'wood',
  workHours: workHoursOf('lumber-camp'),
  workSeconds: LUMBER_GATHER_GAME_SECONDS_WORK,
  idleSeconds: LUMBER_GATHER_GAME_SECONDS_IDLE,
  order: 'nearest',
  exhaustible: true,
  isTarget: (world, coord) => isForestElement(world.tiles.get(coord)?.element),
  amountOf: (world, coord) => tileWoodOf(world.props, coord),
  withoutTarget: (world, coord) => ({
    ...world,
    tiles: world.tiles.withoutElement(coord),
    props: withoutTrees(world.props, coord),
  }),
}

/** 采石场与它升级后的石料场共用一份采集规格 */
export const QUARRY_GATHER: GatherSpec = {
  resource: 'stone',
  workHours: workHoursOf('quarry'),
  workSeconds: QUARRY_GATHER_GAME_SECONDS_WORK,
  idleSeconds: QUARRY_GATHER_GAME_SECONDS_IDLE,
  order: 'nearest',
  exhaustible: true,
  isTarget: (world, coord) => isStoneElement(world.tiles.get(coord)?.element),
  amountOf: (world, coord) => tileStoneOf(world.props, coord),
  withoutTarget: (world, coord) => ({
    ...world,
    tiles: world.tiles.withoutElement(coord),
    props: withoutRocks(world.props, coord),
  }),
}

/** 按建筑查规格：营地、仓库、居住营地不采集 */
export const GATHER_SPECS: Readonly<Partial<Record<PlaceableBuilding, GatherSpec>>> = {
  'lumber-camp': LUMBER_GATHER,
  'timber-camp': LUMBER_GATHER,
  quarry: QUARRY_GATHER,
  'stone-yard': QUARRY_GATHER,
  /** 采矿场：和采石场同速同规矩，只是采铁矿石、矿量记在矿点上 */
  'iron-mine': {
    resource: 'metal',
    workHours: workHoursOf('iron-mine'),
    workSeconds: QUARRY_GATHER_GAME_SECONDS_WORK,
    idleSeconds: QUARRY_GATHER_GAME_SECONDS_IDLE,
    order: 'nearest',
    exhaustible: true,
    isTarget: (world, coord) => isIronOreElement(world.tiles.get(coord)?.element),
    amountOf: (world, coord) => tileDepositOf(world.props, coord)?.amount ?? 0,
    withoutTarget: (world, coord) => ({
      ...world,
      tiles: world.tiles.withoutElement(coord),
      props: withoutDeposits(world.props, coord),
    }),
  },
  /** 采土场：和伐木场同速同规矩，只是采黏土、矿量记在矿点上 */
  'clay-pit': {
    resource: 'clay',
    workHours: workHoursOf('clay-pit'),
    workSeconds: CLAY_GATHER_GAME_SECONDS_WORK,
    idleSeconds: CLAY_GATHER_GAME_SECONDS_IDLE,
    order: 'nearest',
    exhaustible: true,
    isTarget: (world, coord) => isClayElement(world.tiles.get(coord)?.element),
    amountOf: (world, coord) => tileDepositOf(world.props, coord)?.amount ?? 0,
    withoutTarget: (world, coord) => ({
      ...world,
      tiles: world.tiles.withoutElement(coord),
      props: withoutDeposits(world.props, coord),
    }),
  },
  fishery: {
    resource: 'fish',
    workHours: workHoursOf('fishery'),
    workSeconds: FISHERY_GATHER_GAME_SECONDS_WORK,
    idleSeconds: FISHERY_GATHER_GAME_SECONDS_IDLE,
    order: 'fullest',
    pausesWhenFrozen: true,
    // 湖本身一直都在，捞空的只是鱼少到 0，恢复后又进候选；冻住时挑不到目标
    isTarget: (world, coord) =>
      !world.frozen &&
      isWaterTerrain(world.tiles.get(coord)?.terrain) &&
      fishOf(world, coord) > 0,
    amountOf: fishOf,
    withoutTarget: (world, coord, now) => ({
      ...world,
      fish: emptiedFish(world.fish, coord, now),
    }),
  },
}

/** 结算一帧的结果：状态与世界哪份没变就原样交回 */
export interface HarvestStep {
  readonly harvest: SiteHarvest
  readonly world: GatherWorld
}

/** 这个钟点下每游戏秒采多少点：工作时段按工作速度、其余按空闲速度 */
export function gatherRateAt(spec: ProcessTiming, hours: number): number {
  return 1 / (isWorkHour(hours, spec.workHours) ? spec.workSeconds : spec.idleSeconds)
}

/** 下一次换季的绝对游戏秒 */
function nextSeasonSwitch(seconds: number): number {
  const season = DAYS_PER_SEASON * DAY_GAME_SECONDS
  return (Math.floor(seconds / season) + 1) * season
}

/**
 * 从 `from` 到 `to` 采到多少点：工作 / 非工作时段按各自速率累加，有效工时乘 `rate`
 * （效率系数，缺省 1）；会停产的场子跨换季时把冬天那几段跳过。
 */
export function gatherPointsBetween(spec: ProcessTiming, from: number, to: number, rate = 1): number {
  if (!(to > from)) return 0
  let cursor = from
  let points = 0
  while (cursor < to) {
    const end = Math.min(to, nextSeasonSwitch(cursor))
    const frozen =
      spec.pausesWhenFrozen === true && isFrozenSeason(calendarAt(cursor).season)
    if (!frozen) {
      const work = workSecondsBetween(cursor, end, spec.workHours)
      points += work / spec.workSeconds + (end - cursor - work) / spec.idleSeconds
    }
    cursor = end
  }
  return points * rate
}

/** 没有别座场子占格时的空集合 */
export const NO_CLAIMS: ReadonlySet<string> = new Set()

/** 采石坑的挖石节奏：一格石头地形按一般采石的 1/15 挖，跟着采石场同一批工作时段走 */
export const STONE_PIT_TIMING: ProcessTiming = {
  workHours: workHoursOf('quarry'),
  workSeconds: QUARRY_GATHER_GAME_SECONDS_WORK * STONE_PIT_FRACTION,
  idleSeconds: QUARRY_GATHER_GAME_SECONDS_IDLE * STONE_PIT_FRACTION,
}

/** 覆盖里的石头地形格数：采石坑按这个数挖石头，rocky / gravel 都算 */
export function stonePitTiles(tiles: TileMap, camp: TileCoord, radius: number): number {
  return coverageCells(camp, radius, tiles).filter((coord) =>
    isStoneTerrain(tiles.get(coord)!.terrain),
  ).length
}

/** 采石坑每游戏小时挖多少石头（工作时段的速率）：地形格数 × 每格 1/15 */
export function stonePitPerHour(tiles: TileMap, camp: TileCoord, radius: number): number {
  return (stonePitTiles(tiles, camp, radius) * 3600) / STONE_PIT_TIMING.workSeconds
}

/**
 * 采石坑从 `from` 到 `to` 凭空挖出来的石头：地形格数 × 每格 1/15，满仓封顶。
 * 只看地形 —— 地形上的石头余量不动，采没采完都照挖。
 */
export function stonePitGain(
  tiles: TileMap,
  camp: TileCoord,
  radius: number,
  from: number,
  to: number,
  stored: number,
  rate = 1,
): number {
  return Math.min(
    gatherPointsBetween(STONE_PIT_TIMING, from, to, stonePitTiles(tiles, camp, radius) * rate),
    GATHER_CAPACITY - stored,
  )
}

/**
 * 范围里该采的那一格：`nearest` 由近到远（同距按 row、再按 col），
 * `fullest` 剩得最多（并列再按距离、row、col）。
 * 采完的树石格在格子表里已经没有目标元素，捞空的湖鱼是 0，都自然进不了候选；
 * 别座场子这一帧占着的格子（`claimed`）也不进候选 —— 一格只归一座场子采。
 */
export function nextGatherTile(
  camp: TileCoord,
  spec: GatherSpec,
  world: GatherWorld,
  radius: number,
  claimed: ReadonlySet<string> = NO_CLAIMS,
): TileCoord | null {
  const cells = coverageCells(camp, radius, world.tiles).filter(
    (cell) => spec.isTarget(world, cell) && !claimed.has(tileKey(cell)),
  )
  if (cells.length === 0) return null
  const scored = cells.map((cell) => ({
    cell,
    amount: spec.order === 'fullest' ? spec.amountOf(world, cell) : 0,
    distance: hexDistance(camp, cell),
  }))
  scored.sort((a, b) => {
    if (a.amount !== b.amount) return b.amount - a.amount
    if (a.distance !== b.distance) return a.distance - b.distance
    if (a.cell.row !== b.cell.row) return a.cell.row - b.cell.row
    return a.cell.col - b.cell.col
  })
  return scored[0]!.cell
}

/**
 * 结算一帧：目标没了就重挑，按当时钟点加产量，采满一格就改世界并换下一格。
 *
 * `claimed` 是这一帧已经归别座场子的格子：自己的目标被占了也当没了，丢掉进度重挑。
 * `taken` / `stored` 保留小数，界面按整数显示；满仓时目标与 `taken` 原样留着，
 * 等有搬运时再接着采。有效工时乘 `rate`（效率系数，缺省 1）。
 * 这一刻什么都没变（同一时刻的重复结算）就原样交回同一份状态。
 */
export function gatherResource(
  harvest: SiteHarvest,
  spec: GatherSpec,
  world: GatherWorld,
  now: number,
  radius: number,
  claimed: ReadonlySet<string> = NO_CLAIMS,
  rate = 1,
): HarvestStep {
  let current = world
  let target = harvest.target
  let targetAmount = harvest.targetAmount
  let taken = harvest.taken
  let stored = harvest.stored

  // 目标被另一座场子先采掉 / 占着了：丢掉进度重挑
  if (target !== null && (claimed.has(tileKey(target)) || !spec.isTarget(current, target)))
    target = null
  if (target === null) {
    target = nextGatherTile(harvest.camp, spec, current, radius, claimed)
    targetAmount = target === null ? 0 : spec.amountOf(current, target)
    taken = 0
  }

  if (target !== null && stored < GATHER_CAPACITY) {
    const gain = Math.min(
      gatherPointsBetween(spec, harvest.lastAt, now, rate),
      targetAmount - taken,
      GATHER_CAPACITY - stored,
    )
    taken += gain
    stored += gain
  }

  if (target !== null && targetAmount > 0 && taken >= targetAmount - 1e-9) {
    current = spec.withoutTarget(current, target, now)
    // 立刻挑下一格：这一帧交回的世界已经是采完之后的样子
    target = nextGatherTile(harvest.camp, spec, current, radius, claimed)
    targetAmount = target === null ? 0 : spec.amountOf(current, target)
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
    world: current,
  }
}

/** 满仓了没有：界面据此挂常驻气泡 */
export function isHarvestFull(harvest: SiteHarvest): boolean {
  return harvest.stored >= GATHER_CAPACITY
}

/** 这一带已经采空了没有：只有不会再生的场子挑不到目标才算；鱼会回补 */
export function isHarvestExhausted(spec: GatherSpec, harvest: SiteHarvest): boolean {
  return spec.exhaustible === true && harvest.target === null
}
