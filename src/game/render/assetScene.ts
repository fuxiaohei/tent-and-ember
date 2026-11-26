/**
 * 素材页的单个展示格：一格样张 + 一个固定方位角，四个格子拼成四宫格。
 *
 * 取景与地图同一套相机（35° 俯角、正交），方位角由调用方给 —— 四宫格用
 * 45° / 135° / 225° / 315°，同屏看到同一件素材的四个面。
 *
 * 一个格子一个渲染器：格子各自是独立卡片，放大某格时其余三格直接 `display: none`。
 * 目前只画地面元素（树林 / 石滩），建筑、船、居民等不在这张页面。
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
  type Material,
  OrthographicCamera,
  Scene,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu'
import { uniform } from 'three/tsl'
import { HEX_CORNERS, HEX_SIZE } from '@src/game/core/hex/coords'
import { HEX_FILL_VERTICES, buildFillPositions } from '@src/game/core/hex/grid'
import type { GroundSpecimen } from '@src/game/core/hex/specimens'
import { DEFAULT_ELEVATION } from '@src/game/render/cameraRig'
import {
  ROCK_SHADOW_COLOR,
  ROCK_SHADOW_OPACITY,
  pushRock,
  pushRockShadow,
} from '@src/game/render/rockModel'
import { createShadowMaterial } from '@src/game/render/shadow'
import { colorOf } from '@src/game/render/terrainPalette'
import { createSceneTint, createTreeMaterial } from '@src/game/render/treeMaterial'
import {
  TREE_SHADOW_COLOR,
  TREE_SHADOW_OPACITY,
  createTreeSway,
  pushTree,
  pushTreeShadow,
  pushTreeSway,
  withTreeProtocol,
} from '@src/game/render/treeModel'

/** 四宫格的方位角（度）：相邻两格差 90°，同屏就是四个面 */
export const PANEL_AZIMUTHS = [45, 135, 225, 315] as const

/** 任意方位角下，一格在屏幕上的最大半宽 = 外接圆半径（转起来也不会被裁） */
const CONTENT_HALF_WIDTH = HEX_SIZE + 0.15
/** 树冠顶端（树最高 1.24 × 缩放 1.08 ≈ 1.34）：取景的上边缘按它算 */
const TREE_TOP = 1.34
/** 树心离格心最远 0.56：长在后排的树在屏幕上会再往上抬一点 */
const TREE_SPREAD = 0.56
/** 上下留白：树顶之上、格子前沿之下各留一点，别贴着格子边 */
const VERTICAL_MARGIN = 0.2
/** 贴地阴影 / 网格线的 y 顺序：阴影压在面片之上、线之下 */
const SHADOW_Y = 0.006
const LINE_Y = 0.01
/** 卡片底色与单格描边 */
const PANEL_BG = '#f7f7f4'
const OUTLINE_COLOR = '#c5c0b6'

export interface AssetPanelOptions {
  /** 这个格子的方位角（度） */
  azimuth: number
  /** 这一格画了多少三角形（换样张时变一次，不是每帧都报） */
  onTrianglesChange?: (triangles: number) => void
}

export interface AssetPanelHandle {
  /** 换一件地面样张（重建这一格的几何，材质与时钟不动） */
  setSpecimen(specimen: GroundSpecimen): void
  /** 推进树摆，单位是现实秒；每帧由页面喂进来 */
  advance(realSeconds: number): void
  /** 释放渲染器、几何与观察者 */
  dispose(): void
}

/** 一格的外框：六边形六条边，闭合成圈 */
function hexOutlinePositions(y: number): number[] {
  const positions: number[] = []
  for (let corner = 0; corner < 6; corner++) {
    const a = HEX_CORNERS[corner]!
    const b = HEX_CORNERS[(corner + 1) % 6]!
    positions.push(a.x, y, a.z, b.x, y, b.z)
  }
  return positions
}

/**
 * 取景：横向按六边形外接圆（转到哪个方位角都装得下），纵向按「格子进深 + 树顶」。
 *
 * 地面在一格里前后各占 1 个单位，35° 俯角下投影压扁到 sin(e) 倍，
 * 内容重心不在格心上（树往上长），把相机目标点沿「相机上方」挪半个差值。
 */
