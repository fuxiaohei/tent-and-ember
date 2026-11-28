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
  buildBlock,
  jobSlotsOf,
  type BuildBlock,
  type PlaceableBuilding,
} from '@src/game/core/construction'
import { DEFAULT_SPEED, type GameSpeed } from '@src/game/core/gameTime'
import { sameCoord } from '@src/game/core/hex/coords'
import type { BuildingId } from '@src/game/core/hex/specimens'
import { DEFAULT_SEASON, type SeasonKind } from '@src/game/core/season'
import { DEFAULT_WEATHER, type Weather } from '@src/game/core/weather'
import type { TileCoord, TileFrame } from '@src/game/core/hex/coords'
import type { Terrain } from '@src/game/core/hex/terrain'
import { nextSelectedTile } from '@src/game/core/hex/tileSelection'
import { tileResourcesOf, type TileResources } from '@src/game/core/hex/props'
import type { GroundElement } from '@src/game/core/hex/tiles'
import {
  createHexGridScene,
  type BuildMode,
  type CameraMode,
  type HexGridScene,
  type SceneStats,
} from '@src/game/render/hexGridScene'
import { createGameWorld, type WorldView } from '@src/game/world/gameWorld'

/** 单帧最多推进的现实毫秒数：切后台回来别让世界时钟跳一大段 */
const MAX_FRAME_MS = 250

/** 选中格的数据：驱动层交给 UI 的纯数据，不含查询方法 */
export interface TileSelection {
  readonly coord: TileCoord
  readonly terrain: Terrain
  readonly element?: GroundElement
  /** 这一格上的建筑 */
  readonly building?: BuildingId
  /** 这一格工地的岗位：没有岗位要求的建筑不带 */
  readonly job?: { readonly required: number; readonly assigned: number }
  /** 这一格的资源合计 */
  readonly resources: TileResources
}

/** 驱动层事件：判别联合，载荷都是纯数据 */
export type GameEvent =
  /** 选格结果；`null` = 收起。点空白不会发事件 */
  | { readonly type: 'tile-selected'; readonly tile: TileSelection | null }
  /** 镜头缩放变了（含初始与复原） */
  | { readonly type: 'zoom-changed'; readonly zoom: number }
  /** 调试统计刷新 */
  | { readonly type: 'stats-changed'; readonly stats: SceneStats }
  /** 场景建不起来（显卡 / 权限）；文案归壳 */
  | { readonly type: 'scene-failed'; readonly message: string }
  /** 建筑落位成功：壳退出放置模式 */
  | { readonly type: 'building-placed'; readonly building: PlaceableBuilding }
  /** 这一格落不下去：壳在格子上方弹一句原因 */
  | { readonly type: 'build-blocked'; readonly coord: TileCoord; readonly reason: BuildBlock }

export interface GameDriverOptions {
  readonly frame: TileFrame
  /** 地图种子，缺省用世界默认值 */
  readonly seed?: number
  /** 开局游戏秒数，缺省 0 */
  readonly startSeconds?: number
  /** 事件流：游戏 + 场景输入 */
  readonly onEvent?: (event: GameEvent) => void
  /**
   * 每帧推进完调一次：`changed` = 世界快照换了对象（没人动时是同一个，
   * 壳可以照它省掉重绘）。
   */
  readonly onFrame?: (view: WorldView, changed: boolean) => void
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
  /** 某一格在屏幕上的位置（气泡锚点）；场景没起来时没有 */
  anchorOf(coord: TileCoord): { readonly x: number; readonly y: number } | undefined
  /** 回到默认视角 */
  resetView(): void
  /** 场景点选一格；同一格再点收起，点 `null` 保持原样 */
  select(coord: TileCoord | null): void
}

