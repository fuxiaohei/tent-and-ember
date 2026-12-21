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
import { placeBlock, type PlaceableBuilding, type PlaceBlock } from '@src/game/core/construction'
import { DEFAULT_SPEED, sceneClockRateOf, type GameSpeed } from '@src/game/core/gameTime'
import { DAY_GAME_SECONDS } from '@src/game/core/balance'
import type { GameSave } from '@src/game/core/save'
import type { MealKind } from '@src/game/core/consumption'
import type { TradeRequest } from '@src/game/core/trade'
import type { TechId } from '@src/game/core/balance'
import { festivalTileOf } from '@src/game/core/hex/festivalTile'
import { moodBandOf } from '@src/game/core/mood'
import type { CropId } from '@src/game/core/hex/specimens'
import { DEFAULT_SEASON, type SeasonKind } from '@src/game/core/season'
import { DEFAULT_WEATHER, type Weather } from '@src/game/core/weather'
import type { TileCoord } from '@src/game/core/hex/coords'
import { nextSelectedTile } from '@src/game/core/hex/tileSelection'
import {
  createHexGridScene,
  type BuildMode,
  type CameraMode,
  type HexGridScene,
  type SiteOnIsland,
} from '@src/game/render/hexGridScene'
import { createGameWorld, type SelectedVillagerView, type WorldView } from '@src/game/world/gameWorld'

/** 单帧最多推进的现实毫秒数：切后台回来别让世界时钟跳一大段 */
const MAX_FRAME_MS = 250

import { selectionOf } from './driver/selection'
import { parcelGeometry, unlockReveal } from '@src/game/core/hex/parcels'
import { sheepPensOf } from '@src/game/core/hex/sheepPen'
import { DEFAULT_MAP_SIZE, mapSizeOfFrame } from '@src/game/core/hex/mapSize'
import { REVEAL_FULL } from '@src/game/render/reveal'
import type { GameDriver, GameDriverOptions, GameEvent, TileSelection } from './driver/types'

export type * from './driver/types'
export { selectionOf }

/** 买地显形动画时长（现实秒）：前快后慢，照 map 展示页的解锁动画 */
const REVEAL_SECONDS = 6
/** 没在放显形时的显形序：全常显（游戏路径） */
const ALWAYS_SHOWN = (): number => -1

