/**
 * lite 驱动层：开局那块地 + 场景 + 世界时钟。页面只跟它说话，不碰场景与世界状态。
 *
 * 游戏秒是世界时间；季节 / 天气 / 雪量是表现，都从游戏秒派生。
 */
import {
  DEFAULT_MAP_SEED,
  DEFAULT_STOCK,
  DEFAULT_TERRAIN,
  START_GAME_SECONDS,
  type TerrainKind,
} from '@src/game/core/balance'
import { buildGrandLand } from '@src/game/core/hex/grandLand'
import { MAX_TIER, inTier } from '@src/game/core/hex/expand'
import { tileResourcesOf, type TileResources } from '@src/game/core/hex/props'
import type { GroundElement } from '@src/game/core/hex/tiles'
import type { Terrain } from '@src/game/core/hex/terrain'
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { isFrozenTile, type SeasonKind } from '@src/game/core/season'
import { mapNameOf } from '@src/game/core/mapName'
import {
  advanceGameSeconds,
  calendarAt,
  clockAt,
  gameSecondsOf,
  sceneClockRateOf,
  type GameCalendar,
  type GameClock,
  type GameSpeed,
} from '@src/game/core/gameTime'
import { DEFAULT_WEATHER, type Weather } from '@src/game/core/weather'
import { stepSnowLevel, type SnowCoverStamp } from '@src/game/core/snowCover'
import type { ResourceStock } from '@src/game/core/resources'
import {
  createHexGridScene,
  type CameraMode,
  type HexGridScene,
} from '@src/game/render/hexGridScene'
import type { SceneStats } from '@src/game/render/sceneStats'

// 页面要用的实现类型与读数口径常量由驱动层转出去：页面只跟 driver 打交道，不碰 render 与 core
export type { CameraMode } from '@src/game/render/hexGridScene'
export type { SceneStats } from '@src/game/render/sceneStats'
export { DAYS_PER_SEASON } from '@src/game/core/balance'
export { MAX_TIER } from '@src/game/core/hex/expand'
export { MIN_ZOOM, MAX_ZOOM } from '@src/game/render/cameraRig'

/** 点开的一格：地形 / 元素 / 结冰 / 资源读数 */
export interface TileSelection {
  readonly coord: TileCoord
  readonly terrain: Terrain
  readonly element?: GroundElement
  /** 冬天冻住的水面 */
  readonly frozen: boolean
  readonly resources: TileResources
}

/** 页面读得到的一份现状：时刻 / 日历 / 天气 / 雪量 / 库存 / 镜头 / 开关 / 选中格 */
export interface LiteView {
  readonly name: string
  readonly seconds: number
  readonly clock: GameClock
  readonly calendar: GameCalendar
  readonly weather: Weather
  readonly speed: GameSpeed
  readonly snow: SnowCoverStamp
  /** 镇上库存 */
  readonly stock: ResourceStock
  /** 当前扩大档位：0 = 起始窗，`MAX_TIER` = 整图 */
  readonly tier: number
  readonly zoom: number
  /** 镜头拖拽行为：平移 / 旋转 */
  readonly camera: CameraMode
  /** 日夜交替 */
  readonly dayNight: boolean
  /** 地形素材 */
  readonly terrainSurface: boolean
  /** 贴边滚屏 */
  readonly edgePan: boolean
  readonly stats: SceneStats | null
  readonly tile: TileSelection | null
}

export type LiteEvent =
  | { readonly type: 'scene-ready' }
  | { readonly type: 'scene-failed'; readonly message: string }
  /** 时刻 / 日历 / 天气 / 雪量 / 镜头 / 开关 / 选中格 / 库存变了：重读 `view()` */
  | { readonly type: 'state-changed' }

export interface LiteDriverOptions {
  readonly seed?: number
  readonly terrain?: TerrainKind
  /** 开局库存：缺省 `DEFAULT_STOCK` */
  readonly stock?: ResourceStock
  onEvent?: (event: LiteEvent) => void
}

