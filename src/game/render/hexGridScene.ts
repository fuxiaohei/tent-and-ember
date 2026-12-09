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
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Plane,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu'
import { uniform } from 'three/tsl'
import {
  HEX_CORNERS,
  HEX_SIZE,
  sameCoord,
  tileAtFramePoint,
  tileCenter,
  type HexPoint,
  type TileCoord,
} from '@src/game/core/hex/coords'
import { buildEdgeSegments } from '@src/game/core/hex/grid'
import { type PlaceableBuilding, type SiteStage } from '@src/game/core/construction'
import type { BuildingId } from '@src/game/core/hex/specimens'
import { insideLookup, shapeBounds, type MapShape } from '@src/game/core/hex/mapShape'
import type { MapProps } from '@src/game/core/hex/props'
import { pickVillagerAt, type HomeSpots, type Villager } from '@src/game/core/villagers'
import type { FarmFieldView } from '@src/game/core/farm'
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
import type { RoadLink } from '@src/game/core/hex/roads'
import { buildRoadBatch } from '@src/game/models/nature/roadModel'
import { CameraRig } from '@src/game/render/cameraRig'
import { createFestivalDecor } from '@src/game/render/sceneFestival'
import { LINE_LAYER_Y } from '@src/game/models/layers'
import { ROCK_SHADOW_COLOR } from '@src/game/models/nature/rockModel'
import { lakePairSum } from '@src/game/render/terrainPalette'
import { NIGHT_SKY, dayTintAt, nightnessAt } from '@src/game/render/dayTint'
import { createSceneTint, createSeasonBlend } from '@src/game/render/treeMaterial'
import { TREE_SEASON_COLORS } from '@src/game/render/treeSeasons'
import { TREE_SHADOW_COLOR, collectTreeColors } from '@src/game/models/nature/treeModel'
import { createGroundLayer } from '@src/game/render/sceneGround'
import { createPropLayer } from '@src/game/render/sceneProps'
import { createSiteLayer } from '@src/game/render/sceneSites'
import { createCaravanLayer, type CaravanOnIsland } from '@src/game/render/sceneCaravan'
import { createFieldLayer } from '@src/game/render/sceneFields'
import { createVillagerLayer, type GuestScene, type WorkSite } from '@src/game/render/sceneVillagers'
import { createPlacementLayer } from '@src/game/render/scenePlacement'
import { createWeatherLayer } from '@src/game/render/sceneWeather'

/** 内部网格线（zinc-200） */
const GRID_LINE = '#e4e4e7'
/** 地块轮廓（zinc-400） */
const MAP_BOUNDARY = '#a1a1aa'
/** 线色与影色按昼夜色调乘：白天是原色，夜里一起压暗 */
const GRID_LINE_COLOR = new Color(GRID_LINE)
const MAP_BOUNDARY_COLOR = new Color(MAP_BOUNDARY)
const TREE_SHADOW_BASE = new Color(TREE_SHADOW_COLOR)
const ROCK_SHADOW_BASE = new Color(ROCK_SHADOW_COLOR)
/** 选中格描边（slate-400） */
const SELECTED_COLOR = '#94a3b8'
/** 提示气泡的锚点高度：格心正上方，高过营地旗杆 */
const BUBBLE_ANCHOR_Y = 1.25
/** 描边宽度按屏幕像素定，缩放时粗细不变 */
const SELECTED_BAND_PX = 3
/** 描边压在网格线之上 */
const SELECTED_Y = 0.022

/** 六边形的对边宽度（世界单位） */
const TILE_WIDTH = Math.sqrt(3) * HEX_SIZE
/** 1× 时一格的对边宽度折合多少 CSS 像素 */
const TILE_WIDTH_PX = 70
/** 1× 时一个世界单位占多少 CSS 像素 */
const PIXELS_PER_UNIT = TILE_WIDTH_PX / TILE_WIDTH
/** 指针移动不超过这个像素数仍算点击 */
const DRAG_THRESHOLD_PX = 4
/** 点小人的命中半径（像素）：脚底投影点离指针这么近才算点中 */
const VILLAGER_PICK_PX = 18

