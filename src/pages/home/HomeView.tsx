/**
 * 首页：驱动层 + 网格场景 + 右下角地块信息。
 * 页面只订阅驱动层事件与帧快照，世界循环 / 场景生命周期都在 `game/driver`。
 */
import {
  Index,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  type JSX,
} from 'solid-js'
import {
  DEFAULT_POPULATION,
  DEFAULT_RESOURCES,
  START_GAME_SECONDS,
  type PopulationCount,
  type TerrainKind,
} from '@src/game/core/balance'
import type { PlaceableBuilding } from '@src/game/core/construction'
import { isCampBuilding } from '@src/game/core/construction'
import {
  experienceViewOf,
  initialExperience,
  type ExperienceView,
} from '@src/game/core/experience'
import {
  DEFAULT_SPEED,
  calendarAt,
  clockAt,
  type GameCalendar,
  type GameClock,
  type GameSpeed,
} from '@src/game/core/gameTime'
import { jobSlotsOf } from '@src/game/core/construction'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import {
  STORED_RESOURCE_KINDS,
  resourceStockOf,
  FLAT_TRENDS,
  type ResourceKind,
  type ResourceStock,
  type TrendStates,
} from '@src/game/core/resources'
import {
  DEFAULT_SEASON,
  SEASON_ORDER,
  isFrozenTile,
  type SeasonKind,
} from '@src/game/core/season'
import { omenOf, omenSeasonOf } from '@src/game/core/omen'
import type { Villager } from '@src/game/core/villagers'
import type { GameSave } from '@src/game/core/save'
import { wishText } from '@src/pages/home/petitionText'
import { readSave, writeSave } from '@src/game/saveStore'
import { DEFAULT_WEATHER, weatherAt, type Weather } from '@src/game/core/weather'
import {
  createGameDriver,
  type CameraMode,
  type ChronicleView,
  type FoundedView,
  type GameDriver,
  type GameEvent,
  type GoalView,
  type PetitionView,
  type SceneStats,
  type SelectedVillagerView,
  type StoreView,
  type TileSelection,
  type TownView,
  type TradeView,
  type WorldView,
} from '@src/game/driver'
import { DAY_GAME_SECONDS, GATHER_BUBBLE_POINTS } from '@src/game/core/balance'
import { marketRateAt } from '@src/game/core/gameTime'
import type { FestivalView, GuestView, HomeOccupancy, OmenView } from '@src/game/world/gameWorld'
import {
  readMusicEnabled,
  readSfxEnabled,
  writeMusicEnabled,
  writeSfxEnabled,
} from '@src/game/audio/audioStore'
import { createAudioEngine, type AudioEngine } from '@src/game/audio/engine'
import { cueForNotice } from '@src/game/audio/sfx'
import { clockSecondsOfPhase, dayPhaseAt, type DayPhase } from '@src/game/core/dayPhase'
import { strings } from '@src/strings'
import {
  DEFAULT_MEAL_KINDS,
  toggleMealChoice,
  type DailyConsumption,
  type MealKind,
} from '@src/game/core/consumption'
import { BuildDock } from '@src/pages/home/BuildDock'
import { GoalBar } from '@src/pages/home/GoalBar'
import { TownDock } from '@src/pages/home/TownDock'
import { TradeDock } from '@src/pages/home/TradeDock'
import { BuildProgress } from '@src/pages/home/BuildProgress'
import { DebugBar } from '@src/pages/home/DebugBar'
import { HomeToolbar } from '@src/pages/home/HomeToolbar'
import { PhotoBar } from '@src/pages/home/PhotoBar'
import { downloadPhoto, photoFileName } from '@src/pages/home/photoName'
import { PopulationBar } from '@src/pages/home/PopulationBar'
import { ResourceBar } from '@src/pages/home/ResourceBar'
import { TileInfoCard } from '@src/pages/home/TileInfoCard'
import { VillagerCard } from '@src/pages/home/VillagerCard'
import { RestartModal } from '@src/pages/home/RestartModal'
import { ReportPanel, pickFoundTownImage } from '@src/pages/home/ReportPanel'
import { LoadModal } from '@src/pages/home/LoadModal'
import { TimeBar, type SaveFlash } from '@src/pages/home/TimeBar'
import { IconAlert, IconArrowLeft, IconCoin, IconPauseMark, IconPeople, IconWish } from '@src/ui/icons'
import { moodBandOf } from '@src/game/core/mood'
import { ResourceIcon } from '@src/ui/resourceIcon'

/** 异常级气泡：普通提示（+4 之类）不把它们顶掉 */
const ERROR_BUBBLES: ReadonlySet<TileBubble['kind']> = new Set([
  'blocked',
  'stalled',
  'shortage',
])

/** 气泡停留多久：点一下也能提前收 */
const BUBBLE_MS = 1800

/** 顶部 toast 一条停留多久 */
const TOAST_MS = 2000

/** 格子正上方的一条提示：落不下时的原因，「人口 +4」或「木头 +4」 */
interface TileBubble {
  readonly id: number
  /** blocked = 不能建的原因；people = 人口；gather = 采到 / 送到资源；
   *  stalled = 工地没有工人；shortage = 缺粮 / 缺柴 */
  readonly kind: 'blocked' | 'people' | 'gather' | 'stalled' | 'shortage'
  /** `gather` 那一条拉的是什么资源：决定图标 */
  readonly resource: ResourceKind
  /** 气泡里显示的文字；people 那一条是「+4」 */
  readonly text: string
  readonly coord: TileCoord
  readonly x: number
  readonly y: number
  /** 读屏名：图标加数字在屏幕阅读器里读不成句子 */
  readonly aria: string
}

/** 场地头顶的小图标：满仓 / 暂停 / 采空 / 商队可交易 / 有人想走，位置跟着格子重投影 */
type HeadMarker = {
  readonly coord: TileCoord
  readonly x: number
  readonly y: number
} & (
  | { readonly kind: 'full' | 'paused' | 'trade' | 'leaving' | 'wish' | 'guest' }
  /** 采空：缺的是哪种资源，决定图标与读屏名 */
  | { readonly kind: 'depleted'; readonly resource: ResourceKind }
)

/** 头顶小图标的图形 */
function headMarkerIcon(marker: HeadMarker): JSX.Element {
  if (marker.kind === 'trade') return <IconCoin size={15} />
  if (marker.kind === 'paused') return <IconPauseMark size={15} />
  if (marker.kind === 'leaving') return <IconArrowLeft size={15} />
  if (marker.kind === 'wish') return <IconWish size={15} />
  if (marker.kind === 'guest') return <IconWish size={15} />
  if (marker.kind === 'depleted') return <ResourceIcon kind={marker.resource} size={14} />
  return <IconAlert size={15} />
}

/** 头顶小图标的读屏名 */
function headMarkerAria(marker: HeadMarker): string {
  if (marker.kind === 'trade') return strings.trade.aria
  if (marker.kind === 'paused') return strings.build.pausedAria
  if (marker.kind === 'leaving') return strings.mood.leavingAria
  if (marker.kind === 'wish') return strings.petition.bubbleAria
  if (marker.kind === 'guest') return strings.guests.bubbleAria
  if (marker.kind === 'depleted') return strings.harvest.depletedAria
  return strings.harvest.fullAria
}

/** 两个扁平快照逐字段相等：快照每帧都是新对象，值没变就不换信号 */
function sameFields<T extends object>(a: T, b: T): boolean {
  const keys = Object.keys(a) as (keyof T)[]
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key])
}

/** 两个小数组逐项相等（口粮选择这类固定顺序的列表） */
function sameItems<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((item, at) => item === b[at])
}

/** 两个逐行读数的数组逐行相等：行对象每帧都是新值，按字段比 */
function sameRows<T extends object>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((row, at) => sameFields(row, b[at]!))
}

/** 目标条读数的变化指纹：帧快照每帧都换对象，值没变就不换信号 */
function goalSignature(goal: GoalView): string {
  if (goal.kind === 'camp') return 'camp'
  if (goal.kind === 'founded') return 'founded'
  if (goal.kind === 'age') return `age:${goal.progress.current}/${goal.progress.target}`
  return `milestone:${goal.id}:${goal.xp}:${
    goal.progress === null ? '' : `${goal.progress.current}/${goal.progress.target}`
  }`
}

