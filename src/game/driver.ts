/**
 * 驱动层：世界 + 场景 + 循环 + 命令 / 事件。
 *
 * UI 只跟这四样打交道：
 *   读    `view()` 每帧快照
 *   命令  具名方法（倍率 / 暂停 / 视角 / 选中）
 *   事件  `onEvent`（选格 / 缩放 / 统计 / 场景失败）
 *   步进  `step(realSeconds)`；`mount()` 起的 rAF 循环只是自动调它
 *
 * 不 import Solid / 文案：UI 壳订阅事件、发命令；场景建不起来时只发 `scene-failed`，
 * 提示文案归壳。不调用 `mount()` 也能用 `step()` 与命令（测试 / 无渲染宿主）。
 */
import {
  buildingSerialOf,
  isPausable,
  jobSlotsOf,
  placeBlock,
  type PlaceableBuilding,
  type PlaceBlock,
  type UpgradeBlock,
} from '@src/game/core/construction'
import { DEFAULT_SPEED, type GameSpeed } from '@src/game/core/gameTime'
import { DAY_GAME_SECONDS, type MilestoneId, type TerrainKind } from '@src/game/core/balance'
import type { GameSave } from '@src/game/core/save'
import type { ChronicleEvent } from '@src/game/world/schema'
import type { MealKind } from '@src/game/core/consumption'
import type { TradeRequest } from '@src/game/core/trade'
export type {
  BuyOfferView,
  OrderView,
  TechView,
  TownView,
  TradeOfferView,
  TradeView,
} from '@src/game/world/gameWorld'
import type { TechId } from '@src/game/core/balance'
import { sameCoord } from '@src/game/core/hex/coords'
import { festivalTileOf } from '@src/game/core/hex/festivalTile'
import { moodBandOf } from '@src/game/core/mood'
import type { BuildingId, CropId, CropStage } from '@src/game/core/hex/specimens'
import { DEFAULT_SEASON, type SeasonKind } from '@src/game/core/season'
import { DEFAULT_WEATHER, type Weather } from '@src/game/core/weather'
import type { TileCoord, TileFrame } from '@src/game/core/hex/coords'
import type { Terrain } from '@src/game/core/hex/terrain'
import { nextSelectedTile } from '@src/game/core/hex/tileSelection'
import type { ExperienceReason } from '@src/game/core/experience'
import {
  BASIC_RESOURCE_KINDS,
  STORED_RESOURCE_KINDS,
  type ResourceKind,
  type ResourceStock,
} from '@src/game/core/resources'
import { tileResourcesOf, type TileResources } from '@src/game/core/hex/props'
import type { GroundElement } from '@src/game/core/hex/tiles'
import {
  createHexGridScene,
  type BuildMode,
  type CameraMode,
  type HexGridScene,
  type HexGridSceneOptions,
  type SceneStats,
  type SiteOnIsland,
} from '@src/game/render/hexGridScene'
import {
  createGameWorld,
  type ChronicleView,
  type FoundedView,
  type GoalView,
  type PetitionView,
  type SelectedVillagerView,
  type StoreView,
  type WorldView,
} from '@src/game/world/gameWorld'
import type { MilestoneProgress } from '@src/game/core/milestones'

/**
 * 页面只用 `game/driver` 的类型：镜头模式、绘制统计与世界快照在这里转出，
 * 首页不 import `render/`，换渲染器时改驱动层一处。
 */
export type {
  BuildMode,
  CameraMode,
  ChronicleView,
  FoundedView,
  GoalView,
  HexGridScene,
  HexGridSceneOptions,
  MilestoneProgress,
  PetitionView,
  SceneStats,
  SelectedVillagerView,
  StoreView,
  TradeRequest,
  WorldView,
}

/** 单帧最多推进的现实毫秒数：切后台回来别让世界时钟跳一大段 */
const MAX_FRAME_MS = 250

