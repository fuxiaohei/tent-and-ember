/**
 * P4.2 地面层静态对照的 TS 参考渲染：真实地图（seed 42）的地面填充 + 湖面材质 + 网格线，
 * 与 Go 的 `internal/render` 场景同数据、同相机、同状态（sceneTime = 0、无昼夜色调）。
 *
 * 世界数据经 vite SSR 跑 TS 自己的 `createGameWorld`；几何 / 材质照 `hexGridScene.ts` 的
 * `createGroundLayer` / `addLines` 同款挂（湖面波光 / 翻色 / 冰面薄雪是 lakeMaterial 全量）。
 * 每张图渲染完立刻 `toDataURL` 再 POST 回 `serve.mjs` 落盘（`testdata/golden/render/ground-ref/<name>.png`）。
 *
 * 这份文件是**纯 JS**：它经虚拟模块喂给 vite，虚拟 id 不走 TS 转换（写成 .ts 会原样送到浏览器报语法错）。
 */
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicNodeMaterial,
  Scene,
  WebGPURenderer,
} from 'three/webgpu'
import { attribute, float, mix, uniform } from 'three/tsl'
import { createGameWorld } from '@src/game/world/gameWorld'
import {
  buildEdgeSegments,
  buildFillPositions,
  GRID_FRAME,
  HEX_FILL_VERTICES,
} from '@src/game/core/hex/grid'
import { HEX_SIZE, tileCenter } from '@src/game/core/hex/coords'
import { insideLookup, shapeBounds } from '@src/game/core/hex/mapShape'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import { LINE_LAYER_Y } from '@src/game/models/layers'
import { CameraRig } from '@src/game/render/cameraRig'
import { createLakeMaterial, createLakePairSum } from '@src/game/render/lakeMaterial'
import { createTerrainLayer } from '@src/game/render/sceneTerrain'
import { terrainTileColorsOf } from '@src/game/models/terrain/tilePalette'
import {
  buildLakeFlipAttributes,
  buildLakeShimmerAttributes,
} from '@src/game/render/lakeShimmer'
import { colorOf, groundJitter, lakePairSum } from '@src/game/render/terrainPalette'
import { createSceneTint, createSeasonBlend } from '@src/game/render/treeMaterial'
import { dayTintAt, nightnessAt, NIGHT_SKY } from '@src/game/render/dayTint'
import { layoutCloudShadows } from '@src/game/render/cloudLayout'
import { createCloudShadows } from '@src/game/render/cloudShadows'
import { createPrecipitation } from '@src/game/render/precipitation'
import { buildMapMask } from '@src/game/render/mapMask'
import { frameRect } from '@src/game/core/hex/coords'

/** TS hexGridScene 的 PIXELS_PER_UNIT：TILE_WIDTH_PX / TILE_WIDTH = 70 / (√3 · HEX_SIZE) */
const PIXELS_PER_UNIT = 70 / (Math.sqrt(3) * HEX_SIZE)
/** 与 Go 无头截图同条件：1×、开 MSAA 4×（Go 侧设备报 MSAA4x 时同款） */
const WIDTH = 800
const HEIGHT = 500
/** 内部网格线 / 地图轮廓（TS hexGridScene GRID_LINE / MAP_BOUNDARY） */
const GRID_LINE = '#e4e4e7'
const MAP_BOUNDARY = '#a1a1aa'

const SHOTS = [
  { name: 'ground-spring', season: 'spring', frozen: 0 },
  { name: 'ground-winter', season: 'winter', frozen: 1 },
  // P4 出口 5 组（白天 / 黄昏 / 夜晚 / 四季 / 雨雪）：昼夜色调 + 天气叠在同一个场景上
  { name: 'atm-day', season: 'spring', frozen: 0, phase: 'day', progress: 0.3 },
  { name: 'atm-dusk', season: 'spring', frozen: 0, phase: 'dusk', progress: 0.5 },
  { name: 'atm-night', season: 'spring', frozen: 0, phase: 'night', progress: 0.2 },
  { name: 'atm-winter', season: 'winter', frozen: 1, phase: 'day', progress: 0.3 },
  { name: 'atm-rain', season: 'spring', frozen: 0, phase: 'day', progress: 0.3, weather: 'rain' },
]

