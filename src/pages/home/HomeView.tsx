/**
 * 首页：驱动层 + 网格场景 + 右下角地块信息。
 * 页面只订阅驱动层事件与帧快照，世界循环 / 场景生命周期都在 `game/driver`。
 */
import { Index, Show, createEffect, createSignal, onCleanup, onMount } from 'solid-js'
import { START_GAME_SECONDS, type TerrainKind } from '@src/game/core/balance'
import type { PlaceableBuilding } from '@src/game/core/construction'

import {
  DEFAULT_SPEED,
  calendarAt,
  type GameCalendar,
  type GameSpeed,
} from '@src/game/core/gameTime'
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import type { MapSize } from '@src/game/core/hex/mapSize'
import { resourceStockOf, type ResourceKind } from '@src/game/core/resources'
import { type SeasonKind } from '@src/game/core/season'

import type { GameSave, SaveSlot } from '@src/game/core/save'

import {
  readAutoSaveEnabled,
  readSave,
  readSaves,
  writeAutoSaveEnabled,
  writeManualSave,
  writeSave,
} from '@src/game/saveStore'
import { type Weather } from '@src/game/core/weather'
import {
  createGameDriver,
  type CameraMode,
  type FoundedView,
  type GameDriver,
  type WorldView,
} from '@src/game/driver'

import {
  clampVolume,
  readMusicVolume,
  readSfxVolume,
  writeMusicVolume,
  writeSfxVolume,
} from '@src/game/audio/audioStore'
import { createAudioEngine, type AudioEngine } from '@src/game/audio/engine'
import { cueForNotice } from '@src/game/audio/sfx'

import { strings } from '@src/strings'
import { toggleMealChoice } from '@src/game/core/consumption'
import { BuildDock } from '@src/pages/home/BuildDock'
import { GoalBar } from '@src/pages/home/GoalBar'
import { TownDock } from '@src/pages/home/TownDock'
import { TradeDock } from '@src/pages/home/TradeDock'
import { BuildProgress } from '@src/pages/home/BuildProgress'
import { HeadMarkers } from '@src/pages/home/HeadMarkers'
import { TileBubbleView, type TileBubble } from '@src/pages/home/TileBubbleView'
import { createGameEventHandler } from '@src/pages/home/gameEvents'
import { createHomeSnapshot } from '@src/pages/home/homeSnapshot'
import {
  readEdgePan,
  readShowFps,
  readTerrainSurface,
  writeEdgePan,
  writeShowFps,
  writeTerrainSurface,
} from '@src/pages/home/homePrefs'
import { createPhotoMode } from '@src/pages/home/homePhotoMode'
import { createSiteMarkers } from '@src/pages/home/siteMarkers'
import { FpsCard } from '@src/pages/home/FpsCard'
import { HomeToolbar } from '@src/pages/home/HomeToolbar'
import { PhotoBar } from '@src/pages/home/PhotoBar'

import { PopulationCard } from '@src/pages/home/PopulationCard'
import { SettingsBar } from '@src/pages/home/SettingsBar'
import { SettingsModal } from '@src/pages/home/SettingsModal'
import { ResourceCard } from '@src/pages/home/ResourceCard'
import { TileInfoCard } from '@src/pages/home/TileInfoCard'
import { VillagerCard } from '@src/pages/home/VillagerCard'
import { ReportPanel, pickFoundTownImage } from '@src/pages/home/ReportPanel'
import { CityReportPanel } from '@src/pages/home/CityReportPanel'
import { LoadModal } from '@src/pages/home/LoadModal'
import { TimeCard } from '@src/pages/home/TimeCard'

/** 异常级气泡：普通提示（+4 之类）不把它们顶掉 */
const ERROR_BUBBLES: ReadonlySet<TileBubble['kind']> = new Set(['blocked', 'stalled', 'shortage'])

/** 气泡停留多久：点一下也能提前收 */
const BUBBLE_MS = 1800

/** 顶部 toast 一条停留多久 */
const TOAST_MS = 2000

