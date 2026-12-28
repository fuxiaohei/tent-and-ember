/**
 * 选中格的描边环、采集范围的虚线圈，以及镜头飞行。
 */
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  type Scene,
} from 'three/webgpu'
import { smoothstep } from '@src/game/core/math'
import { tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import type { CameraRig } from '@src/game/render/cameraRig'
import { buildCoverageOutline } from '@src/game/render/coverageOutline'

/** 选中格描边（slate-400） */
const SELECTED_COLOR = '#94a3b8'
/** 描边宽度按屏幕像素定，缩放时粗细不变 */
const SELECTED_BAND_PX = 3
/** 描边压在网格线之上 */
const SELECTED_Y = 0.022

/** 采集范围虚线（草木绿）：线宽 / 虚实按屏幕像素定 */
const COVERAGE_COLOR = '#7d8c76'
const COVERAGE_BAND_PX = 2
const COVERAGE_DASH_PX = 6
const COVERAGE_GAP_PX = 5
const COVERAGE_Y = 0.021

interface Fly {
  readonly fromX: number
  readonly fromZ: number
  readonly toX: number
  readonly toZ: number
  at: number
  readonly duration: number
}

export interface SelectionDeps {
  scene: Scene
  rig: CameraRig
  ringGeometry(bandPx: number, y: number): BufferGeometry
  /** 屏幕像素 → 世界单位（缩放变了就变） */
  bandWorld(bandPx: number): number
}

export function createSelection({ scene, rig, ringGeometry, bandWorld }: SelectionDeps) {
  const selectedMaterial = new MeshBasicMaterial({ color: SELECTED_COLOR, side: DoubleSide })
  const selectedRing = new Mesh(ringGeometry(SELECTED_BAND_PX, SELECTED_Y), selectedMaterial)
  selectedRing.visible = false
  scene.add(selectedRing)

  // 采集范围的虚线：选中带范围的锚点时画（建筑 / 营地）
  const coverageMaterial = new MeshBasicMaterial({
    color: COVERAGE_COLOR,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    side: DoubleSide,
    // 贴地平面：背面那遍画不出像素，单遍即可
    forceSinglePass: true,
  })
  const coverage = new Mesh(new BufferGeometry(), coverageMaterial)
  coverage.visible = false
  coverage.renderOrder = 2
  scene.add(coverage)
  /** 这一刻该画的范围格；`null` 收起 */
  let coverageHeld: readonly TileCoord[] | null = null

  /** 选中格 */
  let selectedCoord: TileCoord | null = null
  /** 镜头飞行：起点 / 终点 / 已飞多久；手动拖拽与缩放就取消 */
  let fly: Fly | null = null

  /** 重铺范围虚线：范围格或缩放一变就重算（线宽 / 虚实跟屏幕像素走） */
  const rebuildCoverage = (): void => {
    coverage.geometry.dispose()
    const cells = coverageHeld
    if (cells === null) {
      coverage.geometry = new BufferGeometry()
      coverage.visible = false
      return
    }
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
    coverage.visible = true
  }

  /** 缩放变了：重铺描边宽度与范围虚线，屏幕上保持同样粗细 */
  const rebuildRings = (): void => {
    const geometry = ringGeometry(SELECTED_BAND_PX, SELECTED_Y)
    selectedRing.geometry.dispose()
    selectedRing.geometry = geometry
    rebuildCoverage()
  }

  /** 采集范围圈：给了格就画它们的外沿虚线，`null` 收起 */
  const setCoverage = (cells: readonly TileCoord[] | null): void => {
    coverageHeld = cells
    rebuildCoverage()
  }

  /** 选中格描边挪到这一格；`null` 收起 */
  const place = (coord: TileCoord | null): void => {
    selectedCoord = coord
    if (coord === null) {
      selectedRing.visible = false
      return
    }
    const center = tileCenter(coord.col, coord.row)
    selectedRing.position.set(center.x, 0, center.z)
    selectedRing.visible = true
  }

  /** 镜头飞到这个世界点：越远越久（0.9s 起、2.4s 封顶），缓入缓出 */
  const flyToPoint = (toX: number, toZ: number): void => {
    const from = rig.targetPoint
    fly = {
      fromX: from.x,
      fromZ: from.z,
      toX,
      toZ,
      at: 0,
      duration: Math.min(0.9 + Math.hypot(toX - from.x, toZ - from.z) * 0.06, 2.4),
    }
  }

  /** 镜头飞到这一格中心 */
  const flyToTile = (coord: TileCoord): void => {
    const center = tileCenter(coord.col, coord.row)
    flyToPoint(center.x, center.z)
  }

  const cancelFly = (): void => {
    fly = null
  }

  /** 推一帧镜头飞行；返回这一帧镜头有没有动 */
  const advance = (realSeconds: number): boolean => {
    if (fly === null) return false
    fly.at += realSeconds
    const t = Math.min(fly.at / fly.duration, 1)
    const eased = smoothstep(t)
    rig.moveTo(fly.fromX + (fly.toX - fly.fromX) * eased, fly.fromZ + (fly.toZ - fly.fromZ) * eased, true)
    if (t >= 1) fly = null
    return true
  }

  const dispose = (): void => {
    selectedRing.geometry.dispose()
    selectedMaterial.dispose()
    coverage.geometry.dispose()
    coverageMaterial.dispose()
  }

  return {
    selectedCoord: () => selectedCoord,
    rebuildRings,
    setCoverage,
    place,
    flyToTile,
    cancelFly,
    advance,
    dispose,
  }
}