export function createGameDriver(options: GameDriverOptions): GameDriver {
  let world = createGameWorld({
    seed: options.seed,
    startSeconds: options.startSeconds,
    resources: options.resources,
    name: options.name,
    save: options.save,
    terrain: options.terrain,
    mapSize: options.mapSize,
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
  /** 上一次见到的建城完成时刻：只在达成那一拍弹一次总结，读档不补弹 */
  let lastCityCompletedAt = lastView.cityGoal.completedAt
  /** 门外客人上一帧的阶段：到场 / 超时各报一次 */
  let guestsPhase: 'none' | 'walking' | 'waiting' = lastView.guests === null ? 'none' : lastView.guests.phase
  /** 客人这波怎么消失的：`null` = 还没答复（超时也算走回去） */
  let guestsVanish: 'answer' | 'leave' | null = null
  /** 消失那一帧给场景的折返指令：请回 / 超时走回入口点，收下就地散 */
  let vanishWalkOut = true
  let reportedFailure = false
  /** 暂停前记一份倍率，继续时回到这里 */
  let resumeSpeed: GameSpeed = DEFAULT_SPEED
  /** 买地显形动画已放时长（现实秒）；`-1` = 没在放，放着时空格输入不接 */
  let revealElapsed = -1
  /** 显形前的倍率：动画放完回到这里 */
  let revealResume: GameSpeed = DEFAULT_SPEED
  /** 上一次见到的地块数：变多就是拓土那一拍 */
  let parcelsSeen = lastView.parcels.length
  /** 羊圈名单的钥匙：seed + 解锁名单 + 图幅，变了才重摆 */
  let sheepPenKey = ''
  /** 地图整副要换（拓土 / 读档）：场景可能还没挂好，帧同步里补换 */
  let mapDirty = false
  let cameraMode: CameraMode = 'pan'
  let weather: Weather = DEFAULT_WEATHER
  let season: SeasonKind = DEFAULT_SEASON
  /** 日夜交替开关：关 = 场景定格白天 */
  let dayNight = true
  /** 地形素材开关：关 = 地表回平色填色 */
  let terrainSurface = true
  /** 贴边滚屏开关：缺省关 */
  let edgePan = false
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
    // 买地飞镜期间不接受打断
    if (revealElapsed >= 0) return
    if (speed !== 0) resumeSpeed = speed
    world.input.speed = speed
  }

  const togglePause = (): void => {
    if (speedNow() === 0) setSpeed(resumeSpeed)
    else setSpeed(0)
  }

  const tileOf = (coord: TileCoord | null): TileSelection | null =>
    coord === null ? null : selectionOf(world.view(), coord)

  /** 选中格的变化指纹：人数 / 木头 / 矿点 / 采集标记 / 元素变了才重发卡片 */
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
          tile.resources.clay,
          tile.resources.iron,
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
          // 住址工具架三件数：补齐 / 损耗后卡片立即刷新
          tile.supply === undefined
            ? '-'
            : `${tile.supply.plank},${tile.supply.brick},${tile.supply.tools}`,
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
          villager.supply === undefined
            ? '-'
            : `${villager.supply.plank},${villager.supply.brick},${villager.supply.tools}`,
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

  /** 调试栏钉住的天气：钉住期间雪量直接按它到位；`null` = 回自动档按天气过程走 */
  const setWeatherPin = (pin: Weather | null): void => {
    world.input.weatherPin = pin
  }

  const setSeason = (next: SeasonKind): void => {
    season = next
    scene?.setSeason(next)
  }

  const setDayNight = (enabled: boolean): void => {
    dayNight = enabled
    scene?.setDayNight(enabled)
  }

  const setTerrainSurface = (enabled: boolean): void => {
    terrainSurface = enabled
    scene?.setTerrainSurface(enabled)
  }

  const setEdgePan = (enabled: boolean): void => {
    edgePan = enabled
    scene?.setEdgePan(enabled)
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
      view.roads,
      view.seconds,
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
            progress: 1,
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

  const upgradeQuarry = (coord: TileCoord): void => {
    world.input.upgradeQuarry = coord
  }

  const upgradeResidence = (coord: TileCoord): void => {
    world.input.upgradeResidence = coord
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
    // 拓土那一拍：暂停 → 镜头飞新块 → 新格从接缝显形 → 放完恢复买入前倍率
    if (next.parcels.length > parcelsSeen) {
      parcelsSeen = next.parcels.length
      const reveal = unlockReveal(
        parcelGeometry(
          next.grid.seed,
          next.expansion,
          mapSizeOfFrame(next.grid.frame) ?? DEFAULT_MAP_SIZE,
        ),
        next.parcels.length - 1,
      )
      revealResume = speedNow()
      world.input.speed = 0
      scene?.setRevealOf(reveal.revealOf)
      scene?.flyToTile(reveal.center)
      scene?.setReveal(0)
      mapDirty = true
      revealElapsed = 0
    }
    if (revealElapsed >= 0) {
      revealElapsed += realSeconds
      const t = Math.min(revealElapsed / REVEAL_SECONDS, 1)
      scene?.setReveal(REVEAL_FULL * (1 - (1 - t) * (1 - t)))
      if (t >= 1) {
        revealElapsed = -1
        world.input.speed = revealResume
      }
    }
    // 羊圈随解锁挂：显形演出期间不摆（羊会站在还没显形的格上），演完下一帧补
    const penKey = `${next.grid.seed}|${next.parcels.join(',')}|${next.grid.frame.cols}`
    if (penKey !== sheepPenKey && revealElapsed < 0) {
      sheepPenKey = penKey
      scene?.setSheepPens(sheepPensOf(next.grid.seed, next.tiles, next.parcels, next.grid.frame))
    }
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
    // 建城收尾：达成那一拍立即弹建城总结，读档不补弹
    const cityCompletedAt = next.cityGoal.completedAt
    if (cityCompletedAt !== null && cityCompletedAt !== lastCityCompletedAt) {
      emit({ type: 'city-completed', at: cityCompletedAt })
    }
    lastCityCompletedAt = cityCompletedAt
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
    if (mapDirty && scene !== null) {
      scene.setMap(next.grid, next.tiles)
      mapDirty = false
    }
    scene?.setTime(clockOverride ?? next.seconds)
    scene?.setProps(next.props)
    scene?.setSnow(next.snow)
    scene?.setTiles(next.tiles)
    scene?.setSites(siteList(next))
    scene?.setCaravan(next.caravan)
    scene?.setFields(next.fields)
    // 路先同步：分工那一帧居民层要按最新路网算上班路线
    scene?.setRoads(next.roads)
    scene?.setStoneRoads(next.stoneRoads)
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
    scene?.advance(realSeconds * sceneClockRateOf(next.speed), realSeconds)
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
      snow: initial.snow,
      // 显形系统挂着（先全常显）：买地那拍才能放解锁显形
      revealOf: ALWAYS_SHOWN,
      onTileClick: select,
      onVillagerClick: selectVillager,
      onPlace: placeBuilding,
      onZoomChange: (zoom) => emit({ type: 'zoom-changed', zoom }),
      // 每秒采样一次：设置里的「显示 FPS」开关控制顶部 card 显隐
      onStatsChange: (stats) => emit({ type: 'stats-changed', stats }),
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
        created.setDayNight(dayNight)
        created.setTerrainSurface(terrainSurface)
        created.setEdgePan(edgePan)
        created.setTime(clockOverride ?? initial.seconds)
        created.setProps(initial.props)
        created.setSites(siteList(initial))
        created.setCaravan(initial.caravan)
        created.setFields(initial.fields)
        created.setRoads(initial.roads)
        created.setStoneRoads(initial.stoneRoads)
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
    const speed = revealElapsed >= 0 ? revealResume : speedNow()
    world = createGameWorld({ save })
    world.input.speed = speed
    setPlacing(null)
    revealElapsed = -1
    mapDirty = true
    lastView = world.view()
    parcelsSeen = lastView.parcels.length
    shownSignature = null
    lastDayIndex = Math.floor(save.seconds / DAY_GAME_SECONDS)
    // 新世界的变动队列从头排号，已发过的要清掉
    lastNoticeId = 0
    // 大事记同理：档里已有的不补报
    reportedEntries = lastView.chronicle.events.length
    lastFoundedAt = lastView.founded?.at ?? null
    lastCityCompletedAt = lastView.cityGoal.completedAt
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
    setWeatherPin,
    setSeason,
    setDayNight,
    setTerrainSurface,
    setEdgePan,
    setPlacing,
    setSitePaused,
    upgradeCamp,
    upgradeGreatCamp,
    trade,
    buy,
    deliverOrder,
    buyTech,
    upgradeLumberCamp,
    upgradeQuarry,
    upgradeResidence,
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
