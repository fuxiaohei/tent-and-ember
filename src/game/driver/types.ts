/**
 * 驱动层的类型面：UI 只从这里拿类型，不碰实现。
 *
 * `driver.ts` 负责 re-export，外部继续 `import type { ... } from '@src/game/driver'`。
 */
import type { PlaceableBuilding, PlaceBlock, UpgradeBlock } from '@src/game/core/construction'
import type { GameSpeed } from '@src/game/core/gameTime'
import type { MilestoneId, TerrainKind, TechId } from '@src/game/core/balance'
import type { GameSave } from '@src/game/core/save'
import type { ChronicleEvent } from '@src/game/world/schema'
import type { MealKind } from '@src/game/core/consumption'
import type { TradeRequest } from '@src/game/core/trade'
import type { BuildingId, CropId, CropStage } from '@src/game/core/hex/specimens'
import type { SeasonKind } from '@src/game/core/season'
import type { Weather } from '@src/game/core/weather'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { MapSize } from '@src/game/core/hex/mapSize'
import type { Terrain } from '@src/game/core/hex/terrain'
import type { ExperienceReason } from '@src/game/core/experience'
import type { ResourceKind, ResourceStock } from '@src/game/core/resources'
import type { TileResources } from '@src/game/core/hex/props'
import type { GroundElement } from '@src/game/core/hex/tiles'
import type { HomeSupply, LuxurySummary, SupplySummary } from '@src/game/core/supplies'
import type { Villager } from '@src/game/core/villagers'
import type { RoadLink } from '@src/game/core/hex/roads'
import type {
  CameraMode,
  HexGridScene,
  HexGridSceneOptions,
  SceneStats,
} from '@src/game/render/hexGridScene'
import type { SelectedVillagerView, WorldView } from '@src/game/world/gameWorld'

export type {
  BuyOfferView,
  OrderView,
  TechView,
  TownView,
  TradeOfferView,
  TradeView,
} from '@src/game/world/gameWorld'

export type {
  BuildMode,
  CameraMode,
  HexGridScene,
  HexGridSceneOptions,
  SceneStats,
} from '@src/game/render/hexGridScene'

export type {
  CityGoalView,
  ChronicleView,
  FoundedView,
  GoalView,
  PetitionView,
  SelectedVillagerView,
  StoreView,
  WorldView,
} from '@src/game/world/gameWorld'

export type { MilestoneProgress } from '@src/game/core/milestones'
export type { TradeRequest } from '@src/game/core/trade'

/** 选中格的数据：驱动层交给 UI 的纯数据，不含查询方法 */
export interface TileSelection {
  readonly coord: TileCoord
  /** 地块序号：1 = 主岛，2 起是后续解锁的块 */
  readonly parcel: number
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
    /** 采石坑才有：按地形挖石的效率（每游戏小时，工作时段速率） */
    readonly perHour?: number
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
  /** 居住建筑的工具架：三类资源数量与住民效率倍率 */
  readonly supply?: SupplySummary
  /** 享受料 / 心情读数；AGE IV 起才带 */
  readonly luxury?: LuxurySummary
  /** 已派工人通勤 >4 游戏小时：提示在本块建 residence（只读） */
  readonly commuteHint?: boolean
  /** 超 48 格无本地仓：补料 / 送仓不生效，提示本地建仓（只读） */
  readonly localWarehouseHint?: boolean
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
  /** 建城收尾达成：壳自动弹一次建城总结（读档不补弹） */
  | { readonly type: 'city-completed'; readonly at: number }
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
  /** 地图尺寸档，缺省 small；存档开局以存档为准 */
  readonly mapSize?: MapSize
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
  /** 调试栏钉住的天气：钉住期间雪量直接按它到位；`null` = 回自动档按天气过程走 */
  setWeatherPin(pin: Weather | null): void
  /** 季节：地面与森林按当季换色 */
  setSeason(season: SeasonKind): void
  /** 日夜交替：关 = 场景定格白天 */
  setDayNight(enabled: boolean): void
  /** 地形素材：关 = 地表回平色填色，开 = 草叶小花的地表（镜头 LOD 照旧） */
  setTerrainSurface(enabled: boolean): void
  /** 贴边滚屏：指针贴近画布四边时镜头逐帧自动平移；缺省关 */
  setEdgePan(enabled: boolean): void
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
  /** 把一座建成的采石场升级成石料场：科技、采完的石格在世界里再判一遍，不满足不动 */
  upgradeQuarry(coord: TileCoord): void
  /** 把一座建成的住宅升级成石造住宅：科技、费用、空位在世界里再判一遍，不满足不动 */
  upgradeResidence(coord: TileCoord): void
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
> & {
  readonly supplies?: readonly HomeSupply[]
  readonly seconds?: number
  readonly villagers?: readonly Villager[]
  readonly roads?: readonly RoadLink[]
}
