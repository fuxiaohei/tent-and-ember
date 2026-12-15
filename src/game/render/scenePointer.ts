/**
 * 网格场景的指针交互：拖拽平移 / 旋转、滚轮缩放、点击选中地块或小人。
 */
import { Plane, Raycaster, Vector2, Vector3 } from 'three/webgpu'
import { tileAtFramePoint, type TileCoord } from '@src/game/core/hex/coords'
import type { MapShape } from '@src/game/core/hex/mapShape'
import type { TileMap } from '@src/game/core/hex/tiles'
import { pickVillagerAt } from '@src/game/core/villagers'
import type { CameraRig } from '@src/game/render/cameraRig'

export type CameraMode = 'pan' | 'rotate'

/** 指针移动不超过这个像素数仍算点击 */
const DRAG_THRESHOLD_PX = 4
/** 点小人的命中半径（像素）：脚底投影点离指针这么近才算点中 */
const VILLAGER_PICK_PX = 18
/** 贴边平移触发距离：指针贴近画布四边这么多像素就滚屏（同顶部 HUD 卡片上边距） */
export const EDGE_SCROLL_PX = 18
/** 贴边平移速度（屏幕像素 / 秒） */
export const EDGE_PAN_SPEED = 900

export interface EdgePanRect {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

/** 指针贴近画布四边时的平移方向（-1..1，对角归一）；画面外或中间回 0 */
export function edgePanDirection(
  clientX: number,
  clientY: number,
  rect: EdgePanRect,
): { readonly x: number; readonly y: number } {
  if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 }
  if (
    clientX < rect.left ||
    clientX > rect.left + rect.width ||
    clientY < rect.top ||
    clientY > rect.top + rect.height
  ) {
    return { x: 0, y: 0 }
  }
  let x = 0
  let y = 0
  if (clientX - rect.left <= EDGE_SCROLL_PX) x = 1
  else if (rect.left + rect.width - clientX <= EDGE_SCROLL_PX) x = -1
  if (clientY - rect.top <= EDGE_SCROLL_PX) y = 1
  else if (rect.top + rect.height - clientY <= EDGE_SCROLL_PX) y = -1
  if (x !== 0 && y !== 0) {
    x *= Math.SQRT1_2
    y *= Math.SQRT1_2
  }
  return { x, y }
}

export interface PointerDeps {
  canvas: HTMLCanvasElement
  rig: CameraRig
  grid: MapShape
  tiles: TileMap
  /** 贴边平移：首页开，地图展示页不开 */
  edgePan: boolean
  mode(): CameraMode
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
  let drag: { x: number; y: number; startX: number; startY: number; moved: boolean } | null = null
  /** 指针在画布内的最后位置；移到界面控件上或离开画布时清空 */
  let pointerAt: { readonly x: number; readonly y: number } | null = null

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
    if (event.button !== 0) return
    pointerAt = { x: event.clientX, y: event.clientY }
    // 手动接管镜头：飞行让位
    deps.cancelFly()
    drag = {
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    }
    canvas.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent): void => {
    pointerAt = { x: event.clientX, y: event.clientY }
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
    if (deps.mode() === 'rotate') {
      rig.rotate(dx, dy)
      deps.applyViewYaw(rig.view.azimuth)
    } else rig.pan(dx, dy)
    deps.render()
  }

  const onPointerUp = (event: PointerEvent): void => {
    if (drag === null) return
    const { moved, startX, startY } = drag
    drag = null
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
    if (moved) return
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
    pointerAt = null
    deps.clearHover()
  }

  const onWindowBlur = (): void => {
    pointerAt = null
  }

  /** 指针贴近画布四边时逐帧平移镜头；返回这一帧是否动了画面 */
  const advance = (realSeconds: number): boolean => {
    if (!deps.edgePan || realSeconds <= 0 || drag !== null || pointerAt === null) return false
    const direction = edgePanDirection(pointerAt.x, pointerAt.y, canvas.getBoundingClientRect())
    if (direction.x === 0 && direction.y === 0) return false
    deps.cancelFly()
    rig.pan(
      direction.x * EDGE_PAN_SPEED * realSeconds,
      direction.y * EDGE_PAN_SPEED * realSeconds,
    )
    if (deps.isPlacing()) deps.setHover(tileAtPointer(pointerAt.x, pointerAt.y))
    return true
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
  window.addEventListener('blur', onWindowBlur)

  const dispose = (): void => {
    canvas.removeEventListener('pointerdown', onPointerDown)
    canvas.removeEventListener('pointermove', onPointerMove)
    canvas.removeEventListener('pointerup', onPointerUp)
    canvas.removeEventListener('pointercancel', onPointerCancel)
    canvas.removeEventListener('pointerleave', onPointerLeave)
    canvas.removeEventListener('wheel', onWheel)
    window.removeEventListener('blur', onWindowBlur)
  }

  return { dispose, advance }
}
