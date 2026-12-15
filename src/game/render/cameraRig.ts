/**
 * 正交相机：固定像素刻度 + 平移 / 旋转 / 缩放。
 * 1× 时一个世界单位占 `pixelsPerUnit` 个 CSS 像素，窗口大小只决定看见多少地图。
 */
import { OrthographicCamera, Vector3 } from 'three/webgpu'
import { clamp } from '@src/game/core/math'
import type { GridBounds } from '@src/game/core/hex/coords'

/** 默认俯角：与地平面的夹角，35° */
export const DEFAULT_ELEVATION = (Math.PI / 180) * 35

/** 默认方位角：45°，网格在屏幕上呈菱形 */
export const DEFAULT_AZIMUTH = Math.PI / 4

/** 俯角范围 */
const MIN_ELEVATION = (Math.PI / 180) * 15
const MAX_ELEVATION = (Math.PI / 180) * 85

/** 缩放倍数范围：0.5×–3×，默认 1× */
export const MIN_ZOOM = 0.5
export const MAX_ZOOM = 3

/** 拖拽旋转灵敏度：每像素多少弧度 */
const ROTATE_SPEED = 0.005

/** 滚轮缩放灵敏度 */
const WHEEL_ZOOM_SPEED = 0.0026

/** 平移边界（网格半对角线的倍数） */
const PAN_LIMIT_FACTOR = 1.5

/** 当前视角 */
export interface CameraView {
  readonly azimuth: number
  readonly elevation: number
  readonly zoom: number
}

/** 相机相对目标点的方向（单位向量） */
function orbitDirection(elevation: number, azimuth: number): Vector3 {
  return new Vector3(
    Math.cos(elevation) * Math.sin(azimuth),
    Math.sin(elevation),
    Math.cos(elevation) * Math.cos(azimuth),
  )
}

export class CameraRig {
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 1000)

  private readonly target = new Vector3()
  private readonly center: Vector3
  private panLimit: number
  private readonly distance: number
  private azimuth = DEFAULT_AZIMUTH
  private elevation = DEFAULT_ELEVATION
  private zoom = 1
  private viewportWidth = 1
  private viewportHeight = 1

  constructor(
    bounds: GridBounds,
    /** 1× 时一个世界单位占多少 CSS 像素 */
    private readonly pixelsPerUnit: number,
  ) {
    this.center = new Vector3(bounds.center.x, 0, bounds.center.z)
    this.panLimit = (Math.hypot(bounds.width, bounds.depth) / 2) * PAN_LIMIT_FACTOR
    // 正交投影下距离不影响画面大小，只决定 near / far
    this.distance = Math.max(bounds.width, bounds.depth) * 2
    this.target.copy(this.center)
    this.apply()
  }

  /** 当前视角快照 */
  get view(): CameraView {
    return { azimuth: this.azimuth, elevation: this.elevation, zoom: this.zoom }
  }

  /** 视口尺寸变了：按同样的刻度重铺视锥，只是看见的世界范围变了 */
  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return
    this.viewportWidth = width
    this.viewportHeight = height
    this.apply()
  }

  /** 拖拽平移：画面跟着指针走；目标点夹在网格附近，别把画面拖没 */
  pan(dx: number, dy: number): void {
    const right = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0)
    const up = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1)
    // 屏幕上 1 像素对应多少世界单位
    const worldPerPixel =
      (this.camera.top - this.camera.bottom) / (this.zoom * this.viewportHeight)
    this.target
      .addScaledVector(right, -dx * worldPerPixel)
      .addScaledVector(up, dy * worldPerPixel)
    this.clampTarget()
    this.apply()
  }

  /** 默认拖拽：横向沿屏幕平移、纵向改俯角，一次更新视角 */
  panTilt(dx: number, dy: number): void {
    const right = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0)
    const worldPerPixel =
      (this.camera.top - this.camera.bottom) / (this.zoom * this.viewportHeight)
    this.target.addScaledVector(right, -dx * worldPerPixel)
    this.clampTarget()
    this.elevation = clamp(this.elevation + dy * ROTATE_SPEED, MIN_ELEVATION, MAX_ELEVATION)
    this.apply()
  }

  /** 目标点的世界坐标（lookAt 点） */
  get targetPoint(): { readonly x: number; readonly z: number } {
    return { x: this.target.x, z: this.target.z }
  }

  /** 目标点直接挪到 (x, z)：与拖拽同一条边界 */
  moveTo(x: number, z: number, free = false): void {
    this.target.set(x, this.center.y, z)
    if (!free) this.clampTarget()
    this.apply()
  }

  /** 地图长大了（扩展地图长格子）：平移范围跟着长，不改缩放 / 角度 / 距离 */
  setExtent(bounds: GridBounds): void {
    this.center.set(bounds.center.x, 0, bounds.center.z)
    this.panLimit = (Math.hypot(bounds.width, bounds.depth) / 2) * PAN_LIMIT_FACTOR
  }

  /** 拖拽旋转：左右改方位角，上下改俯角 */
  rotate(dx: number, dy: number): void {
    this.azimuth -= dx * ROTATE_SPEED
    this.elevation = clamp(this.elevation + dy * ROTATE_SPEED, MIN_ELEVATION, MAX_ELEVATION)
    this.apply()
  }

  /** 旋转视角：方位角转 90°，循环四个对角朝向 */
  rotateQuarter(): void {
    const turn = Math.PI * 2
    this.azimuth = (((this.azimuth - Math.PI / 2) % turn) + turn) % turn
    this.apply()
  }

  /** 滚轮缩放：向上滚（deltaY < 0）放大 */
  zoomByWheel(deltaY: number): void {
    this.zoom = clamp(this.zoom * Math.exp(-deltaY * WHEEL_ZOOM_SPEED), MIN_ZOOM, MAX_ZOOM)
    this.apply()
  }

  /** 回到默认视角：中心、45° 方位、35° 俯角、1× */
  reset(): void {
    this.azimuth = DEFAULT_AZIMUTH
    this.elevation = DEFAULT_ELEVATION
    this.zoom = 1
    this.target.copy(this.center)
    this.apply()
  }

  /** 目标点夹在网格附近，别把画面拖没 */
  private clampTarget(): void {
    const center = this.center
    const limit = this.panLimit
    this.target.x = center.x + clamp(this.target.x - center.x, -limit, limit)
    this.target.y = center.y + clamp(this.target.y - center.y, -limit, limit)
    this.target.z = center.z + clamp(this.target.z - center.z, -limit, limit)
  }

  private apply(): void {
    const camera = this.camera
    const dir = orbitDirection(this.elevation, this.azimuth)
    camera.near = 0.1
    camera.far = this.distance * 4
    camera.position.copy(this.target).addScaledVector(dir, this.distance)
    camera.lookAt(this.target)
    camera.updateMatrixWorld()

    // 视锥按固定刻度铺开：高度 = 视口像素数 ÷ 每单位像素，宽度按宽高比展开
    const height = this.viewportHeight / this.pixelsPerUnit
    const aspect = this.viewportWidth / this.viewportHeight
    camera.left = (-height * aspect) / 2
    camera.right = (height * aspect) / 2
    camera.top = height / 2
    camera.bottom = -height / 2
    camera.zoom = this.zoom
    camera.updateProjectionMatrix()
  }
}