export type CameraMode = 'pan' | 'rotate'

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
  /** 已在动工：岗位满员且到岗时刻已到 */
  readonly working: boolean
  /** 生产建筑暂停 */
  readonly paused: boolean
  /** 现在在不在这一座的工作时段里：工人出没按它 */
  readonly workNow: boolean
}

/** 每秒报一次的调试读数 */
export interface SceneStats {
  readonly fps: number
  readonly triangles: number
  readonly drawCalls: number
}

export interface HexGridSceneOptions {
  /** 地图形状：由世界快照给 */
  readonly grid: MapShape
  /** 坐标 → 格子信息：地形色与拾取都读它 */
  readonly tiles: TileMap
  /** 树与石头的位置：由世界快照给 */
  readonly props: MapProps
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
  /** 同步格子表：砍树 / 采石后可走范围会变，居民层的路线兜底读新表 */
  setTiles(tiles: TileMap): void
  /** 进出放置模式：虚影跟着悬停格画 */
  setBuildMode(mode: BuildMode | null): void
  /** 某一格在页面上的屏幕位置（提示气泡用） */
  anchorOf(coord: TileCoord): { readonly x: number; readonly y: number }
  /** 切天气：非晴天云影淡入，晴天淡出；每次从晴天完整切回来换一套影子 */
  setWeather(weather: Weather): void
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
function hexRingPositions(band: number, y: number): number[] {
  const halfBand = band / 2 / Math.cos(Math.PI / 6)
  const radiusOf = (scale: number): HexPoint[] =>
    HEX_CORNERS.map((corner) => ({ x: corner.x * scale, z: corner.z * scale }))
  const outer = radiusOf((HEX_SIZE + halfBand) / HEX_SIZE)
  const inner = radiusOf((HEX_SIZE - halfBand) / HEX_SIZE)

  const positions: number[] = []
  for (let corner = 0; corner < 6; corner++) {
    const next = (corner + 1) % 6
    const a = outer[corner]!
    const b = outer[next]!
    const c = inner[next]!
    const d = inner[corner]!
    positions.push(a.x, y, a.z, b.x, y, b.z, c.x, y, c.z)
    positions.push(a.x, y, a.z, c.x, y, c.z, d.x, y, d.z)
  }
  return positions
}

/** 在容器里建网格场景 */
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
  const { grid, tiles } = options
  /** 树会随采伐变少：每次拿到新的一份就重画整片林子 */
  let currentProps = options.props
  const rig = new CameraRig(shapeBounds(grid), PIXELS_PER_UNIT)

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

  const isInside = insideLookup(grid)
  const segments = buildEdgeSegments(grid.frame.cols, grid.frame.rows, isInside)
  const cells = grid.cells
  /** 水格单独一张 mesh：湖面要挂波光与翻色属性，地面那层不掺和 */
  const isWater = (cell: TileCoord): boolean => isWaterTerrain(tiles.get(cell)?.terrain)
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

  const {
    fillColors,
    fillColorAttribute,
    fillColorNext,
    lakeGeometry,
    lakePairFrom,
    lakePairTo,
    lakeFrozen,
    dispose: disposeGround,
  } = createGroundLayer({ scene, grid, tiles, landCells, waterCells, seasonBlend, sceneTint, sceneTime })

