/**
 * 压测场景：三角形模式铺一张填满视口的细分面片，draw call 模式铺满视口的方块阵，
 * 混合模式在同一屏里叠地面、实例、独立网格与透明层。
 *
 * 每帧手动清一次统计；`measure()` 先跳过首帧的几何上传，再按给定时长取平均。
 */
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Uint32BufferAttribute,
  Vector2,
  WebGPURenderer,
} from 'three/webgpu'

export type BenchMode = 'triangles' | 'drawcalls' | 'mixed'

export interface MixLoad {
  readonly triangles: number
  readonly calls: number
}

export interface BenchStats {
  readonly fps: number
  readonly frameMs: number
  /** 单帧在 render() 里花掉的 CPU 时间 */
  readonly cpuMs: number
  readonly triangles: number
  readonly drawCalls: number
  /** 画布的实际像素尺寸 */
  readonly width: number
  readonly height: number
}

export interface BenchSceneOptions {
  /** 约每 300ms 一次，给面板上的实时读数 */
  readonly onLive?: (stats: BenchStats) => void
}

export interface BenchScene {
  setMode(mode: BenchMode): void
  setLoad(load: number): void
  /** 混合场景：三角形预算按 地面 30% / 实例 40% / 独立网格 30% 分配 */
  setMix(load: MixLoad): void
  setPixelRatio(ratio: number): void
  /** 采样 `span` 毫秒；页面切到后台拿不到帧时返回 null */
  measure(span: number): Promise<BenchStats | null>
  dispose(): void
}

const CAMERA_FOV = 40
const CAMERA_Z = 6
/** 面片每边的最大分段数：2 × 2048² ≈ 8.4M 三角形 */
const MAX_SEGMENTS = 2048
const MAX_DRAW_CALLS = 16384
const SHEET_OVERSCAN = 1.08
const SHEET_WAVE = 0.05
const BOX_FILL = 0.72
const BOX_COLORS = ['#233a4b', '#36566a', '#4f7186', '#7d97a8']
const LIVE_MS = 300
const SAMPLE_WARMUP = 3
const SHEET_LOW = new Color('#0e1b24')
const SHEET_HIGH = new Color('#a6cbe2')
const MIX_GROUND_SHARE = 0.3
const MIX_TUFT_SHARE = 0.4
const MIX_GROUND_WAVE = 0.02
/** 实例用 detail 1 的二十面体：80 个三角形 */
const MIX_TUFT_TRIANGLES = 80
/** 二十面体按 detail 细分的三角形数是 20 × (detail + 1)²，独立网格取最接近的一档 */
const MIX_PROP_MAX_DETAIL = 8
const propTrianglesOf = (detail: number): number => 20 * (detail + 1) * (detail + 1)
const MIX_TUFT_GROUPS = 4
const MIX_OVERLAY_LAYERS = 2
const MIX_OVERLAY_OPACITY = 0.05
const MIX_TUFT_COLORS = ['#33563f', '#3f6947', '#4a744e', '#2c4d3a']
const MIX_PROP_COLORS = ['#8797a5', '#aebbc6', '#5f6f7d', '#d3dbe2']
const MIX_OVERLAY_COLORS = ['#9fd4ea', '#ffd9b0']

interface Sample {
  readonly span: number
  readonly finish: (stats: BenchStats | null) => void
  skip: number
  frames: number
  cpuSum: number
  start: number
}