export interface LiteDriver {
  /** 这一帧的现状 */
  view(): LiteView
  /** 同步推进一帧：`realSeconds` 是现实秒（倍率内部乘） */
  step(realSeconds: number): void
  /** 建场景；场景异步就绪，失败走 `scene-failed` */
  mount(container: HTMLElement): void
  /** 全拆：停循环、释放场景 */
  dispose(): void
  /** 直接设倍率（0 = 暂停）；非 0 会记成下次继续的倍率 */
  setSpeed(speed: GameSpeed): void
  /** 暂停 ↔ 继续：继续时回到暂停前的倍率 */
  togglePause(): void
  /** 镜头拖拽行为：平移 / 旋转 */
  setCameraMode(mode: CameraMode): void
  /** 天气：多云铺云影，雨 / 雪天再下降水 */
  setWeather(weather: Weather): void
  /** 跳到那一季的 D1 8:00 */
  setSeason(season: SeasonKind): void
  /** 扩大一档：雾散开露出下一圈；已是最大档当没点 */
  expand(): void
  /** 日夜交替：关 = 场景定格白天 */
  setDayNight(enabled: boolean): void
  /** 地形素材：关 = 地表回平色填色，开 = 草叶小花的地表 */
  setTerrainSurface(enabled: boolean): void
  /** 贴边滚屏：指针贴近画布四边时镜头逐帧自动平移；缺省关 */
  setEdgePan(enabled: boolean): void
  /** 场景点选一格；同一格再点收起 */
  select(coord: TileCoord | null): void
  /** 镜头平滑挪到这一格中心 */
  centerOn(coord: TileCoord): void
  /** 回到默认视角 */
  resetView(): void
  /** 拍照：场景画进 PNG 原样交回；场景没起来回 `null` */
  capturePhoto(): Promise<Blob | null>
}