  /** 一组线段（每条边 4 个数：x1, z1, x2, z2）→ 挂在场景里的线段 */
  const addLines = (lines: readonly number[], material: LineBasicMaterial): LineSegments => {
    const positions: number[] = []
    for (let index = 0; index < lines.length; index += 4) {
      positions.push(
        lines[index]!,
        LINE_LAYER_Y,
        lines[index + 1]!,
        lines[index + 2]!,
        LINE_LAYER_Y,
        lines[index + 3]!,
      )
    }
    const geometry = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(positions, 3),
    )
    const object = new LineSegments(geometry, material)
    scene.add(object)
    return object
  }
  // 单独留引用：`object.material` 是 `Material | Material[]`，不好 dispose
  const innerMaterial = new LineBasicMaterial({ color: GRID_LINE })
  const boundaryMaterial = new LineBasicMaterial({ color: MAP_BOUNDARY })
  const innerLines = addLines(segments.inner, innerMaterial)
  const boundaryLines = addLines(segments.boundary, boundaryMaterial)

  // 选中格 / 选中人各一圈描边：只描边不铺底色；几何体在原点建一份，跟着谁就挪到谁脚下
  const selectedMaterial = new MeshBasicMaterial({ color: SELECTED_COLOR, side: DoubleSide })
  const selectedRing = new Mesh(
    ringGeometry(SELECTED_BAND_PX, SELECTED_Y),
    selectedMaterial,
  )
  selectedRing.visible = false
  scene.add(selectedRing)
  const villagerRing = new Mesh(
    ringGeometry(SELECTED_BAND_PX, SELECTED_Y),
    selectedMaterial,
  )
  villagerRing.visible = false
  scene.add(villagerRing)
  /** 选中格：覆盖范围跟着它走 */
  let selectedCoord: TileCoord | null = null
  /** 选中的人：人圈跟着他走；与选中格并存 */
  let selectedVillagerId: number | null = null

  // —— 树与石头：世界给位置，这里批量合成；整片林子 / 院树 / 整片石滩各一个 draw call ——
  const {
    drawYardTrees,
    dropYardTrees,
    setTrees,
    setRocks,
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
  })

  // —— 土路：路格相邻就撒一串泥痕；路格或院子换了才重铺 ——
  const roadMaterial = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide })
  const roadMesh = new Mesh(new BufferGeometry(), roadMaterial)
  roadMesh.visible = false
  scene.add(roadMesh)
  let shownRoads: readonly RoadLink[] | null = null
  /** 有建筑的格：路修到院子边上就停，不铺进院子里 */
  let roadYards: readonly TileCoord[] = []

  const rebuildRoads = (): void => {
    roadMesh.geometry.dispose()
    roadMesh.geometry = buildRoadBatch(shownRoads ?? [], roadYards, grid.seed)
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
    setTiles: applyVillagerTiles,
    setProps: applyVillagerProps,
    setViewYaw: applyVillagerViewYaw,
    advance: advanceVillagers,
    villagerPoints: villagerPointsOf,
    setFestival: applyVillagerFestival,
    dispose: disposeVillagers,
  } = createVillagerLayer({ scene, sceneTint, tiles })
  applyVillagerViewYaw(rig.view.azimuth)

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
    tiles,
    render,
    getSelected: () => selectedCoord,
    getZoom: () => rig.view.zoom,
    siteViews,
  })

  /** 当前显示的游戏时刻：同一时刻不重算；色调变了由 `advance` 统一重绘 */
  let shownSeconds = Number.NaN
  let dayDirty = false

  /** 把当前时刻的色调落到材质与清屏色上：白天清屏透明，夜里不透明 */
  const applyTime = (totalGameSeconds: number): void => {
    if (totalGameSeconds === shownSeconds) return
    shownSeconds = totalGameSeconds
    const moment = dayPhaseAt(totalGameSeconds)
    dayTintAt(moment.phase, moment.progress, sceneTint.value)
    rockMaterial.color.copy(sceneTint.value)
    roadMaterial.color.copy(sceneTint.value)
    innerMaterial.color.copy(GRID_LINE_COLOR).multiply(sceneTint.value)
    boundaryMaterial.color.copy(MAP_BOUNDARY_COLOR).multiply(sceneTint.value)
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
  const {
    setWeather: setWeatherState,
    advance: advanceWeather,
    dispose: disposeWeather,
  } = createWeatherLayer({ scene, frame: grid.frame, tiles, cells, seed: grid.seed })

  const notifyZoom = (): void => options.onZoomChange?.(rig.view.zoom)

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
    settleColors(fillColorAttribute, fillColorNext)
    for (const batch of treeBatches) {
      settleColors(batch.colors, batch.colorsNext)
    }
    if (lakeGeometry !== null) {
      settleColors(
        lakeGeometry.getAttribute('color') as Float32BufferAttribute,
        lakeGeometry.getAttribute('colorNext') as Float32BufferAttribute,
      )
    }
    lakePairFrom.value.lerpVectors(lakePairFrom.value, lakePairTo.value, t)
    lakeFrozen.value = lakeFrozenFrom + (lakeFrozenTo - lakeFrozenFrom) * t
    fading = false
    seasonBlend.value = 0
  }

  /** 换季：只把「换之后」的顶点色重算出来，颜色按 `seasonBlend` 淡过去 */
  const startSeasonFade = (next: SeasonKind): void => {
    settleSeasonFade()
    season = next
    fading = true
    seasonBlend.value = 0
    fillColorNext.array.set(fillColors(landCells, next))
    fillColorNext.needsUpdate = true
    for (const batch of treeBatches) {
      batch.colorsNext.array.set(collectTreeColors(batch.items, TREE_SEASON_COLORS[next]))
      batch.colorsNext.needsUpdate = true
    }
    if (lakeGeometry !== null) {
      const lakeColorNext = lakeGeometry.getAttribute('colorNext') as Float32BufferAttribute
      lakeColorNext.array.set(fillColors(waterCells, next))
      lakeColorNext.needsUpdate = true
    }
    lakePairTo.value.set(...lakePairSum(next))
    lakeFrozenFrom = lakeFrozen.value
    lakeFrozenTo = isFrozenSeason(next) ? 1 : 0
    render()
  }

  /** 缩放变了：重铺描边宽度，屏幕上保持同样粗细 */
  const rebuildSelectedRing = (): void => {
    const geometry = ringGeometry(SELECTED_BAND_PX, SELECTED_Y)
    selectedRing.geometry.dispose()
    selectedRing.geometry = geometry
    villagerRing.geometry.dispose()
    villagerRing.geometry = ringGeometry(SELECTED_BAND_PX, SELECTED_Y)
  }

  /** 选中格描边挪到这一格；`null` 收起 */
  const placeSelected = (coord: TileCoord | null): void => {
    selectedCoord = coord
    if (coord === null) {
      selectedRing.visible = false
      return
    }
    const center = tileCenter(coord.col, coord.row)
    selectedRing.position.set(center.x, 0, center.z)
    selectedRing.visible = true
  }

  /** 人圈挪到选中的人脚底；人不在场先收起 */
  const followSelectedVillager = (): void => {
    if (selectedVillagerId === null) return
    const point = villagerPointsOf().find((each) => each.id === selectedVillagerId)
    if (point === undefined || !point.visible) {
      villagerRing.visible = false
      return
    }
    villagerRing.position.set(point.x, 0, point.z)
    villagerRing.visible = true
  }

  /** 镜头飞到这个世界点：越远越久（0.3s 起、0.8s 封顶），缓入缓出 */
  const flyToPoint = (toX: number, toZ: number): void => {
    const from = rig.targetPoint
    fly = {
      fromX: from.x,
      fromZ: from.z,
      toX,
      toZ,
      at: 0,
      duration: Math.min(0.3 + Math.hypot(toX - from.x, toZ - from.z) * 0.02, 0.8),
    }
  }

  /** 镜头飞到这个人脚底 */
  const flyToVillager = (id: number): void => {
    const point = villagerPointsOf().find((each) => each.id === id)
    if (point === undefined) return
    flyToPoint(point.x, point.z)
  }

  /** 镜头飞到这一格中心 */
  const flyToTile = (coord: TileCoord): void => {
    const center = tileCenter(coord.col, coord.row)
    flyToPoint(center.x, center.z)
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

  // —— 交互：拖拽平移 / 旋转，滚轮缩放；点击选中地块 ——
  const canvas = renderer.domElement
  let mode: CameraMode = 'pan'
  let drag: { x: number; y: number; startX: number; startY: number; moved: boolean } | null = null
  /** 镜头飞行：起点 / 终点 / 已飞多久；手动拖拽与缩放就取消 */
  let fly: { fromX: number; fromZ: number; toX: number; toZ: number; at: number; duration: number } | null = null

  const raycaster = new Raycaster()
  const pointerNdc = new Vector2()
  const groundPlane = new Plane(new Vector3(0, 1, 0), 0)
  const groundHit = new Vector3()

  /** 指针 → 地块坐标；背景与地块外返回 null */
  const tileAtPointer = (clientX: number, clientY: number): TileCoord | null => {
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    )
    raycaster.setFromCamera(pointerNdc, rig.camera)
    // 地面是平的（y = 0）：射线打到地平面，再换算成格子
    const hit = raycaster.ray.intersectPlane(groundPlane, groundHit)
    if (hit === null) return null
    const coord = tileAtFramePoint(grid.frame, hit.x, hit.z)
    return coord !== null && tiles.get(coord)?.inside === true ? coord : null
  }

  /** 指针下的小人：脚底世界坐标投到屏幕，命中半径内最近的一个 */
  const villagerAtPointer = (clientX: number, clientY: number): number | null => {
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    const projected = new Vector3()
    const candidates = villagerPointsOf().map((point) => {
      projected.set(point.x, 0, point.z).project(rig.camera)
      return {
        id: point.id,
        x: rect.left + ((projected.x + 1) / 2) * rect.width,
        y: rect.top + ((1 - projected.y) / 2) * rect.height,
        visible: point.visible,
      }
    })
    return pickVillagerAt(candidates, clientX, clientY, VILLAGER_PICK_PX)
  }

  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return
    // 手动接管镜头：飞行让位
    fly = null
    drag = {
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    }
    canvas.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent): void => {
    // 放置模式：不按键也跟着鼠标画虚影与覆盖范围
    if (isPlacing() && drag === null) {
      setHover(tileAtPointer(event.clientX, event.clientY))
      return
    }
    if (drag === null) return
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    // 小幅抖动不算拖拽：相机不动，这次抬手仍按点击处理
    if (!drag.moved) {
      if (
        Math.abs(event.clientX - drag.startX) <= DRAG_THRESHOLD_PX &&
        Math.abs(event.clientY - drag.startY) <= DRAG_THRESHOLD_PX
      ) {
        return
      }
      drag.moved = true
    }
    drag.x = event.clientX
    drag.y = event.clientY
    if (mode === 'rotate') {
      rig.rotate(dx, dy)
      applyVillagerViewYaw(rig.view.azimuth)
    } else rig.pan(dx, dy)
    render()
  }

  const onPointerUp = (event: PointerEvent): void => {
    if (drag === null) return
    const { moved, startX, startY } = drag
    drag = null
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
    if (moved) return
    if (isPlacing()) {
      const coord = tileAtPointer(startX, startY)
      if (coord !== null) options.onPlace?.(coord)
      return
    }
    // 点人优先：没点中人才落到格子
    const villager = villagerAtPointer(startX, startY)
    if (villager !== null) {
      options.onVillagerClick?.(villager)
      return
    }
    options.onTileClick?.(tileAtPointer(startX, startY))
  }

  const onPointerCancel = (event: PointerEvent): void => {
    if (drag === null) return
    drag = null
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
  }

  const onPointerLeave = (): void => {
    clearHover()
  }

  const onWheel = (event: WheelEvent): void => {
    event.preventDefault()
    fly = null
    rig.zoomByWheel(event.deltaY)
    rebuildSelectedRing()
    refreshCoverage()
    render()
    notifyZoom()
  }

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerCancel)
  canvas.addEventListener('pointerleave', onPointerLeave)
  canvas.addEventListener('wheel', onWheel, { passive: false })

  resize()
  notifyZoom()
  const observer = new ResizeObserver(resize)
  observer.observe(container)

  // —— 调试统计：rAF 数帧，每秒报一次 ——
  const STATS_INTERVAL_MS = 1000
  let statsRaf = 0
  let statsFrames = 0
  let statsStart = performance.now()
  const tickStats = (now: number): void => {
    statsRaf = requestAnimationFrame(tickStats)
    statsFrames += 1
    const elapsed = now - statsStart
    if (elapsed < STATS_INTERVAL_MS) return
    // 切后台回来这一窗没有意义，丢掉重开
    if (elapsed > STATS_INTERVAL_MS * 3) {
      statsStart = now
      statsFrames = 0
      return
    }
    const info = renderer.info.render
    options.onStatsChange?.({
      fps: (statsFrames * 1000) / elapsed,
      triangles: info.triangles,
      drawCalls: info.drawCalls,
    })
    statsStart = now
    statsFrames = 0
  }
  // 没有监听者就不数帧
  if (options.onStatsChange) statsRaf = requestAnimationFrame(tickStats)

  return {
    setMode(next: CameraMode): void {
      mode = next
    },
    setSelected(coord: TileCoord | null): void {
      placeSelected(coord)
      refreshCoverage()
      render()
    },
    setSelectedVillager(id: number | null): void {
      selectedVillagerId = id
      if (id === null) villagerRing.visible = false
      followSelectedVillager()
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
    flyToVillager,
    flyToTile,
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
      if (applyFields(fields)) render()
    },
    setProps(props: MapProps): void {
      // 居民层也要树表：砍树的人对着目标格里那棵树站
      applyVillagerProps(props)
      if (props === currentProps) return
      currentProps = props
      setTrees(props.trees)
      setRocks(props.rocks)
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
    setTiles(tiles: TileMap): void {
      applyVillagerTiles(tiles)
    },
    setBuildMode(mode: BuildMode | null): void {
      applyBuildMode(mode)
    },
    setWeather(next: Weather): void {
      setWeatherState(next)
      render()
    },
    advance(scaledSeconds: number, realSeconds: number): void {
      const { cloudActive, rainActive, snowActive } = advanceWeather(scaledSeconds, realSeconds)
      const propsActive =
        (currentProps.trees.length > 0 || waterCells.length > 0) && scaledSeconds > 0
      const campsActive = siteViews.size > 0 && scaledSeconds > 0
      const villagersActive = advanceVillagers(scaledSeconds)
      // 选中的人在走：光环跟着挪（动没动由上面那条管）
      if (selectedVillagerId !== null) followSelectedVillager()
      const fieldsActive = fieldsActiveOf() && scaledSeconds > 0
      const caravanActive = caravanVisible && scaledSeconds > 0
      if (propsActive || campsActive || fieldsActive || caravanActive) sceneTime.value += scaledSeconds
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
        lakeFrozen.value = lakeFrozenFrom + (lakeFrozenTo - lakeFrozenFrom) * seasonBlend.value
        seasonActive = true
        if (seasonBlend.value >= 1) settleSeasonFade()
      }
      // 镜头飞行：按现实秒推进，缓入缓出；飞完这一拍照常重画
      let flying = false
      if (fly !== null) {
        flying = true
        fly.at += realSeconds
        const t = Math.min(fly.at / fly.duration, 1)
        const eased = t * t * (3 - 2 * t)
        rig.moveTo(
          fly.fromX + (fly.toX - fly.fromX) * eased,
          fly.fromZ + (fly.toZ - fly.fromZ) * eased,
        )
        if (t >= 1) fly = null
      }
      if (
        propsActive ||
        campsActive ||
        villagersActive ||
        fieldsActive ||
        caravanActive ||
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
      fly = null
      rig.reset()
      applyVillagerViewYaw(rig.view.azimuth)
      rebuildSelectedRing()
      refreshCoverage()
      render()
      notifyZoom()
    },
    dispose(): void {
      disposeFields()
      cancelAnimationFrame(statsRaf)
      observer.disconnect()
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerCancel)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      canvas.removeEventListener('wheel', onWheel)
      canvas.remove()
      disposeSites()
      festivalDecor.dispose()
      disposeVillagers()
      roadMesh.geometry.dispose()
      roadMaterial.dispose()
      disposePlacement()
      for (const object of [innerLines, boundaryLines]) object.geometry.dispose()
      selectedRing.geometry.dispose()
      villagerRing.geometry.dispose()
      innerMaterial.dispose()
      boundaryMaterial.dispose()
      selectedMaterial.dispose()
      disposeGround()
      disposeProps()
      disposeCaravan()
      disposeWeather()
      void renderer.dispose()
    },
  }
}
