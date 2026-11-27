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
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  type Material,
  Object3D,
  Plane,
  Raycaster,
  Scene,
  Sprite,
  Vector2,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu'
import { attribute, mix, uniform } from 'three/tsl'
import {
  HEX_CORNERS,
  HEX_SIZE,
  frameRect,
  tileAtFramePoint,
  tileCenter,
  tileKey,
  type HexPoint,
  type TileCoord,
} from '@src/game/core/hex/coords'
import { HEX_FILL_VERTICES, buildEdgeSegments, buildFillPositions } from '@src/game/core/hex/grid'
import {
  coverageRadiusOf,
  facingAt,
  facingYaw,
  type PlaceableBuilding,
  type SiteStage,
} from '@src/game/core/construction'
import { coverageCells } from '@src/game/core/hex/coverage'
import { insideLookup, shapeBounds, type MapShape } from '@src/game/core/hex/mapShape'
import type { MapProps } from '@src/game/core/hex/props'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import type { TileMap } from '@src/game/core/hex/tiles'
import { dayPhaseAt } from '@src/game/core/dayPhase'
import {
  DEFAULT_SEASON,
  SEASON_FADE_SECONDS,
  isFrozenSeason,
  type SeasonKind,
} from '@src/game/core/season'
import { cloudCoverageOf, type Weather } from '@src/game/core/weather'
import {
  FIRE_FLAME_TINT,
  FIRE_GLOW,
  campFlicker,
  createBuildingMaterials,
  createFireHaloMaterial,
  mountBuildingParts,
  mountFinishedBuilding,
} from '@src/game/render/buildingMount'
import { BUILDINGS } from '@src/game/models/buildings/registry'
import { buildFoundationGeometry } from '@src/game/models/buildings/foundationModel'
import { createFlagMaterial } from '@src/game/render/flagMaterial'
import { buildCoverageOutline } from '@src/game/render/coverageOutline'
import { buildRoadBatch } from '@src/game/models/nature/roadModel'
import type { RoadLink } from '@src/game/core/hex/roads'
import { CameraRig } from '@src/game/render/cameraRig'
import { LINE_LAYER_Y, SHADOW_LAYER_Y } from '@src/game/models/layers'
import { layoutCloudShadows } from '@src/game/render/cloudLayout'
import { createCloudShadows, type CloudShadows } from '@src/game/render/cloudShadows'
import { buildMapMask } from '@src/game/render/mapMask'
import { createPrecipitation } from '@src/game/render/precipitation'
import {
  createLakeMaterial,
  createLakePairSum,
  type LakeFrozen,
} from '@src/game/render/lakeMaterial'
import { buildLakeFlipAttributes, buildLakeShimmerAttributes } from '@src/game/render/lakeShimmer'
import {
  ROCK_SHADOW_COLOR,
  ROCK_SHADOW_OPACITY,
  pushRock,
  pushRockShadow,
} from '@src/game/models/nature/rockModel'
import { createShadowMaterial } from '@src/game/render/shadow'
import { colorOf, lakePairSum } from '@src/game/render/terrainPalette'
import { NIGHT_SKY, dayTintAt, nightnessAt } from '@src/game/render/dayTint'
import {
  createSceneTint,
  createSeasonBlend,
  createTreeMaterial,
} from '@src/game/render/treeMaterial'
import { TREE_SEASON_COLORS } from '@src/game/render/treeSeasons'
import {
  TREE_SHADOW_COLOR,
  TREE_SHADOW_OPACITY,
  buildTreeBatch,
  collectTreeColors,
  type TreeBatch,
} from '@src/game/models/nature/treeModel'
import type { TreeItem } from '@src/game/models/types'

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
/** 建造虚影：能落绿、不能落红；白天的原色也压一点透明 */
const GHOST_OK_COLOR = '#8fc46a'
const GHOST_BLOCKED_COLOR = '#d97a6c'
const GHOST_OPACITY = 0.62
/** 服务范围虚线的颜色：放置与选中同一套 */
const COVERAGE_COLOR = '#7d8c76'
/** 范围虚线：条宽 / 段长 / 间隔按屏幕像素定，缩放时屏幕上的粗细不变 */
const COVERAGE_BAND_PX = 2
const COVERAGE_DASH_PX = 6
const COVERAGE_GAP_PX = 5
/** 虚线压在网格线之上、选中描边之下 */
const COVERAGE_Y = 0.02
/** 白天火苗的本色（夜里换成更亮的暖白） */
const DAY_FLAME = new Color('#ffffff')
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

