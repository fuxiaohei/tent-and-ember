/**
 * 六边形地图场景：地面 / 岸线 / 地形素材 / 树石 / 网格线 / 云影降水一次搭好，
 * 外面只调时刻、季节、天气与积雪的同步接口。lite 只有地图展示，没有世界。
 */
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  Scene,
  WebGPURenderer,
} from 'three/webgpu'
import { uniform } from 'three/tsl'
import { HEX_SIZE, tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import { buildEdgeSegments } from '@src/game/core/hex/grid'
import { insideLookup, shapeBounds, type MapShape } from '@src/game/core/hex/mapShape'
import type { MapProps } from '@src/game/core/hex/props'
import type { SheepPen } from '@src/game/core/hex/sheepPen'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import type { TileMap } from '@src/game/core/hex/tiles'
import { dayPhaseAt } from '@src/game/core/dayPhase'
import {
  DEFAULT_SEASON,
  SEASON_FADE_SECONDS,
  isFrozenSeason,
  type SeasonKind,
} from '@src/game/core/season'
import type { Weather } from '@src/game/core/weather'
import { CameraRig } from '@src/game/render/cameraRig'
import { ROCK_SHADOW_COLOR } from '@src/game/models/nature/rockModel'
import { lakePairSum } from '@src/game/render/terrainPalette'
import { NIGHT_SKY, dayTintAt, nightnessAt } from '@src/game/render/dayTint'
import { createSceneTint, createSeasonBlend } from '@src/game/render/treeMaterial'
import { TREE_SEASON_COLORS } from '@src/game/render/treeSeasons'
import type { SnowCoverStamp } from '@src/game/core/snowCover'
import { TREE_SHADOW_COLOR, collectTreeColors } from '@src/game/models/nature/treeModel'
import { createGroundLayer } from '@src/game/render/sceneGround'
import { createTerrainLayer, settlePair } from '@src/game/render/sceneTerrain'
import {
  createGridLines,
  GRID_LINE_COLOR,
  MAP_BOUNDARY_COLOR,
  hexRingPositions,
} from '@src/game/render/sceneGridLines'
import { createPointerController } from '@src/game/render/scenePointer'
import type { CameraMode } from '@src/game/render/scenePointer'
import { createSelection } from '@src/game/render/sceneSelection'
import { createStatsTicker } from '@src/game/render/sceneStats'
import type { SceneStats } from '@src/game/render/sceneStats'
import { createPropLayer } from '@src/game/render/sceneProps'
import { createCloudLayer } from '@src/game/render/sceneClouds'
import { createFogLayer } from '@src/game/render/sceneFog'
import { createWeatherLayer } from '@src/game/render/sceneWeather'
import { createSheepPenLayer, type SheepPenLayer } from '@src/game/render/sceneSheepPen'
import { GATHER_RANGE_TILES } from '@src/game/core/balance'
import { coverageCells } from '@src/game/core/hex/coverage'
import type { RoadLink } from '@src/game/core/hex/roads'
import { buildRoadBatch } from '@src/game/models/nature/roadModel'
import { createBuildingLayer, type BuildingPose } from '@src/game/render/sceneBuildings'
import { createVillagerLayer, type VillagerPose } from '@src/game/render/sceneVillagers'

/** 线色与影色按昼夜色调乘：白天是原色，夜里一起压暗 */
const TREE_SHADOW_BASE = new Color(TREE_SHADOW_COLOR)
const ROCK_SHADOW_BASE = new Color(ROCK_SHADOW_COLOR)

/** 六边形的对边宽度（世界单位） */
const TILE_WIDTH = Math.sqrt(3) * HEX_SIZE
/** 1× 时一格的对边宽度折合多少 CSS 像素 */
const TILE_WIDTH_PX = 70
/** 1× 时一个世界单位占多少 CSS 像素 */
const PIXELS_PER_UNIT = TILE_WIDTH_PX / TILE_WIDTH

export type { CameraMode } from '@src/game/render/scenePointer'

export interface HexGridSceneOptions {
  /** 地图形状 */
  readonly grid: MapShape
  /** 坐标 → 格子信息：地形色与拾取都读它 */
  readonly tiles: TileMap
  /** 树与石头的位置 */
  readonly props: MapProps
  /** 营地那一格：帐篷摆它心上 */
  readonly camp: TileCoord
  /** 积雪上下文：缺省无雪 */
  readonly snow?: SnowCoverStamp
  /** 点击地块时回调；`null` 表示点到空白 */
  onTileClick?: (coord: TileCoord | null) => void
  /** 缩放倍数变了（滚轮 / 复原）时通知页面刷读数 */
  onZoomChange?: (zoom: number) => void
  /** 每秒一次：fps 与绘制量 */
  onStatsChange?: (stats: SceneStats) => void
  /** 平移不设边界 */
  readonly freePan?: boolean
  /** 起始扩大档：0 = 只露起始窗，更大档当已解锁（缺省 0） */
  readonly tier?: number
}

export interface HexGridScene {
  /** 切拖拽模式：平移或旋转 */
  setMode(mode: CameraMode): void
  /** 选中格描边；`null` 收起 */
  setSelected(coord: TileCoord | null): void
  /** 镜头平滑挪到这一格中心 */
  flyToTile(coord: TileCoord): void
  /** 切季节：地面与树冠按当季重算顶点色 */
  setSeason(season: SeasonKind): void
  /** 同步游戏时刻：地面、湖面、线与天色按清晨 / 白天 / 黄昏 / 夜晚上色 */
  setTime(totalGameSeconds: number): void
  /** 拍照：先渲当帧，再把画布合进页面底色的 PNG；读不出回 `null` */
  capture(): Promise<Blob | null>
  /** 同步树与石头 */
  setProps(props: MapProps): void
  /** 同步羊圈：雾 / 云盖住的不画，露出后才挂 */
  setSheepPens(pens: readonly SheepPen[]): void
  /** 同步村民：目标格变了就走过去 / 走回来 */
  setVillagers(list: readonly VillagerPose[]): void
  /** 同步建筑：成形的按格摆件 */
  setBuildings(list: readonly BuildingPose[]): void
  /** 采集范围圈：选中锚点画范围虚线外沿；`null` 收起 */
  setCoverage(center: TileCoord | null): void
  /** 同步路网：路段变了重铺泥痕；`yards` 是有建筑的格（路不铺进院子） */
  setRoads(links: readonly RoadLink[], yards: readonly TileCoord[]): void
  /** 同步积雪上下文：雪量变了逐件重上色（直切，布局与 draw call 不变） */
  setSnow(next: SnowCoverStamp): void
  /** 切天气：非晴天云影淡入，晴天淡出；每次从晴天完整切回来换一套影子 */
  setWeather(weather: Weather): void
  /** 日夜交替：关 = 定格白天；开立刻回到当前时刻该有的日夜 */
  setDayNight(enabled: boolean): void
  /** 地形素材：关 = 地表回平色填色；开 = 草叶小花的地表（镜头 LOD 照旧） */
  setTerrainSurface(enabled: boolean): void
  /** 贴边滚屏：指针贴近画布四边时逐帧平移镜头 */
  setEdgePan(enabled: boolean): void
  /** 推进树摆与云；`scaledSeconds` 跟倍率，`realSeconds` 给云影淡入淡出 */
  advance(scaledSeconds: number, realSeconds: number): void
  /** 扩大一档：这圈雾上飘散开，雾底的树重新长出来 */
  openRing(tier: number): void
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
  let currentTiles = options.tiles
  /** 当前积雪上下文：场景按它逐件挑盖雪的件 */
  let currentSnow: SnowCoverStamp = options.snow ?? { seed: grid.seed, year: 0, level: 0 }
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

  // —— 地面与岸线 ——
  const cells = grid.cells
  /** 水格单独一张 mesh：湖面要挂波光与翻色属性，地面那层不掺和 */
  const isWater = (cell: TileCoord): boolean => isWaterTerrain(liveTiles.get(cell)?.terrain)
  const waterCells = cells.filter(isWater)
  const landCells = cells.filter((cell) => !isWater(cell))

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

  const ground = createGroundLayer({
    scene,
    grid,
    tiles: liveTiles,
    landCells,
    waterCells,
    seasonBlend,
    sceneTint,
    sceneTime,
  })
  // —— 地形素材：平铺地表 + 草叶花头，压在填色之上；镜头 LOD 两道（缩放阈值 + 带剔除）——
  const terrainLayer = createTerrainLayer({
    scene,
    grid,
    tiles: liveTiles,
    cells,
    seasonBlend,
    sceneTint,
    sceneTime,
    frozen: ground.lakeFrozen,
  })
  terrainLayer.recolorNow(season, currentSnow.level)
  const gridLines = createGridLines({
    scene,
    segments: buildEdgeSegments(grid.frame.cols, grid.frame.rows, insideLookup(grid)),
  })
  /** 当前时刻缓存 */
  let lastTotalSeconds = 0

  // —— 云海：地图外一圈密、越远越大的云团，把背景铺满 ——
  const clouds = createCloudLayer({ scene, grid, sceneTint })
  // —— 雾：还没露出的扩大环盖在低雾里，扩大的时候这圈雾散开 ——
  const fog = createFogLayer({
    scene,
    seed: grid.seed,
    tier: options.tier ?? 0,
    sceneTint,
  })
  /** 云和雾盖住的树不画（树会戳出云面）；石头与矿很矮，藏在云影里照画，石面才不空 */
  const hidden = (item: { readonly x: number; readonly z: number }): boolean =>
    clouds.hides(item.x, item.z) || fog.hides(item.x, item.z)

  // —— 树与石头：给位置，这里批量合成；整片林子 / 整片石滩各占一两个 draw call ——
  const {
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
    props: {
      trees: currentProps.trees.filter((tree) => !hidden(tree)),
      rocks: currentProps.rocks,
      deposits: currentProps.deposits ?? [],
    },
    sceneTime,
    sceneTint,
    seasonBlend,
    season: () => season,
    snow: () => currentSnow,
  })

  // —— 羊圈：雾 / 云盖住的不画，露出后才挂；羊群走位与动作跟着场景时钟走 ——
  let currentPens: readonly SheepPen[] = []
  const penLayers = new Map<SheepPen, SheepPenLayer>()
  const applySheepPens = (pens: readonly SheepPen[]): void => {
    currentPens = pens
    const wanted = pens.filter((pen) => !hidden(tileCenter(pen.center.col, pen.center.row)))
    let changed = false
    for (const [pen, layer] of [...penLayers]) {
      if (wanted.includes(pen)) continue
      layer.dispose()
      penLayers.delete(pen)
      changed = true
    }
    for (const pen of wanted) {
      if (penLayers.has(pen)) continue
      const layer = createSheepPenLayer({ scene, sceneTint, pen })
      layer.advance(0, sheepAwake())
      penLayers.set(pen, layer)
      changed = true
    }
    if (changed) render()
  }

  const selection = createSelection({ scene, rig, ringGeometry, bandWorld })

  // —— 村民：营地与工位之间走位，姿态跟场景钟；走路先走路上 ——
  const villagerLayer = createVillagerLayer({
    scene,
    sceneTint,
    sceneTime,
    tiles: liveTiles,
    camp: options.camp,
    roads: () => shownRoads,
  })
  // —— 建筑：成形的建成件按格摆一份 ——
  const buildingLayer = createBuildingLayer({ scene, sceneTint, sceneTime })

  // —— 土路：路格相邻就撒一串泥痕；路网或院子换了才重铺 ——
  const roadMaterial = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide })
  const roadMesh = new Mesh(new BufferGeometry(), roadMaterial)
  roadMesh.visible = false
  scene.add(roadMesh)
  let shownRoads: readonly RoadLink[] = []
  /** 有建筑的格：路修到院子边上就停，不铺进院子里 */
  let shownYards: readonly TileCoord[] = []

  /** 当前显示的游戏时刻：同一时刻不重算；色调变了由 `advance` 统一重绘 */
  let shownSeconds = Number.NaN
  let dayDirty = false
  /** 日夜交替开关：关 = 定格白天（白天那一拍的色调不动） */
  let dayNightOn = true
  const DAYLIGHT: { readonly phase: 'day'; readonly progress: number } = { phase: 'day', progress: 0 }

  /** 羊醒着：定格白天就永远醒着，否则看当前时刻是不是夜里 */
  const sheepAwake = (): boolean => !dayNightOn || dayPhaseAt(lastTotalSeconds).phase !== 'night'

  /** 把当前时刻的色调落到材质与清屏色上：白天清屏透明，夜里不透明 */
  const applyTime = (totalGameSeconds: number): void => {
    if (totalGameSeconds === shownSeconds) return
    shownSeconds = totalGameSeconds
    lastTotalSeconds = totalGameSeconds
    const moment = dayNightOn ? dayPhaseAt(totalGameSeconds) : DAYLIGHT
    const nightness = nightnessAt(moment.phase, moment.progress)
    dayTintAt(moment.phase, moment.progress, sceneTint.value)
    rockMaterial.color.copy(sceneTint.value)
    clouds.material.color.copy(sceneTint.value)
    for (const material of fog.materials) material.color.copy(sceneTint.value)
    gridLines.innerMaterial.color.copy(GRID_LINE_COLOR).multiply(sceneTint.value)
    gridLines.boundaryMaterial.color.copy(MAP_BOUNDARY_COLOR).multiply(sceneTint.value)
    treeShadowMaterial.color.copy(TREE_SHADOW_BASE).multiply(sceneTint.value)
    rockShadowMaterial.color.copy(ROCK_SHADOW_BASE).multiply(sceneTint.value)
    villagerLayer.setNight(nightness)
    buildingLayer.setNight(nightness)
    renderer.setClearColor(NIGHT_SKY, nightness)
    dayDirty = true
  }

  // —— 云影：地块遮罩建一次；每次从晴天完整切到多云 / 雨天时重掷一套影子 ——
  const weatherLayer = createWeatherLayer({
    scene,
    frame: grid.frame,
    tiles: liveTiles,
    cells,
    seed: grid.seed,
  })

  const notifyZoom = (): void => {
    terrainLayer.setZoom(rig.view.zoom)
    options.onZoomChange?.(rig.view.zoom)
  }

  /** 冰封程度按过渡进度落到 uniform */
  const applyLakeFrozen = (t: number): void => {
    ground.lakeFrozen.value = lakeFrozenFrom + (lakeFrozenTo - lakeFrozenFrom) * t
  }

  /** 把当前显示的颜色落成新起点：过渡走完（t=1）或中途换季（t<1）都走这里 */
  const settleSeasonFade = (): void => {
    if (!fading) return
    const t = seasonBlend.value
    // 逐顶点混到 `now` 里；t=1 就是整份换过去，t<1 是停在当前画面上
    settlePair(ground.fillColorAttribute, ground.fillColorNext, t)
    for (const batch of treeBatches) {
      settlePair(batch.colors, batch.colorsNext, t)
    }
    terrainLayer.settle(t)
    if (ground.lakeGeometry !== null) {
      settlePair(
        ground.lakeGeometry.getAttribute('color')!,
        ground.lakeGeometry.getAttribute('colorNext')!,
        t,
      )
    }
    ground.lakePairFrom.value.lerpVectors(ground.lakePairFrom.value, ground.lakePairTo.value, t)
    applyLakeFrozen(t)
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
    rebuildRings: selection.rebuildRings,
    cancelFly: selection.cancelFly,
    render,
    notifyZoom,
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
      render()
    },
    flyToTile: selection.flyToTile,
    setSeason(next: SeasonKind): void {
      if (next === season && !fading) return
      startSeasonFade(next)
    },
    setTime(totalGameSeconds: number): void {
      applyTime(totalGameSeconds)
    },
    capture(): Promise<Blob | null> {
      render()
      const shot = document.createElement('canvas')
      shot.width = Math.round(canvas.clientWidth * renderer.getPixelRatio())
      shot.height = Math.round(canvas.clientHeight * renderer.getPixelRatio())
      const context = shot.getContext('2d')
      if (context === null) return Promise.resolve(null)
      context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--page-bg')
      context.fillRect(0, 0, shot.width, shot.height)
      context.drawImage(canvas, 0, 0, shot.width, shot.height)
      return new Promise((resolve) => shot.toBlob((blob) => resolve(blob), 'image/png'))
    },
    setProps(props: MapProps): void {
      if (props === currentProps) return
      currentProps = props
      setTrees(props.trees.filter((tree) => !hidden(tree)))
      setRocks(props.rocks)
      setDeposits(props.deposits ?? [])
      render()
    },
    setSheepPens(pens: readonly SheepPen[]): void {
      if (pens === currentPens) return
      applySheepPens(pens)
    },
    setVillagers(list: readonly VillagerPose[]): void {
      villagerLayer.setVillagers(list)
      render()
    },
    setBuildings(list: readonly BuildingPose[]): void {
      buildingLayer.setBuildings(list)
      render()
    },
    setCoverage(center: TileCoord | null): void {
      selection.setCoverage(
        center === null ? null : coverageCells(center, GATHER_RANGE_TILES, liveTiles),
      )
      render()
    },
    setRoads(links: readonly RoadLink[], yards: readonly TileCoord[]): void {
      if (links === shownRoads && yards === shownYards) return
      shownRoads = links
      shownYards = yards
      roadMesh.geometry.dispose()
      roadMesh.geometry = buildRoadBatch(shownRoads, shownYards, grid.seed)
      roadMesh.visible = shownRoads.length > 0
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
    setWeather(next: Weather): void {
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
      const propsActive = (currentProps.trees.length > 0 || waterCells.length > 0) && scaledSeconds > 0
      const terrainActive = terrainLayer.visible && scaledSeconds > 0
      const terrainFadeActive = terrainLayer.advance(realSeconds)
      let sheepActive = false
      for (const layer of penLayers.values()) {
        if (layer.advance(scaledSeconds, sheepAwake())) sheepActive = true
      }
      const villagersActive = villagerLayer.advance(scaledSeconds)
      if (propsActive || terrainActive) sceneTime.value += scaledSeconds
      // 换季按现实秒淡：暂停时也要走完
      let seasonActive = false
      if (fading) {
        seasonBlend.value = Math.min(1, seasonBlend.value + realSeconds / SEASON_FADE_SECONDS)
        applyLakeFrozen(seasonBlend.value)
        seasonActive = true
        if (seasonBlend.value >= 1) settleSeasonFade()
      }
      const edgePanned = pointer.advance(realSeconds)
      const flying = selection.advance(realSeconds)
      const cloudsActive = clouds.advance(scaledSeconds)
      const fogActive = fog.advance(scaledSeconds, realSeconds)
      if (
        edgePanned ||
        cloudsActive ||
        fogActive ||
        propsActive ||
        sheepActive ||
        villagersActive ||
        terrainActive ||
        terrainFadeActive ||
        cloudActive ||
        rainActive ||
        snowActive ||
        seasonActive ||
        flying ||
        dayDirty
      ) {
        render()
      }
      dayDirty = false
    },
    openRing(tier: number): void {
      fog.openRing(tier)
      // 雾底的树重新长出来
      setTrees(currentProps.trees.filter((tree) => !hidden(tree)))
      // 雾底的羊圈才挂出来
      applySheepPens(currentPens)
      render()
    },
    resetView(): void {
      selection.cancelFly()
      rig.reset()
      render()
      notifyZoom()
    },
    dispose(): void {
      stats?.dispose()
      observer.disconnect()
      pointer.dispose()
      canvas.remove()
      gridLines.dispose()
      selection.dispose()
      ground.dispose()
      terrainLayer.dispose()
      disposeProps()
      for (const layer of penLayers.values()) layer.dispose()
      penLayers.clear()
      villagerLayer.dispose()
      buildingLayer.dispose()
      roadMesh.geometry.dispose()
      roadMaterial.dispose()
      clouds.dispose()
      fog.dispose()
      weatherLayer.dispose()
      void renderer.dispose()
    },
  }
}
