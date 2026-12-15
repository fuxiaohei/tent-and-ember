import { describe, expect, it } from 'vitest'
import { gridBounds } from '@src/game/core/hex/coords'
import {
  CameraRig,
  DEFAULT_AZIMUTH,
  DEFAULT_ELEVATION,
  MAX_ZOOM,
  MIN_ZOOM,
} from '@src/game/render/cameraRig'

/** 1× 时一个世界单位占 40 CSS 像素（和场景里 70px 对边宽度同一套算法） */
const PIXELS_PER_UNIT = 40
const BOUNDS = gridBounds(32, 40)

function createRig(): CameraRig {
  const rig = new CameraRig(BOUNDS, PIXELS_PER_UNIT)
  rig.resize(1600, 1000)
  return rig
}

describe('正交相机', () => {
  it('取景按固定像素刻度铺开；缩放夹在 0.5×–3×', () => {
    const rig = createRig()
    const height = rig.camera.top - rig.camera.bottom
    const width = rig.camera.right - rig.camera.left

    expect(rig.view.zoom).toBe(1)
    // 视口 1000px、每单位 40px → 视锥高 25 个世界单位；缩放不该改它（乘数在 camera.zoom 上）
    expect(height).toBeCloseTo(1000 / PIXELS_PER_UNIT)
    expect(width / height).toBeCloseTo(1600 / 1000)
    rig.zoomByWheel(-260)
    expect(rig.camera.top - rig.camera.bottom).toBeCloseTo(height)

    // 缩放夹在 0.5×–3×：一直滚也不会滚出范围，向上滚是放大
    const zoomRig = createRig()
    zoomRig.zoomByWheel(-1000)
    expect(zoomRig.view.zoom).toBeGreaterThan(1)
    zoomRig.zoomByWheel(-100000)
    expect(zoomRig.view.zoom).toBe(MAX_ZOOM)
    zoomRig.zoomByWheel(100000)
    expect(zoomRig.view.zoom).toBe(MIN_ZOOM)
  })

  it('拖拽旋转的俯角夹在 15°–85°；复原回到默认视角', () => {
    const rig = createRig()
    rig.rotate(0, 100000)
    expect(rig.view.elevation).toBeCloseTo((Math.PI / 180) * 85)
    rig.rotate(0, -100000)
    expect(rig.view.elevation).toBeCloseTo((Math.PI / 180) * 15)

    // 平移 / 旋转 / 缩放之后回到默认视角（45° 方位、35° 俯角、1×）
    const resetRig = createRig()
    resetRig.pan(400, -200)
    resetRig.rotate(500, 500)
    resetRig.zoomByWheel(-400)
    resetRig.reset()
    expect(resetRig.view).toEqual({
      azimuth: DEFAULT_AZIMUTH,
      elevation: DEFAULT_ELEVATION,
      zoom: 1,
    })
  })

  it('平移目标点最多超出网格边界 20% 的宽高', () => {
    const rig = createRig()
    const limitX = BOUNDS.width * 0.7
    const limitZ = BOUNDS.depth * 0.7
    rig.moveTo(BOUNDS.center.x + 1e9, BOUNDS.center.z + 1e9)
    expect(rig.targetPoint.x).toBeCloseTo(BOUNDS.center.x + limitX)
    expect(rig.targetPoint.z).toBeCloseTo(BOUNDS.center.z + limitZ)
    rig.moveTo(BOUNDS.center.x - 1e9, BOUNDS.center.z - 1e9)
    expect(rig.targetPoint.x).toBeCloseTo(BOUNDS.center.x - limitX)
    expect(rig.targetPoint.z).toBeCloseTo(BOUNDS.center.z - limitZ)
  })
})