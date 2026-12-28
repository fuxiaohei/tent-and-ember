/**
 * lite 驱动层：开局那块地 + 场景 + 世界时钟。页面只跟它说话，不碰场景与世界状态。
 *
 * 游戏秒是世界时间；季节 / 天气 / 雪量是表现，都从游戏秒派生。
 */
import {
  BEDS_PER_HOME,
  DEFAULT_MAP_SEED,
  GATHER_RANGE_TILES,
  ROAD_SHORTCUT_MAX_LENGTH,
  ROAD_SHORTCUT_SPUR_RATIO,
  DEFAULT_STOCK,
  DEFAULT_TERRAIN,
  GOAL_CREW,
  GOAL_STOCK,
  MEAL_SETTLE_HOUR,
  START_GAME_SECONDS,
  type TerrainKind,
} from '@src/game/core/balance'
import {
  accessTileOf,
  canBuild,
  buildingAt,
  dropPointsOf,
  housingOf,
  specOf,
  startBuilding,
  stepBuildings,
  workAnchorsOf,
  type Building,
  type BuildingKind,
} from '@src/game/core/construction'
import { buildGrandLand } from '@src/game/core/hex/grandLand'
import { MAX_TIER, inTier } from '@src/game/core/hex/expand'
import { tileResourcesOf, type TileResources } from '@src/game/core/hex/props'
import type { GroundElement } from '@src/game/core/hex/tiles'
import type { Terrain } from '@src/game/core/hex/terrain'
import { sameCoord, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import {
  linkKey,
  roadTo,
  shortcutOf,
  withLinks,
  type RoadLink,
} from '@src/game/core/hex/roads'
import { isFrozenSeason, isFrozenTile, type SeasonKind } from '@src/game/core/season'
import { mapNameOf } from '@src/game/core/mapName'
import { settleNeeds, workRateOf, type NeedsMiss } from '@src/game/core/needs'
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
import {
  addStock,
  BASIC_RESOURCE_KINDS,
  EMPTY_RESOURCES,
  type GatherResource,
  type ResourceStock,
} from '@src/game/core/resources'
import {
  gatherResourceAt,
  type GatherWorld,
  type WorkBounds,
} from '@src/game/core/gather'
import {
  idleWorkers,
  recallWork,
  setWork,
  stepWork,
  type WorkPhase,
  type WorkerState,
} from '@src/game/core/work'
import {
  taskAt,
  taskOf,
  villagersAt,
  villagersOutAt,
  type GatherTask,
  type Villager,
} from '@src/game/core/villagers'
import {
  createHexGridScene,
  type CameraMode,
  type HexGridScene,
} from '@src/game/render/hexGridScene'
import type { SceneStats } from '@src/game/render/sceneStats'
import type { VillagerPose } from '@src/game/render/sceneVillagers'

// 页面要用的实现类型与读数口径常量由驱动层转出去：页面只跟 driver 打交道，不碰 render 与 core
export type { CameraMode } from '@src/game/render/hexGridScene'
export type { SceneStats } from '@src/game/render/sceneStats'
export type { WorkPhase } from '@src/game/core/work'
export { DAYS_PER_SEASON, VILLAGER_CARRY_POINTS } from '@src/game/core/balance'
export { MAX_TIER } from '@src/game/core/hex/expand'
export { MIN_ZOOM, MAX_ZOOM } from '@src/game/render/cameraRig'
export { BUILDING_KINDS, buildCostOf, type BuildingKind } from '@src/game/core/construction'
export type { RoadLink } from '@src/game/core/hex/roads'

/** 纪元 I 收口目标的四条 */
export type GoalId = 'wood' | 'stone' | 'needs' | 'crew'

/** 一格上的采集范围读数：锚点扩哪几种、半径几格 */
export interface TileGatherRange {
  readonly kinds: readonly GatherResource[]
  readonly tiles: number
}

/** 一格上的建筑读数：施工进度 0~1，满了 = 成形 */
export interface TileBuildingView {
  readonly kind: BuildingKind
  readonly progress: number
  readonly done: boolean
}

/** 点开的一格：地形 / 元素 / 结冰 / 资源读数 */
export interface TileSelection {
  readonly coord: TileCoord
  readonly terrain: Terrain
  readonly element?: GroundElement
  /** 冬天冻住的水面 */
  readonly frozen: boolean
  readonly resources: TileResources
  /** 这一格能派工采什么；矿点与采空的格没有这一项 */
  readonly work?: TileWork
  /** 空地、没被占：可以盖 */
  readonly buildable: boolean
  /** 这一格上的建筑（在建 / 成形） */
  readonly building?: TileBuildingView
  /** 这格是采集锚点（营地 / 成形的工位）：范围读数 */
  readonly range?: TileGatherRange
}

/** 一格的派工信息：采什么、谁在这格干活 */
export interface TileWork {
  readonly resource: GatherResource
  /** 在这格干活的人；`null` = 还没派人 */
  readonly worker: { readonly id: number; readonly name: string } | null
}

/** 一个村民的现状读数 */
/** 头像行头：页面只从 driver 取，色板由 models 的配方转出 */
export { villagerSwatch, type VillagerSwatch } from '@src/game/models/villager/villagerSwatch'

export interface VillagerView {
  readonly id: number
  readonly name: string
  /** 外貌种子：头像按它取行头（与场景里那个小人同一份配方） */
  readonly seed: number
  /** 住处那一格 */
  readonly home: TileCoord
  /** 这一刻在不在外面（作息） */
  readonly out: boolean
  /** 工种循环的四态 */
  readonly phase: WorkPhase
  /** 随身货点数 */
  readonly carry: number
  /** 干活的格；`null` = 没格（闲 / 挂着 / 在路上） */
  readonly target: TileCoord | null
  readonly resource: GatherResource | null
  /** 吃饱 / 烤火两条覆盖度（0~1）：最近一次结算吃到 / 烧到的比例 */
  readonly fed: number
  readonly warm: number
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
  /** 村民现状 */
  readonly villagers: readonly VillagerView[]
  /** 床位 = 人口上限 */
  readonly housing: number
  /** 路网：建筑之间踩出来的土路 */
  readonly roads: readonly RoadLink[]
  /** 纪元：1 营地 / 2 集镇 */
  readonly era: number
  /** 纪元 I 收口目标的达成情况 */
  readonly goals: Readonly<Record<GoalId, boolean>>
  /** 目标齐了、能点升营 */
  readonly canPromote: boolean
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
  /** 场景点选一格：这格有人在干活就顺手召回；同一格再点收起 */
  select(coord: TileCoord | null): void
  /** 建造：在这格扣料开工；格占着 / 窗外 / 料不够交回 false */
  build(coord: TileCoord, kind: BuildingKind): boolean
  /** 升营：目标齐了才成 —— 横幅 + 雾散一圈，进 II 纪 */
  promote(): boolean
  /** 派工：给常驻工种，自动就近选格；没格可派（都占着 / 采完了）交回 false */
  assignWork(villagerId: number, work: GatherResource): boolean
  /** 召回这个人：带货回家放下，格上的进度留着，已入库的点数不回滚 */
  recall(villagerId: number): void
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
  /** 上一次整点补步（雪量 / 吃饭烧柴结算）走到的整点 */
  let worldHour = Math.floor(seconds / 3600)
  let tier = 0
  let zoom = 1
  /** 镜头拖拽行为：平移 / 旋转 */
  let cameraMode: CameraMode = 'pan'
  let stats: SceneStats | null = null
  let selected: TileCoord | null = null
  /** 镇上库存：世界状态，UI 只读，变化随 `state-changed` 走 */
  let stock: ResourceStock = options.stock ?? DEFAULT_STOCK
  /** 世界：格子表 / 树石 / 鱼 —— 采集会改，结算后换新引用 */
  let tiles = land.tiles
  let props = land.props
  let fish = land.fish
  /** 村民与循环：派工 / 召回改工种与任务表，`stepWork` 逐段结清采 / 搬 / 放 / 走 */
  let villagers: readonly Villager[] = villagersAt(land.camp, seed)
  let tasks: readonly GatherTask[] = []
  let workers: readonly WorkerState[] = idleWorkers(villagers)
  /** 建筑：在建与成形一张表，`stepBuildings` 按游戏秒推施工进度 */
  let buildings: readonly Building[] = []
  /** 路网：建筑落地时接出去的土路段 */
  let roads: readonly RoadLink[] = []
  /** 纪元：1 营地 / 2 集镇 */
  let era = 1
  /** 每人最近一次吃饭烧柴结算的缺额：吃饱 / 烤火各撑一份采集速率 */
  let needs: readonly NeedsMiss[] = villagers.map((villager) => ({
    villagerId: villager.id,
    unfed: 0,
    cold: 0,
  }))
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
  /** 上次推给场景的成形建筑指纹：变了才推 */
  let buildingKey = ''
  /** 上次推给场景的路网指纹 */
  let roadKey = ''

  /** 路网推给场景（泥痕）：路段或院子变了才推 */
  const syncRoads = (): void => {
    const yards = [land.camp, ...buildings.map((building) => building.coord)]
    const key = `${roads.map(linkKey).join('|')}@${yards.map(tileKey).join(',')}`
    if (key === roadKey) return
    roadKey = key
    scene?.setRoads(roads, yards)
  }

  /** 成形的建筑推给场景摆件 */
  const syncBuildings = (): void => {
    const built = buildings.filter(
      (building) => building.progress >= specOf(building.kind).stageGameSeconds,
    )
    const key = built.map((building) => `${building.kind}${tileKey(building.coord)}`).join('|')
    if (key === buildingKey) return
    buildingKey = key
    scene?.setBuildings(built.map((building) => ({ kind: building.kind, coord: building.coord })))
  }

  const snowStamp = (): SnowCoverStamp => ({
    seed,
    year: calendarAt(seconds).year,
    level: snowLevel,
  })

  const world = (): GatherWorld => ({
    tiles,
    props,
    fish,
    frozen: isFrozenSeason(calendarAt(seconds).season),
  })

  /** 这个人最近一次结算的缺额：没记过算全齐 */
  const missOf = (villagerId: number): NeedsMiss =>
    needs.find((miss) => miss.villagerId === villagerId) ?? { villagerId, unfed: 0, cold: 0 }

  /** 派工的范围与放下点：工位锚点按建筑现算，走路先走路上 */
  const boundsOf = (): WorkBounds => ({
    anchors: workAnchorsOf(land.camp, buildings),
    drops: dropPointsOf(land.camp, buildings),
    roads,
  })

  /** 这格是不是采集锚点：营地三种都算，工位只算自己那一种（在建不算） */
  const rangeOf = (coord: TileCoord): TileGatherRange | undefined => {
    const anchors = boundsOf().anchors
    const kinds = BASIC_RESOURCE_KINDS.filter((kind) =>
      anchors[kind].some((anchor) => sameCoord(anchor, coord)),
    )
    return kinds.length === 0 ? undefined : { kinds, tiles: GATHER_RANGE_TILES }
  }

  /** 纪元 I 收口目标：木石各存够、吃饱烤火、至少 `GOAL_CREW` 人在工 */
  const goalsOf = (): Record<GoalId, boolean> => ({
    wood: stock.wood >= (GOAL_STOCK.wood ?? 0),
    stone: stock.stone >= (GOAL_STOCK.stone ?? 0),
    needs: needs.length > 0 && needs.every((miss) => miss.unfed === 0 && miss.cold === 0),
    crew: workers.filter((worker) => worker.work !== null).length >= GOAL_CREW,
  })

  /** 场景里的小人快照：每人一份现状；赶路的人落点是这程走向的那格 */
  const villagerPoses = (): VillagerPose[] =>
    villagers.map((villager) => {
      const task = taskOf(tasks, villager.id)
      const worker = workers.find((item) => item.villagerId === villager.id)
      const walking = worker?.phase === 'haul' || worker?.phase === 'commute'
      return {
        id: villager.id,
        seed: villager.seed,
        home: villager.home,
        target: walking ? (worker?.legTo ?? null) : (task?.target ?? null),
        resource: worker?.work ?? null,
        out: villagersOutAt(clockAt(seconds).hours),
        phase: worker?.phase ?? 'off',
      }
    })

  /** 上一次推给场景的小人快照指纹：变了才推 */
  let poseKey = ''

  /** 小人现状变了才推场景（换格 / 赶路 / 出门翻转都算） */
  const syncVillagers = (): void => {
    const poses = villagerPoses()
    const key = poses
      .map(
        (pose) =>
          `${pose.id}:${pose.target === null ? '-' : tileKey(pose.target)}:${pose.resource}:${pose.out}:${pose.phase}`,
      )
      .join('|')
    if (key === poseKey) return
    poseKey = key
    scene?.setVillagers(poses)
  }

  /** 读数变了才发 `state-changed` */
  const emitState = (force = false): void => {
    const calendar = calendarAt(seconds)
    const clock = clockAt(seconds)
    const crew = workers.map((worker) => `${worker.phase}${Math.floor(worker.carry)}`).join('/')
    const fed = needs.map((miss) => `${miss.unfed}/${miss.cold}`).join(',')
    // 施工进度按游戏 10 分钟取整进指纹：进度条跟着钟点走，不逐帧刷 UI
    const built = buildings
      .map((building) => `${building.kind}${Math.floor(building.progress / 600)}`)
      .join('/')
    const goals = Object.entries(goalsOf())
      .map(([id, done]) => `${id}${done ? 1 : 0}`)
      .join('/')
    const key = `${calendar.season}:${calendar.day}:${calendar.year}:${clock.hours}:${clock.minutes}:${weather}:${snowLevel}:${Object.values(stock).join('/')}|${crew}|${fed}|${built}|${era}|${goals}`
    if (!force && key === stateKey) return
    stateKey = key
    emit({ type: 'state-changed' })
  }

  const tileSelectionOf = (coord: TileCoord): TileSelection | null => {
    if (!inTier(tier, coord.col, coord.row)) return null
    const info = tiles.get(coord)
    if (info === undefined || !info.inside) return null
    const frozen = isFrozenTile(info.terrain, calendarAt(seconds).season)
    const task = taskAt(tasks, coord)
    // 冰面渔场收工：不给派工读数（进度留格，开春再显示）
    const resource = frozen ? null : (task?.resource ?? gatherResourceAt(world(), coord))
    const building = buildingAt(buildings, coord)
    const range = rangeOf(coord)
    return {
      coord,
      terrain: info.terrain,
      ...(info.element === undefined ? {} : { element: info.element }),
      frozen,
      resources: tileResourcesOf(props, fish, coord),
      buildable: canBuild(tiles, buildings, land.camp, coord),
      ...(range === undefined ? {} : { range }),
      ...(building === undefined
        ? {}
        : {
            building: {
              kind: building.kind,
              progress: Math.min(building.progress / specOf(building.kind).stageGameSeconds, 1),
              done: building.progress >= specOf(building.kind).stageGameSeconds,
            },
          }),
      ...(resource === null || resource === undefined
        ? {}
        : {
            work: {
              resource,
              worker:
                task?.villagerId === undefined || task.villagerId === null
                  ? null
                  : {
                      id: task.villagerId,
                      name: villagers.find((villager) => villager.id === task.villagerId)?.name ?? '',
                    },
            },
          }),
    }
  }

  /** 工种循环：世界秒推完、表现派生之前把采 / 搬 / 放 / 走的转折逐个结清 */
  const advanceWork = (from: number): void => {
    const beforeProps = props
    const stepped = stepWork(
      villagers,
      workers,
      tasks,
      world(),
      from,
      seconds,
      tier,
      boundsOf(),
      (villagerId) => workRateOf(missOf(villagerId), weather),
    )
    workers = stepped.workers
    tasks = stepped.tasks
    tiles = stepped.world.tiles
    props = stepped.world.props
    fish = stepped.world.fish
    // 只有真放下货才换库存引用（「库存是世界状态」的引用口径）
    if (stepped.stock !== EMPTY_RESOURCES) stock = addStock(stock, stepped.stock)
    if (props !== beforeProps) scene?.setProps(props)
    syncVillagers()
  }

  /** 施工推一程：成形的居所当天补满床位（新人入住） */
  const advanceBuildings = (from: number): void => {
    const stepped = stepBuildings(buildings, from, seconds)
    buildings = stepped.buildings
    for (const done of stepped.completed) {
      if (done.kind !== 'home') continue
      const joined = villagersAt(done.coord, seed, BEDS_PER_HOME, villagers.length)
      villagers = [...villagers, ...joined]
      workers = [...workers, ...idleWorkers(joined)]
      needs = [
        ...needs,
        ...joined.map((villager) => ({ villagerId: villager.id, unfed: 0, cold: 0 })),
      ]
    }
    if (stepped.completed.length > 0) {
      syncVillagers()
      syncBuildings()
    }
  }

  /** 吃早饭结账：按人头扣粮柴（冬天柴翻倍），缺了记到人 */
  const settleMeals = (hourIndex: number): void => {
    const settled = settleNeeds(
      stock,
      villagers.map((villager) => villager.id),
      isFrozenSeason(calendarAt(hourIndex * 3600).season),
      Math.floor(hourIndex / 24),
      seed,
    )
    stock = settled.stock
    needs = settled.misses
  }

  /** 上一次的出门 / 在家：翻转时要推一次快照（人进出帐篷） */
  let outAt = villagersOutAt(clockAt(seconds).hours)

  const step = (realSeconds: number): void => {
    const from = seconds
    seconds = advanceGameSeconds(seconds, realSeconds, speed)
    if (seconds === from) return
    advanceWork(from)
    advanceBuildings(from)
    const out = villagersOutAt(clockAt(seconds).hours)
    if (out !== outAt) {
      outAt = out
      syncVillagers()
    }
    // 整点补步：雪量逐小时走；跨过结算钟点就补结一次吃饭烧柴
    const hour = Math.floor(seconds / 3600)
    for (let h = worldHour + 1; h <= hour; h++) {
      snowLevel = stepSnowLevel(snowLevel, weather === 'snow')
      if (h % 24 === MEAL_SETTLE_HOUR) settleMeals(h)
    }
    worldHour = hour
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
      const clock = clockAt(seconds)
      return {
        name,
        seconds,
        clock,
        calendar,
        weather,
        speed,
        snow: snowStamp(),
        stock,
        villagers: villagers.map((villager) => {
          const task = taskOf(tasks, villager.id)
          const worker = workers.find((item) => item.villagerId === villager.id)
          const miss = missOf(villager.id)
          return {
            id: villager.id,
            name: villager.name,
            seed: villager.seed,
            home: villager.home,
            out: villagersOutAt(clock.hours),
            phase: worker?.phase ?? 'off',
            carry: worker?.carry ?? 0,
            target: task?.target ?? null,
            resource: worker?.work ?? null,
            fed: 1 - miss.unfed,
            warm: 1 - miss.cold,
          }
        }),
        housing: housingOf(buildings),
        roads,
        era,
        goals: goalsOf(),
        canPromote: era === 1 && Object.values(goalsOf()).every(Boolean),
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
        camp: land.camp,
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
          syncVillagers()
          syncBuildings()
          syncRoads()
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
      worldHour = Math.floor(seconds / 3600)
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
      if (coord === null) {
        selected = null
        scene?.setSelected(null)
        scene?.setCoverage(null)
        emitState(true)
        return
      }
      // 点在干活的格 = 召回（人放掉、带货送放下点、进度留格），卡照常弹出来看读数
      const working = taskAt(tasks, coord)
      if (working !== undefined && working.villagerId !== null) {
        const change = recallWork(villagers, workers, tasks, world(), working.villagerId, boundsOf())
        workers = change.workers
        tasks = change.tasks
        syncVillagers()
      } else if (sameCoord(selected, coord)) {
        selected = null
        scene?.setSelected(null)
        scene?.setCoverage(null)
        emitState(true)
        return
      }
      // 雾里 / 界外的格选不中：卡收起
      const picked = tileSelectionOf(coord)
      selected = picked?.coord ?? null
      scene?.setSelected(selected)
      scene?.setCoverage(selected !== null && picked?.range !== undefined ? selected : null)
      emitState(true)
    },
    assignWork(villagerId: number, work: GatherResource): boolean {
      const change = setWork(villagers, workers, tasks, world(), villagerId, work, tier, boundsOf())
      if (change === null) return false
      if (change.workers !== workers || change.tasks !== tasks) {
        workers = change.workers
        tasks = change.tasks
        syncVillagers()
        emitState(true)
      }
      return true
    },
    recall(villagerId: number): void {
      const change = recallWork(villagers, workers, tasks, world(), villagerId, boundsOf())
      if (change.workers === workers && change.tasks === tasks) return
      workers = change.workers
      tasks = change.tasks
      syncVillagers()
      emitState(true)
    },
    build(coord: TileCoord, kind: BuildingKind): boolean {
      if (!inTier(tier, coord.col, coord.row)) return false
      const started = startBuilding(tiles, buildings, land.camp, kind, coord, stock)
      if (started === null) return false
      // 铺路：新建筑从进出格接上最近的路 / 建筑（一样近先接建筑），
      // 再跟每座已有建筑比一条近道 —— 近道不比接驳段铺得远
      const access = accessTileOf(coord, kind, tiles)
      const sites: readonly { coord: TileCoord; kind: BuildingKind | null }[] = [
        { coord: land.camp, kind: null },
        ...buildings.map((building) => ({ coord: building.coord, kind: building.kind })),
      ]
      const network = { roads, sites: sites.map((site) => site.coord) }
      const connection = roadTo(access, network, tiles)
      let laid = withLinks(roads, connection)
      const maxShortcut = Math.min(
        ROAD_SHORTCUT_MAX_LENGTH,
        Math.max(connection.length - 1, 0) * ROAD_SHORTCUT_SPUR_RATIO,
      )
      for (const site of sites) {
        const path = shortcutOf(
          access,
          accessTileOf(site.coord, site.kind, tiles),
          laid,
          tiles,
          maxShortcut,
        )
        if (path.length > 1) laid = withLinks(laid, path)
      }
      roads = laid
      buildings = started.buildings
      stock = started.stock
      syncBuildings()
      syncRoads()
      emitState(true)
      return true
    },
    promote(): boolean {
      if (era !== 1 || !Object.values(goalsOf()).every(Boolean)) return false
      era = 2
      if (tier < MAX_TIER) {
        tier++
        scene?.openRing(tier)
      }
      emitState(true)
      return true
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
