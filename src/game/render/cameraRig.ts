/**
 * 正交相机：固定 35° 俯角、45° 方位角，把整块网格装进视口。
 *
 * 取景按**投影包围盒**算：网格是贴地的一张矩形，先把它四个角投到相机空间，
 * 再按视口宽高比把取景框扩到刚好装下（多出来的一边留白）—— 窗口怎么变，网格都在画里。
 */
import { OrthographicCamera, Vector3 } from 'three'
import type { GridBounds } from '@src/game/core/hex/coords'

/** 俯角：与地平面的夹角，35° */
export const ELEVATION = (Math.PI / 180) * 35

/** 方位角：45°，网格在屏幕上呈菱形 */
export const AZIMUTH = Math.PI / 4

/** 取景留白：比网格的投影多出 8% */
const PADDING = 1.08

export class CameraRig {
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 1000)

  private readonly target: Vector3
  /** 贴地矩形的四个角（世界坐标）：每次 resize 都投到相机空间量一遍 */
  private readonly corners: readonly Vector3[]
  private readonly distance: number

  constructor(bounds: GridBounds) {
    this.target = new Vector3(bounds.center.x, 0, bounds.center.z)
    // 正交投影下距离不影响画面大小，只决定 near / far
    this.distance = Math.max(bounds.width, bounds.depth) * 2
    const halfWidth = bounds.width / 2
    const halfDepth = bounds.depth / 2
    this.corners = [
      [bounds.center.x - halfWidth, bounds.center.z - halfDepth],
      [bounds.center.x + halfWidth, bounds.center.z - halfDepth],
      [bounds.center.x + halfWidth, bounds.center.z + halfDepth],
      [bounds.center.x - halfWidth, bounds.center.z + halfDepth],
    ].map(([x, z]) => new Vector3(x, 0, z))
  }

  /** 视口尺寸变了：重铺视锥，保证整块网格始终在画面里 */
  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return
    const camera = this.camera
    const azimuth = AZIMUTH
    const elevation = ELEVATION
    const direction = new Vector3(
      Math.cos(elevation) * Math.sin(azimuth),
      Math.sin(elevation),
      Math.cos(elevation) * Math.cos(azimuth),
    )
    camera.position.copy(this.target).addScaledVector(direction, this.distance)
    camera.lookAt(this.target)
    camera.updateMatrixWorld()

    // 四个角在相机空间里的范围 = 它们在屏幕上占的宽高
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const corner of this.corners) {
      const point = corner.clone().applyMatrix4(camera.matrixWorldInverse)
      minX = Math.min(minX, point.x)
      maxX = Math.max(maxX, point.x)
      minY = Math.min(minY, point.y)
      maxY = Math.max(maxY, point.y)
    }

    // 先按留白放大，再按视口比例把短边补足（另一边自然留白）
    const centerX = (minX + maxX) / 2
    const centerY = (minY + maxY) / 2
    let halfWidth = ((maxX - minX) / 2) * PADDING
    let halfHeight = ((maxY - minY) / 2) * PADDING
    const aspect = width / height
    if (halfWidth / halfHeight > aspect) halfHeight = halfWidth / aspect
    else halfWidth = halfHeight * aspect

    camera.left = centerX - halfWidth
    camera.right = centerX + halfWidth
    camera.bottom = centerY - halfHeight
    camera.top = centerY + halfHeight
    camera.near = 0.1
    camera.far = this.distance * 3
    camera.updateProjectionMatrix()
  }
}