/**
 * 首页快照层：把每帧 `WorldView` 按字段同步进 Solid 信号。
 *
 * 组件只读信号；`handleFrame` 是唯一入口，值没变就不换信号。
 */
import { createMemo, createSignal } from 'solid-js'
import {
  DAY_GAME_SECONDS,
  DEFAULT_POPULATION,
  DEFAULT_RESOURCES,
  START_GAME_SECONDS,
  type PopulationCount,
} from '@src/game/core/balance'
import type { PlaceableBuilding } from '@src/game/core/construction'
import { isCampBuilding } from '@src/game/core/construction'
import { experienceViewOf, initialExperience, type ExperienceView } from '@src/game/core/experience'
import {
  DEFAULT_SPEED,
  calendarAt,
  clockAt,
  marketRateAt,
  type GameCalendar,
  type GameClock,
  type GameSpeed,
} from '@src/game/core/gameTime'
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import {
  FLAT_TRENDS,
  STORED_RESOURCE_KINDS,
  type ResourceKind,
  type ResourceStock,
  type TrendStates,
} from '@src/game/core/resources'
import { DEFAULT_SEASON, SEASON_ORDER, isFrozenTile, type SeasonKind } from '@src/game/core/season'
import { omenOf, omenSeasonOf } from '@src/game/core/omen'
import type { Villager } from '@src/game/core/villagers'
import { DEFAULT_WEATHER, weatherAt, type Weather } from '@src/game/core/weather'
import type {
  ChronicleView,
  GoalView,
  PetitionView,
  SceneStats,
  SelectedVillagerView,
  StoreView,
  TileSelection,
  TownView,
  TradeView,
  WorldView,
} from '@src/game/driver'
import type { FestivalView, GuestView, HomeOccupancy, OmenView } from '@src/game/world/gameWorld'
import { strings } from '@src/strings'
import {
  DEFAULT_MEAL_KINDS,
  type DailyConsumption,
  type MealKind,
} from '@src/game/core/consumption'
import { moodBandOf } from '@src/game/core/mood'
import { dayPhaseAt, type DayPhase } from '@src/game/core/dayPhase'
import { wishText } from '@src/pages/home/petitionText'
import type { TileBubble } from '@src/pages/home/TileBubbleView'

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
export interface HomeSnapshotDeps {
  showToast(text: string): void
  showBubble(
    kind: TileBubble['kind'],
    text: string,
    aria: string,
    coord: TileCoord,
    sticky?: boolean,
    resource?: ResourceKind,
  ): void
  currentBubble(): TileBubble | null
  clearBubble(): void
  syncSites(view: WorldView): void
  setAmbience(phase: DayPhase, season: SeasonKind, weather: Weather): void
  setFestivalHolding(holding: boolean): void
  pickSeason(next: SeasonKind): void
  applyWeather(next: Weather): void
}