/** 选中格的数据：驱动层交给 UI 的纯数据，不含查询方法 */
export interface TileSelection {
  readonly coord: TileCoord
  readonly terrain: Terrain
  readonly element?: GroundElement
  /** 这一格上的建筑 */
  readonly building?: BuildingId
  /** 建筑编号（同系按落位顺序 1 起，落位即定、升级不改号）；唯一建筑不带 */
  readonly serial?: number
  /** 商队正驻在这一格：白天来访 `resting` / 过夜 `camped`（不在场不带） */
  readonly caravan?: 'resting' | 'camped'
  /** 这一格工地的岗位：没有岗位要求的建筑不带 */
  readonly job?: { readonly required: number; readonly assigned: number }
  /** 这一格是某座生产场正在采的目标格：值是采的资源，界面按它决定给哪一项标趋势符号 */
  readonly gathering?: ResourceKind
  /** 这一格是生产建筑：自己采的是什么资源、库存 / 上限 */
  readonly inventory?: {
    readonly resource: ResourceKind
    readonly stored: number
    readonly capacity: number
    readonly full: boolean
    /** 木 / 石已经在范围里采空了：卡片与气泡据此给红色提示 */
    readonly exhausted?: boolean
    /** 种植园才有：这一片现在种什么、能选哪几种 */
    readonly crop?: CropId
    readonly cropChoices?: readonly CropId[]
    /** 锯木厂 / 熏鱼坊才有：原料仓各条（锯木厂一条木头，熏鱼坊木头 + 鱼） */
    readonly raws?: readonly { readonly kind: ResourceKind; readonly stored: number; readonly capacity: number }[]
  }
  /** 这一格是莓果田：作物、哪一茬、长到熟的进度、还剩多少 */
  readonly field?: {
    readonly crop: CropId
    readonly stage: CropStage
    readonly progress: number
    readonly remaining: number
    readonly harvesting: boolean
  }
  /** 这一格是正在长的幼林：长的进度 0~1 */
  readonly growth?: { readonly progress: number }
  /** 建成的生产建筑才有：现在是否暂停 */
  readonly pause?: { readonly paused: boolean }
  /** 这一格是 basecamp：升级按钮（`block` 是卡住的那一项，`null` = 可以升级） */
  readonly upgrade?: { readonly block: UpgradeBlock }
  /** 这一格是营地 / 仓库：这一份仓储的合计 / 上限与分类明细 */
  readonly storage?: {
    readonly total: number
    readonly capacity: number
    readonly stock: ResourceStock
    /** 明细列哪些资源：AGE II 前只有基础四种 */
    readonly kinds: readonly ResourceKind[]
  }
  /** 这一格的资源合计 */
  readonly resources: TileResources
}

/** 驱动层事件：判别联合，载荷都是纯数据 */
export type GameEvent =
  /** 选格结果；`null` = 收起，`changed` = 玩家真的换了选中格（false 是同格卡片刷新） */
  | { readonly type: 'tile-selected'; readonly tile: TileSelection | null; readonly changed: boolean }
  /** 镜头缩放变了（含初始与复原） */
  | { readonly type: 'zoom-changed'; readonly zoom: number }
  /** 调试统计刷新 */
  | { readonly type: 'stats-changed'; readonly stats: SceneStats }
  /** 场景建不起来（显卡 / 权限）；文案归壳 */
  | { readonly type: 'scene-failed'; readonly message: string }
  /** 场景建好就绪；loading 壳用它判揭幕 */
  | { readonly type: 'scene-ready' }
  /** 游戏日翻页（跨过 0 点）：壳写自动存档，一次 tick 跨多天也只发一条 */
  | { readonly type: 'day-started' }
  /** 建筑落位成功：壳退出放置模式 */
  | { readonly type: 'building-placed'; readonly building: PlaceableBuilding }
  /** 大营建镇成功：壳立即弹总结弹框（读档补办不弹） */
  | { readonly type: 'town-founded'; readonly at: number }
  /** 这一格落不下去：壳在格子上方弹一句原因 */
  | { readonly type: 'build-blocked'; readonly coord: TileCoord; readonly reason: PlaceBlock }
  /** 经验涨跌（实际生效的量）：壳在顶部居中弹一条 toast */
  | {
      readonly type: 'experience-changed'
      readonly reason: Exclude<ExperienceReason, 'milestone' | 'order'>
      readonly delta: number
    }
  /** 里程碑达成的涨跌：toast 带目标名，`goal` 是哪一条 */
  | {
      readonly type: 'experience-changed'
      readonly reason: 'milestone'
      readonly delta: number
      readonly goal: MilestoneId
    }
  /** 订单交割的涨跌：toast 带货名，`order` 是哪一组货 */
  | {
      readonly type: 'experience-changed'
      readonly reason: 'order'
      readonly delta: number
      readonly order: readonly ResourceKind[]
    }
  /** 选人结果；`null` = 收起，`changed` = 玩家真的换了选中的人（false 是同人卡片刷新） */
  | {
      readonly type: 'villager-selected'
      readonly villager: SelectedVillagerView | null
      readonly changed: boolean
    }
  /** 大事记新条目（离乡 / 迁入）：壳按类型弹一条 toast */
  | { readonly type: 'chronicle-entry'; readonly entry: ChronicleEvent }
  /** 门外的客人走到中心了：壳弹一条到场提示 */
  | { readonly type: 'guests-arrived'; readonly count: number }
  /** 门外的客人等不到答复走了：壳弹一条超时提示 */
  | { readonly type: 'guests-expired' }

export interface GameDriverOptions {
  readonly frame: TileFrame
  /** 地图种子，缺省用世界默认值 */
  readonly seed?: number
  /** 开局游戏秒数，缺省 0 */
  readonly startSeconds?: number
  /** 开局仓储，缺省是默认资源表（`?resource=` 从这里进来） */
  readonly resources?: ResourceStock
  /** 地图名字，进存档用 */
  readonly name?: string
  /** 存档开局：种子 / 时间 / 状态都以它为准 */
  readonly save?: GameSave
  /** 地形档，缺省标准；存档开局以存档为准 */
  readonly terrain?: TerrainKind
  /** 事件流：游戏 + 场景输入 */
  readonly onEvent?: (event: GameEvent) => void
  /**
   * 每帧推进完调一次：`changed` = 世界快照换了对象（没人动时是同一个，
   * 壳可以照它省掉重绘）。
   */
  readonly onFrame?: (view: WorldView, changed: boolean) => void
  /** 建场景的工厂：缺省是 three 网格场景；测试与别的宿主可以换一实现 */
  readonly createScene?: (
    container: HTMLElement,
    options: HexGridSceneOptions,
  ) => Promise<HexGridScene>
}