/** 稳定的伪随机，用来铺实例与网格的位置 */
const hash01 = (value: number): number => {
  const x = Math.sin(value * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** 铺满视口的分段面片：顶点在 z 上起伏，颜色按高度取，宽高比跟着视口走 */
function sheetGeometry(
  segments: number,
  width: number,
  height: number,
  wave = SHEET_WAVE,
): BufferGeometry {
  const count = segments + 1
  const vertices = count * count
  const position = new Float32Array(vertices * 3)
  const color = new Float32Array(vertices * 3)
  const amplitude = height * wave
  let at = 0
  for (let row = 0; row < count; row++) {
    const y = -height / 2 + (row / segments) * height
    for (let col = 0; col < count; col++) {
      const x = -width / 2 + (col / segments) * width
      const z = Math.sin(x * 5.1 + y * 1.8) * Math.cos(y * 4.6 - x * 1.4) * amplitude
      position[at] = x
      position[at + 1] = y
      position[at + 2] = z
      const mix = (z / amplitude + 1) * 0.5
      color[at] = SHEET_LOW.r + (SHEET_HIGH.r - SHEET_LOW.r) * mix
      color[at + 1] = SHEET_LOW.g + (SHEET_HIGH.g - SHEET_LOW.g) * mix
      color[at + 2] = SHEET_LOW.b + (SHEET_HIGH.b - SHEET_LOW.b) * mix
      at += 3
    }
  }

  const index = new Uint32Array(segments * segments * 6)
  let corner = 0
  for (let row = 0; row < segments; row++) {
    for (let col = 0; col < segments; col++) {
      const a = row * count + col
      const b = a + 1
      const c = a + count
      const d = c + 1
      index[corner] = a
      index[corner + 1] = b
      index[corner + 2] = c
      index[corner + 3] = b
      index[corner + 4] = d
      index[corner + 5] = c
      corner += 6
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(color, 3))
  geometry.setIndex(new Uint32BufferAttribute(index, 1))
  return geometry
}

/** 显卡名：WebGL 的 debug 串比 WebGPU 的 adapter.info 具体 */
export function readGpuName(): string {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2')
  if (!gl) return '未知显卡'
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const name = debug
    ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
    : String(gl.getParameter(gl.RENDERER))
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return name
}

export async function createBenchScene(
  host: HTMLElement,
  options: BenchSceneOptions = {},
): Promise<BenchScene> {
  const gpu = (navigator as Navigator & { gpu?: unknown }).gpu
  if (!gpu) throw new Error('WebGPU 不可用')

  const renderer = new WebGPURenderer({ antialias: true, alpha: true })
  await renderer.init()
  renderer.setClearColor(0x000000, 0)
  renderer.info.autoReset = false
  host.appendChild(renderer.domElement)

  const scene = new Scene()
  const camera = new PerspectiveCamera(CAMERA_FOV, 1, 0.1, 100)
  camera.position.set(0, 0, CAMERA_Z)
  camera.lookAt(0, 0, 0)

  let width = 0
  let height = 0
  let visibleWidth = 1
  let visibleHeight = 1
  let pixelRatio = Math.min(window.devicePixelRatio, 2)
  let drawingWidth = 0
  let drawingHeight = 0
  let mode: BenchMode = 'triangles'
  let load = 1

  let sheet: Mesh | null = null
  let sheetMaterial: MeshBasicMaterial | null = null
  let sheetSegments = 0
  let boxGroup: Group | null = null
  let boxGeometry: BoxGeometry | null = null
  let boxMaterials: MeshBasicMaterial[] = []
  let boxes: Mesh[] = []

  let mixLoad: MixLoad = { triangles: 1_000_000, calls: 500 }
  let mixGroup: Group | null = null
  let mixMeshes: Mesh[] = []
  let mixTufts: InstancedMesh[] = []
  let mixGeometries: BufferGeometry[] = []

  let sampling: Sample | null = null
  let liveAt = performance.now()
  let liveStart = liveAt
  let liveFrames = 0
  let liveCpu = 0

  const drawingSize = new Vector2()
  // 混合场景的材质跨组合复用：换组合只重建几何，不重新编译管线
  const mixGroundMaterial = new MeshBasicMaterial({ vertexColors: true })
  const mixTuftMaterials = MIX_TUFT_COLORS.map((color) => new MeshBasicMaterial({ color }))
  const mixPropMaterials = MIX_PROP_COLORS.map((color) => new MeshBasicMaterial({ color }))
  const mixOverlayMaterials = MIX_OVERLAY_COLORS.map(
    (color) =>
      new MeshBasicMaterial({
        color,
        transparent: true,
        opacity: MIX_OVERLAY_OPACITY,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
  )

  const applySize = (): void => {
    width = Math.max(1, host.clientWidth)
    height = Math.max(1, host.clientHeight)
    renderer.setPixelRatio(pixelRatio)
    renderer.setSize(width, height, false)
    renderer.getDrawingBufferSize(drawingSize)
    drawingWidth = Math.round(drawingSize.x)
    drawingHeight = Math.round(drawingSize.y)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    visibleHeight = 2 * Math.tan((CAMERA_FOV * Math.PI) / 360) * CAMERA_Z
    visibleWidth = visibleHeight * camera.aspect
  }

  const applyTriangles = (): void => {
    const segments = Math.min(MAX_SEGMENTS, Math.max(2, Math.round(Math.sqrt(load / 2))))
    if (!sheet) {
      sheetMaterial = new MeshBasicMaterial({ vertexColors: true })
      sheet = new Mesh(
        sheetGeometry(segments, visibleWidth * SHEET_OVERSCAN, visibleHeight * SHEET_OVERSCAN),
        sheetMaterial,
      )
      sheet.frustumCulled = false
      sheet.matrixAutoUpdate = false
      scene.add(sheet)
      sheetSegments = segments
      return
    }
    if (segments === sheetSegments) return
    sheet.geometry.dispose()
    sheet.geometry = sheetGeometry(
      segments,
      visibleWidth * SHEET_OVERSCAN,
      visibleHeight * SHEET_OVERSCAN,
    )
    sheetSegments = segments
  }

  const applyDrawCalls = (): void => {
    const count = Math.min(MAX_DRAW_CALLS, Math.max(1, Math.round(load)))
    if (!boxGroup) {
      boxGroup = new Group()
      boxGeometry = new BoxGeometry(1, 1, 1)
      boxMaterials = BOX_COLORS.map((color) => new MeshBasicMaterial({ color }))
      scene.add(boxGroup)
    }
    while (boxes.length < count) {
      const mesh = new Mesh(boxGeometry!, boxMaterials[boxes.length % boxMaterials.length]!)
      boxGroup.add(mesh)
      boxes.push(mesh)
    }

    const cols = Math.max(1, Math.ceil(Math.sqrt(count * (visibleWidth / visibleHeight))))
    const rows = Math.ceil(count / cols)
    const cellWidth = visibleWidth / cols
    const cellHeight = visibleHeight / rows
    const depth = Math.min(cellWidth, cellHeight) * BOX_FILL
    for (let i = 0; i < boxes.length; i++) {
      const mesh = boxes[i]!
      mesh.visible = i < count
      if (!mesh.visible) continue
      mesh.position.set(
        -visibleWidth / 2 + ((i % cols) + 0.5) * cellWidth,
        -visibleHeight / 2 + (Math.floor(i / cols) + 0.5) * cellHeight,
        0,
      )
      mesh.scale.set(cellWidth * BOX_FILL, cellHeight * BOX_FILL, depth)
    }
  }

  const clearMix = (): void => {
    if (mixGroup) scene.remove(mixGroup)
    for (const mesh of mixMeshes) mesh.dispose()
    for (const tuft of mixTufts) tuft.dispose()
    for (const geometry of mixGeometries) geometry.dispose()
    mixMeshes = []
    mixTufts = []
    mixGeometries = []
    mixGroup = null
  }

  const buildMix = (): void => {
    clearMix()
    const groundTriangles = mixLoad.triangles * MIX_GROUND_SHARE
    const tuftTriangles = mixLoad.triangles * MIX_TUFT_SHARE
    const propTriangles = Math.max(20, mixLoad.triangles - groundTriangles - tuftTriangles)
    const propCount = Math.min(MAX_DRAW_CALLS, Math.max(1, Math.round(mixLoad.calls)))
    const group = new Group()
    mixGroup = group
    scene.add(group)

    const groundSegments = Math.min(
      MAX_SEGMENTS,
      Math.max(2, Math.round(Math.sqrt(groundTriangles / 2))),
    )
    const groundGeometry = sheetGeometry(
      groundSegments,
      visibleWidth * SHEET_OVERSCAN,
      visibleHeight * SHEET_OVERSCAN,
      MIX_GROUND_WAVE,
    )
    mixGeometries.push(groundGeometry)
    const ground = new Mesh(groundGeometry, mixGroundMaterial)
    ground.frustumCulled = false
    ground.matrixAutoUpdate = false
    group.add(ground)
    mixMeshes.push(ground)

    const tuftGeometry = new IcosahedronGeometry(1, 1)
    mixGeometries.push(tuftGeometry)
    const tuftTotal = Math.max(MIX_TUFT_GROUPS, Math.round(tuftTriangles / MIX_TUFT_TRIANGLES))
    const perGroup = Math.ceil(tuftTotal / MIX_TUFT_GROUPS)
    const matrix = new Matrix4()
    for (let g = 0; g < MIX_TUFT_GROUPS; g++) {
      const count = Math.min(perGroup, tuftTotal - g * perGroup)
      if (count <= 0) break
      const tufts = new InstancedMesh(tuftGeometry, mixTuftMaterials[g]!, count)
      const cols = Math.max(1, Math.ceil(Math.sqrt(count * (visibleWidth / visibleHeight))))
      const rows = Math.ceil(count / cols)
      const cellWidth = visibleWidth / cols
      const cellHeight = visibleHeight / rows
      for (let i = 0; i < count; i++) {
        const x =
          -visibleWidth / 2 +
          (0.2 + (i % cols) + hash01(i + g * 977) * 0.6) * cellWidth
        const y =
          -visibleHeight / 2 +
          (0.2 + Math.floor(i / cols) + hash01(i * 1.7 + g * 431) * 0.6) * cellHeight
        const size = Math.min(cellWidth, cellHeight) * (0.3 + hash01(i * 2.3 + g) * 0.35)
        matrix.makeScale(size, size, size)
        matrix.setPosition(x, y, 0.12)
        tufts.setMatrixAt(i, matrix)
      }
      tufts.instanceMatrix.needsUpdate = true
      group.add(tufts)
      mixTufts.push(tufts)
    }

    const perProp = propTriangles / propCount
    let propDetail = 0
    for (let detail = 1; detail <= MIX_PROP_MAX_DETAIL; detail++) {
      if (
        Math.abs(propTrianglesOf(detail) - perProp) <
        Math.abs(propTrianglesOf(propDetail) - perProp)
      ) {
        propDetail = detail
      }
    }
    const propGeometry = new IcosahedronGeometry(1, propDetail)
    mixGeometries.push(propGeometry)
    const propCols = Math.max(1, Math.ceil(Math.sqrt(propCount * (visibleWidth / visibleHeight))))
    const propRows = Math.ceil(propCount / propCols)
    const propCellWidth = visibleWidth / propCols
    const propCellHeight = visibleHeight / propRows
    for (let i = 0; i < propCount; i++) {
      const mesh = new Mesh(propGeometry, mixPropMaterials[i % mixPropMaterials.length]!)
      mesh.position.set(
        -visibleWidth / 2 + (0.15 + (i % propCols) + hash01(i * 3.1) * 0.7) * propCellWidth,
        -visibleHeight / 2 +
          (0.15 + Math.floor(i / propCols) + hash01(i * 4.7) * 0.7) * propCellHeight,
        0.28,
      )
      const size =
        Math.min(propCellWidth, propCellHeight) * (0.35 + hash01(i * 5.3) * 0.3)
      mesh.scale.set(size, size, size)
      group.add(mesh)
      mixMeshes.push(mesh)
    }

    for (let i = 0; i < MIX_OVERLAY_LAYERS; i++) {
      const overlayGeometry = new PlaneGeometry(
        visibleWidth * SHEET_OVERSCAN,
        visibleHeight * SHEET_OVERSCAN,
      )
      mixGeometries.push(overlayGeometry)
      const overlay = new Mesh(overlayGeometry, mixOverlayMaterials[i]!)
      overlay.position.z = 1.4 + i * 0.6
      overlay.updateMatrix()
      overlay.matrixAutoUpdate = false
      group.add(overlay)
      mixMeshes.push(overlay)
    }
  }

  const applyLoad = (): void => {
    if (mode === 'triangles') applyTriangles()
    else if (mode === 'drawcalls') applyDrawCalls()
    else buildMix()
  }

  const clearContent = (): void => {
    if (sheet) {
      scene.remove(sheet)
      sheet.geometry.dispose()
      sheet = null
    }
    sheetMaterial?.dispose()
    sheetMaterial = null
    sheetSegments = 0
    if (boxGroup) {
      scene.remove(boxGroup)
      for (const mesh of boxes) mesh.dispose()
      boxGeometry?.dispose()
      for (const material of boxMaterials) material.dispose()
      boxes = []
      boxMaterials = []
      boxGeometry = null
      boxGroup = null
    }
    clearMix()
  }

  const resize = (): void => {
    const nextWidth = Math.max(1, host.clientWidth)
    const nextHeight = Math.max(1, host.clientHeight)
    if (nextWidth === width && nextHeight === height) return
    applySize()
    // 视口变了要按新尺寸重铺
    if (sheet) {
      sheet.geometry.dispose()
      sheet.geometry = sheetGeometry(
        sheetSegments,
        visibleWidth * SHEET_OVERSCAN,
        visibleHeight * SHEET_OVERSCAN,
      )
    }
    applyLoad()
  }

  const loop = (): void => {
    const now = performance.now()
    renderer.info.reset()
    const cpuStart = performance.now()
    renderer.render(scene, camera)
    const cpu = performance.now() - cpuStart
    const triangles = renderer.info.render.triangles
    // 渲染器自己的输出 pass 也算一次 draw call，这里只报场景的
    const drawCalls = Math.max(0, renderer.info.render.drawCalls - 1)

    if (liveFrames === 0) liveStart = now
    liveFrames += 1
    liveCpu += cpu
    if (now - liveAt >= LIVE_MS) {
      const elapsed = now - liveStart
      const fps = elapsed > 0 ? ((liveFrames - 1) * 1000) / elapsed : 0
      options.onLive?.({
        fps,
        frameMs: fps > 0 ? 1000 / fps : 0,
        cpuMs: liveFrames > 0 ? liveCpu / liveFrames : 0,
        triangles,
        drawCalls,
        width: drawingWidth,
        height: drawingHeight,
      })
      liveAt = now
      liveStart = now
      liveFrames = 0
      liveCpu = 0
    }

    if (!sampling) return
    const sample = sampling
    if (sample.skip > 0) {
      sample.skip -= 1
      return
    }
    if (sample.frames === 0) sample.start = now
    sample.frames += 1
    sample.cpuSum += cpu
    const elapsed = now - sample.start
    if (sample.frames < 2 || elapsed < sample.span) return
    sampling = null
    const frames = sample.frames - 1
    const fps = (frames * 1000) / elapsed
    sample.finish({
      fps,
      frameMs: elapsed / frames,
      cpuMs: sample.cpuSum / sample.frames,
      triangles,
      drawCalls,
      width: drawingWidth,
      height: drawingHeight,
    })
  }

  const observer = new ResizeObserver(() => resize())
  observer.observe(host)
  applySize()
  applyLoad()
  void renderer.setAnimationLoop(loop)

  const setMode = (next: BenchMode): void => {
    if (next === mode) return
    mode = next
    clearContent()
    applyLoad()
  }

  const setLoad = (next: number): void => {
    load = Math.max(1, Math.round(next))
    applyLoad()
  }

  const setMix = (next: MixLoad): void => {
    mixLoad = {
      triangles: Math.max(1_000, Math.round(next.triangles)),
      calls: Math.max(1, Math.round(next.calls)),
    }
    if (mode === 'mixed') buildMix()
  }

  const setPixelRatio = (ratio: number): void => {
    pixelRatio = ratio
    applySize()
  }

  const measure = (span: number): Promise<BenchStats | null> =>
    new Promise((resolve) => {
      if (sampling) {
        const previous = sampling
        sampling = null
        previous.finish(null)
      }
      let timer = 0
      const sample: Sample = {
        span,
        skip: SAMPLE_WARMUP,
        frames: 0,
        cpuSum: 0,
        start: 0,
        finish: (stats) => {
          window.clearTimeout(timer)
          resolve(stats)
        },
      }
      timer = window.setTimeout(
        () => {
          if (sampling !== sample) return
          sampling = null
          sample.finish(null)
        },
        span * 4 + 1000,
      )
      sampling = sample
    })

  const dispose = (): void => {
    void renderer.setAnimationLoop(null)
    observer.disconnect()
    if (sampling) {
      const pending = sampling
      sampling = null
      pending.finish(null)
    }
    clearContent()
    mixGroundMaterial.dispose()
    for (const material of mixTuftMaterials) material.dispose()
    for (const material of mixPropMaterials) material.dispose()
    for (const material of mixOverlayMaterials) material.dispose()
    void renderer.dispose()
    renderer.domElement.remove()
  }

  return { setMode, setLoad, setMix, setPixelRatio, measure, dispose }
}