/** 镇志的变化指纹：只有达成时刻会变 */
function chronicleSignature(chronicle: ChronicleView): string {
  return chronicle.entries.map((entry) => `${entry.id}:${entry.at ?? ''}`).join('|')
}

/** 一天的消耗三项相等 */
function sameDaily(a: DailyConsumption, b: DailyConsumption): boolean {
  return a.meals === b.meals && a.wood === b.wood && a.stone === b.stone
}

/** 正在施工的工地：进度环跟着这一格走 */
interface BuildingProgress {
  readonly coord: TileCoord
  readonly progress: number
  readonly x: number
  readonly y: number
}

/** 开局参数:启动页把选好的种子与名字送进来 */
export interface HomeViewProps {
  readonly seed: number
  readonly name: string
  /** 存档开局:`?load=` 或启动页载入带来的档,种子与名字以它为准 */
  readonly save?: GameSave
  /** 地形档，缺省标准；存档开局以存档为准 */
  readonly terrain?: TerrainKind
  /** 场景建好（true）/ 建失败（false）：loading 壳的揭幕信号 */
  readonly onSettled?: (ok: boolean) => void
  /** loading 期间按住世界时钟不走，揭幕后放开，开局仍是 08:00 */
  readonly paused?: boolean
  /** 重新开始回启动页后：`saveFailed` 是「保存」那颗写自动存档失败，提示归启动页 */
  readonly onRestart: (saveFailed: boolean) => void
}