export interface GameDriver {
  /** 这一帧的世界快照 */
  view(): WorldView
  /** 当前倍率（含已提交但还没 tick 的命令） */
  speed(): GameSpeed
  /**
   * 同步推进一帧：`realSeconds` 是现实秒（倍率由世界乘）。
   * rAF 循环只是自动调它，测试里可以手动步进。
   */
  step(realSeconds: number): void
  /** 建场景并起 rAF 循环；场景异步就绪，失败走 `scene-failed` */
  mount(container: HTMLElement): void
  /** 全拆：停循环、释放场景 */
  dispose(): void
  /** 存档快照 */
  saveGame(): GameSave
  /** 载入存档：整局换掉，场景照常逐帧刷新；镜头与倍率不动 */
  loadGame(save: GameSave): void

  // —— 命令：只填宿主输入 / 改驱动状态，结果等下一帧 `view()` 回来 ——
  /** 直接设倍率（0 = 暂停）；非 0 会记成下次继续的倍率 */
  setSpeed(speed: GameSpeed): void
  /** 暂停 ↔ 继续：继续时回到暂停前的倍率 */
  togglePause(): void
  /** 镜头拖拽行为：平移 / 旋转 */
  setCameraMode(mode: CameraMode): void
  /** 天气：多云铺云影，雨天再下雨 */
  setWeather(weather: Weather): void
  /** 季节：地面与森林按当季换色 */
  setSeason(season: SeasonKind): void
  /** 进出放置模式：场景里跟着鼠标画这一座的虚影与覆盖范围 */
  setPlacing(building: PlaceableBuilding | null): void
  /** 暂停 / 恢复一座建成的生产建筑；结果等下一帧 `view()` 回来 */
  setSitePaused(coord: TileCoord, paused: boolean): void
  /** 把营地升级成 grand camp：条件判定在世界里再做一遍，不满足不动 */
  upgradeCamp(): void
  /** 把大营升级成 3 格大帐（建镇）：条件判定在世界里再做一遍，不满足不动 */
  upgradeGreatCamp(): void
  /** 成交一整单资源换金币：合法性在世界里再判一遍，不满足当没点 */
  trade(request: TradeRequest): void
  /** 买入一整单基本货：金币 / 空位在世界里再判一遍，不满足当没点 */
  buy(request: TradeRequest): void
  /** 交割订单：货不够 / 已交割在世界里再判一遍，不满足当没点 */
  deliverOrder(index: number): void
  /** 买一项科技：金币不够 / 已买过在世界里再判一遍，不满足当没点 */
  buyTech(tech: TechId): void
  /** 把一座建成的伐木场升级成 timber camp：科技、空位在世界里再判一遍，不满足不动 */
  upgradeLumberCamp(coord: TileCoord): void
  /** 换小镇口粮选择：至少一种由世界再兜一遍，不满足回到默认 */
  setMealChoices(choices: readonly MealKind[]): void
  /** 确认今年的节：条件与资源在世界里再判一遍，不满足当没点 */
  confirmFestival(): void
  /** 把一座种植园改成种什么：能不能改由世界再判一遍（玉米要买下 Corn 科技） */
  setPlantationCrop(coord: TileCoord, crop: CropId): void
  /** 某一格在屏幕上的位置（气泡锚点）；场景没起来时没有 */
  anchorOf(coord: TileCoord): { readonly x: number; readonly y: number } | undefined
  /** 回到默认视角 */
  resetView(): void
  /** 场景点选一格；同一格再点收起，点 `null` 保持原样。换格 / 收起会把选中的人一起收掉 */
  select(coord: TileCoord | null): void
  /** 场景点人：换成独立人物卡（收掉格）；同一个人再点、或点 `null` 都是收起 */
  selectVillager(id: number | null): void
  /** 在地块卡里点人：人物块就地展开，格卡不动；再点 / `null` 收起 */
  focusVillager(id: number | null): void
  /** 镜头平滑挪到这一格中心 */
  centerOn(coord: TileCoord): void
  /** 答复门外的客人：都收下 / 都请回（还在路上 / 没人时当没点） */
  settleGuests(decision: 'accept' | 'reject'): void
  /** 取景时钟覆盖：只换场景色调，世界时间 / 日程 / 存档不动；`null` 跟世界时钟 */
  setClockOverride(secondsOfDay: number | null): void
  /** 拍照：场景画进 PNG 原样交回；场景没起来回 `null` */
  capturePhoto(): Promise<Blob | null>
}

/** 选择卡片读得到的视图切片：夹具按它造，不用整份 WorldView */
export type SelectionView = Pick<
  WorldView,
  | 'tiles'
  | 'props'
  | 'fish'
  | 'sites'
  | 'caravanPost'
  | 'caravan'
  | 'stores'
  | 'fields'
  | 'campUpgrade'
  | 'greatCampUpgrade'
  | 'experience'
  | 'plantings'