export function createHomeSnapshot(deps: HomeSnapshotDeps) {
  const {
    showToast,
    showBubble,
    currentBubble,
    clearBubble,
    syncSites,
    setAmbience,
    setFestivalHolding,
    pickSeason,
    applyWeather,
  } = deps

  const [failure, setFailure] = createSignal<string | null>(null)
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
  const [season, setSeason] = createSignal<SeasonKind>(DEFAULT_SEASON)
  /** 天气下拉的档：`'auto'` 自己滚 / `'paused'` 定格晴天 / 四档钉住；顶栏的天气开关读写同一个值 */
  const [weatherPick, setWeatherPick] = createSignal<Weather | 'auto' | 'paused'>('auto')
  /** 日夜交替开关：关 = 定格白天 */
  const [dayNightOn, setDayNightOn] = createSignal(true)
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
  /** 已建镇：目标条标题切 AGE III、显示镇志 / 总结按钮 */
  const [founded, setFounded] = createSignal(false)
  /** 镇志面板：全部里程碑按表序，没达成的 `at` 是 null */
  const [chronicle, setChronicle] = createSignal<ChronicleView>({ entries: [], events: [] })
  /** 正在放置哪一座；`null` = 不在放置模式 */
  const [placing, setPlacing] = createSignal<PlaceableBuilding | null>(null)
  /** 已经有一座营地（含在建）：建造卡换成建造菜单 */
  const [campBuilt, setCampBuilt] = createSignal(false)
  /** 交易：锁因与本次来访的清单（签名变了才换，避免每帧重建行） */
  const [trade, setTrade] = createSignal<TradeView>({
    reason: 'no-caravan',
    offer: [],
    orders: [],
    buy: [],
    freeSpace: 0,
    tech: { owned: [], offers: [] },
  })
  let tradeSignature = ''
  /** 从暂停恢复不算立刻变：这轮过程到点后才从下一个变档起跟 */
  let weatherResuming = false
  let weatherHoldUntil = 0
  /** 小镇只吃哪几种口粮：Town 面板按它勾选，改完下一帧从世界快照回来 */
  const [mealChoices, setMealChoices] = createSignal<readonly MealKind[]>(DEFAULT_MEAL_KINDS)
  /** 小镇消耗预估：人数 / 建筑 / 季节一变就换 */
  const [town, setTown] = createSignal<TownView>({
    daily: { meals: 0, wood: 0, stone: 0 },
    winterDays: 0,
    winter: { meals: 0, wood: 0, stone: 0 },
  })
  const [stock, setStock] = createSignal<ResourceStock>(DEFAULT_RESOURCES)
  const [festival, setFestival] = createSignal<FestivalView>({
    id: 'lake',
    at: 0,
    cost: { food: 0, wood: 0, coins: 0 },
    confirmed: false,
    open: false,
    result: null,
    holding: false,
  })
  const [marketDay, setMarketDay] = createSignal(false)
  /** 这条愿望（还在等 / 刚了结）：目标条第二行、小泡与 toast 都按它 */
  const [petition, setPetition] = createSignal<PetitionView | null>(null)
  const [trends, setTrends] = createSignal<TrendStates>(FLAT_TRENDS)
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
  /** 节庆 toast：D3 早上没确认就提醒、结果出来报一次（开席 / 没办） */
  let shownFestivalAt: number | null = null
  let shownFestivalResult: number | null = null
  /** 愿望 toast：提出与了结各弹一次；载入时已经在档的不补弹 */
  let shownPetitionAt: number | null = null
  let shownPetitionResult: number | null = null
  let petitionSignature = ''

  /** 选中的是冻住的湖面：换季时这一行跟着出现 / 消失 */
  const frozen = (): boolean => {
    const selected = tile()
    return selected !== null && isFrozenTile(selected.terrain, season())
  }

  const syncFestival = (view: WorldView): void => {
    const info = view.festival
    if (info.result !== null && shownFestivalResult !== info.at) {
      shownFestivalResult = info.at
      const name = strings.festival.name[info.id]
      showToast(info.result === 'grand' ? strings.festival.opened(name) : strings.festival.missed)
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
    const pick = weatherPick()
    // 暂停 = 定格晴天、钉住 = 定格那一档：都不跟过程，预告也收掉；
    // 从暂停恢复不算立刻变，这轮到点后才从下一个变档起生效
    if (pick !== 'auto') {
      weatherResuming = pick === 'paused'
      if (weatherHint() !== '') setWeatherHint('')
      return
    }
    const seed = view.grid.seed
    const omen = omenOf(seed, calendarAt(view.seconds).year)
    const spell = weatherAt(seed, view.seconds, omen)
    if (weatherResuming) {
      weatherResuming = false
      weatherHoldUntil = spell.end
    }
    // 预告照常：下一个变档就是真正换天的时刻；到点前只是不落地
    if (view.seconds >= weatherHoldUntil) applyWeather(spell.weather)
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
    if ((view.founded !== null) !== founded()) setFounded(view.founded !== null)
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
      if (currentBubble()?.kind === 'shortage') clearBubble()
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

  const handleFrame = (view: WorldView): void => {
    syncTime(view)
    syncWeather(view)
    setAmbience(dayNightOn() ? dayPhaseAt(view.seconds).phase : 'day', season(), weather())
    syncFestival(view)
    syncPetition(view)
    setFestivalHolding(view.festival.holding)
    syncStorage(view)
    syncPopulation(view)
    syncExperience(view)
    syncGoal(view)
    syncMeal(view)
    syncSites(view)
    syncTrade(view)
    syncMealChoices(view)
    syncTown(view)
  }

  /** 首帧对齐：把初始值写进信号，只记基线、不弹提示 */
  function prime(view: WorldView): void {
    setClock(view.clock)
    setSpeed(view.speed)
    lastStock = view.storage
    lastStores = view.stores
    lastTrends = view.resourceTrends
    shownMealAt = view.meal.at
    shownPeople = view.population.people
    setStock(view.storage)
    setTrends(view.resourceTrends)
    setExperience(view.experience)
    setGoal(view.goal)
    setFounded(view.founded !== null)
    setChronicle(view.chronicle)
    setMealChoices(view.mealChoices)
    setTown(view.town)
    setPetition(view.petition)
    shownPetitionAt = view.petition?.raisedAt ?? null
    shownPetitionResult = view.petition?.result !== null ? (shownPetitionAt ?? null) : null
    petitionSignature =
      view.petition === null
        ? ''
        : `${view.petition.raisedAt}:${view.petition.result ?? ''}:${Math.ceil(view.petition.left / DAY_GAME_SECONDS)}`
  }

  return {
    failure,
    zoom,
    stats,
    tile,
    villagers,
    villager,
    residents,
    workers,
    frozen,
    season,
    weatherPick,
    dayNightOn,
    weather,
    weatherHint,
    omen,
    clock,
    calendar,
    speed,
    population,
    homes,
    guests,
    stores,
    experience,
    goal,
    founded,
    chronicle,
    placing,
    campBuilt,
    trade,
    mealChoices,
    town,
    stock,
    festival,
    marketDay,
    petition,
    trends,
    setFailure,
    setZoom,
    setStats,
    setTile,
    setVillager,
    setSpeed,
    setSeason,
    setWeather,
    setWeatherPick,
    setDayNightOn,
    setPlacing,
    setCampBuilt,
    handleFrame,
    syncWeather,
    prime,
  }
}