function frame(camera: OrthographicCamera, width: number, height: number, azimuth: number): void {
  const above =
    TREE_TOP * Math.cos(DEFAULT_ELEVATION) +
    TREE_SPREAD * Math.sin(DEFAULT_ELEVATION) +
    VERTICAL_MARGIN
  const below = HEX_SIZE * Math.sin(DEFAULT_ELEVATION) + VERTICAL_MARGIN
  const pixelsPerUnit = Math.min(
    width / (CONTENT_HALF_WIDTH * 2),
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
  const target = cameraUp.multiplyScalar((above - below) / 2)
  camera.position.copy(target).addScaledVector(direction, 40)
  camera.lookAt(target)
}

/** 建一个展示格：一个渲染器、一套素材几何，换样张时只重建几何 */
export async function createAssetPanel(
  container: HTMLElement,
  options: AssetPanelOptions,
): Promise<AssetPanelHandle> {
  const renderer = new WebGPURenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  // 绘制量由我们自己按帧清，渲染后立刻读
  renderer.info.autoReset = false
  await renderer.init()
  container.appendChild(renderer.domElement)

  const scene = new Scene()
  scene.background = new Color(PANEL_BG)
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 200)

  const materials: Material[] = []
  const materialOf = <T extends Material>(material: T): T => {
    materials.push(material)
    return material
  }

  const time = uniform(0)
  const treeMaterial = materialOf(createTreeMaterial(time, createSceneTint()))
  const treeShadowMaterial = materialOf(
    createShadowMaterial(TREE_SHADOW_COLOR, TREE_SHADOW_OPACITY),
  )
  const rockMaterial = materialOf(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }))
  const rockShadowMaterial = materialOf(
    createShadowMaterial(ROCK_SHADOW_COLOR, ROCK_SHADOW_OPACITY),
  )
  const outlineMaterial = materialOf(new LineBasicMaterial({ color: OUTLINE_COLOR }))
  const fillMaterial = materialOf(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }))

  /** 当前这一格的几何：换样张时整组丢掉 */
  let content: Group | null = null
  let geometries: BufferGeometry[] = []
  /** 树林每帧要推树摆；纯石滩不用 */
  let animates = false

  const geometryOf = (positions: number[]): BufferGeometry => {
    const geometry = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(positions, 3),
    )
    geometries.push(geometry)
    return geometry
  }

  const clearContent = (): void => {
    if (content === null) return
    scene.remove(content)
    for (const geometry of geometries) geometry.dispose()
    geometries = []
    content = null
    animates = false
  }

  const buildContent = (specimen: GroundSpecimen): void => {
    const group = new Group()
    content = group
    scene.add(group)
    animates = specimen.trees.length > 0

    // 地面：一格的顶点色就是它自己的地形色；样张固定取第 0 格的花样
    const cell = { col: 0, row: 0 }
    const fill = geometryOf(buildFillPositions([cell]))
    const [r, g, b] = colorOf(specimen.terrain, cell.col, cell.row, 0)
    const colors: number[] = []
    for (let vertex = 0; vertex < HEX_FILL_VERTICES; vertex++) colors.push(r, g, b)
    fill.setAttribute('color', new Float32BufferAttribute(colors, 3))
    group.add(new Mesh(fill, fillMaterial))

    // 描边：与地图的岛内网格线同色
    group.add(new LineSegments(geometryOf(hexOutlinePositions(LINE_Y)), outlineMaterial))

    if (specimen.trees.length > 0) {
      const positions: number[] = []
      const treeColors: number[] = []
      const shadows: number[] = []
      const sway = createTreeSway()
      for (const tree of specimen.trees) {
        const firstVertex = positions.length / 3
        pushTree(
          positions,
          treeColors,
          tree.x,
          tree.z,
          tree.scale,
          tree.yaw,
          tree.tone,
          tree.bendX,
          tree.bendZ,
          { variant: tree.variant },
        )
        pushTreeSway(sway, positions, firstVertex, {
          scale: tree.scale,
          phase: tree.swayPhase,
          amp: tree.swayAmp,
          rate: tree.swayRate,
        })
        pushTreeShadow(shadows, tree.x, tree.z, SHADOW_Y, tree.scale)
      }
      const treeGeometry = withTreeProtocol(geometryOf(positions), treeColors, sway)
      group.add(new Mesh(treeGeometry, treeMaterial))
      group.add(new Mesh(geometryOf(shadows), treeShadowMaterial))
    }

    if (specimen.rocks.length > 0) {
      const positions: number[] = []
      const rockColors: number[] = []
      const shadows: number[] = []
      for (const rock of specimen.rocks) {
        pushRock(positions, rockColors, rock)
        pushRockShadow(shadows, rock.x, rock.z, SHADOW_Y, rock.scale)
      }
      const rockGeometry = geometryOf(positions)
      rockGeometry.setAttribute('color', new Float32BufferAttribute(rockColors, 3))
      group.add(new Mesh(rockGeometry, rockMaterial))
      group.add(new Mesh(geometryOf(shadows), rockShadowMaterial))
    }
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

  const resize = (): void => {
    const width = container.clientWidth
    const height = container.clientHeight
    // 被放大挤走的格子（display: none）没有尺寸：留着上一帧画面，等它回来再重画
    if (width === 0 || height === 0) return
    renderer.setSize(width, height, false)
    frame(camera, width, height, options.azimuth)
    render()
  }
  resize()

  const observer = new ResizeObserver(resize)
  observer.observe(container)

  return {
    setSpecimen(specimen: GroundSpecimen): void {
      clearContent()
      buildContent(specimen)
      render()
    },
    advance(realSeconds: number): void {
      if (!animates || !(realSeconds > 0)) return
      time.value += realSeconds
      render()
    },
    dispose(): void {
      observer.disconnect()
      clearContent()
      renderer.dispose()
      renderer.domElement.remove()
      for (const material of materials) material.dispose()
    },
  }
}