const state = { done: false, error: '', shots: 0 }
window.__groundRef = state

try {
  // —— 世界数据：TS 自己的生成链（与 Go 侧 golden 对拍过的那套） ——
  const world = createGameWorld({ frame: GRID_FRAME, seed: 42 })
  const view = world.view()
  const grid = view.grid
  const tiles = view.tiles
  const terrainOf = (cell) => tiles.get(cell)?.terrain ?? 'flat'
  const landCells = grid.cells.filter((cell) => !isWaterTerrain(terrainOf(cell)))
  const waterCells = grid.cells.filter((cell) => isWaterTerrain(terrainOf(cell)))

  const canvas = document.getElementById('c')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const renderer = new WebGPURenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(1)
  renderer.setSize(WIDTH, HEIGHT, false)
  // 清屏透明：露出页面底色（与 Go 侧同款）
  renderer.setClearColor(0x000000, 0)
  await renderer.init()

  // —— 相机：TS CameraRig（与 Go 的 internal/render/camera.go 同一套公式） ——
  const rig = new CameraRig(shapeBounds(grid), PIXELS_PER_UNIT)
  rig.resize(WIDTH, HEIGHT)

  const fillColors = (cells, season) => {
    const colors = []
    for (const cell of cells) {
      const [r, g, b] = colorOf(terrainOf(cell), cell.col, cell.row, grid.seed, season)
      const jitter = groundJitter(cell.col, cell.row, grid.seed)
      for (let vertex = 0; vertex < HEX_FILL_VERTICES; vertex++) {
        colors.push(r * jitter, g * jitter, b * jitter)
      }
    }
    return colors
  }

  for (const shot of SHOTS) {
    const scene = new Scene()
    const disposables = []

    // 地面填充：颜色 / colorNext 都按本季（静止帧不走过渡）
    const fill = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(buildFillPositions(landCells), 3),
    )
    fill.setAttribute('color', new Float32BufferAttribute(fillColors(landCells, shot.season), 3))
    fill.setAttribute('colorNext', new Float32BufferAttribute(fillColors(landCells, shot.season), 3))
    const fillMaterial = new MeshBasicNodeMaterial({ side: DoubleSide })
    const seasonBlend = createSeasonBlend()
    const sceneTint = createSceneTint()
    // 昼夜色调（P4 出口 5 组）：与 hexGridScene.applyTime 同口径——色调乘在材质上，清屏跟夜色
    let nightness = 0
    if (shot.phase !== undefined) {
      sceneTint.value.copy(dayTintAt(shot.phase, shot.progress, sceneTint.value))
      nightness = nightnessAt(shot.phase, shot.progress)
    }
    renderer.setClearColor(NIGHT_SKY, nightness)
    fillMaterial.colorNode = mix(attribute('color', 'vec3'), attribute('colorNext', 'vec3'), seasonBlend).mul(sceneTint)
    const fillMesh = new Mesh(fill, fillMaterial)
    fillMesh.renderOrder = -2 // P9.6 素材层 renderOrder -1 要压在 fill 上
    scene.add(fillMesh)
    disposables.push(fill, fillMaterial)

    // P9.6 素材层（G2 基准含 terrainField）：草叶花头 + 地表细节，静止帧 full fade
    const terrainLayer = createTerrainLayer({
      scene, grid, tiles, cells: [...landCells, ...waterCells],
      seasonBlend, sceneTint,
      sceneTime: uniform(0), frozen: float(0),
    })
    terrainLayer.setZoom(2) // LOD 全开（>0.96）
    terrainLayer.recolorNow(shot.season, shot.snow ?? 0)
    for (let i = 0; i < 20; i++) terrainLayer.advance(0.1) // 缓动落定（fade→1）
    console.error("[ground-ref] terrainLayer bands:", terrainLayer.field?.bands?.length ?? terrainLayer.bands?.length, "visible:", terrainLayer.visible, "fade:", terrainLayer.fade?.value ?? "?")
    disposables.push({ dispose: () => terrainLayer.dispose() })

    // 湖面：波光 / 翻色 / 冰面薄雪全量（createGroundLayer 同款）
    if (waterCells.length > 0) {
      const lake = new BufferGeometry()
        .setAttribute('position', new Float32BufferAttribute(buildFillPositions(waterCells), 3))
        .setAttribute('color', new Float32BufferAttribute(fillColors(waterCells, shot.season), 3))
        .setAttribute('colorNext', new Float32BufferAttribute(fillColors(waterCells, shot.season), 3))
      const shimmer = buildLakeShimmerAttributes(waterCells, grid.seed)
      lake.setAttribute('shimmerPhase', new Float32BufferAttribute(shimmer.phase, 1))
      lake.setAttribute('shimmerRate', new Float32BufferAttribute(shimmer.rate, 1))
      const flip = buildLakeFlipAttributes(waterCells, grid.seed, (cell) => terrainOf(cell) === 'lake')
      lake.setAttribute('flipPhase', new Float32BufferAttribute(flip.phase, 1))
      lake.setAttribute('flipRate', new Float32BufferAttribute(flip.rate, 1))
      const pair = createLakePairSum(shot.season)
      const frozen = uniform(shot.frozen)
      const time = uniform(0)
      const lakeMaterial = createLakeMaterial(time, grid.seed, seasonBlend, pair, pair, frozen, sceneTint)
      scene.add(new Mesh(lake, lakeMaterial))
      disposables.push(lake, lakeMaterial)
    }

    // 网格线 / 地图轮廓（hexGridScene 的 addLines 同款）
    const segments = buildEdgeSegments(grid.frame.cols, grid.frame.rows, insideLookup(grid))
    const addLines = (lines, color) => {
      const positions = []
      for (let index = 0; index < lines.length; index += 4) {
        positions.push(
          lines[index], LINE_LAYER_Y, lines[index + 1],
          lines[index + 2], LINE_LAYER_Y, lines[index + 3],
        )
      }
      const geometry = new BufferGeometry().setAttribute(
        'position',
        new Float32BufferAttribute(positions, 3),
      )
      // 线色乘昼夜色调（hexGridScene.applyTime 同口径：inner/boundary = 底色 × sceneTint）
      const material = new LineBasicMaterial({ color: new Color(color).multiply(sceneTint.value) })
      scene.add(new LineSegments(geometry, material))
      disposables.push(geometry, material)
    }
    addLines(segments.inner, GRID_LINE)
    addLines(segments.boundary, MAP_BOUNDARY)

    // —— 天气（P4 出口 5 组的雨雪组）：云影 + 降水，种子与 Go 侧同源（地图种子 42）——
    const disposables2 = []
    if (shot.weather !== undefined) {
      const mask = buildMapMask(grid.frame, tiles)
      const clouds = createCloudShadows({ field: layoutCloudShadows(frameRect(grid.frame), 42), mask })
      clouds.setVisible(true)
      clouds.setCoverage(shot.weather === 'rain' || shot.weather === 'snow' ? 1.32 : 1)
      for (let i = 0; i < 4; i++) clouds.advance(0, 0.5) // 淡入走完（1.6s）
      scene.add(clouds.group)
      disposables2.push({ dispose: () => clouds.dispose() })
      const rain = createPrecipitation({ cells: grid.cells, seed: 42, kind: shot.weather })
      rain.setVisible(true)
      for (let i = 0; i < 4; i++) rain.advance(0, 0.5)
      rain.advance(1, 0) // 下落一拍（与 Go 侧同口径的推进）
      scene.add(rain.group)
      disposables2.push({ dispose: () => rain.dispose() })
    }

    await renderer.renderAsync(scene, rig.camera)

    // 渲染完立刻读画布：WebGPU 画布的内容交给合成器之后不保证还在
    const dataUrl = canvas.toDataURL('image/png')
    const blob = await (await fetch(dataUrl)).blob()
    await fetch(`/save?name=${encodeURIComponent(shot.name)}`, { method: 'POST', body: blob })
    state.shots++

    for (const disposable of disposables) disposable.dispose?.()
    for (const disposable of disposables2) disposable.dispose?.()
  }
  state.done = true
  document.title = 'done'
} catch (error) {
  state.error = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error)
  document.title = 'error'
}