export function createGameDriver(options: GameDriverOptions): GameDriver {
  const world = createGameWorld({
    frame: options.frame,
    seed: options.seed,
    startSeconds: options.startSeconds,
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
  let reportedFailure = false
  /** 暂停前记一份倍率，继续时回到这里 */
  let resumeSpeed: GameSpeed = DEFAULT_SPEED
  let cameraMode: CameraMode = 'pan'
  let weather: Weather = DEFAULT_WEATHER
  let season: SeasonKind = DEFAULT_SEASON
  let selected: TileCoord | null = null
  /** 选中格上一次报给 UI 的到岗人数：派工之后要主动重发一次 */
  let shownWorkers: number | null = null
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

  const tileOf = (coord: TileCoord | null): TileSelection | null => {
    if (coord === null) return null
    const view = world.view()
    const info = view.tiles.get(coord)
    if (info === undefined || !info.inside) return null
    const site = view.sites.find((next) => sameCoord(next.coord, coord))
    const required = site === undefined ? 0 : jobSlotsOf(site.building)
    return {
      coord,
      terrain: info.terrain,
      ...(info.element === undefined ? {} : { element: info.element }),
      ...(site === undefined ? {} : { building: site.building }),
      ...(required === 0 || site === undefined
        ? {}
        : { job: { required, assigned: site.workers.length } }),
      resources: tileResourcesOf(view.props, view.fish, coord),
    }
  }

  const select = (coord: TileCoord | null): void => {
    const next = nextSelectedTile(selected, coord)
    if (next === selected) return
    const tile = tileOf(next)
    // 非场景来源的调用可能点到图外：当作没点，别把面板切到空
    if (next !== null && tile === null) return
    selected = next
    shownWorkers = tile?.job?.assigned ?? null
    scene?.setSelected(next)
    emit({ type: 'tile-selected', tile })
  }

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
  const blockAt = (building: PlaceableBuilding, coord: TileCoord): BuildBlock | null => {
    const view = world.view()
    return buildBlock(building, coord, view.tiles, view.sites)
  }

  /** 虚影上色只问能不能落；哪一座按当前放置状态 */
  const buildModeOf = (building: PlaceableBuilding): BuildMode => ({
    building,
    canPlace: (coord) => blockAt(building, coord) === null,
  })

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
    // 派工会改选中格的人数：不重新点也要把卡片刷到 1/2、2/2
    if (selected !== null) {
      const site = next.sites.find((candidate) => sameCoord(candidate.coord, selected))
      const jobbed = site !== undefined && jobSlotsOf(site.building) > 0
      const assigned = jobbed ? site.workers.length : null
      if (assigned !== shownWorkers) {
        const tile = tileOf(selected)
        if (tile !== null) {
          shownWorkers = assigned
          emit({ type: 'tile-selected', tile })
        }
      }
    }
    // 树摆与湖面波光走同一根时间轴：暂停（倍率 0）时一起停；云影过渡吃现实秒；
    // 昼夜色调看游戏总秒数，同一时刻不重算；工地阶段由快照带出来
    scene?.setTime(next.seconds)
    scene?.setSites(next.sites)
    // 路先同步：分工那一帧居民层要按最新路网算上班路线
    scene?.setRoads(next.roads)
    scene?.setVillagers(next.villagers, next.villageSpots, next.villagersOut, next.sites)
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
    void createHexGridScene(container, {
      grid: initial.grid,
      tiles: initial.tiles,
      props: initial.props,
      onTileClick: select,
      onPlace: placeBuilding,
      onZoomChange: (zoom) => emit({ type: 'zoom-changed', zoom }),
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
        created.setTime(initial.seconds)
        created.setSites(initial.sites)
        created.setRoads(initial.roads)
        created.setVillagers(initial.villagers, initial.villageSpots, initial.villagersOut, initial.sites)
        created.setBuildMode(placing === null ? null : buildModeOf(placing))
        created.setSelected(selected)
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

  return {
    view: () => world.view(),
    speed: speedNow,
    step,
    mount,
    dispose,
    setSpeed,
    togglePause,
    setCameraMode,
    setWeather,
    setSeason,
    setPlacing,
    anchorOf: (coord) => scene?.anchorOf(coord),
    resetView: () => scene?.resetView(),
    select,
  }
}