export function createLiteDriver(options: LiteDriverOptions = {}): LiteDriver {
  const emit = (event: LiteEvent): void => {
    options.onEvent?.(event)
  }
  const seed = options.seed ?? DEFAULT_MAP_SEED
  const terrainKind = options.terrain ?? DEFAULT_TERRAIN
  const land = buildGrandLand({ seed, terrain: terrainKind })
  const name = mapNameOf(seed)

  let seconds = START_GAME_SECONDS
  let speed: GameSpeed = 1
  let resumeSpeed: GameSpeed = 1
  let weather: Weather = DEFAULT_WEATHER
  /** 雪量：下雪天逐游戏小时积，其余天气化（`core/snowCover.ts`） */
  let snowLevel = 0
  let snowHour = Math.floor(seconds / 3600)
  let tier = 0
  let zoom = 1
  /** 镜头拖拽行为：平移 / 旋转 */
  let cameraMode: CameraMode = 'pan'
  let stats: SceneStats | null = null
  let selected: TileCoord | null = null
  /** 镇上库存：世界状态，UI 只读，变化随 `state-changed` 走 */
  let stock: ResourceStock = options.stock ?? DEFAULT_STOCK
  /** 三个表现开关：场景没起来时先存着，就绪后照现值落到场景 */
  let dayNightOn = true
  let terrainSurfaceOn = true
  let edgePanOn = false
  let scene: HexGridScene | null = null
  let host: HTMLElement | null = null
  let raf = 0
  let running = false
  let lastFrame = 0
  /** 上次报给页面的读数指纹：没变就不打扰 */
  let stateKey = ''

  const snowStamp = (): SnowCoverStamp => ({
    seed,
    year: calendarAt(seconds).year,
    level: snowLevel,
  })

  /** 读数变了才发 `state-changed` */
  const emitState = (force = false): void => {
    const calendar = calendarAt(seconds)
    const clock = clockAt(seconds)
    const key = `${calendar.season}:${calendar.day}:${calendar.year}:${clock.hours}:${clock.minutes}:${weather}:${snowLevel}:${Object.values(stock).join('/')}`
    if (!force && key === stateKey) return
    stateKey = key
    emit({ type: 'state-changed' })
  }

  const tileSelectionOf = (coord: TileCoord): TileSelection | null => {
    if (!inTier(tier, coord.col, coord.row)) return null
    const info = land.tiles.get(coord)
    if (info === undefined || !info.inside) return null
    return {
      coord,
      terrain: info.terrain,
      ...(info.element === undefined ? {} : { element: info.element }),
      frozen: isFrozenTile(info.terrain, calendarAt(seconds).season),
      resources: tileResourcesOf(land.props, land.fish, coord),
    }
  }

  const step = (realSeconds: number): void => {
    const from = seconds
    seconds = advanceGameSeconds(seconds, realSeconds, speed)
    if (seconds === from) return
    // 雪量按游戏整点步进：跨了几个整点就补几步
    const hour = Math.floor(seconds / 3600)
    for (let h = snowHour + 1; h <= hour; h++) {
      snowLevel = stepSnowLevel(snowLevel, weather === 'snow')
    }
    snowHour = hour
    scene?.setTime(seconds)
    scene?.setSeason(calendarAt(seconds).season)
    scene?.setSnow(snowStamp())
    emitState()
  }

  const frame = (nowMs: number): void => {
    if (!running) return
    const delta = Math.min((nowMs - lastFrame) / 1000, 0.1)
    lastFrame = nowMs
    step(delta)
    scene?.advance(sceneClockRateOf(speed) * delta, delta)
    raf = requestAnimationFrame(frame)
  }

  const driver: LiteDriver = {
    view(): LiteView {
      const calendar = calendarAt(seconds)
      return {
        name,
        seconds,
        clock: clockAt(seconds),
        calendar,
        weather,
        speed,
        snow: snowStamp(),
        stock,
        tier,
        zoom,
        camera: cameraMode,
        dayNight: dayNightOn,
        terrainSurface: terrainSurfaceOn,
        edgePan: edgePanOn,
        stats,
        // 选中格现算：结冰跟着当季走
        tile: selected === null ? null : tileSelectionOf(selected),
      }
    },
    step,
    mount(container: HTMLElement): void {
      host = container
      void createHexGridScene(container, {
        grid: land.grid,
        tiles: land.tiles,
        props: land.props,
        snow: snowStamp(),
        onTileClick: (coord) => {
          driver.select(coord)
        },
        onZoomChange: (next) => {
          zoom = next
          emit({ type: 'state-changed' })
        },
        onStatsChange: (next) => {
          stats = next
          emit({ type: 'state-changed' })
        },
      })
        .then((created) => {
          if (host !== container) {
            created.dispose()
            return
          }
          scene = created
          scene.setTime(seconds)
          scene.setSeason(calendarAt(seconds).season)
          scene.setSheepPens(land.pens)
          scene.setWeather(weather)
          scene.setDayNight(dayNightOn)
          scene.setTerrainSurface(terrainSurfaceOn)
          scene.setEdgePan(edgePanOn)
          emit({ type: 'scene-ready' })
          running = true
          lastFrame = performance.now()
          raf = requestAnimationFrame(frame)
        })
        .catch((error: unknown) => {
          emit({ type: 'scene-failed', message: String(error) })
        })
    },
    dispose(): void {
      running = false
      cancelAnimationFrame(raf)
      host = null
      scene?.dispose()
      scene = null
    },
    setSpeed(next: GameSpeed): void {
      if (next !== 0) resumeSpeed = next
      speed = next
      emitState(true)
    },
    togglePause(): void {
      driver.setSpeed(speed === 0 ? resumeSpeed : 0)
    },
    setCameraMode(mode: CameraMode): void {
      cameraMode = mode
      scene?.setMode(mode)
      emitState(true)
    },
    setWeather(next: Weather): void {
      weather = next
      scene?.setWeather(next)
      emitState(true)
    },
    expand(): void {
      if (tier >= MAX_TIER) return
      tier++
      scene?.openRing(tier)
      emitState(true)
    },
    setSeason(next: SeasonKind): void {
      const year = calendarAt(seconds).year
      seconds = gameSecondsOf(year, next, 1, 8)
      snowHour = Math.floor(seconds / 3600)
      scene?.setTime(seconds)
      scene?.setSeason(next)
      emitState(true)
    },
    setDayNight(enabled: boolean): void {
      dayNightOn = enabled
      scene?.setDayNight(enabled)
      emitState(true)
    },
    setTerrainSurface(enabled: boolean): void {
      terrainSurfaceOn = enabled
      scene?.setTerrainSurface(enabled)
      emitState(true)
    },
    setEdgePan(enabled: boolean): void {
      edgePanOn = enabled
      scene?.setEdgePan(enabled)
      emitState(true)
    },
    select(coord: TileCoord | null): void {
      const picked =
        coord === null || sameCoord(selected, coord) ? null : tileSelectionOf(coord)
      selected = picked?.coord ?? null
      scene?.setSelected(selected)
      emitState(true)
    },
    centerOn(coord: TileCoord): void {
      scene?.flyToTile(coord)
    },
    resetView(): void {
      scene?.resetView()
    },
    capturePhoto(): Promise<Blob | null> {
      return scene?.capture() ?? Promise.resolve(null)
    },
  }
  return driver
}
