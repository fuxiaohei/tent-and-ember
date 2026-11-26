/**
 * 首页的六边形网格场景：按世界给的地图形状铺格子，35° 正交视角，WebGPU 渲染。
 * 画布透明，页面底色由 `styles/app.css` 给。
 */
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Scene,
  WebGPURenderer,
} from 'three/webgpu'
import { HEX_SIZE } from '@src/game/core/hex/coords'
import { buildEdgeSegments, buildFillPositions } from '@src/game/core/hex/grid'
import { insideLookup, shapeBounds, type MapShape } from '@src/game/core/hex/mapShape'
import { CameraRig } from '@src/game/render/cameraRig'

/** 格子填充色 */
const TILE_FILL = '#fafafa'
/** 内部网格线（zinc-200） */
const GRID_LINE = '#e4e4e7'
/** 地块轮廓（zinc-400） */
const MAP_BOUNDARY = '#a1a1aa'
/** 抬高一点，避免与面片 z-fighting */
const LINE_Y = 0.01

/** 六边形的对边宽度（世界单位） */
const TILE_WIDTH = Math.sqrt(3) * HEX_SIZE
/** 1× 时一格的对边宽度折合多少 CSS 像素 */
const TILE_WIDTH_PX = 70

export type CameraMode = 'pan' | 'rotate'

/** 每秒报一次的调试读数 */
export interface SceneStats {
  readonly fps: number
  readonly triangles: number
  readonly drawCalls: number
}

export interface HexGridSceneOptions {
  /** 地图形状：由世界快照给 */
  readonly grid: MapShape
  /** 缩放倍数变了（滚轮 / 复原）时通知页面刷读数 */
  onZoomChange?: (zoom: number) => void
  /** 每秒一次：fps 与绘制量 */
  onStatsChange?: (stats: SceneStats) => void
}

export interface HexGridScene {
  /** 切拖拽模式：平移或旋转 */
  setMode(mode: CameraMode): void
  /** 回到默认视角：地块中心、45° 方位、35° 俯角、1× */
  resetView(): void
  dispose(): void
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
  const { grid } = options
  const rig = new CameraRig(shapeBounds(grid), TILE_WIDTH_PX / TILE_WIDTH)

  const segments = buildEdgeSegments(grid.frame.cols, grid.frame.rows, insideLookup(grid))
  const cells = grid.cells
  const fillGeometry = new BufferGeometry().setAttribute(
    'position',
    new Float32BufferAttribute(buildFillPositions(cells), 3),
  )
  const fillMaterial = new MeshBasicMaterial({ color: TILE_FILL, side: DoubleSide })
  scene.add(new Mesh(fillGeometry, fillMaterial))

  /** 一组线段（每条边 4 个数：x1, z1, x2, z2）→ 挂在场景里的线段 */
  const addLines = (lines: readonly number[], material: LineBasicMaterial): LineSegments => {
    const positions: number[] = []
    for (let index = 0; index < lines.length; index += 4) {
      positions.push(
        lines[index]!,
        LINE_Y,
        lines[index + 1]!,
        lines[index + 2]!,
        LINE_Y,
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

  const render = (): void => {
    // 绘制量按帧统计：先清再画，调试栏每秒读一次（渲染是异步的，读的时候已经结算）
    renderer.info.reset()
    renderer.render(scene, rig.camera)
  }
  const notifyZoom = (): void => options.onZoomChange?.(rig.view.zoom)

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

  // —— 交互：拖拽平移 / 旋转，滚轮缩放 ——
  const canvas = renderer.domElement
  let mode: CameraMode = 'pan'
  let drag: { x: number; y: number } | null = null

  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return
    drag = { x: event.clientX, y: event.clientY }
    canvas.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent): void => {
    if (drag === null) return
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    drag.x = event.clientX
    drag.y = event.clientY
    if (mode === 'rotate') rig.rotate(dx, dy)
    else rig.pan(dx, dy)
    render()
  }

  const endDrag = (event: PointerEvent): void => {
    if (drag === null) return
    drag = null
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
  }

  const onWheel = (event: WheelEvent): void => {
    event.preventDefault()
    rig.zoomByWheel(event.deltaY)
    render()
    notifyZoom()
  }

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', endDrag)
  canvas.addEventListener('pointercancel', endDrag)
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
    resetView(): void {
      rig.reset()
      render()
      notifyZoom()
    },
    dispose(): void {
      cancelAnimationFrame(statsRaf)
      observer.disconnect()
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', endDrag)
      canvas.removeEventListener('pointercancel', endDrag)
      canvas.removeEventListener('wheel', onWheel)
      canvas.remove()
      for (const object of [innerLines, boundaryLines]) object.geometry.dispose()
      fillGeometry.dispose()
      innerMaterial.dispose()
      boundaryMaterial.dispose()
      fillMaterial.dispose()
      void renderer.dispose()
    },
  }
}