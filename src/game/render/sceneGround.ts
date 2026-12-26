/**
 * 地面与湖面：每格一条顶点色的地面填充，水格另挂一张带波光 / 翻色的湖面。
 */
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicNodeMaterial,
  type Material,
  type Scene,
} from 'three/webgpu'
import { attribute, mix, uniform } from 'three/tsl'
import { HEX_FILL_VERTICES, buildFillPositions } from '@src/game/core/hex/grid'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { MapShape } from '@src/game/core/hex/mapShape'
import type { TileMap } from '@src/game/core/hex/tiles'
import { DEFAULT_SEASON, type SeasonKind } from '@src/game/core/season'
import {
  createLakeMaterial,
  createLakePairSum,
  type LakeFrozen,
  type LakePairSum,
} from '@src/game/render/lakeMaterial'
import { buildLakeFlipAttributes, buildLakeShimmerAttributes } from '@src/game/render/lakeShimmer'
import { colorOf, groundJitter } from '@src/game/render/terrainPalette'
import type { SceneReveal } from '@src/game/render/reveal'
import type { SceneClock, SceneTint, SeasonBlend } from '@src/game/render/treeMaterial'

export interface GroundLayerDeps {
  readonly scene: Scene
  readonly grid: MapShape
  readonly tiles: TileMap
  readonly landCells: readonly TileCoord[]
  readonly waterCells: readonly TileCoord[]
  readonly seasonBlend: SeasonBlend
  readonly sceneTint: SceneTint
  readonly sceneTime: SceneClock
  /** 逐格显形：给了就给地面 / 湖挂显形序、透明度走淡入 */
  readonly reveal?: SceneReveal
}

export interface GroundLayer {
  /** 每格一条顶点色：地形色按格查，整个六边形的 18 个顶点同色 */
  fillColors(fillCells: readonly TileCoord[], target: SeasonKind): number[]
  readonly fillColorAttribute: Float32BufferAttribute
  readonly fillColorNext: Float32BufferAttribute
  readonly lakeGeometry: BufferGeometry | null
  readonly lakePairFrom: LakePairSum
  readonly lakePairTo: LakePairSum
  /** 冰封程度：0 = 水、1 = 冰，跟季节一起淡 */
  readonly lakeFrozen: LakeFrozen
  dispose(): void
}

export function createGroundLayer(deps: GroundLayerDeps): GroundLayer {
  const { scene, grid, tiles, landCells, waterCells, seasonBlend, sceneTint, sceneTime } = deps

  const lakePairFrom = createLakePairSum(DEFAULT_SEASON)
  const lakePairTo = createLakePairSum(DEFAULT_SEASON)
  /** 冰封程度：0 = 水、1 = 冰，跟季节一起淡 */
  const lakeFrozen: LakeFrozen = uniform(0)

  /** 每格一条顶点色：地形色按格查，整个六边形的 18 个顶点同色（带 ±2% 微噪） */
  const fillColors = (fillCells: readonly TileCoord[], target: SeasonKind): number[] => {
    const colors: number[] = []
    for (const cell of fillCells) {
      const terrainHere = tiles.get(cell)?.terrain ?? 'flat'
      const [r, g, b] = colorOf(terrainHere, cell.col, cell.row, grid.seed, target)
      const jitter = groundJitter(cell.col, cell.row, grid.seed)
      for (let vertex = 0; vertex < HEX_FILL_VERTICES; vertex++) {
        colors.push(r * jitter, g * jitter, b * jitter)
      }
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
  if (deps.reveal !== undefined) {
    fillMaterial.opacityNode = deps.reveal.alpha()
    fillMaterial.transparent = true
    fillMaterial.depthWrite = false
    fillMaterial.forceSinglePass = true
    deps.reveal.attach(fillGeometry)
  }
  const fillMesh = new Mesh(fillGeometry, fillMaterial)
  // 透明队列分层：地面最底、网格线其次、家当最后 —— 并列排序时别让地面盖住线和家当
  fillMesh.renderOrder = -2
  scene.add(fillMesh)

  // 湖面：一张几何带波光 / 翻色参数；没有水格就不建
  let lakeGeometry: BufferGeometry | null = null
  let lakeMaterial: Material | null = null
  let lakeMesh: Mesh | null = null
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
    deps.reveal?.attach(geometry)
    lakeMaterial = createLakeMaterial(
      sceneTime,
      grid.seed,
      seasonBlend,
      lakePairFrom,
      lakePairTo,
      lakeFrozen,
      sceneTint,
      deps.reveal?.alpha(),
    )
    lakeMesh = new Mesh(geometry, lakeMaterial)
    // 湖面与地面填色同在最底层：显形路径下两者都在透明队列，湖面排在地表素材（-1）之前
    lakeMesh.renderOrder = -2
    scene.add(lakeMesh)
  }

  return {
    fillColors,
    fillColorAttribute,
    fillColorNext,
    lakeGeometry,
    lakePairFrom,
    lakePairTo,
    lakeFrozen,
    dispose(): void {
      // 换图是「摘掉再建」：只放几何不摘 mesh，旧地面还会被重传重画一层
      scene.remove(fillMesh)
      if (lakeMesh !== null) scene.remove(lakeMesh)
      fillGeometry.dispose()
      lakeGeometry?.dispose()
      fillMaterial.dispose()
      lakeMaterial?.dispose()
    },
  }
}