/** 开局参数:启动页把选好的种子与名字送进来 */
export interface HomeViewProps {
  readonly seed: number
  readonly name: string
  /** 存档开局:`?load=` 或启动页载入带来的档,种子与名字以它为准 */
  readonly save?: GameSave
  /** 地形档，缺省标准；存档开局以存档为准 */
  readonly terrain?: TerrainKind
  /** 地图尺寸档，缺省 small；存档开局以存档为准 */
  readonly mapSize?: MapSize
  /** 场景建好（true）/ 建失败（false）：loading 壳的揭幕信号 */
  readonly onSettled?: (ok: boolean) => void
  /** loading 期间按住世界时钟不走，揭幕后放开，开局仍是 08:00 */
  readonly paused?: boolean
  /** 重新开始回启动页后：`saveFailed` 是「保存」那颗写自动存档失败，提示归启动页 */
  readonly onRestart: (saveFailed: boolean) => void
}

export function HomeView(props: HomeViewProps) {
  let container!: HTMLDivElement
  const [mode, setMode] = createSignal<CameraMode>('pan')
  /** 不能建造 / 人口增长的提示气泡；同一时间只留一条 */
  const [bubble, setBubble] = createSignal<TileBubble | null>(null)
  /** 底部哪一颗钮的弹层开着：Town 面板 / 建造菜单 / Trade Dock / 镇志互斥，同一时刻只开一个 */
  const [openDock, setOpenDock] = createSignal<'town' | 'build' | 'trade' | 'chronicle' | null>(
    null,
  )
  const query = new URLSearchParams(window.location.search)
  /** 开局仓储：`?resource=1000` 把每项都设成 1000；之后由世界快照喂进来 */
  const initialStock = resourceStockOf(query.get('resource'))
  /** 存档开局:名字以存档为准 */
  const entrySave = props.save ?? null
  /** 时间栏的地图名字：存档开局用存档的名字 */
  const [mapName, setMapName] = createSignal(entrySave?.name ?? props.name)
  /** Save 按钮的反馈：闪一下对勾 / 警告色 */
  const [saveFlash, setSaveFlash] = createSignal<'idle' | 'saved' | 'failed'>('idle')
  /** 音乐 / 音效音量（0–100）：各自持久化，缺省 100 */
  const [musicVolume, setMusicVolume] = createSignal(readMusicVolume())
  const [sfxVolume, setSfxVolume] = createSignal(readSfxVolume())
  const musicOn = (): boolean => musicVolume() > 0
  const sfxOn = (): boolean => sfxVolume() > 0
  /** 顶部 toast：一条 2 秒自收，同刻多条依次弹 */
  const [toastText, setToastText] = createSignal<string | null>(null)
  const toastQueue: string[] = []
  const [loadOpen, setLoadOpen] = createSignal(false)
  /** 设置弹窗：开着游戏暂停，关掉回到原倍率 */
  const [settingsOpen, setSettingsOpen] = createSignal(false)
  /** 设置项：显示顶部 FPS card（持久化） */
  const [showFps, setShowFps] = createSignal(readShowFps())
  /** 设置项：地表素材（持久化，缺省开）——关了地表回平色填色 */
  const [terrainSurface, setTerrainSurface] = createSignal(readTerrainSurface())
  /** 设置项：贴边滚屏（持久化，缺省关）——开 = 指针贴近画布四边时镜头自动平移 */
  const [edgePan, setEdgePan] = createSignal(readEdgePan())
  /** 设置项：每日自动保存是否开启 */
  const [autoSaveOn, setAutoSaveOn] = createSignal(readAutoSaveEnabled())
  /** 建镇总结弹框：升级那一拍弹一次，目标条末尾的镇志图标可再开 */
  const [reportOpen, setReportOpen] = createSignal(false)
  const [report, setReport] = createSignal<FoundedView | null>(null)
  /** 建镇纪念图：建镇那一拍抽定；读档后首次开镇志补抽，之后再开沿用 */
  const [reportImage, setReportImage] = createSignal<string | null>(null)
  /** 建城总结弹框：达成当拍自动弹一次，之后可从镇志按钮再开 */
  const [cityReportOpen, setCityReportOpen] = createSignal(false)
  const [cityReportFounded, setCityReportFounded] = createSignal<FoundedView | null>(null)
  const [cityReportAt, setCityReportAt] = createSignal<number | null>(null)
  /** 这一局自动拍下的镇子照片（object URL）；读档清空，不写入存档 */
  const [cityReportImage, setCityReportImage] = createSignal<string | null>(null)
  let cityReportObjectUrl: string | null = null
  let cityReportPhotoBusy = false
  let cityPhotoRequest = 0
  /** 弹窗开着的统称：Esc / 空格全局闸口看它 */
  const modalOpen = (): boolean =>
    loadOpen() || settingsOpen() || reportOpen() || cityReportOpen()
  /** 总结弹框前的倍率：「继续经营」回到这里 */
  let speedBeforeReport: GameSpeed = DEFAULT_SPEED
  /** 设置弹窗前的倍率：关闭后回到这里 */
  let speedBeforeSettings: GameSpeed = DEFAULT_SPEED
  let flashTimer = 0
  let toastTimer = 0
  let bubbleId = 0
  let bubbleTimer = 0
  let driver: GameDriver | null = null
  let audio: AudioEngine | null = null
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

  const siteMarkers = createSiteMarkers({
    anchorOf: (coord) => driver?.anchorOf(coord),
    bubble,
    showBubble,
    clearBubble: () => setBubble(null),
  })

  const snapshot = createHomeSnapshot({
    showToast: (text) => showToast(text),
    showBubble,
    currentBubble: bubble,
    clearBubble: () => setBubble(null),
    syncSites: (view) => siteMarkers.syncSites(view),
    setAmbience: (phase, nextSeason, nextWeather) =>
      audio?.setAmbience(phase, nextSeason, nextWeather),
    setFestivalHolding: (holding) => audio?.setFestival(holding),
    pickSeason: (next) => pickSeason(next),
    applyWeather: (next) => applyWeather(next),
  })
  const {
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
    handleFrame: syncFrame,
    syncWeather,
  } = snapshot

  const handleEvent = createGameEventHandler({
    setTile,
    setVillager,
    setZoom,
    setStats,
    setFailure,
    setPlacing,
    setCampBuilt,
    driver: () => driver,
    audio: () => audio,
    dropAudio: () => {
      audio?.dispose()
      audio = null
    },
    musicOn,
    sfxOn,
    autoSaveOn,
    // showToast 定义在后面：thunk 避开初始化顺序
    showToast: (text) => showToast(text),
    showBubble,
    onTownFounded: () => {
      setReportImage(pickFoundTownImage())
      openReport()
    },
    onCityCompleted: () => {
      openCityReport(true)
    },
    onSettled: (ok) => props.onSettled?.(ok),
  })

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
    syncFrame(view)
    syncBubbleAnchor()
  }

  onMount(() => {
    const created = createGameDriver({
      seed: props.seed,
      name: mapName(),
      terrain: props.terrain,
      mapSize: props.mapSize,
      save: entrySave ?? undefined,
      startSeconds: START_GAME_SECONDS,
      onEvent: handleEvent,
      onFrame: handleFrame,
      resources: initialStock,
    })
    driver = created
    created.setTerrainSurface(terrainSurface())
    created.setEdgePan(edgePan())
    if (props.paused === true) created.setSpeed(0)
    const initial = created.view()
    snapshot.prime(initial)
    audio = createAudioEngine({
      seed: entrySave?.seed ?? props.seed,
      musicVolume: musicVolume(),
      sfxVolume: sfxVolume(),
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
      disposeCityPhoto()
      disposePhoto()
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

  /** 切天气：暂停 = 定格晴天，钉住选的那档；回自动档跟上过程序列 */
  const pickWeather = (next: Weather | 'auto' | 'paused'): void => {
    setWeatherPick(next)
    // 钉住的天气同时喂给世界：雪量直接跟着到位（调试预览）；auto = 跟程序化过程
    driver?.setWeatherPin(next === 'auto' ? null : next === 'paused' ? 'sunny' : next)
    if (next === 'paused') {
      applyWeather('sunny')
      return
    }
    if (next === 'auto') {
      if (driver !== null) syncWeather(driver.view())
      return
    }
    applyWeather(next)
  }

  /** 日夜交替：关 = 定格白天；再开立刻回到当前时刻该有的日夜 */
  const toggleDayNight = (): void => {
    const on = !dayNightOn()
    setDayNightOn(on)
    driver?.setDayNight(on)
  }

  /** 地表素材：关 = 回平色填色；开 = 草叶小花的地表 */
  const toggleTerrainSurface = (): void => {
    const on = !terrainSurface()
    setTerrainSurface(on)
    writeTerrainSurface(on)
    driver?.setTerrainSurface(on)
  }

  /** 贴边滚屏：开 = 指针贴近画布四边时镜头自动平移 */
  const toggleEdgePan = (): void => {
    const on = !edgePan()
    setEdgePan(on)
    writeEdgePan(on)
    driver?.setEdgePan(on)
  }

  /** 天气变化开关：关 = 暂停定格晴天；再开回自动档，不算立刻换天 */
  const toggleWeatherFlow = (): void => {
    pickWeather(weatherPick() === 'paused' ? 'auto' : 'paused')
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

  /** 音乐音量：只调配乐，音效照常 */
  const pickMusicVolume = (value: number): void => {
    const next = clampVolume(value)
    setMusicVolume(next)
    writeMusicVolume(next)
    if (next > 0) void audio?.unlock()
    audio?.setMusicVolume(next)
  }

  /** 音效音量：只调界面音效 / 环境音，配乐照常 */
  const pickSfxVolume = (value: number): void => {
    const next = clampVolume(value)
    setSfxVolume(next)
    writeSfxVolume(next)
    if (next > 0) void audio?.unlock()
    audio?.setSfxVolume(next)
  }

  /** 显示 FPS：偏好落盘 */
  const toggleShowFps = (): void => {
    const next = !showFps()
    setShowFps(next)
    writeShowFps(next)
  }

  /** 自动保存开关：开关只影响每日自动存档 */
  const toggleAutoSave = (): void => {
    const next = !autoSaveOn()
    setAutoSaveOn(next)
    writeAutoSaveEnabled(next)
  }

  /** 从设置里打开载入：先收设置回到原倍率，再开载入 modal（沿用时间栏的入口行为） */
  const openLoadFromSettings = (): void => {
    closeSettings()
    setLoadOpen(true)
  }

  /** 手动存档:按 seed 归槽写(同 seed 覆盖同槽),图标打勾并顶部弹提示;写失败闪警告色 */
  const handleSave = (): void => {
    if (driver === null) return
    const ok = writeManualSave(driver.saveGame())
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

  /** 载入：整局换掉，名字跟着存档走；没弹完的 toast 是旧世界的，清掉，基线重新对齐 */
  const handleLoad = (slot: SaveSlot): void => {
    const save = readSave(slot)
    if (save === null || driver === null) return
    toastQueue.length = 0
    driver.loadGame(save)
    snapshot.prime(driver.view())
    const loadedCalendar = calendarAt(save.seconds)
    audio?.setSeed(save.seed, loadedCalendar.season, loadedCalendar.year)
    setMapName(save.name)
    setReportImage(null)
    setCityReportOpen(false)
    setCityReportFounded(null)
    setCityReportAt(null)
    disposeCityPhoto()
    setCityReportImage(null)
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

  /** 释放这一局的镇子照片 object URL，并让还在路上的拍照结果作废 */
  const disposeCityPhoto = (): void => {
    cityPhotoRequest += 1
    if (cityReportObjectUrl !== null) {
      URL.revokeObjectURL(cityReportObjectUrl)
      cityReportObjectUrl = null
    }
    cityReportPhotoBusy = false
  }

  /** 自动拍一张镇子照片：成功换成 object URL 交给总结弹框，失败保持占位 */
  const captureCityPhoto = (): void => {
    if (driver === null || cityReportPhotoBusy) return
    const request = ++cityPhotoRequest
    cityReportPhotoBusy = true
    void driver.capturePhoto().then((blob) => {
      if (request !== cityPhotoRequest) return
      cityReportPhotoBusy = false
      if (blob === null) return
      if (cityReportObjectUrl !== null) URL.revokeObjectURL(cityReportObjectUrl)
      cityReportObjectUrl = URL.createObjectURL(blob)
      setCityReportImage(cityReportObjectUrl)
    })
  }

  /** 打开建城总结：暂停世界；`capture` 只在达成当拍自动拍一次，重开沿用或显示占位 */
  const openCityReport = (capture: boolean): void => {
    if (driver === null) return
    const view = driver.view()
    const founded = view.founded
    const completedAt = view.cityGoal.completedAt
    if (founded === null || completedAt === null) return
    setCityReportFounded(founded)
    setCityReportAt(completedAt)
    if (capture && cityReportImage() === null) captureCityPhoto()
    speedBeforeReport = driver.speed()
    driver.setSpeed(0)
    setSpeed(driver.speed())
    setOpenDock(null)
    setCityReportOpen(true)
  }

  /** 「继续经营」：收起建城总结，回到弹框前的倍率 */
  const closeCityReport = (): void => {
    setCityReportOpen(false)
    if (driver === null) return
    driver.setSpeed(speedBeforeReport)
    setSpeed(driver.speed())
  }

  /** 镇志按钮：建城完成开建城总结，否则开建镇总结 */
  const openChronicleReport = (): void => {
    if (driver === null) return
    if (driver.view().cityGoal.completedAt !== null) openCityReport(false)
    else openReport()
  }

  /** 打开设置弹窗：游戏暂停，记下当前倍率 */
  const openSettings = (): void => {
    if (driver === null) return
    speedBeforeSettings = driver.speed()
    driver.setSpeed(0)
    setSpeed(driver.speed())
    setSettingsOpen(true)
  }

  /** 关闭设置弹窗：恢复打开前的倍率 */
  const closeSettings = (): void => {
    setSettingsOpen(false)
    if (driver === null) return
    driver.setSpeed(speedBeforeSettings)
    setSpeed(driver.speed())
  }

  /** 重新开始：「保存并重开」先写自动存档（失败照样走，提示归启动页）→ 拆场景 → 交给壳 */
  const confirmRestart = (save: boolean): void => {
    const ok = !save || (driver !== null && writeSave('auto', driver.saveGame()))
    setSettingsOpen(false)
    driver?.dispose()
    driver = null
    props.onRestart(save && !ok)
  }

  const photoMode = createPhotoMode({
    driver: () => driver,
    season,
    weatherPick,
    calendar,
    mapName,
    setSpeed,
    pickSeason: (next) => pickSeason(next),
    pickWeather: (next) => pickWeather(next),
    cancelPlacing: () => cancelPlacing(),
    closeDock: () => setOpenDock(null),
  })
  const {
    photo,
    photoPhase,
    photoCapturing,
    photoHint,
    enterPhoto,
    exitPhoto,
    pickPhotoPhase,
    takePhoto,
    dispose: disposePhoto,
  } = photoMode

  return (
    <div class="home" ref={container}>
      {/* 场景没起来时不摆工具栏：里面每个按钮都靠驱动层干活 */}
      <Show when={failure() === null && !photo()}>
        <div class="home_topleft">
          <GoalBar
            goal={goal()}
            age={experience().age}
            founded={founded()}
            chronicle={chronicle()}
            petition={petition()}
            open={openDock() === 'chronicle'}
            onOpenReport={openChronicleReport}
            onOpen={(open) => {
              if (open) cancelPlacing()
              setOpenDock(open ? 'chronicle' : null)
            }}
          />
        </div>
        <div class="home_topright">
          <SettingsBar onOpen={openSettings} />
        </div>
        {/* 顶部居中 HUD 卡片区：后续 card 往这里加 */}
        <div class="home_hub">
          <TimeCard name={mapName()} clock={clock()} calendar={date()} weather={weather()} />
          <ResourceCard stock={stock()} trends={trends()} age={experience().age} />
          <PopulationCard count={population()} experience={experience()} />
          <Show when={showFps()}>
            <FpsCard stats={stats()} />
          </Show>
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
            techOwned={trade().tech.owned}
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
              onBuyTech={(tech) => {
                // 拓土科技买下就飞地图：先把交易坞收了，别挡住镜头
                if (tech === 'land1') setOpenDock(null)
                driver?.buyTech(tech)
              }}
            />
          </Show>
        </div>
        <Show when={tile()}>
          {(info) => (
            <TileInfoCard
              coord={info().coord}
              parcel={info().parcel}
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
              guests={
                guests() !== null && sameCoord(guests()!.center, info().coord)
                  ? guests()!
                  : undefined
              }
              onSettleGuests={(decision) => driver?.settleGuests(decision)}
              workers={workers()}
              commuteHint={info().commuteHint}
              localWarehouseHint={info().localWarehouseHint}
              onPickVillager={(id) => driver?.focusVillager(id)}
              onShowTile={(coord) => driver?.select(coord)}
              focus={villager()}
              job={info().job}
              gathering={info().gathering}
              inventory={info().inventory}
              storage={info().storage}
              supply={info().supply}
              luxury={info().luxury}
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
                else if (tile.building === 'quarry') driver?.upgradeQuarry(tile.coord)
                else if (tile.building === 'residence') driver?.upgradeResidence(tile.coord)
                else if (tile.building === 'grand-camp') driver?.upgradeGreatCamp()
                else driver?.upgradeCamp()
              }}
            />
          )}
        </Show>
        {/* 选中的人：地块卡开着就地展开（focus 交进去），没开格子才独立出一张卡 */}
        <Show when={tile() === null ? villager() : null}>
          {(person) => (
            <VillagerCard villager={person()} onSelect={(coord) => driver?.select(coord)} />
          )}
        </Show>
        <Index each={siteMarkers.buildings()}>
          {(site) => <BuildProgress progress={site().progress} x={site().x} y={site().y} />}
        </Index>
        <HeadMarkers markers={siteMarkers.headMarkers()} />
        <Show when={bubble()}>
          {(shown) => <TileBubbleView bubble={shown()} onDismiss={dismissBubble} />}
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
          saves={readSaves()}
          onLoad={handleLoad}
          onClose={() => setLoadOpen(false)}
        />
      </Show>
      <Show when={settingsOpen()}>
        <SettingsModal
          musicVolume={musicVolume()}
          onPickMusicVolume={pickMusicVolume}
          sfxVolume={sfxVolume()}
          onPickSfxVolume={pickSfxVolume}
          showFps={showFps()}
          onToggleFps={toggleShowFps}
          weatherFlowOn={weatherPick() !== 'paused'}
          onToggleWeatherFlow={toggleWeatherFlow}
          dayNightOn={dayNightOn()}
          onToggleDayNight={toggleDayNight}
          terrainSurfaceOn={terrainSurface()}
          onToggleTerrainSurface={toggleTerrainSurface}
          edgePanOn={edgePan()}
          onToggleEdgePan={toggleEdgePan}
          season={season()}
          onPickSeason={pickSeason}
          weather={weatherPick()}
          onPickWeather={pickWeather}
          weatherHint={weatherHint()}
          autoSaveOn={autoSaveOn()}
          onToggleAutoSave={toggleAutoSave}
          saveFlash={saveFlash()}
          onSave={handleSave}
          onLoad={openLoadFromSettings}
          onSaveRestart={() => confirmRestart(true)}
          onRestart={() => confirmRestart(false)}
          onClose={closeSettings}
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
      <Show
        when={
          cityReportOpen() &&
          cityReportFounded() !== null &&
          cityReportAt() !== null
        }
      >
        <CityReportPanel
          founded={cityReportFounded()!}
          completedAt={cityReportAt()!}
          chronicle={chronicle()}
          name={mapName()}
          image={cityReportImage()}
          onClose={closeCityReport}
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