export type CameraMode = 'pan' | 'rotate'

/** 放置模式：场景只拿判定给虚影上色、按 id 取几何与范围，规则一行都不在这儿 */
export interface BuildMode {
  /** 正在落哪一座：虚影取它的几何与朝向，覆盖范围按它的半径 */
  readonly building: PlaceableBuilding
  readonly canPlace: (coord: TileCoord) => boolean
}

/** 场景要画的一座建筑：在哪一格、画到哪一步（阶段由世界读模型算好） */
export interface SiteOnIsland {
  readonly coord: TileCoord
  readonly building: PlaceableBuilding
  readonly stage: SiteStage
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
  /** 切季节：地面与树冠按当季重算顶点色 */
  setSeason(season: SeasonKind): void
  /** 同步游戏时刻：地面、湖面、线与天色按清晨 / 白天 / 黄昏 / 夜晚上色 */
  setTime(totalGameSeconds: number): void
  /** 同步工地：新落 / 换阶段时重挂这一格的几何，其余不动 */
  setSites(sites: readonly SiteOnIsland[]): void
  /** 同步土路：路段换了数组才重铺泥痕 */
  setRoads(roads: readonly RoadLink[]): void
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
  const { grid, tiles, props } = options
  const rig = new CameraRig(shapeBounds(grid), PIXELS_PER_UNIT)

