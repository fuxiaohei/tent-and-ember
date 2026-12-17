/**
 * 素材页的单个展示格：一件样张 + 一个固定方位角，四个格子拼成四宫格。
 *
 * 取景与地图同一套相机（35° 俯角、正交），方位角由调用方给 —— 四宫格用
 * 45° / 135° / 225° / 315°，同屏看到同一件素材的四个面。
 *
 * 一个格子一个渲染器：格子各自是独立卡片，放大某格时其余三格直接 `display: none`。
 * 画地面元素（树林 / 石滩）、建筑（基础营地）与村民（骨架待机）；船不在这张页面。
 * 页面可以切白天 / 夜晚：底色、顶点色冷调与火光强度一起换；可以换季节：
 * 地面与树色按当季重建几何（颜色烘在顶点色里），昼夜色偏仍叠在最上面。
 */
import {
  BufferGeometry,
  ClippingGroup,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  type Material,
  type TypedArray,
  OrthographicCamera,
  Plane,
  Scene,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu'
import { attribute, mix, uniform } from 'three/tsl'
import { HEX_CORNERS, HEX_SIZE, tileCenter, type HexPoint, type TileCoord } from '@src/game/core/hex/coords'
import { bonePoseAt, buildProgressOf, type BuildEnter } from '@src/game/core/buildMotion'
import { needsGroundShadow, poseBuildBone } from '@src/game/render/buildPose'
import { HEX_FILL_VERTICES, buildFillPositions } from '@src/game/core/hex/grid'
import {
  DEFAULT_CROP_STAGE,
  type AssetSpecimen,
  type AssetStage,
  type BuildId,
  type CropStage,
} from '@src/game/core/hex/specimens'
import { FIELDS } from '@src/game/models/fields/registry'
import { CROP_WIND, createSwayMaterial } from '@src/game/render/swayMaterial'
import {
  buildTerrainTile,
  collectTerrainTileColors,
  type TerrainTileBatch,
} from '@src/game/models/terrain/tileModel'
import { terrainTileColorsOf } from '@src/game/models/terrain/tilePalette'
import { createBladeMaterial } from '@src/game/render/bladeMaterial'
import { villagerRecipe } from '@src/game/models/villager/villagerRecipe'
import { buildVillagerCart } from '@src/game/models/villager/villagerCart'
import { buildVillagerGeometry } from '@src/game/models/villager/villagerModel'
import { buildVillagerTool } from '@src/game/models/villager/villagerTool'
import { buildCaravan, buildCaravanCamp } from '@src/game/models/villager/caravanModel'
import type { VillagerAction } from '@src/game/core/villagerAction'
import { buildDonkeyGeometry } from '@src/game/models/villager/donkeyModel'
import {
  createVillagerBodyMaterial,
  mountVillager,
  type MountedVillager,
} from '@src/game/render/villagerMount'
import { mountDonkey, type MountedDonkey } from '@src/game/render/donkeyMount'
import { TREE_SCALE_MAX, TREE_SPREAD, YOUNG_TREE_SCALE } from '@src/game/core/hex/trees'
import {
  DEFAULT_SEASON,
  SEASON_FADE_SECONDS,
  isFrozenSeason,
  type SeasonKind,
} from '@src/game/core/season'
import { DEFAULT_ELEVATION } from '@src/game/render/cameraRig'
import {
  HALO_OUTER,
  createBuildingMaterials,
  fireHaloOpacity,
  mountBuildingParts,
  mountFinishedBuilding,
  mountFireHalo,
  type MountedBuilding,
} from '@src/game/render/buildingMount'
import { DAY_FLAME, FIRE_FLAME_TINT } from '@src/game/render/fireMaterial'
import { stepSmoke } from '@src/game/render/smokeMaterial'
import { BUILDINGS } from '@src/game/models/buildings/registry'
import { buildCampBuildSkeleton } from '@src/game/models/buildings/campBuildModel'
import { buildGrandCampBuildSkeleton } from '@src/game/models/buildings/grandCampBuildModel'
import { buildGreatCampBuildSkeleton } from '@src/game/models/buildings/greatCampBuildModel'
import { buildLumberCampBuildSkeleton } from '@src/game/models/buildings/lumberCampBuildModel'
import { buildTimberCampBuildSkeleton } from '@src/game/models/buildings/timberCampBuildModel'
import { buildSawmillBuildSkeleton } from '@src/game/models/buildings/sawmillBuildModel'
import { buildWarehouseBuildSkeleton } from '@src/game/models/buildings/warehouseBuildModel'
import { buildMarketBuildSkeleton } from '@src/game/models/buildings/marketBuildModel'
import { buildMigrantCampBuildSkeleton } from '@src/game/models/buildings/migrantCampBuildModel'
import { buildQuarryBuildSkeleton } from '@src/game/models/buildings/quarryBuildModel'
import { buildStoneYardBuildSkeleton } from '@src/game/models/buildings/stoneYardBuildModel'
import { buildResidenceBuildSkeleton } from '@src/game/models/buildings/residenceBuildModel'
import { buildStoneResidenceBuildSkeleton } from '@src/game/models/buildings/stoneResidenceBuildModel'
import { buildFestivalCenterBuildSkeleton } from '@src/game/models/buildings/festivalCenterBuildModel'
import { buildClayPitBuildSkeleton } from '@src/game/models/buildings/clayPitBuildModel'
import { buildBrickKilnBuildSkeleton } from '@src/game/models/buildings/brickKilnBuildModel'
import { buildIronMineBuildSkeleton } from '@src/game/models/buildings/ironMineBuildModel'
import { buildWorkshopBuildSkeleton } from '@src/game/models/buildings/workshopBuildModel'
import { buildFisheryBuildSkeleton } from '@src/game/models/buildings/fisheryBuildModel'
import { buildSmokehouseBuildSkeleton } from '@src/game/models/buildings/smokehouseBuildModel'
import { buildPlantationBuildSkeleton } from '@src/game/models/buildings/plantationBuildModel'
import { buildTavernBuildSkeleton } from '@src/game/models/buildings/tavernBuildModel'
import { PARTS } from '@src/game/models/parts/registry'
import { buildFoundationGeometry } from '@src/game/models/buildings/foundationModel'
import { createFlagMaterial } from '@src/game/render/flagMaterial'
import { LINE_LAYER_Y, SHADOW_LAYER_Y } from '@src/game/models/layers'
import {
  ROCK_SHADOW_COLOR,
  ROCK_SHADOW_OPACITY,
  collectRockColors,
  pushRock,
  pushRockShadow,
} from '@src/game/models/nature/rockModel'
import {
  collectDepositColors,
  pushDeposit,
  pushDepositShadow,
} from '@src/game/models/nature/depositModel'
import { createShadowMaterial } from '@src/game/render/shadow'
import { colorOf, groundJitter } from '@src/game/render/terrainPalette'
import {
  createSceneTint,
  createSeasonBlend,
  createTreeMaterial,
} from '@src/game/render/treeMaterial'
import { createTerrainSurfaceMaterial } from '@src/game/render/terrainSurfaceMaterial'
import { TREE_SEASON_COLORS } from '@src/game/render/treeSeasons'
import {
  TREE_SHADOW_COLOR,
  TREE_SHADOW_OPACITY,
  TREE_TOP_Y,
  buildTreeBatch,
  collectTreeColors,
  type TreeBatch,
  type TreeColors,
} from '@src/game/models/nature/treeModel'
import type { BuildBone, TreeItem } from '@src/game/models/types'

/** 四宫格的方位角（度）：相邻两格差 90°，同屏就是四个面 */
export const PANEL_AZIMUTHS = [45, 135, 225, 315] as const

/** 取景留白：外接圆之外再多看一点，转到哪个方位角都不裁 */
const CONTENT_MARGIN = 0.15
/** 缺省的样张占地：一格，格心在原点 */
const ONE_TILE: readonly TileCoord[] = [{ col: 0, row: 0 }]

/** 这件样张铺几格地：双格的几何跨到隔壁格，地面、描边与取景都跟着铺开 */
function tilesOf(specimen: AssetSpecimen): readonly TileCoord[] {
  if (specimen.kind === 'building') return BUILDINGS[specimen.id].tiles ?? ONE_TILE
  return ONE_TILE
}
/** 树冠顶端：树模型高度 × 最大缩放；素材页取景的上边缘按它算 */
const TREE_TOP = TREE_TOP_Y * TREE_SCALE_MAX
/** 上下留白：树顶之上、格子前沿之下各留一点，别贴着格子边 */
const VERTICAL_MARGIN = 0.2
/** 幼林预览：色阶往亮尖顶那边提多少（越小越接近成林） */
const YOUNG_TINT = 0.35
/** 地形素材的内容高度：草叶最高的那档，取景的上边缘按它算 */
const TILE_TOP = 0.3
/** 单格描边 */
const OUTLINE_COLOR = '#c5c0b6'
/** 夜空：底色、顶点色冷调与描边；白天用纯白与透明清屏 */
const NIGHT_SKY = 0x1b2433
const NIGHT_TINT = new Color('#aeb4c5')
const NIGHT_OUTLINE = '#46506a'
const DAY_TINT = new Color('#ffffff')

/** 施工动画样张的施工骨架：按样张 id 取；漏一个样张类型检查就报错 */
const BUILD_SKELETONS = {
  'base-camp-build': buildCampBuildSkeleton,
  'grand-camp-build': buildGrandCampBuildSkeleton,
  'great-camp-build': buildGreatCampBuildSkeleton,
  'lumber-camp-build': buildLumberCampBuildSkeleton,
  'timber-camp-build': buildTimberCampBuildSkeleton,
  'sawmill-build': buildSawmillBuildSkeleton,
  'warehouse-build': buildWarehouseBuildSkeleton,
  'market-build': buildMarketBuildSkeleton,
  'migrant-camp-build': buildMigrantCampBuildSkeleton,
  'quarry-build': buildQuarryBuildSkeleton,
  'stone-yard-build': buildStoneYardBuildSkeleton,
  'residence-build': buildResidenceBuildSkeleton,
  'stone-residence-build': buildStoneResidenceBuildSkeleton,
  'festival-center-build': buildFestivalCenterBuildSkeleton,
  'clay-pit-build': buildClayPitBuildSkeleton,
  'brick-kiln-build': buildBrickKilnBuildSkeleton,
  'iron-mine-build': buildIronMineBuildSkeleton,
  'workshop-build': buildWorkshopBuildSkeleton,
  'fishery-build': buildFisheryBuildSkeleton,
  'smokehouse-build': buildSmokehouseBuildSkeleton,
  'plantation-build': buildPlantationBuildSkeleton,
  'tavern-build': buildTavernBuildSkeleton,
} satisfies Record<BuildId, () => readonly BuildBone[]>

export interface AssetPanelOptions {
  /** 这个格子的方位角（度） */
  azimuth: number
  /** 这一格画了多少三角形（换样张时变一次，不是每帧都报） */
  onTrianglesChange?: (triangles: number) => void
}

export interface AssetPanelHandle {
  /** 换一件样张（重建这一格的几何，材质与时钟不动） */
  setSpecimen(specimen: AssetSpecimen): void
  /** 切白天 / 夜晚（底色、色偏与火光强度一起换） */
  setNight(isNight: boolean): void
  /** 换季节（地面与树色重建；`snow` 是雪盖档 —— 素材页的「冬雪」用，四季都不带雪） */
  setSeason(season: SeasonKind, snow: boolean): void
  /** 换建造阶段（只对建筑样张有意义：地基 / 建造中 / 建成 / 施工动画） */
  setStage(stage: AssetStage): void
  /** 换田地这一茬（只对田地样张有意义：播种 / 成长 / 结果 / 收获完） */
  setCropStage(stage: CropStage): void
  /** 烟的播 / 停（只对有烟的样张有意义：如熏鱼坊的烧鱼堆） */
  setSmokePlaying(playing: boolean): void
  /** 幼林预览（只对地面样张的树有意义）：同一批树缩小、色阶提亮 */
  setYoung(young: boolean): void
  /** 推进树摆 / 旗面 / 火焰，单位是现实秒；每帧由页面喂进来 */
  advance(realSeconds: number): void
  /** 释放渲染器、几何与观察者 */
  dispose(): void
}

/**
 * 村民在这一格里站哪：一群人分两排（后排错半格，不挡前排的肩，朝向微摆像在听人说话）；
 * 单人（推车）站中间偏后，把前半格让给车头 —— 车比人还占地方。
 */
function villagerSpot(crew: number, index: number): { x: number; z: number; yaw: number } {
  if (crew === 1) return { x: 0, z: -0.16, yaw: 0.12 }
  const yaws = [0.12, -0.16, 0.06, -0.08, 0.18, -0.05]
  const row = index < 3 ? 0 : 1
  return {
    x: ((index % 3) - 1) * 0.36 + (row === 0 ? 0.05 : -0.05),
    z: row === 0 ? 0.22 : -0.21,
    yaw: yaws[index] ?? 0,
  }
}

/**
 * 地表主体色：老纯色地板的配色（两档斑驳与季节变换都在 `terrainPalette` 里），
 * 深档就是它自己压暗一档 —— 台面斑驳的深浅变化从这来。
 */
function surfaceOf(specimen: AssetSpecimen, season: SeasonKind): [Color, Color] {
  const [r, g, b] = colorOf(specimen.terrain, 0, 0, 0, season)
  const base = new Color(r, g, b)
  return [base, base.clone().multiplyScalar(0.93)]
}

/** 一格的外框：六边形六条边，闭合成圈 */
function hexOutlinePositions(center: HexPoint, y: number): number[] {
  const positions: number[] = []
  for (let corner = 0; corner < 6; corner++) {
    const a = HEX_CORNERS[corner]!
    const b = HEX_CORNERS[(corner + 1) % 6]!
    positions.push(center.x + a.x, y, center.z + a.z, center.x + b.x, y, center.z + b.z)
  }
  return positions
}

/** 施工骨架挂好的一根骨：节点 + 进场 + 弹出的缩放锚点；落 / 升的件影子另挂一份在地面 */
interface MountedBuildBone {
  readonly node: Group
  readonly shadowNode: Group | null
  readonly enter: BuildEnter
  readonly anchor: { readonly x: number; readonly z: number }
}

/** 取景范围：内容围着 (`x`, `z`) 转，`halfWidth` 之内都装得下 */
interface ContentExtent {
  readonly x: number
  readonly z: number
  readonly halfWidth: number
  /** 内容高度与进深：上留白按它算（树是树顶 / 树冠摊开，地形样张是草高 / 格子进深） */
  readonly top: number
  readonly depth: number
}

/**
 * 取景：横向按六边形外接圆（转到哪个方位角都装得下），纵向按「格子进深 + 树顶」。
 *
 * 地面在一格里前后各占 1 个单位，35° 俯角下投影压扁到 sin(e) 倍，
 * 内容重心不在格心上（树往上长），把相机目标点沿「相机上方」挪半个差值。
 */
function frame(
  camera: OrthographicCamera,
  width: number,
  height: number,
  azimuth: number,
  extent: ContentExtent,
): void {
  const above =
    extent.top * Math.cos(DEFAULT_ELEVATION) +
    extent.depth * Math.sin(DEFAULT_ELEVATION) +
    VERTICAL_MARGIN
  const below = HEX_SIZE * Math.sin(DEFAULT_ELEVATION) + VERTICAL_MARGIN
  const pixelsPerUnit = Math.min(
    width / (extent.halfWidth * 2),
    height / (above + below),
  )
  const halfWidth = width / pixelsPerUnit / 2
  const halfHeight = height / pixelsPerUnit / 2
  camera.left = -halfWidth
  camera.right = halfWidth
  camera.top = halfHeight
  camera.bottom = -halfHeight
  camera.updateProjectionMatrix()

  const radians = (azimuth * Math.PI) / 180
  const direction = new Vector3(
    Math.cos(DEFAULT_ELEVATION) * Math.sin(radians),
    Math.sin(DEFAULT_ELEVATION),
    Math.cos(DEFAULT_ELEVATION) * Math.cos(radians),
  )
  const cameraUp = new Vector3(
    -Math.sin(DEFAULT_ELEVATION) * Math.sin(radians),
    Math.cos(DEFAULT_ELEVATION),
    -Math.sin(DEFAULT_ELEVATION) * Math.cos(radians),
  )
  const target = new Vector3(extent.x, 0, extent.z).addScaledVector(cameraUp, (above - below) / 2)
  camera.position.copy(target).addScaledVector(direction, 40)
  camera.lookAt(target)
}

/** 建一个展示格：一个渲染器、一套素材几何，换样张时只重建几何 */
export async function createAssetPanel(
  container: HTMLElement,
  options: AssetPanelOptions,
): Promise<AssetPanelHandle> {
  const renderer = new WebGPURenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  // 卡片底色由 CSS 给，画布透明清屏
  renderer.setClearColor(0x000000, 0)
  // 绘制量由我们自己按帧清，渲染后立刻读
  renderer.info.autoReset = false
  await renderer.init()
  container.appendChild(renderer.domElement)

  const scene = new Scene()
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 200)

  const materials: Material[] = []
  const materialOf = <T extends Material>(material: T): T => {
    materials.push(material)
    return material
  }

  const time = uniform(0)
  const sceneTint = createSceneTint()
  const seasonBlend = createSeasonBlend()
  const treeMaterial = materialOf(createTreeMaterial(time, sceneTint, seasonBlend))
  const treeShadowMaterial = materialOf(
    createShadowMaterial(TREE_SHADOW_COLOR, TREE_SHADOW_OPACITY),
  )
  const rockMaterial = materialOf(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }))
  const rockShadowMaterial = materialOf(
    createShadowMaterial(ROCK_SHADOW_COLOR, ROCK_SHADOW_OPACITY),
  )
  // 田里的作物用自己的风：叶片轻，摆得比帆布明显
  const cropMaterial = materialOf(createSwayMaterial(time, CROP_WIND, sceneTint))
  const outlineMaterial = materialOf(new LineBasicMaterial({ color: OUTLINE_COLOR }))
  // 地面顶点色也要吃昼夜色偏：`colorNode` 里乘 `sceneTint`，不再给材质设 color
  const fillMaterial = materialOf(new MeshBasicNodeMaterial({ side: DoubleSide }))
  fillMaterial.colorNode = mix(
    attribute('color', 'vec3'),
    attribute('colorNext', 'vec3'),
    seasonBlend,
  ).mul(sceneTint)
  // 地形样张：地面那套换季 / 昼夜之上，水面顶点（`waterMix` 1）多一层波光；冬天冰封就停
  const terrainFrozen = uniform(0)
  const terrainMaterial = materialOf(
    createTerrainSurfaceMaterial(time, sceneTint, seasonBlend, terrainFrozen),
  )
  // 建筑：本体 / 阴影 / 门洞暖光 / 火苗 / 光池，与旗面、光晕同一个时钟
  const buildingMaterials = createBuildingMaterials(time, sceneTint)
  for (const material of [
    buildingMaterials.body,
    buildingMaterials.shadow,
    buildingMaterials.doorGlow,
    buildingMaterials.flame,
    buildingMaterials.pool,
    buildingMaterials.halo,
    buildingMaterials.haloOuter,
  ]) {
    materialOf(material)
  }
  const flagMaterial = materialOf(createFlagMaterial(time, sceneTint))
  /**
   * 施工动画的揭开线：帆布在线下才画（`revealBelow`）、骨架在线上才画（`revealAbove`）——
   * 两个裁剪组共用一个高度，布扫上去、骨架让位。WebGPU 的裁剪挂在 `ClippingGroup` 节点上。
   */
  const revealBelow = new Plane(new Vector3(0, -1, 0), 0)
  const revealAbove = new Plane(new Vector3(0, 1, 0), 0)
  const villagerBodyMaterial = materialOf(createVillagerBodyMaterial(sceneTint))
  // 草叶 / 花头的实例材质：弯、摆与颜色都按实例属性走
  const bladeMaterial = materialOf(createBladeMaterial(time, sceneTint, seasonBlend))

  /** 当前这一格的几何：换样张时整组丢掉 */
  let content: Group | null = null
  let geometries: BufferGeometry[] = []
  /** 树林要推树摆、营地要推火焰；纯石滩不用 */
  let animates = false
  /** 白天 / 夜晚；夜里火光更亮，环境整体压暗 */
  let night = false
  /** 当前季节：地面与树色烘进顶点色，换季按 `seasonBlend` 淡过去 */
  let season: SeasonKind = DEFAULT_SEASON
  /** 雪盖档：只在「冬雪」开，给冬季色板提雪、石与矿点盖顶 */
  let snowed = false
  /** 当前建造阶段与动画档：只对建筑样张有意义 */
  let stage: AssetStage = 'finished'
  /** 当前这一茬：只对田地样张有意义 */
  let crop: CropStage = DEFAULT_CROP_STAGE
  let fading = false
  /** 当前样张：换季要按它重算颜色 */
  let currentSpecimen: AssetSpecimen | null = null
  /** 换色用的两份顶点色：淡完把「后」落成「前」 */
  let fillColorAttribute: Float32BufferAttribute | null = null
  let fillColorNextAttribute: Float32BufferAttribute | null = null
  /** 石与矿点的一份顶点色：它们没有淡化缓冲，换季同帧整份换掉 */
  let rockColorAttribute: Float32BufferAttribute | null = null
  let depositColorAttribute: Float32BufferAttribute | null = null
  /** 这一格画的那批树（样张的林子或营地边的幼树）：换季要按它重算「后」那一份色 */
  let treeBatch: TreeBatch | null = null
  /** 地形素材的草皮台：换季同样只重算「后」那一份色 */
  let terrainBatch: TerrainTileBatch | null = null
  /** 样张的花实例：按季节改 count 控开几成 */
  let terrainFlowers: { blades: InstancedMesh; heads: InstancedMesh | null; base: number; flowers: number } | null = null
  /** 草叶 / 花头的实例网格：换样张时整批释放 */
  let instanceMeshes: InstancedMesh[] = []
  /** 建成建筑每帧要动的件：火焰与光晕（伐木场没火，这份就是空的） */
  let camp: MountedBuilding | null = null
  /** 施工动画的骨：每帧按施工进度摆姿态（只对施工动画样张有意义） */
  let buildBones: MountedBuildBone[] | null = null
  /** 施工动画走过的现实秒：换样张时归零 */
  let buildElapsed = 0
  /** 揭开线的推进者（铺布那根骨）与线顶高度：骨架与帆布共用这条线 */
  let revealEnter: BuildEnter | null = null
  let revealTop = 1
  /** 村民：一格里每个人各一副骨架，每帧把待机姿态写上去（相位错开，不齐步走） */
  let villagers: MountedVillager[] = []
  /** 商队的驮驴：同样每头一副骨架，步态相位各自错开 */
  let donkeys: MountedDonkey[] = []
  /** 烟在不在冒：只对有烟的样张有意义（如熏鱼坊的烧鱼堆） */
  let smokePlaying = true
  /** 幼林预览：只对地面样张的树有意义 */
  let young = false

  /** 当前样张铺几格的取景范围：双格建筑围着两格的中心转 */
  let extent: ContentExtent = {
    x: 0,
    z: 0,
    halfWidth: HEX_SIZE + CONTENT_MARGIN,
    top: TREE_TOP,
    depth: TREE_SPREAD,
  }

  const geometryOf = (positions: number[]): BufferGeometry => {
    const geometry = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(positions, 3),
    )
    geometries.push(geometry)
    return geometry
  }

  /** 营地模型建好的几何也登记进来，换样张时一起释放 */
  const adopt = <T extends BufferGeometry>(geometry: T): T => {
    geometries.push(geometry)
    return geometry
  }

  /** 样张地面的顶点色：整格同色，每格 18 个顶点写满 */
  const fillColorsOf = (specimen: AssetSpecimen, target: SeasonKind): number[] => {
    const tiles = tilesOf(specimen)
    const colors: number[] = []
    for (const cell of tiles) {
      const [r, g, b] = colorOf(specimen.terrain, 0, 0, 0, target)
      const jitter = groundJitter(cell.col, cell.row, 0)
      for (let vertex = 0; vertex < HEX_FILL_VERTICES; vertex++) {
        colors.push(r * jitter, g * jitter, b * jitter)
      }
    }
    return colors
  }

  const clearContent = (): void => {
    camp?.smoke?.material.dispose()
    camp = null
    buildBones = null
    revealEnter = null
    villagers = []
    donkeys = []
    for (const mesh of instanceMeshes) mesh.dispose()
    instanceMeshes = []
    fillColorAttribute = null
    fillColorNextAttribute = null
    rockColorAttribute = null
    depositColorAttribute = null
    treeBatch = null
    terrainBatch = null
    terrainFlowers = null
    if (content === null) return
    scene.remove(content)
    for (const geometry of geometries) geometry.dispose()
    geometries = []
    content = null
    animates = false
  }

  /** 幼林的树色：每档往亮尖顶那边提一点，看着嫩 */
  const youngPalette = (colors: typeof TREE_SEASON_COLORS[SeasonKind]): typeof colors => ({
    tiers: colors.tiers.map((tier) => tier.clone().lerp(colors.tip, YOUNG_TINT)),
    trunk: colors.trunk,
    tip: colors.tip,
    snow: colors.snow,
  })

  /** 当季树色：「冬雪」档给当季色板提上雪盖，其余档原样 */
  const treeColorsOf = (kind: SeasonKind, snow: boolean): TreeColors =>
    snow ? { ...TREE_SEASON_COLORS[kind], snow: 1 } : TREE_SEASON_COLORS[kind]

  /**
   * 画一批树：本体走树材质（会摆、会换季），脚下补一层同形软阴影。
   * `young` 是幼林预览：同一个摆位上的树整体缩小、色阶往嫩处提一档 —— 长起来就是同一片林子。
   */
  const drawTrees = (group: Group, trees: readonly TreeItem[], young = false): void => {
    const palette = treeColorsOf(season, snowed)
    const batch = buildTreeBatch(
      young ? trees.map((tree) => ({ ...tree, scale: tree.scale * YOUNG_TREE_SCALE })) : trees,
      young ? youngPalette(palette) : palette,
    )
    group.add(new Mesh(adopt(batch.geometry), treeMaterial))
    group.add(new Mesh(geometryOf(batch.shadowPositions), treeShadowMaterial))
    treeBatch = batch
    animates = true
  }

  /** 进场的缩放锚点：`enter.from` 点名了就用它（布从帆布卷那儿铺开），没点名是件自己的中心 */
  const anchorOf = (bone: BuildBone): { x: number; z: number } => {
    const from = bone.enter.from
    if (from !== undefined) return { x: from.x, z: from.z }
    if (bone.kind !== 'parts') return { x: 0, z: 0 }
    bone.parts.body.computeBoundingBox()
    const box = bone.parts.body.boundingBox
    if (box === null) return { x: 0, z: 0 }
    return { x: (box.min.x + box.max.x) / 2, z: (box.min.z + box.max.z) / 2 }
  }

  const buildContent = (specimen: AssetSpecimen): void => {
    const group = new Group()
    content = group
    scene.add(group)

    const tiles = tilesOf(specimen)
    const centers = tiles.map((tile) => tileCenter(tile.col, tile.row))
    const centerX = centers.reduce((sum, center) => sum + center.x, 0) / centers.length
    const centerZ = centers.reduce((sum, center) => sum + center.z, 0) / centers.length
    const spread = Math.max(...centers.map((center) => Math.hypot(center.x - centerX, center.z - centerZ)))
    extent = {
      x: centerX,
      z: centerZ,
      halfWidth: HEX_SIZE + CONTENT_MARGIN + spread,
      // 地形素材只有一点草高：取景跟平铺的树 / 建筑分开算，样张才不掉在画面底上
      top: specimen.kind === 'terrain' ? TILE_TOP : TREE_TOP,
      depth: specimen.kind === 'terrain' ? HEX_SIZE : TREE_SPREAD,
    }

    // 地形素材自带一块草皮台：不铺平地填色、不描格线，台沿就是边界；
    // 草叶 / 花头是实例：一份单件几何画 N 遍，弯、摆与颜色在材质里按实例属性走
    if (specimen.kind === 'terrain') {
      const batch = buildTerrainTile(
        specimen,
        terrainTileColorsOf(season, snowed),
        surfaceOf(specimen, season),
      )
      terrainBatch = batch
      terrainFlowers = null
      group.add(new Mesh(adopt(batch.geometry), terrainMaterial))
      for (const pack of [batch.blades, batch.heads]) {
        if (pack.count === 0) continue
        adopt(pack.geometry)
        const mesh = new InstancedMesh(pack.geometry, bladeMaterial, pack.count)
        mesh.instanceMatrix.array.set(pack.matrices)
        // 单件几何在原点、实例散布整格：包围球算不出实例范围，不裁
        mesh.frustumCulled = false
        instanceMeshes.push(mesh)
        group.add(mesh)
        if (pack === batch.blades) {
          terrainFlowers = {
            blades: mesh,
            heads: null,
            base: batch.bladeBase,
            flowers: batch.flowerCount,
          }
        } else if (terrainFlowers !== null) {
          terrainFlowers.heads = mesh
        }
      }
      applyTerrainBloom(season)
      animates = true
      return
    }

    // 地面：每格的顶点色就是它自己的地形色；样张固定取第 0 格的花样
    const fill = geometryOf(buildFillPositions(tiles))
    const fillColors = fillColorsOf(specimen, season)
    fillColorAttribute = new Float32BufferAttribute(fillColors, 3)
    fillColorNextAttribute = new Float32BufferAttribute(fillColors, 3)
    fill.setAttribute('color', fillColorAttribute)
    fill.setAttribute('colorNext', fillColorNextAttribute)
    group.add(new Mesh(fill, fillMaterial))

    // 描边：与地图的岛内网格线同色，一格一圈
    for (const center of centers) {
      group.add(
        new LineSegments(geometryOf(hexOutlinePositions(center, LINE_LAYER_Y)), outlineMaterial),
      )
    }

    if (specimen.kind === 'field') {
      // 一茬田就是一格作物：苗床与植株共用一份几何，只有植株按 `crop` 换
      const parts = FIELDS[specimen.id](crop)
      group.add(new Mesh(adopt(parts.body), cropMaterial))
      group.add(new Mesh(adopt(parts.shadow), buildingMaterials.shadow))
      animates = true
      return
    }

    if (specimen.kind === 'part') {
      // 构件就是一件建成的小件：旗照飘、火照烧、烟照冒，没有工地阶段
      camp = mountFinishedBuilding(
        group,
        PARTS[specimen.id](),
        buildingMaterials,
        flagMaterial,
        { track: adopt },
      )
      animates = true
      return
    }

    if (specimen.kind === 'building') {
      const models = BUILDINGS[specimen.id]
      if (stage === 'animation' && specimen.animation !== undefined) {
        // 施工动画：骨架逐块挂进各自的节点，姿态每帧按施工进度摆
        buildElapsed = 0
        revealEnter = null
        revealTop = 1
        buildBones = BUILD_SKELETONS[specimen.animation]().map((bone) => {
          const node = new Group()
          let shadowNode: Group | null = null
          if (bone.kind === 'parts') {
            // 揭开线上的骨套进裁剪组：帆布在线下、骨架在线上
            let host: Group = node
            if (bone.enter.reveal !== undefined) {
              const clip = new ClippingGroup()
              clip.clippingPlanes = [bone.enter.reveal === 'below' ? revealBelow : revealAbove]
              node.add(clip)
              host = clip
            }
            if (needsGroundShadow(bone)) {
              shadowNode = new Group()
              group.add(shadowNode)
            }
            mountBuildingParts(host, bone.parts, buildingMaterials, {
              track: adopt,
              shadowHost: shadowNode ?? undefined,
            })
            mountFireHalo(host, bone.parts, buildingMaterials)
            if (bone.enter.kind === 'unfurl') revealEnter = bone.enter
            if (bone.enter.reveal !== undefined) {
              bone.parts.body.computeBoundingBox()
              revealTop = Math.max(revealTop, (bone.parts.body.boundingBox?.max.y ?? 1) * 1.03)
            }
          } else if (bone.kind === 'flag') {
            const mesh = new Mesh(adopt(bone.flag.geometry), flagMaterial)
            mesh.position.set(bone.flag.anchor.x, 0, bone.flag.anchor.z)
            mesh.rotation.y = bone.flag.yaw
            node.add(mesh)
          } else {
            // 树是树：走树材质，跟着季节变色
            drawTrees(node, bone.trees)
          }
          group.add(node)
          return { node, shadowNode, enter: bone.enter, anchor: anchorOf(bone) }
        })
        animates = true
        return
      }
      // 建造中与地基只有本体与阴影：没有火、没有旗、没有门洞暖光；
      // 没有建造态的建筑（商队出现点）落去画地基那档
      if (stage === 'construction' && models.construction !== undefined) {
        mountBuildingParts(group, models.construction(), buildingMaterials, { track: adopt })
        return
      }
      if (stage !== 'finished') {
        // 地基一格一块：共用的夯土台（或这座建筑自己的地基），铺几格就摆几块
        for (const center of centers) {
          const at = new Group()
          at.position.set(center.x, 0, center.z)
          mountBuildingParts(
            at,
            models.foundation?.() ?? buildFoundationGeometry(),
            buildingMaterials,
            { track: adopt },
          )
          group.add(at)
        }
        return
      }
      const finished = models.finished()
      camp = mountFinishedBuilding(
        group,
        finished,
        buildingMaterials,
        flagMaterial,
        { track: adopt },
      )
      animates = true
      // 栏内那几棵树不在建筑几何里：它们是树，跟着季节变色
      drawTrees(group, finished.trees)
      return
    }

    if (specimen.kind === 'villager') {
      // 手上的家伙一群人共用一份（同一动作同一件），换样张时随其它几何一起释放
      const cart = specimen.action === 'cart' ? buildVillagerCart() : null
      if (cart !== null) for (const geometry of Object.values(cart)) adopt(geometry)
      const tool = cart === null ? buildVillagerTool(specimen.action) : null
      const sharedTool = tool === null ? null : adopt(tool)
      villagers = specimen.seeds.map((seed, index) => {
        const spot = villagerSpot(specimen.seeds.length, index)
        return mountVillager(
          group,
          buildVillagerGeometry(villagerRecipe(seed)),
          villagerBodyMaterial,
          buildingMaterials.shadow,
          {
            track: adopt,
            x: spot.x,
            z: spot.z,
            yaw: spot.yaw,
            action: specimen.action,
            tool: sharedTool,
            cart,
          },
        )
      })
      animates = true
      return
    }

    if (specimen.kind === 'caravan') {
      // 驻扎：帐篷 + 火堆（建成态的件，火焰 / 光晕每帧照常动）+ 两头趴着的驴，没有牵绳
      if (specimen.setup === 'camp') {
        const site = buildCaravanCamp()
        camp = mountFinishedBuilding(
          group,
          site.site,
          buildingMaterials,
          flagMaterial,
          { track: adopt },
        )
        donkeys = site.donkeys.map((donkey) =>
          mountDonkey(
            group,
            buildDonkeyGeometry(donkey.recipe, donkey.gear),
            villagerBodyMaterial,
            buildingMaterials.shadow,
            { track: adopt, x: donkey.spot.x, z: donkey.spot.z, yaw: donkey.spot.yaw, lying: true, scale: donkey.scale },
          ),
        )
        animates = true
        return
      }
      // 人、驴、牵绳：牵绳是静几何（两端点烤死在绑定姿态），混在身体材质里画
      const action: VillagerAction = specimen.setup === 'walk' ? 'walk' : 'idle'
      const caravan = buildCaravan(specimen.setup)
      villagers = caravan.people.map((person) =>
        mountVillager(
          group,
          buildVillagerGeometry(villagerRecipe(person.seed)),
          villagerBodyMaterial,
          buildingMaterials.shadow,
          {
            track: adopt,
            x: person.spot.x,
            z: person.spot.z,
            yaw: person.spot.yaw,
            action,
          },
        ),
      )
      donkeys = caravan.donkeys.map((donkey) =>
        mountDonkey(
          group,
          buildDonkeyGeometry(donkey.recipe, donkey.gear),
          villagerBodyMaterial,
          buildingMaterials.shadow,
          {
            track: adopt,
            x: donkey.spot.x,
            z: donkey.spot.z,
            yaw: donkey.spot.yaw,
            action,
            grazing: donkey.grazing,
            scale: donkey.scale,
          },
        ),
      )
      group.add(new Mesh(adopt(caravan.rope), villagerBodyMaterial))
      animates = true
      return
    }

    if (specimen.trees.length > 0) drawTrees(group, specimen.trees, young)

    if (specimen.rocks.length > 0) {
      const positions: number[] = []
      const rockColors: number[] = []
      const shadows: number[] = []
      for (const rock of specimen.rocks) {
        pushRock(positions, rockColors, rock, snowed ? 1 : 0)
        pushRockShadow(shadows, rock.x, rock.z, SHADOW_LAYER_Y, rock.scale)
      }
      const rockGeometry = geometryOf(positions)
      rockColorAttribute = new Float32BufferAttribute(rockColors, 3)
      rockGeometry.setAttribute('color', rockColorAttribute)
      group.add(new Mesh(rockGeometry, rockMaterial))
      group.add(new Mesh(geometryOf(shadows), rockShadowMaterial))
    }

    if (specimen.deposits.length > 0) {
      const positions: number[] = []
      const colors: number[] = []
      const shadows: number[] = []
      for (const deposit of specimen.deposits) {
        pushDeposit(positions, colors, deposit, snowed ? 1 : 0)
        pushDepositShadow(shadows, deposit, SHADOW_LAYER_Y)
      }
      const depositGeometry = geometryOf(positions)
      depositColorAttribute = new Float32BufferAttribute(colors, 3)
      depositGeometry.setAttribute('color', depositColorAttribute)
      group.add(new Mesh(depositGeometry, rockMaterial))
      group.add(new Mesh(geometryOf(shadows), rockShadowMaterial))
    }
  }

  /** 每帧的动件：施工骨架的进场、烟的浓淡爬升与村民待机；火苗 / 光晕的明灭在 shader 里走 */
  const animateContent = (realSeconds = 1 / 60): void => {
    const seconds = Number(time.value)
    villagers.forEach((mounted, index) => mounted.pose(seconds + index * 2.3))
    donkeys.forEach((mounted, index) => mounted.pose(seconds + index * 2.3))
    if (buildBones !== null) {
      buildElapsed += realSeconds
      const progress = buildProgressOf(buildElapsed)
      for (const bone of buildBones) {
        poseBuildBone(bone.node, bone.shadowNode, bone.anchor, bone.enter, progress)
      }
      // 揭开线按铺布骨的进度往上升：帆布在线下、骨架在线上
      if (revealEnter !== null) {
        const y = bonePoseAt(revealEnter, progress).reveal * revealTop
        revealBelow.constant = y
        revealAbove.constant = -y
      }
    }
    if (camp === null) return
    if (camp.smoke !== null) stepSmoke(camp.smoke, realSeconds, smokePlaying)
  }

  /** 切昼夜：底色、描边与所有顶点色的冷调一起换，火光反而更亮 */
  const applyNight = (isNight: boolean): void => {
    night = isNight
    renderer.setClearColor(isNight ? NIGHT_SKY : 0x000000, isNight ? 1 : 0)
    sceneTint.value.copy(isNight ? NIGHT_TINT : DAY_TINT)
    rockMaterial.color.copy(isNight ? NIGHT_TINT : DAY_TINT)
    outlineMaterial.color.set(isNight ? NIGHT_OUTLINE : OUTLINE_COLOR)
    buildingMaterials.nightness.value = isNight ? 1 : 0
    buildingMaterials.flameTint.value.copy(isNight ? FIRE_FLAME_TINT : DAY_FLAME)
    buildingMaterials.halo.opacity = fireHaloOpacity(isNight ? 1 : 0)
    buildingMaterials.haloOuter.opacity = fireHaloOpacity(isNight ? 1 : 0, HALO_OUTER.dim)
    animateContent()
    render()
  }

  /** 上一帧报给外面的三角形数：树摆每帧都渲染，数值不变就不再回调 */
  let reportedTriangles = -1
  const render = (): void => {
    renderer.info.reset()
    renderer.render(scene, camera)
    const triangles = renderer.info.render.triangles
    if (triangles === reportedTriangles) return
    reportedTriangles = triangles
    options.onTrianglesChange?.(triangles)
  }

  /** 换样张走这里：几何整组重建，材质与时钟不动；占地变了要按新范围重取景 */
  const rebuild = (specimen: AssetSpecimen): void => {
    clearContent()
    buildContent(specimen)
    animateContent()
    resize()
  }

  /** 把当前显示的颜色落成新起点：过渡走完或中途换季都走这里 */
  const settleSeasonFade = (): void => {
    if (!fading) return
    const t = seasonBlend.value
    /** 两份颜色数组：淡完把「后」落成「前」（顶点色与实例色同一套接） */
    type Fadeable = { readonly array: TypedArray; needsUpdate: boolean }
    for (const [now, next] of [
      [fillColorAttribute, fillColorNextAttribute],
      [treeBatch?.colors ?? null, treeBatch?.colorsNext ?? null],
      [terrainBatch?.colors ?? null, terrainBatch?.colorsNext ?? null],
      [terrainBatch?.blades.colorsNow ?? null, terrainBatch?.blades.colorsNext ?? null],
      [terrainBatch?.heads.colorsNow ?? null, terrainBatch?.heads.colorsNext ?? null],
    ] as (readonly [Fadeable | null, Fadeable | null])[]) {
      if (now === null || next === null) continue
      for (let index = 0; index < now.array.length; index++) {
        now.array[index] += (next.array[index]! - now.array[index]!) * t
      }
      now.needsUpdate = true
    }
    fading = false
    seasonBlend.value = 0
  }

  /** 换季：只重算「换之后」的顶点色，颜色按 `seasonBlend` 淡过去 */
  /** 花季：春天五成、夏天全开、秋冬不开 */
  function applyTerrainBloom(season: SeasonKind): void {
    if (terrainFlowers === null) return
    const bloom = { spring: 0.5, summer: 1, autumn: 0, winter: 0 }[season]
    const open = Math.round(terrainFlowers.flowers * bloom)
    terrainFlowers.blades.count = terrainFlowers.base + open
    if (terrainFlowers.heads !== null) terrainFlowers.heads.count = open
  }

  const startSeasonFade = (next: SeasonKind, snow: boolean): void => {
    settleSeasonFade()
    if (currentSpecimen === null) return
    season = next
    snowed = snow
    terrainFrozen.value = isFrozenSeason(next) ? 1 : 0
    fading = true
    seasonBlend.value = 0
    if (fillColorNextAttribute !== null) {
      fillColorNextAttribute.array.set(fillColorsOf(currentSpecimen, next))
      fillColorNextAttribute.needsUpdate = true
    }
    if (treeBatch !== null) {
      treeBatch.colorsNext.array.set(
        collectTreeColors(treeBatch.items, treeColorsOf(next, snow)),
      )
      treeBatch.colorsNext.needsUpdate = true
    }
    if (terrainBatch !== null && currentSpecimen.kind === 'terrain') {
      const sets = collectTerrainTileColors(
        currentSpecimen,
        terrainTileColorsOf(next, snow),
        surfaceOf(currentSpecimen, next),
      )
      terrainBatch.colorsNext.array.set(sets.surface)
      terrainBatch.blades.colorsNext.array.set(sets.blades)
      terrainBatch.heads.colorsNext.array.set(sets.heads)
      terrainBatch.colorsNext.needsUpdate = true
      terrainBatch.blades.colorsNext.needsUpdate = true
      terrainBatch.heads.colorsNext.needsUpdate = true
      applyTerrainBloom(next)
    }
    // 石与矿点没有淡化缓冲：同帧整份换掉（雪只改顶点色，三角形数不变）
    const cover = snow ? 1 : 0
    const ground = currentSpecimen?.kind === 'ground' ? currentSpecimen : null
    if (ground !== null && rockColorAttribute !== null) {
      rockColorAttribute.array.set(collectRockColors(ground.rocks, cover))
      rockColorAttribute.needsUpdate = true
    }
    if (ground !== null && depositColorAttribute !== null) {
      depositColorAttribute.array.set(collectDepositColors(ground.deposits, cover))
      depositColorAttribute.needsUpdate = true
    }
    render()
  }

  const resize = (): void => {
    const width = container.clientWidth
    const height = container.clientHeight
    // 被放大挤走的格子（display: none）没有尺寸：留着上一帧画面，等它回来再重画
    if (width === 0 || height === 0) return
    renderer.setSize(width, height, false)
    frame(camera, width, height, options.azimuth, extent)
    render()
  }
  resize()

  const observer = new ResizeObserver(resize)
  observer.observe(container)

  return {
    setSpecimen(specimen: AssetSpecimen): void {
      currentSpecimen = specimen
      fading = false
      seasonBlend.value = 0
      rebuild(specimen)
    },
    setNight(isNight: boolean): void {
      if (isNight === night) return
      applyNight(isNight)
    },
    setSeason(next: SeasonKind, snow: boolean): void {
      if (next === season && snow === snowed && !fading) return
      startSeasonFade(next, snow)
    },
    setStage(next: AssetStage): void {
      if (next === stage) return
      stage = next
      if (currentSpecimen === null || currentSpecimen.kind !== 'building') return
      // 重建的几何已经按当前季节上色：淡到一半就换阶段会跳色，停在这里
      fading = false
      seasonBlend.value = 0
      rebuild(currentSpecimen)
    },
    setCropStage(next: CropStage): void {
      if (next === crop) return
      crop = next
      if (currentSpecimen === null || currentSpecimen.kind !== 'field') return
      fading = false
      seasonBlend.value = 0
      rebuild(currentSpecimen)
    },
    setSmokePlaying(playing: boolean): void {
      smokePlaying = playing
    },
    setYoung(next: boolean): void {
      if (next === young) return
      young = next
      if (currentSpecimen === null || currentSpecimen.kind !== 'ground') return
      fading = false
      seasonBlend.value = 0
      rebuild(currentSpecimen)
    },
    advance(realSeconds: number): void {
      if (!(realSeconds > 0)) return
      let seasonActive = false
      if (fading) {
        seasonBlend.value = Math.min(1, seasonBlend.value + realSeconds / SEASON_FADE_SECONDS)
        seasonActive = true
        if (seasonBlend.value >= 1) settleSeasonFade()
      }
      if (!animates && !seasonActive) return
      if (animates) time.value += realSeconds
      animateContent(realSeconds)
      render()
    },
    dispose(): void {
      observer.disconnect()
      clearContent()
      buildingMaterials.halo.map?.dispose()
      buildingMaterials.haloOuter.map?.dispose()
      void renderer.dispose()
      renderer.domElement.remove()
      for (const material of materials) material.dispose()
    },
  }
}