>

/** 把采集目标已经采走的部分从这一格资源里扣掉：卡片显示的是目标格还剩多少 */
function depleteResources(
  resources: TileResources,
  kind: ResourceKind,
  remaining: number,
): TileResources {
  const left = (value: number): number => Math.max(0, Math.min(value, remaining))
  if (kind === 'wood') return { ...resources, wood: left(resources.wood) }
  if (kind === 'stone') return { ...resources, stone: left(resources.stone) }
  return { ...resources, fish: { ...resources.fish, current: left(resources.fish.current) } }
}

/**
 * 一格的选择数据：驱动层与测试共用。
 *
 * 采集中（生产建筑的采集格）把已经采走的部分从那种资源里扣掉，并带上 `gathering`（等于采的是什么）；
 * `props` 里采完的格子树 / 石头已经没了，资源自然是 0。
 */
export function selectionOf(view: SelectionView, coord: TileCoord): TileSelection | null {
  const info = view.tiles.get(coord)
  if (info === undefined || !info.inside) return null
  const site = view.sites.find(
    (next) =>
      sameCoord(next.coord, coord) ||
      (next.annexes?.some((annex) => sameCoord(annex, coord)) ?? false),
  )
  const serial = site === undefined ? null : buildingSerialOf(view.sites, coord)
  const field = view.fields.find((next) => sameCoord(next.coord, coord))
  const store = view.stores.find((next) => sameCoord(next.coord, coord))
  const required = site === undefined ? 0 : jobSlotsOf(site.building)
  // 采集目标挂在伐木场那条工地上，选中的是目标格，不是伐木场本身
  const gatheringSite = view.sites.find(
    (next) =>
      next.harvest?.target !== null &&
      next.harvest?.target !== undefined &&
      sameCoord(next.harvest.target, coord),
  )
  const harvest = gatheringSite?.harvest
  // 暂停 / 没工人的场不算在采，目标格不标 Gathering
  const gathering =
    gatheringSite === undefined ||
    gatheringSite.paused ||
    gatheringSite.workers.length === 0
      ? undefined
      : harvest?.resource
  const resources = tileResourcesOf(view.props, view.fish, coord)
  const planting = view.plantings.find((entry) => sameCoord(entry.coord, coord))
  return {
    coord,
    terrain: info.terrain,
    ...(info.element === undefined ? {} : { element: info.element }),
    ...(site === undefined ? {} : { building: site.building }),
    // 商队出现点那格也标建筑一栏：牌子就是那面旗
    ...(view.caravanPost !== null && sameCoord(view.caravanPost, coord)
      ? { building: 'caravan-post' as const }
      : {}),
    ...(serial === null ? {} : { serial }),
    // 商队正驻在这一格（落脚格 + 歇脚 / 过夜两段）：卡片多一行 Caravan
    ...(view.caravan !== null &&
    (view.caravan.stage === 'resting' || view.caravan.stage === 'camped') &&
    sameCoord(view.caravan.target, coord)
      ? { caravan: view.caravan.stage }
      : {}),
    ...(field === undefined
      ? {}
      : {
          field: {
            crop: field.crop,
            stage: field.stage,
            progress: field.progress,
            remaining: field.remaining,
            harvesting: field.harvesting,
          },
        }),
    ...(required === 0 || site === undefined || site.paused
      ? {}
      : { job: { required, assigned: site.workers.length } }),
    ...(gathering === undefined ? {} : { gathering }),
    ...(site === undefined || site.stage !== 'finished' || !isPausable(site.building)
      ? {}
      : { pause: { paused: site.paused } }),
    ...(site?.building === 'base-camp' && sameCoord(site.coord, coord)
      ? { upgrade: { block: view.campUpgrade } }
      : site?.building === 'grand-camp' && sameCoord(site.coord, coord)
        ? { upgrade: { block: view.greatCampUpgrade } }
        : site?.lumberUpgrade !== undefined
          ? { upgrade: { block: site.lumberUpgrade } }
          : {}),
    ...(planting === undefined ? {} : { growth: { progress: planting.progress } }),
    ...(site?.harvest === undefined
      ? {}
      : {
          inventory: {
            resource: site.harvest.resource,
            stored: Math.floor(site.harvest.stored),
            capacity: site.harvest.capacity,
            full: site.harvest.full,
            exhausted: site.harvest.exhausted,
          },
        }),
    ...(site?.farm === undefined
      ? {}
      : {
          inventory: {
            resource: 'food' as const,
            crop: site.farm.crop,
            cropChoices: site.farm.cropChoices,
            stored: Math.floor(site.farm.stored),
            capacity: site.farm.capacity,
            full: site.farm.full,
          },
        }),
    ...(site?.process === undefined
      ? {}
      : {
          inventory: {
            resource: site.process.product,
            stored: site.process.stored,
            capacity: site.process.capacity,
            full: site.process.full,
            raws: site.process.raws,
          },
        }),
    ...(store === undefined
      ? {}
      : {
          storage: {
            total: store.total,
            capacity: store.capacity,
            stock: store.stock,
            kinds: view.experience.age >= 2 ? STORED_RESOURCE_KINDS : BASIC_RESOURCE_KINDS,
          },
        }),
    // 采到的那部分已经从树 / 石头 / 鱼里扣走：卡片显示目标格还剩多少
    resources:
      harvest === undefined
        ? resources
        : depleteResources(resources, harvest.resource, harvest.remaining),
  }
}

