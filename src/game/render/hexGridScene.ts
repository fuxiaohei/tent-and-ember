/**
 * 首页的六边形网格场景：一块 32 × 40 的平铺网格，35° 正交视角。
 *
 * 画布是**透明**的 —— 页面底色（#EAEAEA）由 `styles/app.css` 给一次，
 * 这里只画网格本体，页面与场景不会各存一份底色。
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
  WebGLRenderer,
} from 'three'
import { gridBounds } from '@src/game/core/hex/coords'
import {
  GRID_COLS,
  GRID_ROWS,
  buildEdgeSegments,
  buildFillPositions,
  gridCells,
} from '@src/game/core/hex/grid'
import { CameraRig } from '@src/game/render/cameraRig'

/** 格子填充色 */
const TILE_FILL = '#fafafa'
/** 格与格之间的网格线：淡 zinc（zinc-200） */
const GRID_LINE = '#e4e4e7'
/** 网格外框：比内部线重一档（zinc-300），边界收得住 */
const GRID_BORDER = '#d4d4d8'
/** 线稍微浮起一点，避免与面片 z-fighting */
const LINE_Y = 0.01

export interface HexGridScene {
  dispose(): void
}

/** 在容器里建一整块网格场景；容器尺寸变化时重新取景 */
export function createHexGridScene(container: HTMLElement): HexGridScene {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  // 清屏透明：露出 CSS 的页面底色
  renderer.setClearColor(0x000000, 0)
  container.appendChild(renderer.domElement)

  const scene = new Scene()
  const rig = new CameraRig(gridBounds(GRID_COLS, GRID_ROWS))

  const segments = buildEdgeSegments(GRID_COLS, GRID_ROWS)
  const cells = gridCells(GRID_COLS, GRID_ROWS)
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
  // 材质单独留一份引用：three 的 `object.material` 类型是 `Material | Material[]`，
  // 直接拿它 dispose 过不了类型检查
  const innerMaterial = new LineBasicMaterial({ color: GRID_LINE })
  const borderMaterial = new LineBasicMaterial({ color: GRID_BORDER })
  const innerLines = addLines(segments.inner, innerMaterial)
  const borderLines = addLines(segments.border, borderMaterial)

  const render = (): void => {
    renderer.render(scene, rig.camera)
  }

  const resize = (): void => {
    const width = container.clientWidth
    const height = container.clientHeight
    // 容器还没布局出尺寸时先不画，等 ResizeObserver 拿到真实尺寸
    if (width === 0 || height === 0) return
    // 窗口拖到另一块屏（DPI 变了）时同步一次：不跟的话 Retina 上网格线会细一半
    const pixelRatio = Math.min(window.devicePixelRatio, 2)
    if (renderer.getPixelRatio() !== pixelRatio) renderer.setPixelRatio(pixelRatio)
    renderer.setSize(width, height, false)
    rig.resize(width, height)
    render()
  }

  resize()
  const observer = new ResizeObserver(resize)
  observer.observe(container)

  return {
    dispose(): void {
      observer.disconnect()
      renderer.domElement.remove()
      for (const object of [innerLines, borderLines]) object.geometry.dispose()
      fillGeometry.dispose()
      innerMaterial.dispose()
      borderMaterial.dispose()
      fillMaterial.dispose()
      renderer.dispose()
    },
  }
}