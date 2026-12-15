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

  it('默认拖拽横向平移、纵向俯仰且方位不动；自由平移能走竖直，旋转仍改方位', () => {
    const rig = createRig()
    const start = rig.targetPoint
    rig.panTilt(100, 0)
    expect(rig.view.azimuth).toBeCloseTo(DEFAULT_AZIMUTH)
    expect(rig.view.elevation).toBeCloseTo(DEFAULT_ELEVATION)
    expect(Math.hypot(rig.targetPoint.x - start.x, rig.targetPoint.z - start.z)).toBeCloseTo(2.5)

    const afterPan = rig.targetPoint
    rig.panTilt(0, 100)
    expect(rig.targetPoint).toEqual(afterPan)
    expect(rig.view.elevation).toBeGreaterThan(DEFAULT_ELEVATION)
    rig.panTilt(0, 100000)
    expect(rig.view.elevation).toBeCloseTo((Math.PI / 180) * 85)
    rig.panTilt(0, -100000)
    expect(rig.view.elevation).toBeCloseTo((Math.PI / 180) * 15)

    const beforeFreePan = rig.targetPoint
    rig.pan(0, 100)
    expect(rig.targetPoint.z).not.toBeCloseTo(beforeFreePan.z)

    rig.rotate(100, 0)
    expect(rig.view.azimuth).not.toBeCloseTo(DEFAULT_AZIMUTH)
  })

  it('旋转按钮每次转 90°，转四次回到默认方位，俯仰与缩放不动', () => {
    const rig = createRig()
    rig.pan(100, 0)
    rig.rotate(0, 100)
    rig.zoomByWheel(-200)
    const before = {
      azimuth: rig.view.azimuth,
      elevation: rig.view.elevation,
      zoom: rig.view.zoom,
      target: rig.targetPoint,
    }
    const azimuths = [before.azimuth]
    for (let i = 0; i < 4; i++) {
      rig.rotateQuarter()
      azimuths.push(rig.view.azimuth)
    }
    const turn = Math.PI * 2
    for (let i = 1; i < azimuths.length; i++) {
      const step = (((azimuths[i] - azimuths[i - 1]) % turn) + turn) % turn
      expect(step).toBeCloseTo(Math.PI * 1.5)
    }
    expect(new Set(azimuths.slice(0, 4).map((value) => value.toFixed(4))).size).toBe(4)
    expect(rig.view.azimuth).toBeCloseTo(DEFAULT_AZIMUTH)
    expect(rig.view.elevation).toBeCloseTo(before.elevation)
    expect(rig.view.zoom).toBeCloseTo(before.zoom)
    expect(rig.targetPoint).toEqual(before.target)
  })
})