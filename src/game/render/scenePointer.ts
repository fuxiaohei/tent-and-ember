/**
 * 网格场景的指针交互：左键拖拽横向平移 + 纵向俯仰，Shift 自由平移，右键旋转；
 * 滚轮缩放、点击选中地块或小人。
 */
import { Plane, Raycaster, Vector2, Vector3 } from 'three/webgpu'
import { tileAtFramePoint, type TileCoord } from '@src/game/core/hex/coords'
import type { MapShape } from '@src/game/core/hex/mapShape'
import type { TileMap } from '@src/game/core/hex/tiles'
import { pickVillagerAt } from '@src/game/core/villagers'
import type { CameraRig } from '@src/game/render/cameraRig'

/** 指针移动不超过这个像素数仍算点击 */
const DRAG_THRESHOLD_PX = 4
/** 点小人的命中半径（像素）：脚底投影点离指针这么近才算点中 */
const VILLAGER_PICK_PX = 18

export interface PointerDeps {
  canvas: HTMLCanvasElement
  rig: CameraRig
  grid: MapShape
  tiles: TileMap
  isPlacing(): boolean
  setHover(coord: TileCoord | null): void
  clearHover(): void
  refreshCoverage(): void
  rebuildRings(): void
  cancelFly(): void
  applyViewYaw(yaw: number): void
  villagerPoints(): readonly { id: number; x: number; z: number; visible: boolean }[]
  render(): void
  notifyZoom(): void
  onPlace?(coord: TileCoord): void
  onVillagerClick?(id: number): void
  onTileClick?(coord: TileCoord | null): void
}

export function createPointerController(deps: PointerDeps) {
  const { canvas, rig, grid, tiles } = deps
  type DragKind = 'mixed' | 'freePan' | 'orbit'
  let drag: {
    x: number
    y: number
    startX: number
    startY: number
    moved: boolean
    button: number
    kind: DragKind
  } | null = null

  const raycaster = new Raycaster()
  const pointerNdc = new Vector2()
  const groundPlane = new Plane(new Vector3(0, 1, 0), 0)
  const groundHit = new Vector3()

  /** 指针 → 地块坐标；背景与地块外返回 null */
  const tileAtPointer = (clientX: number, clientY: number): TileCoord | null => {
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    )
    raycaster.setFromCamera(pointerNdc, rig.camera)
    // 地面是平的（y = 0）：射线打到地平面，再换算成格子
    const hit = raycaster.ray.intersectPlane(groundPlane, groundHit)
    if (hit === null) return null
    const coord = tileAtFramePoint(grid.frame, hit.x, hit.z)
    return coord !== null && tiles.get(coord)?.inside === true ? coord : null
  }

  /** 指针下的小人：脚底世界坐标投到屏幕，命中半径内最近的一个 */
  const villagerAtPointer = (clientX: number, clientY: number): number | null => {
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    const projected = new Vector3()
    const candidates = deps.villagerPoints().map((point) => {
      projected.set(point.x, 0, point.z).project(rig.camera)
      return {
        id: point.id,
        x: rect.left + ((projected.x + 1) / 2) * rect.width,
        y: rect.top + ((1 - projected.y) / 2) * rect.height,
        visible: point.visible,
      }
    })
    return pickVillagerAt(candidates, clientX, clientY, VILLAGER_PICK_PX)
  }

  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 && event.button !== 2) return
    // 手动接管镜头：飞行让位；手势类型按下时锁定
    deps.cancelFly()
    drag = {
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      button: event.button,
      kind: event.button === 2 ? 'orbit' : event.shiftKey ? 'freePan' : 'mixed',
    }
    canvas.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent): void => {
    // 放置模式：不按键也跟着鼠标画虚影与覆盖范围
    if (deps.isPlacing() && drag === null) {
      deps.setHover(tileAtPointer(event.clientX, event.clientY))
      return
    }
    if (drag === null) return
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    // 小幅抖动不算拖拽：相机不动，这次抬手仍按点击处理
    if (!drag.moved) {
      if (
        Math.abs(event.clientX - drag.startX) <= DRAG_THRESHOLD_PX &&
        Math.abs(event.clientY - drag.startY) <= DRAG_THRESHOLD_PX
      ) {
        return
      }
      drag.moved = true
    }
    drag.x = event.clientX
    drag.y = event.clientY
    if (drag.kind === 'orbit') {
      rig.rotate(dx, dy)
      deps.applyViewYaw(rig.view.azimuth)
    } else if (drag.kind === 'freePan') rig.pan(dx, dy)
    else rig.panTilt(dx, dy)
    deps.render()
  }

  const onPointerUp = (event: PointerEvent): void => {
    if (drag === null) return
    const { moved, startX, startY, button } = drag
    drag = null
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
    if (button !== 0 || moved) return
    if (deps.isPlacing()) {
      const coord = tileAtPointer(startX, startY)
      if (coord !== null) deps.onPlace?.(coord)
      return
    }
    // 点人优先：没点中人才落到格子
    const villager = villagerAtPointer(startX, startY)
    if (villager !== null) {
      deps.onVillagerClick?.(villager)
      return
    }
    deps.onTileClick?.(tileAtPointer(startX, startY))
  }

  const onPointerCancel = (event: PointerEvent): void => {
    if (drag === null) return
    drag = null
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
  }

  const onPointerLeave = (): void => {
    deps.clearHover()
  }

  const onContextMenu = (event: MouseEvent): void => {
    event.preventDefault()
  }

  const onWheel = (event: WheelEvent): void => {
    event.preventDefault()
    deps.cancelFly()
    rig.zoomByWheel(event.deltaY)
    deps.rebuildRings()
    deps.refreshCoverage()
    deps.render()
    deps.notifyZoom()
  }

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerCancel)
  canvas.addEventListener('pointerleave', onPointerLeave)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  canvas.addEventListener('contextmenu', onContextMenu)

  const dispose = (): void => {
    canvas.removeEventListener('pointerdown', onPointerDown)
    canvas.removeEventListener('pointermove', onPointerMove)
    canvas.removeEventListener('pointerup', onPointerUp)
    canvas.removeEventListener('pointercancel', onPointerCancel)
    canvas.removeEventListener('pointerleave', onPointerLeave)
    canvas.removeEventListener('wheel', onWheel)
    canvas.removeEventListener('contextmenu', onContextMenu)
  }

  return { dispose }
}