export function HomeView(props: HomeViewProps) {
  let container!: HTMLDivElement
  const [failure, setFailure] = createSignal<string | null>(null)
  const [mode, setMode] = createSignal<CameraMode>('pan')
  const [zoom, setZoom] = createSignal(1)
  const [stats, setStats] = createSignal<SceneStats | null>(null)
  const [tile, setTile] = createSignal<TileSelection | null>(null)
  /** 世界里的居民：营地长人时换一份，卡片按住房格过滤 */
  const [villagers, setVillagers] = createSignal<readonly Villager[]>([])
  /** 选中的人：名片读数由 `villager-selected` 事件给，与选格互斥 */
  const [villager, setVillager] = createSignal<SelectedVillagerView | null>(null)
  const residents = createMemo(() => {
    const coord = tile()?.coord
    if (coord === undefined) return []
    return villagers().filter((villager) => sameCoord(villager.home, coord))
  })
  /** 在选中格上工的人：工地卡的工人行按它列名字 */
  const workers = createMemo(() => {
    const coord = tile()?.coord
    if (coord === undefined) return []
    return villagers().filter(
      (villager) => villager.workplace !== null && sameCoord(villager.workplace, coord),
    )
  })
  /** 选中的是冻住的湖面：换季时这一行跟着出现 / 消失 */
  const frozen = (): boolean => {
    const selected = tile()
    return selected !== null && isFrozenTile(selected.terrain, season())
  }
  const [season, setSeason] = createSignal<SeasonKind>(DEFAULT_SEASON)
  const [weatherPick, setWeatherPick] = createSignal<Weather | 'auto'>('auto')
  const [weather, setWeather] = createSignal<Weather>(DEFAULT_WEATHER)
  /** 自动档的预告：还要多久换、下一个是什么天气（钉住时收起） */
  const [weatherHint, setWeatherHint] = createSignal('')
  const [omen, setOmen] = createSignal<OmenView>({
    id: 'cold-spring',
    season: 'spring',
    active: false,
  })
  const [clock, setClock] = createSignal<GameClock>(clockAt(START_GAME_SECONDS))
  const [calendar, setCalendar] = createSignal<GameCalendar>(calendarAt(START_GAME_SECONDS))
  /** 上一帧日历报的季节：变了就是换季，画面跟着淡过去 */
  let calendarSeason: SeasonKind = DEFAULT_SEASON
  /** 换季 toast 只报游戏内的真换季：读档 / 首帧对齐那一拍不报 */
  let seasonSynced = false
  /** 第 1 年开局补报今年年景：游戏开始就是春天，换季预告报不到它 */
  let openingReported = false
  const [speed, setSpeed] = createSignal<GameSpeed>(DEFAULT_SPEED)
  /** 人口栏：人口 / 已上工 / 岗位，营地建成后涨到 4 */
  const [population, setPopulation] = createSignal<PopulationCount>(DEFAULT_POPULATION)
  /** 住处占位：Town 面板人口块与住处卡住户行共用 */
  const [homes, setHomes] = createSignal<readonly HomeOccupancy[]>([])
  /** 门外的客人：走到中心、等答复那会儿才亮卡片与小泡（走路进度不进信号） */
  const [guests, setGuests] = createSignal<{
    readonly people: GuestView['people']
    readonly center: TileCoord
    readonly note: string
  } | null>(null)
  /** 仓储占位：Town 面板仓储块逐座读数 */
  const [stores, setStores] = createSignal<readonly StoreView[]>([])
  /** 人口栏最左的经验段：当前值 / 当前上限 / 总最大值 */
  const [experience, setExperience] = createSignal<ExperienceView>(
    experienceViewOf(initialExperience(0), 0),
  )
  /** 目标条：还没放营地 / 下一条里程碑 / 本纪元的收尾句 */
  const [goal, setGoal] = createSignal<GoalView>({ kind: 'camp' })
  /** 镇志面板：全部里程碑按表序，没达成的 `at` 是 null */
  const [chronicle, setChronicle] = createSignal<ChronicleView>({ entries: [], events: [] })
  /** 正在放置哪一座；`null` = 不在放置模式 */
  const [placing, setPlacing] = createSignal<PlaceableBuilding | null>(null)
  /** 已经有一座营地（含在建）：建造卡换成建造菜单 */
  const [campBuilt, setCampBuilt] = createSignal(false)
  /** 不能建造 / 人口增长的提示气泡；同一时间只留一条 */
  const [bubble, setBubble] = createSignal<TileBubble | null>(null)
  /** 在建的工地：每个各戴一条进度环，建成的从名单里收起 */
  const [buildings, setBuildings] = createSignal<readonly BuildingProgress[]>([])
  /** 满仓的场子：每座一枚图标 */
  const [headMarkers, setHeadMarkers] = createSignal<readonly HeadMarker[]>([])
  /** 交易：锁因与本次来访的清单（签名变了才换，避免每帧重建行） */
  const [trade, setTrade] = createSignal<TradeView>({
    reason: 'no-caravan',
    offer: [],
    orders: [],
    buy: [],
    freeSpace: 0,
    tech: { owned: [] },
  })
  let tradeSignature = ''
  /** 小镇只吃哪几种口粮：Town 面板按它勾选，改完下一帧从世界快照回来 */
  const [mealChoices, setMealChoices] = createSignal<readonly MealKind[]>(DEFAULT_MEAL_KINDS)
  /** 小镇消耗预估：人数 / 建筑 / 季节一变就换 */
  const [town, setTown] = createSignal<TownView>({
    daily: { meals: 0, wood: 0, stone: 0 },
    winterDays: 0,
    winter: { meals: 0, wood: 0, stone: 0 },
  })
  /** 底部哪一颗钮的弹层开着：Town 面板 / 建造菜单 / Trade Dock / 镇志互斥，同一时刻只开一个 */
  const [openDock, setOpenDock] = createSignal<'town' | 'build' | 'trade' | 'chronicle' | null>(null)
  const query = new URLSearchParams(window.location.search)
  /** 开局仓储：`?resource=1000` 把每项都设成 1000；之后由世界快照喂进来 */
  const initialStock = resourceStockOf(query.get('resource'))
  /** 存档开局:名字以存档为准 */
  const entrySave = props.save ?? null
  /** 时间栏的地图名字：存档开局用存档的名字 */
  const [mapName, setMapName] = createSignal(entrySave?.name ?? props.name)
  /** Save 按钮的反馈：闪一下对勾 / 警告色 */
  const [saveFlash, setSaveFlash] = createSignal<SaveFlash>('idle')
  /** 音乐 / 音效两个开关：各自持久化，缺省都开 */
  const [musicOn, setMusicOn] = createSignal(readMusicEnabled())
  const [sfxOn, setSfxOn] = createSignal(readSfxEnabled())
  /** 顶部 toast：一条 2 秒自收，同刻多条依次弹 */
  const [toastText, setToastText] = createSignal<string | null>(null)
  const toastQueue: string[] = []
  const [loadOpen, setLoadOpen] = createSignal(false)
  /** 重新开始弹窗：开着游戏暂停，关掉回到原倍率 */
  const [restartOpen, setRestartOpen] = createSignal(false)
  /** 建镇总结弹框：升级那一拍弹一次，目标条的「镇志」可再开 */
  const [reportOpen, setReportOpen] = createSignal(false)
  const [report, setReport] = createSignal<FoundedView | null>(null)
  /** 建镇纪念图：建镇那一拍抽定；读档后首次开镇志补抽，之后再开沿用 */
  const [reportImage, setReportImage] = createSignal<string | null>(null)
  /** 弹窗开着的统称：Esc / 空格全局闸口看它 */
  const modalOpen = (): boolean => loadOpen() || restartOpen() || reportOpen()
  /** 弹窗前的倍率：「放弃」回到这里 */
  let speedBeforeModal: GameSpeed = DEFAULT_SPEED
  /** 总结弹框前的倍率：「继续经营」回到这里 */
  let speedBeforeReport: GameSpeed = DEFAULT_SPEED
  /** 照片模式：藏 HUD、世界暂停，只留底部浮条 */
  const [photo, setPhoto] = createSignal(false)
  /** 浮条的时段档：进来从当前时段起手 */
  const [photoPhase, setPhotoPhase] = createSignal<DayPhase>('day')
  /** 拍照进行中：浮条按钮禁用 */
  const [photoCapturing, setPhotoCapturing] = createSignal(false)
  /** 浮条内的提示：存不下时 2 秒自收，照片模式不弹 toast */
  const [photoHint, setPhotoHint] = createSignal('')
  /** 进照片模式前的倍率 / 季节 / 天气档：退出原样还原 */
  let speedBeforePhoto: GameSpeed = DEFAULT_SPEED
  let seasonBeforePhoto: SeasonKind = DEFAULT_SEASON
  let weatherPickBeforePhoto: Weather | 'auto' = 'auto'
  let photoHintTimer = 0
  let flashTimer = 0
  let toastTimer = 0
  const [stock, setStock] = createSignal<ResourceStock>(DEFAULT_RESOURCES)
  const [festival, setFestival] = createSignal<FestivalView>({
    id: 'lake',
    at: 0,
    confirmed: false,
    open: false,
    result: null,
    holding: false,
  })
  const [marketDay, setMarketDay] = createSignal(false)
  /** 这条愿望（还在等 / 刚了结）：目标条第二行、小泡与 toast 都按它 */
  const [petition, setPetition] = createSignal<PetitionView | null>(null)
  const [trends, setTrends] = createSignal<TrendStates>(FLAT_TRENDS)
  let bubbleId = 0
  let bubbleTimer = 0
  let driver: GameDriver | null = null
  let audio: AudioEngine | null = null
  /** 上一帧的人口：涨了就在营地上方弹一条 */
  let shownPeople = 0
  /** 上一份居民名单：引用变了才刷信号 */
  let lastVillagers: readonly Villager[] | null = null
  /** 上一帧在「想走」档的人：进来那一帧弹一条；载入时已经在档的不补弹 */
  let leavingShown: Set<number> | null = null
  /** 上一帧的趋势状态：引用变了才刷信号 */
  let lastTrends: TrendStates | null = null
  /** 上一餐已经提示过；同一餐不重复弹 */
  let shownMealAt = -1
  /** 上一帧报给资源栏的仓储合计：变了才刷信号 */
  let lastStock: ResourceStock | null = null
  /** 上一帧每座仓储的存量：哪一格涨了就是在那里卸了货 */
  let lastStores: readonly StoreView[] = []
  /** 每座伐木场上一次报到 UI 的「每 4 点」档位 */
  const woodShown = new Map<string, number>()

  /** 一座场子 / 一格的身份键：气泡、档位、满仓图标都按它记 */
  const keyOf = (coord: TileCoord): string => `${coord.col},${coord.row}`

  /** 在某一格正上方弹一条提示；`sticky` 的不自己收（工地没有工人那条） */
  const showBubble = (
    kind: TileBubble['kind'],
    text: string,
    aria: string,
    coord: TileCoord,
    sticky = false,
    resource: ResourceKind = 'wood',
  ): void => {
    // 异常优先：还挂着的异常提示不让普通提示盖掉
    const open = bubble()
    if (!ERROR_BUBBLES.has(kind) && open !== null && ERROR_BUBBLES.has(open.kind)) return
    // 同一条常驻异常（工地无人）已经在屏上：不重播、不重设定时器
    if (sticky && open !== null && open.kind === kind && sameCoord(open.coord, coord)) return
    const notice = cueForNotice(kind)
    if (notice !== null) audio?.play(notice.cue, notice.cooldownMs)
    const at = driver?.anchorOf(coord)
    const id = ++bubbleId
    window.clearTimeout(bubbleTimer)
    setBubble({ id, kind, resource, text, aria, coord, x: at?.x ?? 0, y: at?.y ?? 0 })
    if (sticky) return
    bubbleTimer = window.setTimeout(() => {
      if (bubble()?.id === id) setBubble(null)
    }, BUBBLE_MS)
  }

  /** 点掉气泡 */
  const dismissBubble = (): void => {
    setBubble(null)
  }

  const handleEvent = (event: GameEvent): void => {
    switch (event.type) {
      case 'tile-selected':
        setTile(event.tile)
        if (event.changed && event.tile?.building !== undefined) {
          audio?.playBuilding(event.tile.building)
        }
        break
      case 'villager-selected':
        setVillager(event.villager)
        break
      case 'zoom-changed':
        setZoom(event.zoom)
        break
      case 'stats-changed':
        setStats(event.stats)
        break
      case 'scene-failed':
        setFailure(strings.render.unsupported)
        props.onSettled?.(false)
        audio?.dispose()
        audio = null
        break
      case 'scene-ready':
        props.onSettled?.(true)
        if (musicOn() || sfxOn()) void audio?.unlock()
        break
      case 'day-started':
        // 自动存档：只写自动槽，写完顶部弹一条提示
        if (driver !== null && writeSave('auto', driver.saveGame())) showToast(strings.save.autoSaved)
        break
      case 'experience-changed':
        showToast(
          event.reason === 'milestone'
            ? strings.goals.toast(strings.goals.name[event.goal], event.delta)
            : event.reason === 'order'
              ? strings.trade.order.toast(
                  event.order.map((kind) => strings.resources.name[kind]).join(' + '),
                  event.delta,
                )
              : strings.experience.toast[event.reason](event.delta),
        )
        break
      case 'chronicle-entry':
        if (event.entry.type === 'departure') {
          showToast(strings.mood.departToast(event.entry.name))
        } else {
          showToast(strings.guests.joined(event.entry.name))
        }
        break
      case 'guests-arrived':
        showToast(strings.guests.arrived(event.count))
        break
      case 'guests-expired':
        showToast(strings.guests.gone)
        break
      case 'building-placed':
        setPlacing(null)
        if (event.building === 'base-camp') setCampBuilt(true)
        break
      case 'town-founded':
        setReportImage(pickFoundTownImage())
        openReport()
        break
      case 'build-blocked':
        showBubble(
          'blocked',
          strings.build.blocked[event.reason],
          strings.build.blocked[event.reason],
          event.coord,
        )
        break
    }
  }

  /** 时钟文本 / 日历 / 高亮倍率变了才刷信号，避免每帧重绘 */
  /** 节庆 toast：D3 早上没确认就提醒、结果出来报一次（开席 / 没办） */
  let shownFestivalAt: number | null = null
  let shownFestivalResult: number | null = null

  /** 愿望 toast：提出与了结各弹一次；载入时已经在档的不补弹 */
  let shownPetitionAt: number | null = null
  let shownPetitionResult: number | null = null
  let petitionSignature = ''

  const syncFestival = (view: WorldView): void => {
    const info = view.festival
    if (info.result !== null && shownFestivalResult !== info.at) {
      shownFestivalResult = info.at
      const name = strings.festival.name[info.id]
      showToast(
        info.result === 'grand' ? strings.festival.opened(name) : strings.festival.missed,
      )
      return
    }
    // 明天是节（节的前一天）且还没确认：D3 早上提醒一次
    const eve = calendarAt(info.at - DAY_GAME_SECONDS)
    const today = calendar()
    if (
      info.result === null &&
      !info.confirmed &&
      info.open &&
      shownFestivalAt !== info.at &&
      view.villagers.length > 0 &&
      eve.year === today.year &&
      eve.season === today.season &&
      eve.day === today.day &&
      clock().hours >= 8
    ) {
      shownFestivalAt = info.at
      showToast(strings.festival.tomorrow(strings.festival.name[info.id]))
    }
  }

  /** 愿望：目标条第二行跟着刷新，提出 / 落空 / 实现各报一条 toast */
  const syncPetition = (view: WorldView): void => {
    const info = view.petition
    // 剩余天数也进签名：跨天才换一次读数，不每帧重绘
    const signature =
      info === null
        ? ''
        : `${info.raisedAt}:${info.result ?? ''}:${Math.ceil(info.left / DAY_GAME_SECONDS)}`
    if (signature !== petitionSignature) {
      petitionSignature = signature
      setPetition(info)
    }
    if (info === null) return
    if (info.result === null) {
      if (info.raisedAt !== shownPetitionAt) {
        shownPetitionAt = info.raisedAt
        showToast(strings.petition.raised(info.name, wishText(info)))
      }
      return
    }
    if (info.raisedAt !== shownPetitionResult) {
      shownPetitionResult = info.raisedAt
      showToast(
        info.result === 'done'
          ? strings.petition.done(info.name)
          : strings.petition.fall(info.name),
      )
    }
  }

  /** 换季 toast：进这一季报季名，顺带预告下一季的年景（跨年报「明年春天」） */
  const seasonToastText = (seed: number, cal: GameCalendar): string => {
    const at = SEASON_ORDER.indexOf(cal.season)
    const nextSeason = SEASON_ORDER[(at + 1) % SEASON_ORDER.length]!
    const nextYear = nextSeason === 'spring' ? cal.year + 1 : cal.year
    const omen = omenOf(seed, nextYear)
    const upcoming = omenSeasonOf(omen) === nextSeason
    const label = !upcoming
      ? null
      : (nextYear === cal.year ? strings.omen.thisYear : strings.omen.nextYear)(
          strings.season.name[nextSeason],
        )
    return strings.omen.toast(
      strings.season.name[cal.season],
      label,
      upcoming ? strings.omen.name[omen] : null,
    )
  }

  const syncTime = (view: WorldView): void => {
    if (
      festival().id !== view.festival.id ||
      festival().at !== view.festival.at ||
      festival().confirmed !== view.festival.confirmed ||
      festival().open !== view.festival.open
    ) {
      setFestival(view.festival)
    }
    const marketNow = marketRateAt(view.seconds, view.grid.seed) > 1
    if (marketNow !== marketDay()) setMarketDay(marketNow)
    if (view.villagers !== lastVillagers) {
      lastVillagers = view.villagers
      setVillagers(view.villagers)
      // 有人掉进「想走」档的那一帧弹一条（离档不弹）
      const leaving = new Set(
        view.villagers
          .filter((villager) => moodBandOf(villager.mood) === 'leaving')
          .map((villager) => villager.id),
      )
      if (leavingShown !== null) {
        for (const villager of view.villagers) {
          if (leaving.has(villager.id) && !leavingShown.has(villager.id)) {
            showToast(strings.mood.leavingToast(villager.name))
          }
        }
      }
      leavingShown = leaving
    }
    const shown = clock()
    if (view.clock.hours !== shown.hours || view.clock.minutes !== shown.minutes) {
      setClock(view.clock)
    }
    const cal = calendarAt(view.seconds)
    const shownDate = calendar()
    if (cal.day !== shownDate.day || cal.year !== shownDate.year) setCalendar(cal)
    if (cal.season !== calendarSeason) {
      calendarSeason = cal.season
      pickSeason(cal.season)
      if (seasonSynced) showToast(seasonToastText(view.grid.seed, cal))
    }
    seasonSynced = true
    if (!openingReported) {
      openingReported = true
      if (cal.year === 1 && cal.season === 'spring' && cal.day === 1) {
        showToast(strings.omen.opening(strings.omen.name[omenOf(view.grid.seed, cal.year)]))
      }
    }
    if (view.speed !== speed()) setSpeed(view.speed)
  }

  /** 天气过程序列：自动档才跟，钉住的固定档不动；顺带算下一换天气的预告 */
  const syncWeather = (view: WorldView): void => {
    if (weatherPick() !== 'auto') return
    const seed = view.grid.seed
    const omen = omenOf(seed, calendarAt(view.seconds).year)
    const spell = weatherAt(seed, view.seconds, omen)
    applyWeather(spell.weather)
    const nextCal = calendarAt(spell.end)
    const next = weatherAt(seed, spell.end, omenOf(seed, nextCal.year))
    const left = spell.end - view.seconds
    const leftText =
      left >= 3600
        ? strings.weather.hours(Math.ceil(left / 3600))
        : strings.weather.minutes(Math.max(1, Math.round(left / 60)))
    const hint = strings.weather.countdown(leftText, strings.weather.name[next.weather])
    if (hint !== weatherHint()) setWeatherHint(hint)
  }

  /** 仓储合计 / 趋势状态任一换了引用才刷；仓储涨了就在它上方弹一条 */
  const syncStorage = (view: WorldView): void => {
    if (!sameRows(view.stores, stores())) setStores(view.stores)
    if (view.resourceTrends !== lastTrends) {
      lastTrends = view.resourceTrends
      setTrends(view.resourceTrends)
    }
    if (view.storage === lastStock) return
    lastStock = view.storage
    setStock(view.storage)
    let grown: { store: StoreView; kind: ResourceKind; amount: number } | null = null
    for (const store of view.stores) {
      const before = lastStores.find((entry) => sameCoord(entry.coord, store.coord))
      if (before === undefined) continue
      for (const kind of STORED_RESOURCE_KINDS) {
        const amount = Math.round(store.stock[kind]) - Math.round(before.stock[kind])
        if (amount <= 0) continue
        if (grown === null || amount > grown.amount) grown = { store, kind, amount }
      }
    }
    if (grown !== null) {
      showBubble(
        'gather',
        `+${grown.amount}`,
        strings.cart.deliveredAria(strings.resources.name[grown.kind], grown.amount),
        grown.store.coord,
        false,
        grown.kind,
      )
    }
    lastStores = view.stores
  }

  /** 经验段：值 / 上限变了才重画 */
  const syncExperience = (view: WorldView): void => {
    const next = view.experience
    if (!sameFields(next, experience())) setExperience(next)
  }

  /** 目标条与镇志：指纹变了才刷信号 */
  const syncGoal = (view: WorldView): void => {
    if (goalSignature(view.goal) !== goalSignature(goal())) setGoal(view.goal)
    if (chronicleSignature(view.chronicle) !== chronicleSignature(chronicle())) {
      setChronicle(view.chronicle)
    }
  }

  /** 人口与营地状态；人口跳上去的那一帧弹一条 */
  const syncPopulation = (view: WorldView): void => {
    const pop = view.population
    const shownPop = population()
    if (!sameFields(pop, shownPop)) setPopulation(pop)
    if (!sameRows(view.homes, homes())) setHomes(view.homes)
    const shownGuests = guests()
    const waiting = view.guests?.phase === 'waiting' ? view.guests : null
    const nextGuests =
      waiting === null
        ? null
        : {
            people: waiting.people,
            center: waiting.center,
            note: strings.guests.waiting(
              Math.max(1, Math.ceil((waiting.deadline - view.seconds) / 3600)),
            ),
          }
    if (
      (nextGuests === null) !== (shownGuests === null) ||
      (nextGuests !== null &&
        shownGuests !== null &&
        (nextGuests.note !== shownGuests.note || !sameRows(nextGuests.people, shownGuests.people)))
    ) {
      setGuests(nextGuests)
    }
    // 营地刚建成：人口跳上去的那一帧，在营地上方弹一条「人口 +4」
    const camp = view.villagers[0]?.home
    if (camp !== undefined && pop.people > shownPeople) {
      showBubble(
        'people',
        `+${pop.people - shownPeople}`,
        strings.population.peopleAria(String(pop.people)),
        camp,
      )
    }
    shownPeople = pop.people
    const hasCamp = view.sites.some((site) => isCampBuilding(site.building))
    if (hasCamp !== campBuilt()) setCampBuilt(hasCamp)
  }

  /** 最近一餐有缺口才弹：缺粮和缺柴合成一条，落在营地那一格 */
  const syncMeal = (view: WorldView): void => {
    const meal = view.meal
    if (meal.at === shownMealAt) return
    shownMealAt = meal.at
    if (meal.unfed === 0 && meal.cold === 0) {
      if (bubble()?.kind === 'shortage') setBubble(null)
      return
    }
    const camp = view.sites.find((site) => isCampBuilding(site.building))?.coord
    if (camp === undefined) return
    const text =
      meal.unfed > 0 && meal.cold > 0
        ? strings.consumption.noFoodOrWood
        : meal.unfed > 0
          ? strings.consumption.noFood
          : strings.consumption.noWood
    showBubble('shortage', text, text, camp)
  }

  /** 工地提示、采伐气泡与建造进度环 */
  const syncSites = (view: WorldView): void => {
    // 没有工人的工地：地基上方常驻一条红色提示，盖掉建造进度环
    const stalled = view.sites.find(
      (site) =>
        site.stage !== 'finished' &&
        jobSlotsOf(site.building) > 0 &&
        site.workers.length === 0,
    )
    const shownBubble = bubble()
    if (stalled !== undefined) {
      if (
        shownBubble === null ||
        shownBubble.kind !== 'stalled' ||
        !sameCoord(shownBubble.coord, stalled.coord)
      ) {
        showBubble(
          'stalled',
          strings.build.stalled,
          strings.build.stalledAria,
          stalled.coord,
          true,
        )
      }
    } else if (shownBubble !== null && shownBubble.kind === 'stalled') {
      setBubble(null)
    }
    // 采伐气泡：每跨 4 点弹一条 +4
    for (const site of view.sites) {
      const harvest = site.harvest
      if (harvest === undefined) continue
      // 暂停 / 没工人的场不再冒采集气泡；把记录也跟上，恢复后从当前档位接着算
      const key = keyOf(site.coord)
      if (site.paused || site.workers.length === 0) {
        woodShown.set(key, Math.floor(harvest.stored / GATHER_BUBBLE_POINTS))
        continue
      }
      const level = Math.floor(harvest.stored / GATHER_BUBBLE_POINTS)
      const shownLevel = woodShown.get(key)
      woodShown.set(key, level)
      if (bubble() === null && shownLevel !== undefined && level > shownLevel) {
        const amount = (level - shownLevel) * GATHER_BUBBLE_POINTS
        showBubble(
          'gather',
          `+${amount}`,
          strings.harvest.gatheredAria(strings.resources.name[harvest.resource], amount),
          site.coord,
          false,
          harvest.resource,
        )
      }
    }
    // 头顶小图标：满仓 / 暂停 / 采空的场各一枚（暂停 > 采空 > 满仓），位置跟进度环一样逐帧重投影；
    // 商队驻扎在市场边时，市场头顶再加一枚常驻的可交易药丸（去程 / 回程不给）
    const market = view.sites.find((site) => site.building === 'market')
    const trading =
      market !== undefined &&
      view.caravan !== null &&
      (view.caravan.stage === 'resting' || view.caravan.stage === 'camped')
    const wasHeads = headMarkers()
    const wasByKey = new Map(wasHeads.map((marker) => [keyOf(marker.coord), marker]))
    const nextHeads: HeadMarker[] = [
      ...view.sites
        .filter(
          (site) =>
            site.paused === true ||
            site.harvest?.exhausted === true ||
            site.harvest?.full === true ||
            site.farm?.full === true,
        )
        .map((site) => {
          const at = driver?.anchorOf(site.coord)
          const was = wasByKey.get(keyOf(site.coord))
          const base = {
            coord: site.coord,
            x: at?.x ?? was?.x ?? 0,
            y: at?.y ?? was?.y ?? 0,
          }
          const resource =
            site.harvest?.exhausted === true ? site.harvest.resource : undefined
          if (site.paused === true) return { ...base, kind: 'paused' as const }
          if (resource === undefined) return { ...base, kind: 'full' as const }
          return { ...base, kind: 'depleted' as const, resource }
        }),
      ...(trading && market !== undefined
        ? (() => {
            const at = driver?.anchorOf(market.coord)
            const was = wasByKey.get(keyOf(market.coord))
            return [
              {
                coord: market.coord,
                kind: 'trade' as const,
                x: at?.x ?? was?.x ?? 0,
                y: at?.y ?? was?.y ?? 0,
              },
            ]
          })()
        : []),
      // 「想走」小泡：有人在想走档的住处各一枚
      ...[
        ...new Map(
          view.villagers
            .filter((villager) => moodBandOf(villager.mood) === 'leaving')
            .map((villager) => [keyOf(villager.home), villager.home]),
        ).values(),
      ].map((home) => {
        const at = driver?.anchorOf(home)
        const was = wasByKey.get(keyOf(home))
        return {
          coord: home,
          kind: 'leaving' as const,
          x: at?.x ?? was?.x ?? 0,
          y: at?.y ?? was?.y ?? 0,
        }
      }),
      // 愿望小泡：提的人住处一枚（了结就收）
      ...(() => {
        const info = view.petition
        if (info === null || info.result !== null) return []
        const wisher = view.villagers.find((villager) => villager.id === info.villagerId)
        if (wisher === undefined) return []
        const at = driver?.anchorOf(wisher.home)
        const was = wasByKey.get(keyOf(wisher.home))
        return [
          {
            coord: wisher.home,
            kind: 'wish' as const,
            x: at?.x ?? was?.x ?? 0,
            y: at?.y ?? was?.y ?? 0,
          },
        ]
      })(),
      // 门外新人小泡：人在等答复期间挂在中心
      ...(() => {
        const waiting = view.guests
        if (waiting === null || waiting.phase !== 'waiting') return []
        const at = driver?.anchorOf(waiting.center)
        const was = wasByKey.get(keyOf(waiting.center))
        return [
          {
            coord: waiting.center,
            kind: 'guest' as const,
            x: at?.x ?? was?.x ?? 0,
            y: at?.y ?? was?.y ?? 0,
          },
        ]
      })(),
    ]
    const headsSame =
      nextHeads.length === wasHeads.length &&
      nextHeads.every((marker, index) => {
        const was = wasHeads[index]!
        if (was.kind !== marker.kind) return false
        if (was.kind === 'depleted' && marker.kind === 'depleted' && was.resource !== marker.resource) {
          return false
        }
        return (
          sameCoord(was.coord, marker.coord) && was.x === marker.x && was.y === marker.y
        )
      })
    if (!headsSame) setHeadMarkers(nextHeads)
    // 工地进度环：每个在建工地各一条，建成的收起；每帧重投影，镜头移动时跟着格子
    const rings = buildings()
    const wasRings = new Map(rings.map((ring) => [keyOf(ring.coord), ring]))
    const nextRings = view.sites
      .filter((site) => site.stage !== 'finished')
      // 没有工人的工地不画进度环：位置让给那条红色提示
      .filter((site) => !(jobSlotsOf(site.building) > 0 && site.workers.length === 0))
      .map((site) => {
        const at = driver?.anchorOf(site.coord)
        const was = wasRings.get(keyOf(site.coord))
        return {
          coord: site.coord,
          progress: site.progress,
          x: at?.x ?? was?.x ?? 0,
          y: at?.y ?? was?.y ?? 0,
        }
      })
    const ringsSame =
      nextRings.length === rings.length &&
      nextRings.every((ring, index) => {
        const was = rings[index]!
        return (
          sameCoord(was.coord, ring.coord) &&
          was.progress === ring.progress &&
          was.x === ring.x &&
          was.y === ring.y
        )
      })
    if (!ringsSame) setBuildings(nextRings)
  }

  /** 交易读值：锁因 / 清单 / 价 / 可卖步数 / 空位一变就换一份 */
  const syncTrade = (view: WorldView): void => {
    const next = view.trade
    const signature = [
      next.reason ?? 'ok',
      next.tech.owned.join(','),
      `space:${next.freeSpace}`,
      ...next.offer.map((row) => `${row.kind}:${row.lot}:${row.price}:${row.max}`),
      ...next.orders.map(
        (row) =>
          `order:${row.coins}:${row.done}:${row.items.map((item) => `${item.kind}x${item.units}`).join(',')}`,
      ),
      ...next.buy.map((row) => `buy:${row.kind}:${row.lot}:${row.price}`),
    ].join('|')
    if (signature === tradeSignature) return
    tradeSignature = signature
    setTrade(next)
  }

  /** 口粮选择变了才换（世界规范化后的结果才是准的） */
  const syncMealChoices = (view: WorldView): void => {
    const next = view.mealChoices
    if (!sameItems(next, mealChoices())) setMealChoices(next)
  }

  /** 消耗预估变了才换（人数 / 建成建筑 / 季节都会影响它） */
  const syncTown = (view: WorldView): void => {
    const next = view.town
    const current = town()
    const same =
      next.winterDays === current.winterDays &&
      sameDaily(next.daily, current.daily) &&
      sameDaily(next.winter, current.winter)
    if (!same) setTown(next)
    const nextOmen = view.omen
    const shownOmen = omen()
    if (
      nextOmen.id !== shownOmen.id ||
      nextOmen.season !== shownOmen.season ||
      nextOmen.active !== shownOmen.active
    ) {
      setOmen(nextOmen)
    }
  }

  /** 气泡跟着格子：镜头平移 / 缩放时重新投影，不飘在半空 */
  const syncBubbleAnchor = (): void => {
    const open = bubble()
    if (open === null || driver === null) return
    const at = driver.anchorOf(open.coord)
    if (at !== undefined && (at.x !== open.x || at.y !== open.y)) {
      setBubble({ ...open, x: at.x, y: at.y })
    }
  }

  const handleFrame = (view: WorldView): void => {
    syncTime(view)
    syncWeather(view)
    audio?.setAmbience(dayPhaseAt(view.seconds).phase, season(), weather())
    syncFestival(view)
    syncPetition(view)
    audio?.setFestival(view.festival.holding)
    syncStorage(view)
    syncPopulation(view)
    syncExperience(view)
    syncGoal(view)
    syncMeal(view)
    syncSites(view)
    syncTrade(view)
    syncMealChoices(view)
    syncTown(view)
    syncBubbleAnchor()
  }

  onMount(() => {
    const created = createGameDriver({
      frame: GRID_FRAME,
      seed: props.seed,
      name: mapName(),
      terrain: props.terrain,
      save: entrySave ?? undefined,
      startSeconds: START_GAME_SECONDS,
      onEvent: handleEvent,
      onFrame: handleFrame,
      resources: initialStock,
    })
    driver = created
    if (props.paused === true) created.setSpeed(0)
    const initial = created.view()
    setClock(initial.clock)
    setSpeed(initial.speed)
    lastStock = initial.storage
    lastStores = initial.stores
    lastTrends = initial.resourceTrends
    shownMealAt = initial.meal.at
    setStock(initial.storage)
    setTrends(initial.resourceTrends)
    setExperience(initial.experience)
    setGoal(initial.goal)
    setChronicle(initial.chronicle)
    setMealChoices(initial.mealChoices)
    setTown(initial.town)
    setPetition(initial.petition)
    // 载入时已经在档的愿望 / 了结：只记不弹
    shownPetitionAt = initial.petition?.raisedAt ?? null
    shownPetitionResult = initial.petition?.result !== null ? shownPetitionAt : null
    petitionSignature =
      initial.petition === null
        ? ''
        : `${initial.petition.raisedAt}:${initial.petition.result ?? ''}:${Math.ceil(initial.petition.left / DAY_GAME_SECONDS)}`
    audio = createAudioEngine({
      seed: entrySave?.seed ?? props.seed,
      musicEnabled: musicOn(),
      sfxEnabled: sfxOn(),
    })
    const initialCalendar = calendarAt(initial.seconds)
    audio.setSeason(initialCalendar.season, initialCalendar.year)
    const unlockAudio = (): void => {
      if (musicOn() || sfxOn()) void audio?.unlock()
    }
    window.addEventListener('pointerdown', unlockAudio, true)
    window.addEventListener('keydown', unlockAudio, true)
    if (navigator.userActivation?.hasBeenActive === true) unlockAudio()
    created.mount(container)
    const onKeyDown = (event: KeyboardEvent): void => {
      // modal 开着时 Esc 归 modal：这里不抢着取消放置
      if (event.key === 'Escape' && photo()) {
        exitPhoto()
        return
      }
      if (event.key === 'Escape' && placing() !== null && !modalOpen()) {
        cancelPlacing()
        return
      }
      // 镇志开着时 Esc 收起
      if (event.key === 'Escape' && openDock() === 'chronicle' && !modalOpen()) {
        setOpenDock(null)
        return
      }
      // 人物卡 / 人物块开着时 Esc 收人（不动格）
      if (event.key === 'Escape' && villager() !== null && !modalOpen()) {
        driver?.focusVillager(null)
        return
      }
      // 空格暂停 / 恢复：连按、带修饰键、modal 开着、焦点在按钮 / 输入框上时都不抢
      if (event.key !== ' ' || event.repeat || modalOpen() || photo()) return
      if (event.altKey || event.ctrlKey || event.metaKey) return
      const target = event.target
      if (
        target instanceof Element &&
        target.closest('input, textarea, select, button, [contenteditable]') !== null
      ) {
        return
      }
      event.preventDefault()
      togglePause()
    }
    window.addEventListener('keydown', onKeyDown)
    onCleanup(() => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerdown', unlockAudio, true)
      window.removeEventListener('keydown', unlockAudio, true)
      window.clearTimeout(bubbleTimer)
      window.clearTimeout(flashTimer)
      window.clearTimeout(toastTimer)
      created.dispose()
      audio?.dispose()
      audio = null
      driver = null
    })
  })

  /** loading 揭幕后放开世界时钟；此前按住不走 */
  createEffect(() => {
    const paused = props.paused
    if (paused === undefined || driver === null) return
    driver.setSpeed(paused ? 0 : DEFAULT_SPEED)
    setSpeed(driver.speed())
  })

  /** 切拖拽模式：驱动层拿它决定左键拖拽是平移还是旋转 */
  const pickMode = (next: CameraMode): void => {
    setMode(next)
    driver?.setCameraMode(next)
  }

  /** 切倍率：先亮按钮，下一帧世界把它写进时间资源 */
  const pickSpeed = (next: GameSpeed): void => {
    if (next === 0) return
    driver?.setSpeed(next)
    setSpeed(driver?.speed() ?? next)
  }

  /** 切季节：场景按它重算地面与树冠的颜色；换季点日历也会自动切过来 */
  const pickSeason = (next: SeasonKind): void => {
    setSeason(next)
    driver?.setSeason(next)
    const seconds = driver?.view().seconds
    audio?.setSeason(next, seconds === undefined ? calendar().year : calendarAt(seconds).year)
  }

  /** 展示的日历：日 / 年跟时间走，季节跟画面走（调试栏下拉可临时切） */
  const date = (): GameCalendar => ({ ...calendar(), season: season() })

  /** 切天气：钉住选的那档；回自动档立即跟上过程序列 */
  const pickWeather = (next: Weather | 'auto'): void => {
    setWeatherPick(next)
    if (next === 'auto') {
      if (driver !== null) syncWeather(driver.view())
      return
    }
    applyWeather(next)
  }

  /** 场景里真正生效的天气 */
  const applyWeather = (next: Weather): void => {
    if (next === weather()) return
    setWeather(next)
    driver?.setWeather(next)
  }

  /** 暂停 ↔ 继续：继续时回到暂停前的倍率 */
  const togglePause = (): void => {
    if (driver === null) return
    driver.togglePause()
    setSpeed(driver.speed())
  }

  /** 进放置模式：地图上跟着鼠标画这一座的虚影与服务范围 */
  const startPlacing = (building: PlaceableBuilding): void => {
    setPlacing(building)
    driver?.setPlacing(building)
  }

  const cancelPlacing = (): void => {
    setPlacing(null)
    driver?.setPlacing(null)
  }

  /** 建造卡：进 / 出营地的放置模式 */
  const toggleBuild = (): void => {
    if (campBuilt()) return
    if (placing() === 'base-camp') cancelPlacing()
    else startPlacing('base-camp')
  }

  /** 点 Town 面板的住处 / 仓储行：选中它把地块卡带出来、镜头飞过去、收面板 */
  const focusStore = (coord: TileCoord): void => {
    const selected = tile()
    // 已选中就不重复点（同一格再点会收起）
    if (selected === null || !sameCoord(selected.coord, coord)) driver?.select(coord)
    driver?.centerOn(coord)
    setOpenDock(null)
  }

  /** 音乐开关：只停 / 起配乐，音效照常 */
  const toggleMusic = (): void => {
    const next = !musicOn()
    setMusicOn(next)
    writeMusicEnabled(next)
    if (next) void audio?.unlock()
    audio?.setMusicEnabled(next)
  }

  /** 音效开关：只停 / 放界面音效，配乐照常 */
  const toggleSfx = (): void => {
    const next = !sfxOn()
    setSfxOn(next)
    writeSfxEnabled(next)
    if (next) void audio?.unlock()
    audio?.setSfxEnabled(next)
  }

  /** 手动存档：直接覆盖手动槽，图标打勾并顶部弹提示；写失败闪警告色 */
  const handleSave = (): void => {
    if (driver === null) return
    const ok = writeSave('manual', driver.saveGame())
    showToast(ok ? strings.save.saved : strings.save.saveFailed)
    setSaveFlash(ok ? 'saved' : 'failed')
    window.clearTimeout(flashTimer)
    flashTimer = window.setTimeout(() => setSaveFlash('idle'), 1200)
  }

  /** 队首那条上屏，2 秒后轮下一条；队列空了就收 */
  const pumpToast = (): void => {
    const next = toastQueue.shift() ?? null
    setToastText(next)
    window.clearTimeout(toastTimer)
    if (next !== null) {
      audio?.play('toast')
      toastTimer = window.setTimeout(pumpToast, TOAST_MS)
    }
  }

  /** 顶部居中弹一条 toast */
  const showToast = (text: string): void => {
    toastQueue.push(text)
    if (toastText() === null) pumpToast()
  }

  /** 载入：整局换掉，名字跟着存档走；没弹完的 toast 是旧世界的，清掉 */
  const handleLoad = (slot: 'manual' | 'auto'): void => {
    const save = readSave(slot)
    if (save === null || driver === null) return
    toastQueue.length = 0
    driver.loadGame(save)
    const loadedCalendar = calendarAt(save.seconds)
    audio?.setSeed(save.seed, loadedCalendar.season, loadedCalendar.year)
    setMapName(save.name)
    setReportImage(null)
    setLoadOpen(false)
  }

  /** 打开建镇总结：游戏暂停，数字取当前快照 */
  const openReport = (): void => {
    if (driver === null) return
    const founded = driver.view().founded
    if (founded === null) return
    if (reportImage() === null) setReportImage(pickFoundTownImage())
    setReport(founded)
    speedBeforeReport = driver.speed()
    driver.setSpeed(0)
    setSpeed(driver.speed())
    setOpenDock(null)
    setReportOpen(true)
  }

  /** 「继续经营」：收起弹框，回到弹框前的倍率 */
  const closeReport = (): void => {
    setReportOpen(false)
    if (driver === null) return
    driver.setSpeed(speedBeforeReport)
    setSpeed(driver.speed())
  }

  /** 打开重新开始弹窗：游戏暂停，记下当前倍率 */
  const openRestart = (): void => {
    if (driver === null) return
    speedBeforeModal = driver.speed()
    driver.setSpeed(0)
    setSpeed(driver.speed())
    setRestartOpen(true)
  }

  /** 「放弃」/ Esc：关弹窗，回到原倍率 */
  const closeRestart = (): void => {
    setRestartOpen(false)
    if (driver === null) return
    driver.setSpeed(speedBeforeModal)
    setSpeed(driver.speed())
  }

  /** 重新开始：「保存」那颗先写自动存档（失败照样走，提示归启动页）→ 拆场景 → 交给壳 */
  const confirmRestart = (save: boolean): void => {
    const ok = !save || (driver !== null && writeSave('auto', driver.saveGame()))
    setRestartOpen(false)
    driver?.dispose()
    driver = null
    props.onRestart(save && !ok)
  }

  /** 进照片模式：记下倍率 / 季节 / 天气档，收掉选中与面板，世界暂停 */
  const enterPhoto = (): void => {
    if (driver === null || photo()) return
    speedBeforePhoto = driver.speed()
    seasonBeforePhoto = season()
    weatherPickBeforePhoto = weatherPick()
    driver.setSpeed(0)
    setSpeed(driver.speed())
    driver.select(null)
    driver.focusVillager(null)
    cancelPlacing()
    setOpenDock(null)
    setPhotoPhase(dayPhaseAt(driver.view().seconds).phase)
    setPhoto(true)
  }

  /** 退照片模式：清时钟覆盖，季节 / 天气档还原（自动档当场重算），倍率还原 */
  const exitPhoto = (): void => {
    if (!photo()) return
    setPhoto(false)
    driver?.setClockOverride(null)
    pickSeason(seasonBeforePhoto)
    pickWeather(weatherPickBeforePhoto)
    if (driver !== null) {
      driver.setSpeed(speedBeforePhoto)
      setSpeed(driver.speed())
    }
  }

  /** 取景时段：只换场景色调，世界时钟不动 */
  const pickPhotoPhase = (phase: DayPhase): void => {
    setPhotoPhase(phase)
    driver?.setClockOverride(clockSecondsOfPhase(phase))
  }

  /** 拍照：PNG 按世界日历命名下载；存不下在浮条提示 2 秒 */
  const takePhoto = (): void => {
    if (driver === null || photoCapturing()) return
    setPhotoCapturing(true)
    void driver.capturePhoto().then((blob) => {
      setPhotoCapturing(false)
      if (blob === null) {
        setPhotoHint(strings.photo.failed)
        window.clearTimeout(photoHintTimer)
        photoHintTimer = window.setTimeout(() => setPhotoHint(''), 2000)
        return
      }
      downloadPhoto(
        blob,
        photoFileName(mapName(), calendar().year, calendar().season, calendar().day),
      )
    })
  }

  return (
    <div class="home" ref={container}>
      {/* 场景没起来时不摆工具栏：里面每个按钮都靠驱动层干活 */}
      <Show when={failure() === null && !photo()}>
        <div class="home_topleft">
          <TimeBar
            name={mapName()}
            clock={clock()}
            calendar={date()}
            weather={weather()}
            saveFlash={saveFlash()}
            musicOn={musicOn()}
            sfxOn={sfxOn()}
            onSave={handleSave}
            onLoad={() => setLoadOpen(true)}
            onRestart={openRestart}
            onToggleMusic={toggleMusic}
            onToggleSfx={toggleSfx}
          />
          <ResourceBar stock={stock()} trends={trends()} age={experience().age} />
        </div>
        <div class="home_topright">
          <PopulationBar count={population()} experience={experience()} />
          <GoalBar
            goal={goal()}
            age={experience().age}
            chronicle={chronicle()}
            petition={petition()}
            open={openDock() === 'chronicle'}
            onOpen={(open) => {
              if (open && goal().kind === 'founded') {
                openReport()
                return
              }
              if (open) cancelPlacing()
              setOpenDock(open ? 'chronicle' : null)
            }}
          />
          {/* 调试栏：FPS / 三角形 / 渲染调用 + 季节天气切换，只在开发时出现 */}
          {import.meta.env.DEV && (
            <DebugBar
              stats={stats()}
              season={season()}
              onPickSeason={pickSeason}
              weather={weatherPick()}
              weatherHint={weatherHint()}
              onPickWeather={pickWeather}
            />
          )}
        </div>
        <HomeToolbar
          mode={mode()}
          zoom={zoom()}
          speed={speed()}
          onPickMode={pickMode}
          onReset={() => driver?.resetView()}
          onTogglePause={togglePause}
          onPickSpeed={pickSpeed}
          onPhoto={enterPhoto}
        />
        <div
          class="home_bottom"
          classList={{
            'home_bottom-split': campBuilt(),
            'home_bottom-trade': experience().age >= 2,
          }}
        >
          {/* 有营地就有的一档：小镇面板（口粮 + 消耗），Build 左侧 */}
          <Show when={campBuilt()}>
            <TownDock
              open={openDock() === 'town'}
              age={experience().age}
              choices={mealChoices()}
              stock={stock()}
              town={town()}
              omen={omen()}
              festival={festival()}
              people={villagers().length}
              homes={homes()}
              stores={stores()}
              onCenter={focusStore}
              onToggle={(kind) => driver?.setMealChoices(toggleMealChoice(mealChoices(), kind))}
              onConfirm={() => driver?.confirmFestival()}
              onOpen={(open) => {
                if (open) cancelPlacing()
                setOpenDock(open ? 'town' : null)
              }}
            />
          </Show>
          <BuildDock
            campBuilt={campBuilt()}
            age={experience().age}
            placing={placing()}
            menuOpen={openDock() === 'build'}
            onToggle={toggleBuild}
            onPick={startPlacing}
            onMenu={(open) => setOpenDock(open ? 'build' : null)}
            onCancel={cancelPlacing}
          />
          {/* AGE II 才出现的一档：锁着点给提示，商队驻扎时解锁 */}
          <Show when={experience().age >= 2}>
            <TradeDock
              reason={trade().reason}
              offer={trade().offer}
              orders={trade().orders}
              buy={trade().buy}
              freeSpace={trade().freeSpace}
              marketDay={marketDay()}
              stock={stock()}
              tech={trade().tech}
              open={openDock() === 'trade'}
              onOpen={(open) => {
                if (open) cancelPlacing()
                setOpenDock(open ? 'trade' : null)
              }}
              onTrade={(request) => driver?.trade(request)}
              onBuy={(request) => driver?.buy(request)}
              onDeliverOrder={(index) => driver?.deliverOrder(index)}
              onBuyTech={(tech) => driver?.buyTech(tech)}
            />
          </Show>
        </div>
        <Show when={tile()}>
          {(info) => (
            <TileInfoCard
              coord={info().coord}
              terrain={info().terrain}
              element={info().element}
              frozen={frozen()}
              building={info().building}
              serial={info().serial}
              caravan={info().caravan}
              field={info().field}
              resources={info().resources}
              residents={residents()}
              homeCapacity={homes().find((home) => sameCoord(home.coord, info().coord))?.capacity}
              guests={guests() !== null && sameCoord(guests()!.center, info().coord) ? guests()! : undefined}
              onSettleGuests={(decision) => driver?.settleGuests(decision)}
              workers={workers()}
              onPickVillager={(id) => driver?.focusVillager(id)}
              onShowTile={(coord) => driver?.select(coord)}
              focus={villager()}
              job={info().job}
              gathering={info().gathering}
              inventory={info().inventory}
              storage={info().storage}
              growth={info().growth}
              pause={info().pause}
              onTogglePause={() => {
                const current = info()
                if (current.pause !== undefined) {
                  driver?.setSitePaused(current.coord, !current.pause.paused)
                }
              }}
              onCropChange={(crop) => {
                const current = info()
                driver?.setPlantationCrop(current.coord, crop)
              }}
              upgrade={info().upgrade}
              onUpgrade={() => {
                const tile = info()
                if (tile === null) return
                if (tile.building === 'lumber-camp') driver?.upgradeLumberCamp(tile.coord)
                else if (tile.building === 'grand-camp') driver?.upgradeGreatCamp()
                else driver?.upgradeCamp()
              }}
            />
          )}
        </Show>
        {/* 选中的人：地块卡开着就地展开（focus 交进去），没开格子才独立出一张卡 */}
        <Show when={tile() === null ? villager() : null}>
          {(person) => (
            <VillagerCard
              villager={person()}
              onSelect={(coord) => driver?.select(coord)}
            />
          )}
        </Show>
        <Index each={buildings()}>
          {(site) => (
            <BuildProgress progress={site().progress} x={site().x} y={site().y} />
          )}
        </Index>
        <Index each={headMarkers()}>
          {(marker) => (
            <span
              class="home_full"
              classList={{
                home_trade: marker().kind === 'trade',
                'home_full-paused': marker().kind === 'paused',
                'home_full-depleted': marker().kind === 'depleted',
              }}
              style={{ left: `${marker().x}px`, top: `${marker().y}px` }}
              role="img"
              aria-label={headMarkerAria(marker())}
            >
              {headMarkerIcon(marker())}
            </span>
          )}
        </Index>
        <Show when={bubble()}>
          {(shown) => (
            <button
              type="button"
              class="home_bubble"
              classList={{
                'home_bubble-people': shown().kind === 'people',
                'home_bubble-wood': shown().kind === 'gather',
                'home_bubble-shortage': shown().kind === 'shortage',
              }}
              style={{ left: `${shown().x}px`, top: `${shown().y}px` }}
              role="status"
              aria-live="polite"
              aria-label={shown().aria}
              onClick={() => dismissBubble()}
            >
              <Show
                when={
                  shown().kind === 'blocked' ||
                  shown().kind === 'stalled' ||
                  shown().kind === 'shortage'
                }
                fallback={
                  shown().kind === 'gather' ? (
                    <ResourceIcon kind={shown().resource} size={15} />
                  ) : (
                    <IconPeople size={15} />
                  )
                }
              >
                <IconAlert size={15} />
              </Show>
              <span>{shown().text}</span>
            </button>
          )}
        </Show>
      </Show>
      <Show when={photo()}>
        <PhotoBar
          phase={photoPhase()}
          season={season()}
          weather={weather()}
          capturing={photoCapturing()}
          hint={photoHint()}
          onPickPhase={pickPhotoPhase}
          onPickSeason={pickSeason}
          onPickWeather={pickWeather}
          onCapture={takePhoto}
          onExit={exitPhoto}
        />
      </Show>
      <Show when={failure()}>
        <p class="home_message">{failure()}</p>
      </Show>
      <Show when={loadOpen()}>
        <LoadModal
          manual={readSave('manual')}
          auto={readSave('auto')}
          onLoad={handleLoad}
          onClose={() => setLoadOpen(false)}
        />
      </Show>
      <Show when={restartOpen()}>
        <RestartModal
          onSaveRestart={() => confirmRestart(true)}
          onRestart={() => confirmRestart(false)}
          onClose={closeRestart}
        />
      </Show>
      <Show when={reportOpen() && report() !== null && reportImage() !== null}>
        <ReportPanel
          founded={report()!}
          chronicle={chronicle()}
          name={mapName()}
          image={reportImage()!}
          onClose={closeReport}
        />
      </Show>
      <Show when={!photo() && toastText() !== null}>
        <div class="home_toast" role="status">
          {toastText()}
        </div>
      </Show>
    </div>
  )
}
