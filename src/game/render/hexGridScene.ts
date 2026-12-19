/**
 * 首页的六边形网格场景：按世界给的地图形状铺格子，35° 正交视角，WebGPU 渲染。
 * 画布透明，页面底色由 `styles/app.css` 给。
 *
 * 换季按当季重算地面与树冠的顶点色（湖面冬天冻成冰）；位置与风摆不动。
 */
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  Scene,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu'
import { uniform } from 'three/tsl'
import { HEX_SIZE, sameCoord, tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import { buildEdgeSegments } from '@src/game/core/hex/grid'
import { type PlaceableBuilding, type SiteStage } from '@src/game/core/construction'
import type { BuildingId } from '@src/game/core/hex/specimens'
import { insideLookup, shapeBounds, type MapShape } from '@src/game/core/hex/mapShape'
import type { MapProps } from '@src/game/core/hex/props'
import { type HomeSpots, type Villager } from '@src/game/core/villagers'
import type { FarmFieldView } from '@src/game/core/farm'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import type { TileMap } from '@src/game/core/hex/tiles'
import type { SheepPen } from '@src/game/core/hex/sheepPen'
import { dayPhaseAt } from '@src/game/core/dayPhase'
import {
  DEFAULT_SEASON,
  SEASON_FADE_SECONDS,
  isFrozenSeason,
  type SeasonKind,
} from '@src/game/core/season'
import { DEFAULT_WEATHER, type Weather } from '@src/game/core/weather'
import type { RoadLink } from '@src/game/core/hex/roads'
import { buildRoadBatch } from '@src/game/models/nature/roadModel'
import { CameraRig } from '@src/game/render/cameraRig'
import { createFestivalDecor } from '@src/game/render/sceneFestival'
import { ROCK_SHADOW_COLOR } from '@src/game/models/nature/rockModel'
import { lakePairSum } from '@src/game/render/terrainPalette'
import { NIGHT_SKY, dayTintAt, nightnessAt } from '@src/game/render/dayTint'
import { createSceneTint, createSeasonBlend } from '@src/game/render/treeMaterial'
import { TREE_SEASON_COLORS } from '@src/game/render/treeSeasons'
import type { SnowCoverStamp } from '@src/game/core/snowCover'
import { TREE_SHADOW_COLOR, collectTreeColors } from '@src/game/models/nature/treeModel'
import { createGroundLayer } from '@src/game/render/sceneGround'
import { blockedKeysOf, createTerrainLayer } from '@src/game/render/sceneTerrain'
import { createSceneReveal } from '@src/game/render/reveal'
import {
  createGridLines,
  GRID_LINE_COLOR,
  MAP_BOUNDARY_COLOR,
  hexRingPositions,
} from '@src/game/render/sceneGridLines'
import { createPointerController } from '@src/game/render/scenePointer'
import { createSelection } from '@src/game/render/sceneSelection'
import { createStatsTicker } from '@src/game/render/sceneStats'
import type { SceneStats } from '@src/game/render/sceneStats'
import { createPropLayer } from '@src/game/render/sceneProps'
import { createSiteLayer } from '@src/game/render/sceneSites'
import { createCaravanLayer, type CaravanOnIsland } from '@src/game/render/sceneCaravan'
import { createFieldLayer } from '@src/game/render/sceneFields'
import {
  createVillagerLayer,
  type GuestScene,
  type WorkSite,
} from '@src/game/render/sceneVillagers'
import { createPlacementLayer } from '@src/game/render/scenePlacement'
import { createSheepPenLayer, type SheepPenLayer } from '@src/game/render/sceneSheepPen'
import { createWeatherLayer } from '@src/game/render/sceneWeather'

/** 线色与影色按昼夜色调乘：白天是原色，夜里一起压暗 */
const TREE_SHADOW_BASE = new Color(TREE_SHADOW_COLOR)
const ROCK_SHADOW_BASE = new Color(ROCK_SHADOW_COLOR)
/** 提示气泡的锚点高度：格心正上方，高过营地旗杆 */
const BUBBLE_ANCHOR_Y = 1.25

/** 六边形的对边宽度（世界单位） */
const TILE_WIDTH = Math.sqrt(3) * HEX_SIZE
/** 1× 时一格的对边宽度折合多少 CSS 像素 */
const TILE_WIDTH_PX = 70
/** 1× 时一个世界单位占多少 CSS 像素 */
const PIXELS_PER_UNIT = TILE_WIDTH_PX / TILE_WIDTH

export type { CameraMode } from '@src/game/render/scenePointer'
import type { CameraMode } from '@src/game/render/scenePointer'

/** 放置模式：场景只拿判定给虚影上色、按 id 取几何与范围，规则一行都不在这儿 */
export interface BuildMode {
  /** 正在落哪一座：虚影取它的几何与朝向，覆盖范围按它的半径 */
  readonly building: PlaceableBuilding
  readonly canPlace: (coord: TileCoord) => boolean
}

/** 场景要画的一座建筑：在哪一格、画到哪一步（阶段由世界读模型算好）；商队出现点也走它 */
export interface SiteOnIsland {
  readonly coord: TileCoord
  /** 多格建筑的附属格：几何按第一格对准隔壁格 */
  readonly annexes?: readonly TileCoord[]
  readonly building: BuildingId
  readonly stage: SiteStage
  /** 建造进度 0~1（两段合起来算）：工地的施工骨架按它摆姿态 */
  readonly progress: number
  /** 已在动工：岗位满员且到岗时刻已到 */
  readonly working: boolean
  /** 生产建筑暂停 */
  readonly paused: boolean
  /** 现在在不在这一座的工作时段里：工人出没按它 */
  readonly workNow: boolean
}

export type { SceneStats } from '@src/game/render/sceneStats'

export interface HexGridSceneOptions {
  /** 地图形状：由世界快照给 */
  readonly grid: MapShape
  /** 坐标 → 格子信息：地形色与拾取都读它 */
  readonly tiles: TileMap
  /** 树与石头的位置：由世界快照给 */
  readonly props: MapProps
  /** 积雪上下文：缺省无雪（地图预览这类不带雪量的页面） */
  readonly snow?: SnowCoverStamp
  /** 点击地块时回调；`null` 表示点到空白 */
  onTileClick?: (coord: TileCoord | null) => void
  /** 点到小人身上（拾取优先于地块）时回调 */
  onVillagerClick?: (id: number) => void
  /** 缩放倍数变了（滚轮 / 复原）时通知页面刷读数 */
  onZoomChange?: (zoom: number) => void
  /** 放置模式下点下一格：交给驱动层判能不能落 */
  onPlace?: (coord: TileCoord) => void
  /** 每秒一次：fps 与绘制量 */
  onStatsChange?: (stats: SceneStats) => void
  /** 逐格显形：世界点 → 显形序（-1 = 常显）；给了才开淡入 */
  revealOf?: (x: number, z: number) => number
  /** 平移不设边界（地图展示页用） */
  readonly freePan?: boolean
}

export interface HexGridScene {
  /** 切拖拽模式：平移或旋转 */
  setMode(mode: CameraMode): void
  /** 选中格描边；`null` 收起 */
  setSelected(coord: TileCoord | null): void
  /** 选中小人：人圈摆到他脚底、逐帧跟着走；`null` 收起。与选中格并存 */
  setSelectedVillager(id: number | null): void
  /** 节庆围欢：办成的那场把人聚到营地边、盛办挂灯笼放烟花；`null` 散场；`post` 是商队旗标格 */
  setFestival(at: TileCoord | null, grand: boolean, post: TileCoord | null): void
  /** 镜头平滑挪到这个人脚底（点名单选人用）；人不在场不动 */
  flyToVillager(id: number): void
  /** 镜头平滑挪到这一格中心（Town 面板点住处 / 仓储用） */
  flyToTile(coord: TileCoord): void
  /** 切季节：地面与树冠按当季重算顶点色 */
  setSeason(season: SeasonKind): void
  /** 同步游戏时刻：地面、湖面、线与天色按清晨 / 白天 / 黄昏 / 夜晚上色 */
  setTime(totalGameSeconds: number): void
  /** 同步羊圈（第三、第四块各一个）：只换有变化的地块，别的圈不动 */
  setSheepPens(pens: readonly SheepPen[]): void
  /** 拍照：先渲当帧，再把画布合进页面底色的 PNG；读不出回 `null` */
  capture(): Promise<Blob | null>
  /** 同步树与石头：树被砍掉后引用会变，重画整片林子 */
  setProps(props: MapProps): void
  /** 同步工地：新落 / 换阶段时重挂这一格的几何，其余不动 */
  setSites(sites: readonly SiteOnIsland[]): void
  /** 同步行商队：不在场传 `null`；位置逐帧跟，阶段一换重挂队形 */
  setCaravan(view: CaravanOnIsland | null): void
  /** 同步莓果田：按格换茬，四茬各一份几何 */
  setFields(fields: readonly FarmFieldView[]): void
  /** 同步居民、空位、作息与工地状态：人名单换了就增删，到点出门 / 回家，分工的去工地 */
  setVillagers(
    villagers: readonly Villager[],
    spots: readonly HomeSpots[],
    out: boolean,
    sites: readonly WorkSite[],
  ): void
  /**
   * 同步门外的客人：走来 / 等答复的摆位；`null` = 人没了 ——
   * `leaving` 为真就沿路走回入口点（请回 / 超时），为假就地拆（收下）。
   */
  setGuests(guests: GuestScene | null, leaving?: boolean): void
  /** 同步土路：路段换了数组才重铺泥痕 */
  setRoads(roads: readonly RoadLink[]): void
  /** 同步积雪上下文：雪量变了逐件重上色（直切，布局与 draw call 不变） */
  setSnow(next: SnowCoverStamp): void
  /** 同步石板路科技：切换路面样式 */
  setStoneRoads(stone: boolean): void
  /** 同步格子表：砍树 / 采石后可走范围会变，居民层的路线兜底读新表 */
  setTiles(tiles: TileMap): void
  /** 整副换一张地图（扩展地图把格子一片片长出来）：地面 / 岸线原地重建，镜头不动 */
  setMap(grid: MapShape, tiles: TileMap): void
  /** 逐格显形的进度：0 = 新格全透明，1 = 全显；只在给了 `revealOf` 时有效 */
  setReveal(t: number): void
  /** 换一份显形序（解锁下一块时焦点变了）；换完 `setMap` 重建几何时按新序烘焙 */
  setRevealOf(revealOf: (x: number, z: number) => number): void
  /** 进出放置模式：虚影跟着悬停格画 */
  setBuildMode(mode: BuildMode | null): void
  /** 某一格在页面上的屏幕位置（提示气泡用） */
  anchorOf(coord: TileCoord): { readonly x: number; readonly y: number }
  /** 切天气：非晴天云影淡入，晴天淡出；每次从晴天完整切回来换一套影子 */
  setWeather(weather: Weather): void
  /** 日夜交替：关 = 定格白天；开立刻回到当前时刻该有的日夜 */
  setDayNight(enabled: boolean): void
  /** 地形素材：关 = 地表回平色填色；开 = 草叶小花的地表（镜头 LOD 照旧） */
  setTerrainSurface(enabled: boolean): void
  /** 贴边滚屏：指针贴近画布四边时逐帧平移镜头（设置里可切）；地图展示页不开 */
  setEdgePan(enabled: boolean): void
  /** 推进树摆与云；`scaledSeconds` 跟倍率，`realSeconds` 给云影淡入淡出 */
  advance(scaledSeconds: number, realSeconds: number): void
  /** 回到默认视角：地块中心、45° 方位、35° 俯角、1× */
  resetView(): void
  dispose(): void
}

/**
 * 单格描边：沿六边形边铺一圈等宽的面。
 *
 * `LineBasicMaterial` 的线宽在 WebGPU 里固定 1px，想加粗只能自己铺面：
 * 内外两条等距六边形之间拆成 6 个四边形（每格 12 个三角形）。
 * `band` 是压在边上的总宽度 —— 六边形半径差与垂直宽度的比值是 cos30°。
 */
export async function createHexGridScene(
  container: HTMLElement,
  options: HexGridSceneOptions,
): Promise<HexGridScene> {
  const renderer = new WebGPURenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  // 清屏透明：露出页面底色
  renderer.setClearColor(0x000000, 0)
  // 后端异步就绪后才能挂画布
  await renderer.init()
  container.appendChild(renderer.domElement)

  // 绘制量由我们自己按帧清（WebGPURenderer 默认每帧自动清，会把渲染结果抹掉）
  renderer.info.autoReset = false

  const scene = new Scene()
  const { grid } = options
  /** 树会随采伐变少：每次拿到新的一份就重画整片林子 */
  let currentProps = options.props
  /** 地图会整体换（扩展地图长格子）：各层手里那张格子表是委托的，换表只换这一处 */
  let mapGrid = options.grid
  /** 当前积雪上下文：场景按它逐件挑盖雪的件 */
  let currentSnow: SnowCoverStamp = options.snow ?? { seed: mapGrid.seed, year: 0, level: 0 }
  let currentTiles = options.tiles
  const liveTiles: TileMap = {
    get: (coord) => currentTiles.get(coord),
    withoutElement: (coord) => {
      currentTiles = currentTiles.withoutElement(coord)
      return liveTiles
    },
    withElement: (coord, element) => {
      currentTiles = currentTiles.withElement(coord, element)
      return liveTiles
    },
  }
  /** 逐格显形：所有层共用一份序与进度；不给 `revealOf` 就是常显（游戏路径） */
  const reveal = options.revealOf === undefined ? undefined : createSceneReveal(options.revealOf)
  const rig = new CameraRig(shapeBounds(grid), PIXELS_PER_UNIT, options.freePan === true)

  /** 现在一个世界单位占多少 CSS 像素：粒径 / 描边按它换算，缩放变了就重算 */
  const pixelsPerUnit = (): number => PIXELS_PER_UNIT * rig.view.zoom
  /** 屏幕像素 → 世界单位；描边在屏幕上永远这么粗 */
  const bandWorld = (bandPx: number): number => bandPx / pixelsPerUnit()
  const ringGeometry = (bandPx: number, y: number): BufferGeometry =>
    new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(hexRingPositions(bandWorld(bandPx), y), 3),
    )

  const render = (): void => {
    // 绘制量按帧统计：先清再画，调试栏每秒读一次（渲染是异步的，读的时候已经结算）
    renderer.info.reset()
    renderer.render(scene, rig.camera)
  }

  // —— 地面与岸线：`setMap` 可整副换掉，换季 / 昼夜照旧用同一批引用 ——
  let cells = mapGrid.cells
  /** 水格单独一张 mesh：湖面要挂波光与翻色属性，地面那层不掺和 */
  const isWater = (cell: TileCoord): boolean => isWaterTerrain(liveTiles.get(cell)?.terrain)
  let waterCells = cells.filter(isWater)
  let landCells = cells.filter((cell) => !isWater(cell))

  /** 场景动画时钟：树摆与湖面波光共用，`advance()` 一次推进两处 */
  const sceneTime = uniform(0)
  /** 换季过渡的进度：0 = 换之前，1 = 换之后；按现实秒推 */
  const seasonBlend = createSeasonBlend()
  /** 昼夜色调：乘在地面 / 树 / 湖 / 石头的顶点色上 */
  const sceneTint = createSceneTint()
  /** 这一次要去的季节；过渡中再点会先落定再走新的一段 */
  let season: SeasonKind = DEFAULT_SEASON
  let fading = false
  let lakeFrozenFrom = 0
  let lakeFrozenTo = 0

  let ground = createGroundLayer({
    scene,
    grid: mapGrid,
    tiles: liveTiles,
    landCells,
    waterCells,
    seasonBlend,
    sceneTint,
    sceneTime,
  })
  // —— 地形素材：平铺地表 + 草叶花头，压在填色之上；镜头 LOD 两道（缩放阈值 + 带剔除）——
  let terrainLayer = createTerrainLayer({
    scene,
    grid: mapGrid,
    tiles: liveTiles,
    cells,
    seasonBlend,
    sceneTint,
    sceneTime,
    frozen: ground.lakeFrozen,
  })
  terrainLayer.recolorNow(season, currentSnow.level)
  /** 挡草的格：建筑 / 田地占的格，变了只重建受影响的带 */
  let shownSites: readonly SiteOnIsland[] = []
  let shownFields: readonly FarmFieldView[] = []
  const refreshBlocked = (): void =>
    terrainLayer.setBlocked(blockedKeysOf(shownSites, shownFields))
  let gridLines = createGridLines({
    scene,
    segments: buildEdgeSegments(mapGrid.frame.cols, mapGrid.frame.rows, insideLookup(mapGrid)),
  })
  /** 当前时刻缓存：`setMap` 换几何后把色调重落到新材质上 */
  let lastTotalSeconds = 0

  // —— 树与石头：世界给位置，这里批量合成；整片林子 / 院树 / 整片石滩各一个 draw call ——
  const {
    drawYardTrees,
    dropYardTrees,
    setTrees,
    setRocks,
    setDeposits,
    recolorSnow,
    treeBatches,
    treeShadowMaterial,
    rockMaterial,
    rockShadowMaterial,
    dispose: disposeProps,
  } = createPropLayer({
    scene,
    props: currentProps,
    sceneTime,
    sceneTint,
    seasonBlend,
    season: () => season,
    snow: () => currentSnow,
    reveal,
  })

  // —— 土路：路格相邻就撒一串泥痕；路格或院子换了才重铺 ——
  const roadMaterial = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide })
  const roadMesh = new Mesh(new BufferGeometry(), roadMaterial)
  roadMesh.visible = false
  scene.add(roadMesh)
  let shownRoads: readonly RoadLink[] | null = null
  let shownStoneRoads = false
  /** 有建筑的格：路修到院子边上就停，不铺进院子里 */
  let roadYards: readonly TileCoord[] = []

  const rebuildRoads = (): void => {
    roadMesh.geometry.dispose()
    roadMesh.geometry = buildRoadBatch(shownRoads ?? [], roadYards, grid.seed, shownStoneRoads)
    roadMesh.visible = (shownRoads?.length ?? 0) > 0
  }

  const applyRoads = (roads: readonly RoadLink[]): void => {
    if (roads === shownRoads) return
    shownRoads = roads
    rebuildRoads()
    render()
  }

  // —— 建筑：地基 / 骨架 / 建成三态；营地与伐木场共用一套挂法 ——
  const {
    applySites,
    setNightness,
    animateCamps,
    advanceEffects: advanceSiteEffects,
    siteViews,
    dispose: disposeSites,
  } = createSiteLayer({
    scene,
    sceneTime,
    sceneTint,
    frame: grid.frame,
    pixelsPerUnit,
    drawYardTrees,
    dropYardTrees,
  })

  // —— 莓果田：一格一床，茬口变了重建 ——
  const {
    setFields: applyFields,
    hasFields: fieldsActiveOf,
    dispose: disposeFields,
  } = createFieldLayer({ scene, sceneTime, sceneTint })

  // —— 商队：来访四段的队形与走位（走去程 / 歇脚 / 扎营 / 走回程） ——
  const {
    applyCaravan,
    step: stepCaravan,
    setNightness: setCaravanNightness,
    dispose: disposeCaravan,
  } = createCaravanLayer({ scene, sceneTime, sceneTint })
  /** 商队在不在场：在场就每帧摆姿态（呼吸 / 步态 / 火光） */
  let caravanVisible = false

  // —— 营地周围的居民：闲逛的走位与姿态在这一层，不写世界 ——
  const {
    setVillagers: applyVillagers,
    setGuests: applyGuests,
    setRoads: applyVillagerRoads,
    setStoneRoads: applyVillagerStoneRoads,
    setTiles: applyVillagerTiles,
    setProps: applyVillagerProps,
    setViewYaw: applyVillagerViewYaw,
    advance: advanceVillagers,
    villagerPoints: villagerPointsOf,
    setFestival: applyVillagerFestival,
    dispose: disposeVillagers,
  } = createVillagerLayer({ scene, sceneTint, tiles: liveTiles })
  applyVillagerViewYaw(rig.view.azimuth)
  const sheepPenLayers = new Map<
    number,
    { readonly pen: SheepPen; readonly layer: SheepPenLayer }
  >()

  const selection = createSelection({
    scene,
    rig,
    ringGeometry,
    villagerPoints: villagerPointsOf,
  })

  // —— 节庆装饰：盛办的灯笼与烟花，简办不挂 ——
  const festivalDecor = createFestivalDecor(scene, sceneTime, sceneTint, pixelsPerUnit)
  /** 上一次的节庆现值：每帧都传，没变就不再往下传（不然烟花计时一帧一帧清零） */
  let festivalAt: TileCoord | null = null
  let festivalGrand = false

  // —— 放置虚影：建成后的本体，整片染绿 / 红 ——
  const {
    applyBuildMode,
    refreshCoverage,
    setHover,
    clearHover,
    advanceEffects: advancePlacementEffects,
    isPlacing,
    dispose: disposePlacement,
  } = createPlacementLayer({
    scene,
    bandWorld,
    tiles: liveTiles,
    render,
    getSelected: () => selection.selectedCoord(),
    getZoom: () => rig.view.zoom,
    siteViews,
  })

  /** 当前显示的游戏时刻：同一时刻不重算；色调变了由 `advance` 统一重绘 */
  let shownSeconds = Number.NaN
  let dayDirty = false
  /** 日夜交替开关：关 = 定格白天（白天那一拍的色调不动） */
  let dayNightOn = true
  const DAYLIGHT: { readonly phase: 'day'; readonly progress: number } = { phase: 'day', progress: 0 }

  /** 把当前时刻的色调落到材质与清屏色上：白天清屏透明，夜里不透明 */
  const applyTime = (totalGameSeconds: number): void => {
    if (totalGameSeconds === shownSeconds) return
    shownSeconds = totalGameSeconds
    lastTotalSeconds = totalGameSeconds
    const moment = dayNightOn ? dayPhaseAt(totalGameSeconds) : DAYLIGHT
    dayTintAt(moment.phase, moment.progress, sceneTint.value)
    rockMaterial.color.copy(sceneTint.value)
    roadMaterial.color.copy(sceneTint.value)
    gridLines.innerMaterial.color.copy(GRID_LINE_COLOR).multiply(sceneTint.value)
    gridLines.boundaryMaterial.color.copy(MAP_BOUNDARY_COLOR).multiply(sceneTint.value)
    treeShadowMaterial.color.copy(TREE_SHADOW_BASE).multiply(sceneTint.value)
    rockShadowMaterial.color.copy(ROCK_SHADOW_BASE).multiply(sceneTint.value)
    const nightness = nightnessAt(moment.phase, moment.progress)
    setNightness(nightness)
    festivalDecor.setNightness(nightness)
    setCaravanNightness(nightness)
    renderer.setClearColor(NIGHT_SKY, nightness)
    animateCamps()
    dayDirty = true
  }

  // —— 云影：地块遮罩建一次；每次从晴天完整切到多云 / 雨天时重掷一套影子 ——
  /** 当前天气：`setMap` 重建天气层后原样回放 */
  let shownWeather: Weather = DEFAULT_WEATHER
  let weatherLayer = createWeatherLayer({ scene, frame: grid.frame, tiles: liveTiles, cells, seed: grid.seed })

  const notifyZoom = (): void => {
    terrainLayer.setZoom(rig.view.zoom)
    options.onZoomChange?.(rig.view.zoom)
  }

  /** 把当前显示的颜色落成新起点：过渡走完（t=1）或中途换季（t<1）都走这里 */
  const settleSeasonFade = (): void => {
    if (!fading) return
    const t = seasonBlend.value
    /** 逐顶点混到 `now` 里；t=1 就是整份换过去，t<1 是停在当前画面上 */
    const settleColors = (
      now: Float32BufferAttribute | null,
      next: Float32BufferAttribute | null,
    ): void => {
      if (now === null || next === null) return
      for (let index = 0; index < now.array.length; index++) {
        now.array[index] += (next.array[index]! - now.array[index]!) * t
      }
      now.needsUpdate = true
    }
    settleColors(ground.fillColorAttribute, ground.fillColorNext)
    for (const batch of treeBatches) {
      settleColors(batch.colors, batch.colorsNext)
    }
    terrainLayer.settle(t)
    if (ground.lakeGeometry !== null) {
      settleColors(
        ground.lakeGeometry.getAttribute('color') as Float32BufferAttribute,
        ground.lakeGeometry.getAttribute('colorNext') as Float32BufferAttribute,
      )
    }
    ground.lakePairFrom.value.lerpVectors(ground.lakePairFrom.value, ground.lakePairTo.value, t)
    ground.lakeFrozen.value = lakeFrozenFrom + (lakeFrozenTo - lakeFrozenFrom) * t
    fading = false
    seasonBlend.value = 0
  }

  /** 换季：只把「换之后」的顶点色重算出来，颜色按 `seasonBlend` 淡过去 */
  const startSeasonFade = (next: SeasonKind): void => {
    settleSeasonFade()
    season = next
    fading = true
    seasonBlend.value = 0
    ground.fillColorNext.array.set(ground.fillColors(landCells, next))
    ground.fillColorNext.needsUpdate = true
    for (const batch of treeBatches) {
      batch.colorsNext.array.set(collectTreeColors(batch.items, TREE_SEASON_COLORS[next]))
      batch.colorsNext.needsUpdate = true
    }
    terrainLayer.recolorNext(next)
    if (ground.lakeGeometry !== null) {
      const lakeColorNext = ground.lakeGeometry.getAttribute('colorNext') as Float32BufferAttribute
      lakeColorNext.array.set(ground.fillColors(waterCells, next))
      lakeColorNext.needsUpdate = true
    }
    ground.lakePairTo.value.set(...lakePairSum(next))
    lakeFrozenFrom = ground.lakeFrozen.value
    lakeFrozenTo = isFrozenSeason(next) ? 1 : 0
    render()
  }

  const resize = (): void => {
    const width = container.clientWidth
    const height = container.clientHeight
    // 尺寸还没出来就先不画
    if (width === 0 || height === 0) return
    // DPI 跨屏变化时同步像素比
    const pixelRatio = Math.min(window.devicePixelRatio, 2)
    if (renderer.getPixelRatio() !== pixelRatio) renderer.setPixelRatio(pixelRatio)
    renderer.setSize(width, height, false)
    rig.resize(width, height)
    render()
  }

  const canvas = renderer.domElement
  let mode: CameraMode = 'pan'
  /** 贴边滚屏开关：指针逐帧照它判要不要贴边平移 */
  let edgePanOn = false
  const pointer = createPointerController({
    canvas,
    rig,
    grid,
    tiles: liveTiles,
    edgePan: () => edgePanOn,
    mode: () => mode,
    isPlacing,
    setHover,
    clearHover,
    refreshCoverage,
    rebuildRings: selection.rebuildRings,
    cancelFly: selection.cancelFly,
    applyViewYaw: applyVillagerViewYaw,
    villagerPoints: villagerPointsOf,
    render,
    notifyZoom,
    onPlace: options.onPlace,
    onVillagerClick: options.onVillagerClick,
    onTileClick: options.onTileClick,
  })

  resize()
  notifyZoom()
  const observer = new ResizeObserver(resize)
  observer.observe(container)

  const stats = options.onStatsChange ? createStatsTicker(renderer, options.onStatsChange) : null

  return {
    setMode(next: CameraMode): void {
      mode = next
    },
    setSelected(coord: TileCoord | null): void {
      selection.place(coord)
      refreshCoverage()
      render()
    },
    setSelectedVillager(id: number | null): void {
      selection.selectVillager(id)
      render()
    },
    setFestival(at: TileCoord | null, grand: boolean, post: TileCoord | null): void {
      if (sameCoord(festivalAt, at) && grand === festivalGrand) return
      festivalAt = at
      festivalGrand = grand
      applyVillagerFestival(at, post)
      festivalDecor.setFestival(at === null ? null : tileCenter(at.col, at.row), grand)
      render()
    },
    flyToVillager: selection.flyToVillager,
    flyToTile: selection.flyToTile,
    anchorOf(coord: TileCoord): { x: number; y: number } {
      const center = tileCenter(coord.col, coord.row)
      const rect = canvas.getBoundingClientRect()
      const projected = new Vector3(center.x, BUBBLE_ANCHOR_Y, center.z).project(rig.camera)
      return {
        x: rect.left + ((projected.x + 1) / 2) * rect.width,
        y: rect.top + ((1 - projected.y) / 2) * rect.height,
      }
    },
    setSeason(next: SeasonKind): void {
      if (next === season && !fading) return
      startSeasonFade(next)
    },
    setTime(totalGameSeconds: number): void {
      applyTime(totalGameSeconds)
    },
    setSheepPens(pens: readonly SheepPen[]): void {
      const wanted = new Map(pens.map((pen) => [pen.parcel, pen]))
      let changed = false
      for (const [parcel, mounted] of [...sheepPenLayers]) {
        if (wanted.get(parcel) === mounted.pen) continue
        mounted.layer.dispose()
        sheepPenLayers.delete(parcel)
        changed = true
      }
      for (const [parcel, pen] of wanted) {
        if (sheepPenLayers.has(parcel)) continue
        const layer = createSheepPenLayer({ scene, sceneTint, pen })
        layer.advance(0, dayPhaseAt(lastTotalSeconds).phase !== 'night')
        sheepPenLayers.set(parcel, { pen, layer })
        changed = true
      }
      if (changed) render()
    },
    capture(): Promise<Blob | null> {
      render()
      const shot = document.createElement('canvas')
      shot.width = Math.round(canvas.clientWidth * window.devicePixelRatio)
      shot.height = Math.round(canvas.clientHeight * window.devicePixelRatio)
      const context = shot.getContext('2d')
      if (context === null) return Promise.resolve(null)
      context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--page-bg')
      context.fillRect(0, 0, shot.width, shot.height)
      context.drawImage(canvas, 0, 0, shot.width, shot.height)
      return new Promise((resolve) => shot.toBlob((blob) => resolve(blob), 'image/png'))
    },
    setSites(sites: readonly SiteOnIsland[]): void {
      if (applySites(sites)) {
        shownSites = sites
        refreshBlocked()
        roadYards = sites.map((site) => site.coord)
        rebuildRoads()
        animateCamps()
        refreshCoverage()
        render()
      }
    },
    setCaravan(view: CaravanOnIsland | null): void {
      caravanVisible = view !== null
      if (applyCaravan(view)) render()
    },
    setFields(fields: readonly FarmFieldView[]): void {
      if (applyFields(fields)) {
        shownFields = fields
        refreshBlocked()
        render()
      }
    },
    setProps(props: MapProps): void {
      // 居民层也要树表：砍树的人对着目标格里那棵树站
      applyVillagerProps(props)
      if (props === currentProps) return
      currentProps = props
      setTrees(props.trees)
      setRocks(props.rocks)
      setDeposits(props.deposits ?? [])
      render()
    },
    setSnow(next: SnowCoverStamp): void {
      if (
        next.level === currentSnow.level &&
        next.year === currentSnow.year &&
        next.seed === currentSnow.seed
      ) {
        return
      }
      currentSnow = next
      recolorSnow()
      terrainLayer.recolorNow(season, next.level)
      render()
    },
    setVillagers(
      villagers: readonly Villager[],
      spots: readonly HomeSpots[],
      out: boolean,
      sites: readonly WorkSite[],
    ): void {
      applyVillagers(villagers, spots, out, sites)
    },
    setGuests(guests: GuestScene | null, leaving = false): void {
      applyGuests(guests, leaving)
    },
    setRoads(roads: readonly RoadLink[]): void {
      applyRoads(roads)
      applyVillagerRoads(roads)
    },
    setStoneRoads(stone: boolean): void {
      if (stone === shownStoneRoads) return
      shownStoneRoads = stone
      rebuildRoads()
      applyVillagerStoneRoads(stone)
      render()
    },
    setTiles(next: TileMap): void {
      currentTiles = next
      applyVillagerTiles(liveTiles)
    },
    /** 整副换一张地图：地面 / 岸线 / 云影原地重建，镜头不动（扩展地图一片片长格子用） */
    setMap(nextGrid: MapShape, nextTiles: TileMap): void {
      ground.dispose()
      gridLines.dispose()
      mapGrid = nextGrid
      currentTiles = nextTiles
      rig.setExtent(shapeBounds(nextGrid))
      cells = nextGrid.cells
      waterCells = cells.filter(isWater)
      landCells = cells.filter((cell) => !isWater(cell))
      ground = createGroundLayer({
        scene,
        grid: mapGrid,
        tiles: liveTiles,
        landCells,
        waterCells,
        seasonBlend,
        sceneTint,
        sceneTime,
        reveal,
      })
      gridLines = createGridLines({
        scene,
        segments: buildEdgeSegments(
          nextGrid.frame.cols,
          nextGrid.frame.rows,
          insideLookup(nextGrid),
        ),
        reveal,
      })
      // 地形素材跟地面一起换一副：新带按当前季 / 雪量补色，LOD 阈值原样
      terrainLayer.dispose()
      terrainLayer = createTerrainLayer({
        scene,
        grid: mapGrid,
        tiles: liveTiles,
        cells,
        seasonBlend,
        sceneTint,
        sceneTime,
        frozen: ground.lakeFrozen,
      })
      terrainLayer.recolorNow(season, currentSnow.level)
      terrainLayer.setZoom(rig.view.zoom)
      refreshBlocked()
      // 云影遮罩 / 降水铺格都钉在建层那张图上：换图就重建天气层，天气原样回放
      weatherLayer.dispose()
      weatherLayer = createWeatherLayer({
        scene,
        frame: mapGrid.frame,
        tiles: liveTiles,
        cells,
        seed: mapGrid.seed,
      })
      weatherLayer.setWeather(shownWeather)
      applyVillagerTiles(liveTiles)
      // 新几何缺省是春 / 白天：按当前季与时刻重新上色
      ground.fillColorAttribute.array.set(ground.fillColors(landCells, season))
      ground.fillColorAttribute.needsUpdate = true
      ground.fillColorNext.array.set(ground.fillColors(landCells, season))
      ground.fillColorNext.needsUpdate = true
      if (ground.lakeGeometry !== null) {
        const color = ground.lakeGeometry.getAttribute('color') as Float32BufferAttribute
        const colorNext = ground.lakeGeometry.getAttribute('colorNext') as Float32BufferAttribute
        color.array.set(ground.fillColors(waterCells, season))
        color.needsUpdate = true
        colorNext.array.set(ground.fillColors(waterCells, season))
        colorNext.needsUpdate = true
        ground.lakePairFrom.value.set(...lakePairSum(season))
        ground.lakePairTo.value.set(...lakePairSum(season))
      }
      const frozen = isFrozenSeason(season) ? 1 : 0
      ground.lakeFrozen.value = frozen
      lakeFrozenFrom = frozen
      lakeFrozenTo = frozen
      if (!Number.isNaN(shownSeconds)) {
        shownSeconds = Number.NaN
        applyTime(lastTotalSeconds)
      }
      render()
    },
    setReveal(t: number): void {
      if (reveal === undefined) return
      reveal.progress.value = t
      render()
    },
    setRevealOf(revealOf: (x: number, z: number) => number): void {
      reveal?.setOrderOf(revealOf)
    },
    setBuildMode(mode: BuildMode | null): void {
      applyBuildMode(mode)
    },
    setWeather(next: Weather): void {
      shownWeather = next
      weatherLayer.setWeather(next)
      render()
    },
    setDayNight(enabled: boolean): void {
      if (enabled === dayNightOn) return
      dayNightOn = enabled
      shownSeconds = Number.NaN
      applyTime(lastTotalSeconds)
      render()
    },
    setTerrainSurface(enabled: boolean): void {
      terrainLayer.setEnabled(enabled)
      render()
    },
    setEdgePan(enabled: boolean): void {
      edgePanOn = enabled
    },
    advance(scaledSeconds: number, realSeconds: number): void {
      const { cloudActive, rainActive, snowActive } = weatherLayer.advance(scaledSeconds, realSeconds)
      const propsActive =
        (currentProps.trees.length > 0 || waterCells.length > 0) && scaledSeconds > 0
      const campsActive = siteViews.size > 0 && scaledSeconds > 0
      const villagersActive = advanceVillagers(scaledSeconds)
      const fieldsActive = fieldsActiveOf() && scaledSeconds > 0
      const caravanActive = caravanVisible && scaledSeconds > 0
      const terrainActive = terrainLayer.visible && scaledSeconds > 0
      const terrainFadeActive = terrainLayer.advance(realSeconds)
      const sheepAwake = dayPhaseAt(lastTotalSeconds).phase !== 'night'
      let sheepActive = false
      for (const mounted of sheepPenLayers.values()) {
        if (mounted.layer.advance(scaledSeconds, sheepAwake)) sheepActive = true
      }
      if (propsActive || campsActive || fieldsActive || caravanActive || terrainActive)
        sceneTime.value += scaledSeconds
      if (siteViews.size > 0) animateCamps(realSeconds)
      if (caravanVisible) stepCaravan()
      // 瞬时效果（彩花 / 尘土 / 弹跳 / 虚影抖动）：现实秒，暂停也播完；两边都要推到，不能短路
      const siteEffectsActive = advanceSiteEffects(realSeconds)
      const festivalActive = festivalDecor.advance(realSeconds)
      const placementEffectsActive = advancePlacementEffects(realSeconds)
      const effectsActive = siteEffectsActive || placementEffectsActive
      // 换季按现实秒淡：暂停时也要走完
      let seasonActive = false
      if (fading) {
        seasonBlend.value = Math.min(1, seasonBlend.value + realSeconds / SEASON_FADE_SECONDS)
        ground.lakeFrozen.value = lakeFrozenFrom + (lakeFrozenTo - lakeFrozenFrom) * seasonBlend.value
        seasonActive = true
        if (seasonBlend.value >= 1) settleSeasonFade()
      }
      const edgePanned = pointer.advance(realSeconds)
      const flying = selection.advance(realSeconds)
      if (
        edgePanned ||
        propsActive ||
        campsActive ||
        villagersActive ||
        sheepActive ||
        fieldsActive ||
        caravanActive ||
        terrainActive ||
        terrainFadeActive ||
        cloudActive ||
        rainActive ||
        snowActive ||
        seasonActive ||
        effectsActive ||
        festivalActive ||
        flying ||
        dayDirty
      ) {
        render()
      }
      dayDirty = false
    },
    resetView(): void {
      selection.cancelFly()
      rig.reset()
      applyVillagerViewYaw(rig.view.azimuth)
      selection.rebuildRings()
      refreshCoverage()
      render()
      notifyZoom()
    },
    dispose(): void {
      disposeFields()
      stats?.dispose()
      observer.disconnect()
      pointer.dispose()
      canvas.remove()
      disposeSites()
      festivalDecor.dispose()
      disposeVillagers()
      roadMesh.geometry.dispose()
      roadMaterial.dispose()
      disposePlacement()
      gridLines.dispose()
      selection.dispose()
      ground.dispose()
      terrainLayer.dispose()
      disposeProps()
      disposeCaravan()
      for (const mounted of sheepPenLayers.values()) mounted.layer.dispose()
      sheepPenLayers.clear()
      weatherLayer.dispose()
      void renderer.dispose()
    },
  }
}