  /** 屏幕像素 → 世界单位；缩放变了就重算，描边在屏幕上永远这么粗 */
  const bandWorld = (bandPx: number): number => bandPx / (PIXELS_PER_UNIT * rig.view.zoom)
  const ringGeometry = (bandPx: number, y: number): BufferGeometry =>
    new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(hexRingPositions(bandWorld(bandPx), y), 3),
    )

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
  const lakePairFrom = createLakePairSum(DEFAULT_SEASON)
  const lakePairTo = createLakePairSum(DEFAULT_SEASON)
  /** 冰封程度：0 = 水、1 = 冰，跟季节一起淡 */
  const lakeFrozen: LakeFrozen = uniform(0)
  let lakeFrozenFrom = 0
  let lakeFrozenTo = 0

  /** 每格一条顶点色：地形色按格查，整个六边形的 18 个顶点同色 */
  const fillColors = (fillCells: readonly TileCoord[], target: SeasonKind): number[] => {
    const colors: number[] = []
    for (const cell of fillCells) {
      const terrainHere = tiles.get(cell)?.terrain ?? 'flat'
      const [r, g, b] = colorOf(terrainHere, cell.col, cell.row, grid.seed, target)
      for (let vertex = 0; vertex < HEX_FILL_VERTICES; vertex++) colors.push(r, g, b)
    }
    return colors
  }

  const fillGeometry = new BufferGeometry().setAttribute(
    'position',
    new Float32BufferAttribute(buildFillPositions(landCells), 3),
  )
  const fillColorAttribute = new Float32BufferAttribute(fillColors(landCells, DEFAULT_SEASON), 3)
  const fillColorNext = new Float32BufferAttribute(fillColors(landCells, DEFAULT_SEASON), 3)
  fillGeometry.setAttribute('color', fillColorAttribute)
  fillGeometry.setAttribute('colorNext', fillColorNext)
  const fillMaterial = new MeshBasicNodeMaterial({ side: DoubleSide })
  fillMaterial.colorNode = mix(
    attribute('color', 'vec3'),
    attribute('colorNext', 'vec3'),
    seasonBlend,
  ).mul(sceneTint)
  scene.add(new Mesh(fillGeometry, fillMaterial))

  // 湖面：一张几何带波光 / 翻色参数；没有水格就不建
  let lakeGeometry: BufferGeometry | null = null
  let lakeMaterial: Material | null = null
  if (waterCells.length > 0) {
    const geometry = new BufferGeometry()
      .setAttribute('position', new Float32BufferAttribute(buildFillPositions(waterCells), 3))
      .setAttribute('color', new Float32BufferAttribute(fillColors(waterCells, DEFAULT_SEASON), 3))
      .setAttribute(
        'colorNext',
        new Float32BufferAttribute(fillColors(waterCells, DEFAULT_SEASON), 3),
      )
    const shimmer = buildLakeShimmerAttributes(waterCells, grid.seed)
    geometry.setAttribute('shimmerPhase', new Float32BufferAttribute(shimmer.phase, 1))
    geometry.setAttribute('shimmerRate', new Float32BufferAttribute(shimmer.rate, 1))
    const flip = buildLakeFlipAttributes(
      waterCells,
      grid.seed,
      (cell) => tiles.get(cell)?.terrain === 'lake',
    )
    geometry.setAttribute('flipPhase', new Float32BufferAttribute(flip.phase, 1))
    geometry.setAttribute('flipRate', new Float32BufferAttribute(flip.rate, 1))
    lakeGeometry = geometry
    lakeMaterial = createLakeMaterial(
      sceneTime,
      grid.seed,
      seasonBlend,
      lakePairFrom,
      lakePairTo,
      lakeFrozen,
      sceneTint,
    )
    scene.add(new Mesh(geometry, lakeMaterial))
  }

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

  // 选中格：只描边不铺底色；几何体在原点建一份，换格只挪 position
  const selectedMaterial = new MeshBasicMaterial({ color: SELECTED_COLOR, side: DoubleSide })
  const selectedRing = new Mesh(
    ringGeometry(SELECTED_BAND_PX, SELECTED_Y),
    selectedMaterial,
  )
  selectedRing.visible = false
  scene.add(selectedRing)
  /** 选中格：覆盖范围跟着它走 */
  let selectedCoord: TileCoord | null = null

  // —— 树与石头：世界给位置，这里批量合成；整片林子 / 整片石滩各一个 draw call ——
  const propGeometries: BufferGeometry[] = []
  const propMaterials: Material[] = []
  /** 建好的几何登记进来：整个场景释放时一起丢 */
  const adoptPropGeometry = <T extends BufferGeometry>(geometry: T): T => {
    propGeometries.push(geometry)
    return geometry
  }
  const propGeometryOf = (positions: number[]): BufferGeometry =>
    adoptPropGeometry(
      new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3)),
    )
  const propMaterialOf = <T extends Material>(material: T): T => {
    propMaterials.push(material)
    return material
  }

  const treeMaterial = propMaterialOf(createTreeMaterial(sceneTime, sceneTint, seasonBlend))
  const treeShadowMaterial = propMaterialOf(
    createShadowMaterial(TREE_SHADOW_COLOR, TREE_SHADOW_OPACITY),
  )
  const rockMaterial = propMaterialOf(
    new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }),
  )
  const rockShadowMaterial = propMaterialOf(
    createShadowMaterial(ROCK_SHADOW_COLOR, ROCK_SHADOW_OPACITY),
  )

  /**
   * 这一场景里所有要换季的树：整片林子一份，每座营地边的那几棵各一份。
   * 树色烘在顶点色里，换季只重算「后」那一份，淡过去交给 `seasonBlend`。
   */
  const treeBatches: TreeBatch[] = []
  /** 建好的几何报到哪儿：整片林子报到场景级，营地边的树报到那座工地（拆工地一起释放） */
  type Adopt = <T extends BufferGeometry>(geometry: T) => T

  /** 画一批树：本体走树材质（会摆、会换季），脚下补一层同形软阴影 */
  const drawTrees = (
    trees: readonly TreeItem[],
    parent: Object3D,
    adopt: Adopt,
  ): TreeBatch => {
    const batch = buildTreeBatch(trees, TREE_SEASON_COLORS[season])
    const shadows = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(batch.shadowPositions, 3),
    )
    parent.add(new Mesh(adopt(batch.geometry), treeMaterial))
    parent.add(new Mesh(adopt(shadows), treeShadowMaterial))
    treeBatches.push(batch)
    return batch
  }

  if (props.trees.length > 0) drawTrees(props.trees, scene, adoptPropGeometry)

  if (props.rocks.length > 0) {
    const positions: number[] = []
    const rockColors: number[] = []
    const shadows: number[] = []
    for (const rock of props.rocks) {
      pushRock(positions, rockColors, rock)
      pushRockShadow(shadows, rock.x, rock.z, SHADOW_LAYER_Y, rock.scale)
    }
    const rockGeometry = propGeometryOf(positions)
    rockGeometry.setAttribute('color', new Float32BufferAttribute(rockColors, 3))
    scene.add(new Mesh(rockGeometry, rockMaterial))
    scene.add(new Mesh(propGeometryOf(shadows), rockShadowMaterial))
  }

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
  const buildingMaterials = createBuildingMaterials(sceneTime, sceneTint)
  const campFlagMaterial = createFlagMaterial(sceneTime, sceneTint)
  const fireHaloMaterial = createFireHaloMaterial()

  interface SiteMount {
    readonly group: Group
    readonly geometries: BufferGeometry[]
    readonly flames: Mesh[]
    readonly halos: { readonly sprite: Sprite; readonly size: number }[]
    readonly building: PlaceableBuilding
    readonly stage: SiteStage
    /** 栏内那几棵树：拆工地时要从换季名单里摘掉 */
    trees: TreeBatch | null
    /** 这一座有没有门洞暖光：没火但有帐的建筑也该在夜里透出灯 */
    door: boolean
  }
  const siteViews = new Map<string, SiteMount>()

  const dropSite = (key: string): void => {
    const view = siteViews.get(key)
    if (view === undefined) return
    scene.remove(view.group)
    for (const geometry of view.geometries) geometry.dispose()
    if (view.trees !== null) {
      const at = treeBatches.indexOf(view.trees)
      if (at >= 0) treeBatches.splice(at, 1)
    }
    siteViews.delete(key)
  }

  /** 挂一座工地：三态各挂各的几何，朝向由格子 + 建筑现算 */
  const mountSite = (site: SiteOnIsland): void => {
    const group = new Group()
    const center = tileCenter(site.coord.col, site.coord.row)
    group.position.set(center.x, 0, center.z)
    group.rotation.y = facingYaw(facingAt(site.coord, site.building))
    const geometries: BufferGeometry[] = []
    const flames: Mesh[] = []
    const halos: { sprite: Sprite; size: number }[] = []
    let treeEntry: TreeBatch | null = null
    let door = false
    const track = <T extends BufferGeometry>(geometry: T): T => {
      geometries.push(geometry)
      return geometry
    }
    if (site.stage === 'finished') {
      const finished = BUILDINGS[site.building].finished()
      const mounted = mountFinishedBuilding(
        group,
        finished,
        buildingMaterials,
        campFlagMaterial,
        fireHaloMaterial,
        { track },
      )
      flames.push(...mounted.flames)
      halos.push(...mounted.halos)
      door = finished.parts.doorGlow !== undefined
      // 栏内那几棵树不在建筑几何里：它们是树，跟着季节变色、跟着风摆
      treeEntry = drawTrees(finished.trees, group, track)
    } else if (site.stage === 'construction') {
      mountBuildingParts(group, BUILDINGS[site.building].construction(), buildingMaterials, {
        track,
      })
    } else {
      mountBuildingParts(
        group,
        BUILDINGS[site.building].foundation?.() ?? buildFoundationGeometry(),
        buildingMaterials,
        { track },
      )
    }
    scene.add(group)
    siteViews.set(tileKey(site.coord), {
      group,
      geometries,
      flames,
      halos,
      building: site.building,
      stage: site.stage,
      trees: treeEntry,
      door,
    })
  }

  let nightness = 0

  /**
   * 火堆的明灭：火焰缩放 / 转动、光晕与地面光池一起跳。
   *
   * 材质是全场共用的一份，所以按「有没有」收：没火的场子不该把门洞灯也一起关掉 ——
   * 伐木场有帐没火，夜里帐门口那盏灯照样亮。
   */
  const animateCamps = (): void => {
    const seconds = Number(sceneTime.value)
    const flicker = campFlicker(seconds)
    let anyFire = false
    let anyDoor = false
    for (const view of siteViews.values()) {
      if (view.door) anyDoor = true
      if (view.flames.length === 0) continue
      anyFire = true
      for (const flame of view.flames) {
        flame.scale.set(
          1 + (flicker - 0.5) * 0.14,
          1 + flicker * 0.24,
          1 + (flicker - 0.5) * 0.14,
        )
        flame.rotation.y = seconds * 0.7
      }
      for (const halo of view.halos) {
        halo.sprite.scale.setScalar(
          halo.size * (1 + nightness * 0.15) * (0.94 + flicker * 0.12),
        )
      }
    }
    buildingMaterials.doorGlow.opacity = anyDoor ? nightness * (0.52 + flicker * 0.1) : 0
    if (anyFire) {
      buildingMaterials.pool.opacity =
        FIRE_GLOW.day.pool +
        (FIRE_GLOW.night.pool - FIRE_GLOW.day.pool) * nightness +
        flicker * (0.3 - 0.1 * nightness)
      fireHaloMaterial.opacity =
        FIRE_GLOW.day.halo +
        (FIRE_GLOW.night.halo - FIRE_GLOW.day.halo) * nightness +
        flicker * (0.16 + 0.14 * nightness)
    } else {
      buildingMaterials.pool.opacity = 0
      fireHaloMaterial.opacity = 0
    }
  }

  /** 工地同步：按格 diff，阶段一变就重挂这一格；别的格不动 */
  const applySites = (sites: readonly SiteOnIsland[]): void => {
    let changed = false
    const live = new Set<string>()
    for (const site of sites) {
      const key = tileKey(site.coord)
      live.add(key)
      const current = siteViews.get(key)
      if (
        current !== undefined &&
        current.stage === site.stage &&
        current.building === site.building
      ) {
        continue
      }
      if (current !== undefined) dropSite(key)
      mountSite(site)
      changed = true
    }
    for (const key of [...siteViews.keys()]) {
      if (live.has(key)) continue
      dropSite(key)
      changed = true
    }
    if (changed) {
      roadYards = sites.map((site) => site.coord)
      rebuildRoads()
      animateCamps()
      refreshCoverage()
      render()
    }
  }

  // —— 放置虚影：建成后的本体，整片染绿 / 红 ——
  const ghostMaterial = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: GHOST_OPACITY,
    depthWrite: false,
    side: DoubleSide,
  })
  const emptyGhost = new BufferGeometry()
  const ghost = new Mesh(emptyGhost, ghostMaterial)
  ghost.visible = false
  ghost.renderOrder = 2
  scene.add(ghost)
  /** 当前放置状态；`null` = 不在放置 */
  let placement: BuildMode | null = null
  /** 悬停格：放置模式下虚影与范围跟着它 */
  let hovered: TileCoord | null = null
  /** 虚影几何：每座一份，第一次放它时建，其余件用不上当场放掉 */
  const ghostBodies = new Map<PlaceableBuilding, BufferGeometry>()

  const ghostBodyOf = (building: PlaceableBuilding): BufferGeometry => {
    const cached = ghostBodies.get(building)
    if (cached !== undefined) return cached
    const parts = BUILDINGS[building].finished().parts
    for (const part of [parts.shadow, parts.doorGlow, parts.flame, parts.glow]) {
      part?.dispose()
    }
    ghostBodies.set(building, parts.body)
    return parts.body
  }

  const placeGhost = (coord: TileCoord | null): void => {
    if (placement === null || coord === null) {
      ghost.visible = false
      return
    }
    ghost.geometry = ghostBodyOf(placement.building)
    ghostMaterial.color.set(placement.canPlace(coord) ? GHOST_OK_COLOR : GHOST_BLOCKED_COLOR)
    const center = tileCenter(coord.col, coord.row)
    ghost.position.set(center.x, 0, center.z)
    ghost.rotation.y = facingYaw(facingAt(coord, placement.building))
    ghost.visible = true
  }

  // —— 服务范围的虚线：选中带范围的建筑，或正在放置它时显示 ——
  const coverageMaterial = new MeshBasicMaterial({
    color: COVERAGE_COLOR,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    side: DoubleSide,
  })
  const coverage = new Mesh(new BufferGeometry(), coverageMaterial)
  coverage.visible = false
  coverage.renderOrder = 2
  scene.add(coverage)

  /** 这一刻该画哪一圈范围；虚影与选中各自一格，虚影优先 */
  const coverageSource = (): { center: TileCoord; radius: number } | null => {
    if (placement !== null) {
      if (hovered === null) return null
      const radius = coverageRadiusOf(placement.building)
      return radius === null ? null : { center: hovered, radius }
    }
    if (selectedCoord === null) return null
    const site = siteViews.get(tileKey(selectedCoord))
    if (site === undefined || site.stage !== 'finished') return null
    const radius = coverageRadiusOf(site.building)
    return radius === null ? null : { center: selectedCoord, radius }
  }

  /** 上一圈范围的身份：格心 + 半径 + 缩放不变就不重铺 */
  let shownCoverage = ''

  /** 重铺虚线几何：范围或缩放一变，世界单位就变了 */
  function refreshCoverage(): void {
    const source = coverageSource()
    if (source === null) {
      shownCoverage = ''
      coverage.visible = false
      return
    }
    const key = `${tileKey(source.center)}|${source.radius}|${rig.view.zoom}`
    coverage.visible = true
    if (key === shownCoverage) return
    shownCoverage = key
    const cells = coverageCells(source.center, source.radius, tiles)
    coverage.geometry.dispose()
    coverage.geometry = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(
        buildCoverageOutline(
          cells,
          bandWorld(COVERAGE_BAND_PX),
          bandWorld(COVERAGE_DASH_PX),
          bandWorld(COVERAGE_GAP_PX),
          COVERAGE_Y,
        ),
        3,
      ),
    )
  }

  /** 进 / 出放置模式：虚影与范围一起跟着换 */
  const applyBuildMode = (next: BuildMode | null): void => {
    placement = next
    // 退出时清掉悬停格：下次进来等鼠标落到地图上再画，别停在旧位置
    if (next === null) hovered = null
    placeGhost(hovered)
    refreshCoverage()
    render()
  }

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
    nightness = nightnessAt(moment.phase, moment.progress)
    buildingMaterials.flame.color.copy(DAY_FLAME).lerp(FIRE_FLAME_TINT, nightness)
    renderer.setClearColor(NIGHT_SKY, nightness)
    animateCamps()
    dayDirty = true
  }

  // —— 云影：地块遮罩建一次；每次从晴天完整切到多云 / 雨天时重掷一套影子 ——
  const mask = buildMapMask(grid.frame, tiles)
  const rect = frameRect(grid.frame)
  let cloudShadows: CloudShadows | null = null
  const rebuildShadows = (): void => {
    if (cloudShadows !== null) {
      scene.remove(cloudShadows.group)
      cloudShadows.dispose()
    }
    const field = layoutCloudShadows(rect, Math.floor(Math.random() * 0x7fffffff))
    cloudShadows = createCloudShadows({ field, mask })
    scene.add(cloudShadows.group)
  }
  let weather: Weather = 'sunny'

  // 降水只铺在地块格子上，图外的留白里不下雨 / 不下雪
  const rain = createPrecipitation({ cells, seed: grid.seed, kind: 'rain' })
  const snow = createPrecipitation({ cells, seed: grid.seed, kind: 'snow' })
  scene.add(rain.group)
  scene.add(snow.group)

  const render = (): void => {
    // 绘制量按帧统计：先清再画，调试栏每秒读一次（渲染是异步的，读的时候已经结算）
    renderer.info.reset()
    renderer.render(scene, rig.camera)
  }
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

  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return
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
    if (placement !== null && drag === null) {
      hovered = tileAtPointer(event.clientX, event.clientY)
      placeGhost(hovered)
      refreshCoverage()
      render()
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
    if (mode === 'rotate') rig.rotate(dx, dy)
    else rig.pan(dx, dy)
    render()
  }

  const onPointerUp = (event: PointerEvent): void => {
    if (drag === null) return
    const { moved, startX, startY } = drag
    drag = null
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
    if (moved) return
    if (placement !== null) {
      const coord = tileAtPointer(startX, startY)
      if (coord !== null) options.onPlace?.(coord)
      return
    }
    options.onTileClick?.(tileAtPointer(startX, startY))
  }

  const onPointerCancel = (event: PointerEvent): void => {
    if (drag === null) return
    drag = null
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
  }

  /** 指针离开画布：虚影跟着收起来，别停在最后一格上 */
  const onPointerLeave = (): void => {
    if (placement === null) return
    hovered = null
    ghost.visible = false
    refreshCoverage()
    render()
  }

  const onWheel = (event: WheelEvent): void => {
    event.preventDefault()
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
  statsRaf = requestAnimationFrame(tickStats)

  return {
    setMode(next: CameraMode): void {
      mode = next
    },
    setSelected(coord: TileCoord | null): void {
      placeSelected(coord)
      refreshCoverage()
      render()
    },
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
    setSites(sites: readonly SiteOnIsland[]): void {
      applySites(sites)
    },
    setRoads(roads: readonly RoadLink[]): void {
      applyRoads(roads)
    },
    setBuildMode(mode: BuildMode | null): void {
      applyBuildMode(mode)
    },
    setWeather(next: Weather): void {
      const shadowsVisible = next !== 'sunny'
      // 只在从晴天完整切出去时重掷；快速来回切时沿用同一套云，淡入淡出反向走
      if (shadowsVisible && weather === 'sunny' && (cloudShadows === null || !cloudShadows.isVisible())) {
        rebuildShadows()
      }
      weather = next
      cloudShadows?.setVisible(shadowsVisible)
      cloudShadows?.setCoverage(cloudCoverageOf(next))
      rain.setVisible(next === 'rain')
      snow.setVisible(next === 'snow')
      render()
    },
    advance(scaledSeconds: number, realSeconds: number): void {
      // 云影与降水的淡入淡出按现实秒走：暂停时也把过渡走完；云的位置与降水下落仍跟倍率
      const cloudActive = cloudShadows?.advance(scaledSeconds, realSeconds) ?? false
      const rainActive = rain.advance(scaledSeconds, realSeconds)
      const snowActive = snow.advance(scaledSeconds, realSeconds)
      const propsActive = (props.trees.length > 0 || waterCells.length > 0) && scaledSeconds > 0
      const campsActive = siteViews.size > 0 && scaledSeconds > 0
      if (propsActive || campsActive) sceneTime.value += scaledSeconds
      if (siteViews.size > 0) animateCamps()
      // 换季按现实秒淡：暂停时也要走完
      let seasonActive = false
      if (fading) {
        seasonBlend.value = Math.min(1, seasonBlend.value + realSeconds / SEASON_FADE_SECONDS)
        lakeFrozen.value = lakeFrozenFrom + (lakeFrozenTo - lakeFrozenFrom) * seasonBlend.value
        seasonActive = true
        if (seasonBlend.value >= 1) settleSeasonFade()
      }
      if (
        propsActive ||
        campsActive ||
        cloudActive ||
        rainActive ||
        snowActive ||
        seasonActive ||
        dayDirty
      ) {
        render()
      }
      dayDirty = false
    },
    resetView(): void {
      rig.reset()
      rebuildSelectedRing()
      refreshCoverage()
      render()
      notifyZoom()
    },
    dispose(): void {
      cancelAnimationFrame(statsRaf)
      observer.disconnect()
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerCancel)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      canvas.removeEventListener('wheel', onWheel)
      canvas.remove()
      for (const key of [...siteViews.keys()]) dropSite(key)
      roadMesh.geometry.dispose()
      roadMaterial.dispose()
      emptyGhost.dispose()
      for (const body of ghostBodies.values()) body.dispose()
      ghostMaterial.dispose()
      coverage.geometry.dispose()
      coverageMaterial.dispose()
      buildingMaterials.body.dispose()
      buildingMaterials.shadow.dispose()
      buildingMaterials.doorGlow.dispose()
      buildingMaterials.flame.dispose()
      buildingMaterials.pool.dispose()
      campFlagMaterial.dispose()
      fireHaloMaterial.map?.dispose()
      fireHaloMaterial.dispose()
      for (const object of [innerLines, boundaryLines]) object.geometry.dispose()
      for (const geometry of propGeometries) geometry.dispose()
      fillGeometry.dispose()
      lakeGeometry?.dispose()
      selectedRing.geometry.dispose()
      innerMaterial.dispose()
      boundaryMaterial.dispose()
      fillMaterial.dispose()
      lakeMaterial?.dispose()
      selectedMaterial.dispose()
      for (const material of propMaterials) material.dispose()
      cloudShadows?.dispose()
      rain.dispose()
      snow.dispose()
      mask.texture.dispose()
      void renderer.dispose()
    },
  }
}