export function createGameDriver(options: GameDriverOptions): GameDriver {
  let world = createGameWorld({
    frame: options.frame,
    seed: options.seed,
    startSeconds: options.startSeconds,
    resources: options.resources,
    name: options.name,
    save: options.save,
    terrain: options.terrain,
  })
  const emit = (event: GameEvent): void => {
    options.onEvent?.(event)
  }

  let scene: HexGridScene | null = null
  let mounting = false
  let disposed = false
  let raf = 0
  let lastFrame = 0
  let lastView = world.view()
  /** 上一次见到的游戏日序号：翻页就发 `day-started` */
  let lastDayIndex = Math.floor(lastView.seconds / DAY_GAME_SECONDS)
  /** 上一次发过的经验变动 id：队列里只发没见过的 */
  let lastNoticeId = 0
  /** 上一次报过的大事记条数：新增的逐条发 `chronicle-entry`，读档 / 首帧那拍不补报 */
  let reportedEntries = lastView.chronicle.events.length
  /** 上一次见到的建镇时刻：只在升级那一拍弹一次弹框，读档不补弹 */
  let lastFoundedAt = lastView.founded?.at ?? null
  /** 门外客人上一帧的阶段：到场 / 超时各报一次 */
  let guestsPhase: 'none' | 'walking' | 'waiting' = lastView.guests === null ? 'none' : lastView.guests.phase
  /** 客人这波怎么消失的：`null` = 还没答复（超时也算走回去） */
  let guestsVanish: 'answer' | 'leave' | null = null
  /** 消失那一帧给场景的折返指令：请回 / 超时走回入口点，收下就地散 */
  let vanishWalkOut = true
  let reportedFailure = false
  /** 暂停前记一份倍率，继续时回到这里 */
  let resumeSpeed: GameSpeed = DEFAULT_SPEED
  let cameraMode: CameraMode = 'pan'
  let weather: Weather = DEFAULT_WEATHER
  let season: SeasonKind = DEFAULT_SEASON
  let selected: TileCoord | null = null
  /** 取景时钟覆盖：照片模式用；null = 跟世界时钟 */
  let clockOverride: number | null = null
  /** 选中格上一次报给 UI 的样子：人数 / 木头 / 采集状态变了就主动重发一次 */
  let shownSignature: string | null = null
  /** 选中的人上一次报给 UI 的样子：调岗变了就主动重发一次 */
  let shownVillagerSignature: string | null = null
  /** 正在落哪一座；场景建好之前点过也记着 */
  let placing: PlaceableBuilding | null = null

  /**
   * 当前倍率：优先读还没被消费的输入，其次读世界的倍率。
   * 这样按钮点下去到下一帧之间，UI 也能拿到刚设的值。
   */
  const speedNow = (): GameSpeed => world.input.speed ?? world.view().speed

  const setSpeed = (speed: GameSpeed): void => {
    if (speed !== 0) resumeSpeed = speed
    world.input.speed = speed
  }

  const togglePause = (): void => {
    if (speedNow() === 0) setSpeed(resumeSpeed)
    else setSpeed(0)
  }

  const tileOf = (coord: TileCoord | null): TileSelection | null =>
    coord === null ? null : selectionOf(world.view(), coord)

  /** 选中格的变化指纹：人数 / 木头 / 采集标记 / 元素变了才重发卡片 */
  const signatureOf = (tile: TileSelection | null): string | null =>
    tile === null
      ? null
      : [
          tile.coord.col,
          tile.coord.row,
          tile.element ?? '',
          tile.building ?? '',
          tile.resources.wood,
          tile.resources.stone,
          tile.resources.fish.current,
          tile.gathering ?? '',
          // 田：茬口 / 进度百分比 / 剩余量 / 是否在采，任一变了卡片都要重发
          tile.field === undefined
            ? ''
            : `${tile.field.stage}:${Math.round(tile.field.progress * 100)}:${tile.field.remaining}:${tile.field.harvesting ? 1 : 0}`,
          tile.inventory?.stored ?? -1,
          tile.inventory?.exhausted ?? false,
          // 种植园种的作物与能选的几种：换了作物、买了 Corn 科技，卡片都要重发
          tile.inventory?.crop ?? '',
          tile.inventory?.cropChoices?.length ?? 0,
          // 原料仓每条都进签名：锯木厂一条、熏鱼坊两条
          tile.inventory?.raws?.map((raw) => `${raw.kind}:${raw.stored}`).join(',') ?? '',
          tile.storage?.total ?? -1,
          tile.job?.assigned ?? -1,
          tile.pause?.paused ?? '',
          // 升级项从无到有（买到科技）也要重发：`null` 是能升级，和没有升级分开
          tile.upgrade === undefined ? '-' : (tile.upgrade.block ?? 'ready'),
          // 幼林进度按整百分点进指纹，涨一格就重发
          tile.growth === undefined ? '-' : Math.round(tile.growth.progress * 100),
        ].join('|')

  const select = (coord: TileCoord | null): void => {
    const next = nextSelectedTile(selected, coord)
    if (next === selected) return
    const tile = tileOf(next)
    // 非场景来源的调用可能点到图外：当作没点，别把面板切到空
    if (next !== null && tile === null) return
    // 换格 / 收起时把人一起收掉（选人格不反过来收格）
    if ((world.input.selectVillager ?? null) !== null) {
      world.input.selectVillager = null
      shownVillagerSignature = null
      scene?.setSelectedVillager(null)
      emit({ type: 'villager-selected', villager: null, changed: true })
    }
    selected = next
    shownSignature = signatureOf(tile)
    scene?.setSelected(next)
    emit({ type: 'tile-selected', tile, changed: true })
  }

  /** 名片的变化指纹：派工 / 调岗变了工作地、心情分数与档位变了就要重发卡片 */
  const villagerSignature = (villager: SelectedVillagerView | null): string | null =>
    villager === null
      ? null
      : [
          villager.id,
          villager.workplace?.coord.col ?? '',
          villager.workplace?.coord.row ?? '',
          villager.workplace?.building ?? '',
          moodBandOf(villager.mood),
          Math.round(villager.mood),
        ].join('|')

  /** 选人状态落定：两处入口共用，`keepTile` 决定收不收格 */
  const applyVillager = (id: number | null, keepTile: boolean): void => {
    const current = world.input.selectVillager ?? null
    const next = id === current ? null : id
    if (next === current) return
    world.input.selectVillager = next
    // 换成独立人物卡：把格收掉（收人 / 就地展开不动格）
    if (!keepTile && next !== null && selected !== null) {
      selected = null
      shownSignature = null
      scene?.setSelected(null)
      emit({ type: 'tile-selected', tile: null, changed: true })
    }
    const villager = world.view().selectedVillager
    shownVillagerSignature = villagerSignature(villager)
    scene?.setSelectedVillager(next)
    // 点名单选人：镜头顺滑挪到他脚底（场景里点人不动镜头）
    if (keepTile && next !== null) scene?.flyToVillager(next)
    emit({ type: 'villager-selected', villager, changed: true })
  }

  const selectVillager = (id: number | null): void => applyVillager(id, false)
  const focusVillager = (id: number | null): void => applyVillager(id, true)

  const setCameraMode = (mode: CameraMode): void => {
    cameraMode = mode
    scene?.setMode(mode)
  }

  const setWeather = (next: Weather): void => {
    weather = next
    scene?.setWeather(next)
  }

  const setSeason = (next: SeasonKind): void => {
    season = next
    scene?.setSeason(next)
  }

  /** 放置模式的判定只读当前快照：规则全在 `core/construction.ts` */
  const blockAt = (building: PlaceableBuilding, coord: TileCoord): PlaceBlock | null => {
    const view = world.view()
    return placeBlock(
      building,
      coord,
      view.tiles,
      view.sites,
      view.storage,
      view.fieldSlots,
      view.caravanPost,
    )
  }

  /** 场景的工地流：商队出现点并成一座建成建筑一起画；居民层仍只收真工地 */
  const siteList = (view: WorldView): readonly SiteOnIsland[] =>
    view.caravanPost === null
      ? view.sites
      : [
          ...view.sites,
          {
            coord: view.caravanPost,
            building: 'caravan-post',
            stage: 'finished',
            working: false,
            paused: false,
            workNow: true,
          },
        ]

  /** 虚影上色只问能不能落；哪一座按当前放置状态 */
  const buildModeOf = (building: PlaceableBuilding): BuildMode => ({
    building,
    canPlace: (coord) => blockAt(building, coord) === null,
  })

  const setSitePaused = (coord: TileCoord, paused: boolean): void => {
    world.input.sitePause = { coord, paused }
  }

  const upgradeCamp = (): void => {
    world.input.upgradeCamp = true
  }

  const upgradeGreatCamp = (): void => {
    world.input.upgradeGreatCamp = true
  }

  const trade = (request: TradeRequest): void => {
    world.input.trade = request
  }

  const buy = (request: TradeRequest): void => {
    world.input.buy = request
  }

  const deliverOrder = (index: number): void => {
    world.input.deliverOrder = index
  }

  const buyTech = (tech: TechId): void => {
    world.input.buyTech = tech
  }

  const upgradeLumberCamp = (coord: TileCoord): void => {
    world.input.upgradeLumberCamp = coord
  }

  /** 确认今年的节 */
  const confirmFestival = (): void => {
    world.input.confirmFestival = true
  }

  const setMealChoices = (choices: readonly MealKind[]): void => {
    world.input.mealChoices = choices
  }

  const setPlantationCrop = (coord: TileCoord, crop: CropId): void => {
    world.input.plantationCrop = { coord, crop }
  }

  const setPlacing = (building: PlaceableBuilding | null): void => {
    placing = building
    scene?.setBuildMode(building === null ? null : buildModeOf(building))
  }

  /** 点下工地：先按同一份规则判一次，能造才写输入；不能造就把原因弹回给壳 */
  const placeBuilding = (coord: TileCoord): boolean => {
    const building = placing
    if (building === null) return false
    const reason = blockAt(building, coord)
    if (reason !== null) {
      emit({ type: 'build-blocked', coord, reason })
      return false
    }
    const request = { building, coord }
    world.input.place = request
    setPlacing(null)
    emit({ type: 'building-placed', building })
    return true
  }

  const step = (realSeconds: number): void => {
    if (disposed) return
    world.input.realSeconds = realSeconds
    const result = world.tick()
    if (!result.ok && !reportedFailure) {
      reportedFailure = true
      console.error('game world tick failed', result.error)
    }
    const next = world.view()
    const changed = next !== lastView
    if (changed) lastView = next
    const dayIndex = Math.floor(next.seconds / DAY_GAME_SECONDS)
    if (dayIndex !== lastDayIndex) {
      lastDayIndex = dayIndex
      emit({ type: 'day-started' })
    }
    // 经验变动：队列里没见过的各发一条事件，toast 按它报消息
    for (const notice of next.experience.notices) {
      if (notice.id <= lastNoticeId) continue
      lastNoticeId = notice.id
      const { reason, delta, goal, order } = notice
      if (reason === 'milestone' && goal !== undefined) {
        emit({ type: 'experience-changed', reason: 'milestone', delta, goal })
      } else if (reason === 'order' && order !== undefined) {
        emit({ type: 'experience-changed', reason: 'order', delta, order })
      } else if (reason !== 'milestone' && reason !== 'order') {
        emit({ type: 'experience-changed', reason, delta })
      }
    }
    // 建镇：升级那一拍立即弹总结弹框，读档不补弹
    const foundedAt = next.founded?.at ?? null
    if (foundedAt !== null && foundedAt !== lastFoundedAt) {
      emit({ type: 'town-founded', at: foundedAt })
    }
    lastFoundedAt = foundedAt
    // 大事记：新增的条目逐条发一条，读档 / 首帧对齐那拍不报
    if (next.chronicle.events.length > reportedEntries) {
      for (const entry of next.chronicle.events.slice(reportedEntries)) {
        emit({ type: 'chronicle-entry', entry })
      }
      reportedEntries = next.chronicle.events.length
    }
    // 门外客人：走到中心报一次到场；没答复就消失报一次超时
    const guestsNow = next.guests === null ? 'none' : next.guests.phase
    if (guestsNow === 'waiting' && guestsPhase !== 'waiting' && next.guests !== null) {
      emit({ type: 'guests-arrived', count: next.guests.people.length })
    }
    if (guestsNow === 'none' && guestsPhase !== 'none') {
      if (guestsVanish === null) emit({ type: 'guests-expired' })
      vanishWalkOut = guestsVanish !== 'answer'
      guestsVanish = null
    }
    // 答复没生效（还在路上点的）：回卷记账，免得后面消失时被当成收下
    if (guestsNow !== 'none') guestsVanish = null
    guestsPhase = guestsNow
    // 派工 / 采集会改选中格：不重新点也要把卡片刷到 1/2、2/2 或新的木头数
    if (selected !== null) {
      const tile = tileOf(selected)
      const signature = signatureOf(tile)
      if (tile !== null && signature !== shownSignature) {
        shownSignature = signature
        emit({ type: 'tile-selected', tile, changed: false })
      }
    }
    // 同理，名片跟着调岗刷新
    if ((world.input.selectVillager ?? null) !== null) {
      const signature = villagerSignature(next.selectedVillager)
      if (signature !== shownVillagerSignature) {
        shownVillagerSignature = signature
        emit({ type: 'villager-selected', villager: next.selectedVillager, changed: false })
      }
    }
    // 树摆与湖面波光走同一根时间轴：暂停（倍率 0）时一起停；云影过渡吃现实秒；
    // 昼夜色调看游戏总秒数（照片模式走时钟覆盖），同一时刻不重算；工地阶段由快照带出来
    scene?.setTime(clockOverride ?? next.seconds)
    scene?.setProps(next.props)
    scene?.setTiles(next.tiles)
    scene?.setSites(siteList(next))
    scene?.setCaravan(next.caravan)
    scene?.setFields(next.fields)
    // 路先同步：分工那一帧居民层要按最新路网算上班路线
    scene?.setRoads(next.roads)
    scene?.setVillagers(next.villagers, next.villageSpots, next.villagersOut, next.sites)
    scene?.setGuests(next.guests, vanishWalkOut)
    // 节庆围火：办成的那场，画面按「时刻 + 结果」现算；散场 / 取消传 null
    const camp = next.sites.find(
      (site) => site.building === 'base-camp' || site.building === 'grand-camp',
    )
    scene?.setFestival(
      next.festival.holding && camp !== undefined
        ? festivalTileOf(camp.coord, next.tiles, next.sites, next.caravanPost)
        : null,
      next.festival.result === 'grand',
      next.caravanPost,
    )
    scene?.advance(realSeconds * next.speed, realSeconds)
    options.onFrame?.(next, changed)
  }

  const start = (): void => {
    if (raf !== 0 || disposed) return
    lastFrame = performance.now()
    const tick = (now: number): void => {
      raf = requestAnimationFrame(tick)
      const elapsedMs = Math.min(now - lastFrame, MAX_FRAME_MS)
      lastFrame = now
      step(elapsedMs / 1000)
    }
    raf = requestAnimationFrame(tick)
  }

  const stop = (): void => {
    if (raf === 0) return
    cancelAnimationFrame(raf)
    raf = 0
  }

  const mount = (container: HTMLElement): void => {
    // 场景异步建：pending 期间再 mount 一次不能再建一个
    if (disposed || scene !== null || mounting) return
    mounting = true
    const initial = world.view()
    const createScene = options.createScene ?? createHexGridScene
    void createScene(container, {
      grid: initial.grid,
      tiles: initial.tiles,
      props: initial.props,
      onTileClick: select,
      onVillagerClick: selectVillager,
      onPlace: placeBuilding,
      onZoomChange: (zoom) => emit({ type: 'zoom-changed', zoom }),
      // 调试栏只在开发时挂，prod 不采样
      onStatsChange: import.meta.env.DEV
        ? (stats) => emit({ type: 'stats-changed', stats })
        : undefined,
    })
      .then((created) => {
        mounting = false
        if (disposed) {
          created.dispose()
          return
        }
        scene = created
        // 建场景期间可能已经点过工具栏：按当前状态补一次
        created.setMode(cameraMode)
        created.setWeather(weather)
        created.setSeason(season)
        created.setTime(clockOverride ?? initial.seconds)
        created.setProps(initial.props)
        created.setSites(siteList(initial))
        created.setCaravan(initial.caravan)
        created.setFields(initial.fields)
        created.setRoads(initial.roads)
        created.setVillagers(initial.villagers, initial.villageSpots, initial.villagersOut, initial.sites)
        created.setGuests(initial.guests)
        created.setBuildMode(placing === null ? null : buildModeOf(placing))
        created.setSelected(selected)
        created.setSelectedVillager(world.input.selectVillager ?? null)
        emit({ type: 'scene-ready' })
      })
      .catch((error: unknown) => {
        mounting = false
        if (disposed) return
        console.error('failed to create hex grid scene', error)
        emit({ type: 'scene-failed', message: String(error) })
        stop()
      })
    start()
  }

  const dispose = (): void => {
    if (disposed) return
    disposed = true
    stop()
    scene?.dispose()
    scene = null
  }

  const saveGame = (): GameSave => world.save()

  const loadGame = (save: GameSave): void => {
    if (disposed) return
    const speed = speedNow()
    world = createGameWorld({ frame: options.frame, save })
    world.input.speed = speed
    setPlacing(null)
    lastView = world.view()
    shownSignature = null
    lastDayIndex = Math.floor(save.seconds / DAY_GAME_SECONDS)
    // 新世界的变动队列从头排号，已发过的要清掉
    lastNoticeId = 0
    // 大事记同理：档里已有的不补报
    reportedEntries = lastView.chronicle.events.length
    lastFoundedAt = lastView.founded?.at ?? null
    // 门外客人同理：读档那拍不报到场 / 超时
    guestsPhase = lastView.guests === null ? 'none' : lastView.guests.phase
    guestsVanish = null
    vanishWalkOut = true
    // 人是上一局的：名片收起
    if (shownVillagerSignature !== null) {
      shownVillagerSignature = null
      scene?.setSelectedVillager(null)
      emit({ type: 'villager-selected', villager: null, changed: true })
    }
  }

  return {
    view: () => world.view(),
    speed: speedNow,
    step,
    mount,
    dispose,
    saveGame,
    loadGame,
    setSpeed,
    togglePause,
    setCameraMode,
    setWeather,
    setSeason,
    setPlacing,
    setSitePaused,
    upgradeCamp,
    upgradeGreatCamp,
    trade,
    buy,
    deliverOrder,
    buyTech,
    upgradeLumberCamp,
    setMealChoices,
    confirmFestival,
    setPlantationCrop,
    anchorOf: (coord) => scene?.anchorOf(coord),
    centerOn: (coord) => scene?.flyToTile(coord),
    settleGuests(decision: 'accept' | 'reject'): void {
      world.input.guests = decision
      guestsVanish = decision === 'accept' ? 'answer' : 'leave'
    },
    setClockOverride(secondsOfDay: number | null): void {
      clockOverride =
        secondsOfDay === null
          ? null
          : Math.min(DAY_GAME_SECONDS - 1, Math.max(0, Math.floor(secondsOfDay)))
    },
    capturePhoto(): Promise<Blob | null> {
      return scene === null ? Promise.resolve(null) : scene.capture()
    },
    resetView: () => scene?.resetView(),
    select,
    selectVillager,
    focusVillager,
  }
}
