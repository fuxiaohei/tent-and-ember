/**
 * 选中格 / 选中人的描边环，以及镜头飞行。
 */
import { DoubleSide, Mesh, MeshBasicMaterial, type BufferGeometry, type Scene } from 'three/webgpu'
import { smoothstep } from '@src/game/core/math'
import { tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import type { CameraRig } from '@src/game/render/cameraRig'

/** 选中格描边（slate-400） */
const SELECTED_COLOR = '#94a3b8'
/** 描边宽度按屏幕像素定，缩放时粗细不变 */
const SELECTED_BAND_PX = 3
/** 描边压在网格线之上 */
const SELECTED_Y = 0.022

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
  villagerPoints(): readonly { id: number; x: number; z: number; visible: boolean }[]
}

export function createSelection({ scene, rig, ringGeometry, villagerPoints }: SelectionDeps) {
  const selectedMaterial = new MeshBasicMaterial({ color: SELECTED_COLOR, side: DoubleSide })
  const selectedRing = new Mesh(ringGeometry(SELECTED_BAND_PX, SELECTED_Y), selectedMaterial)
  selectedRing.visible = false
  scene.add(selectedRing)
  const villagerRing = new Mesh(ringGeometry(SELECTED_BAND_PX, SELECTED_Y), selectedMaterial)
  villagerRing.visible = false
  scene.add(villagerRing)

  /** 选中格：覆盖范围跟着它走 */
  let selectedCoord: TileCoord | null = null
  /** 选中的人：人圈跟着他走；与选中格并存 */
  let selectedVillagerId: number | null = null
  /** 镜头飞行：起点 / 终点 / 已飞多久；手动拖拽与缩放就取消 */
  let fly: Fly | null = null

  /** 缩放变了：重铺描边宽度，屏幕上保持同样粗细 */
  const rebuildRings = (): void => {
    const geometry = ringGeometry(SELECTED_BAND_PX, SELECTED_Y)
    selectedRing.geometry.dispose()
    selectedRing.geometry = geometry
    villagerRing.geometry.dispose()
    villagerRing.geometry = ringGeometry(SELECTED_BAND_PX, SELECTED_Y)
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

  /** 人圈挪到选中的人脚底；人不在场先收起 */
  const followVillager = (): void => {
    if (selectedVillagerId === null) return
    const point = villagerPoints().find((each) => each.id === selectedVillagerId)
    if (point === undefined || !point.visible) {
      villagerRing.visible = false
      return
    }
    villagerRing.position.set(point.x, 0, point.z)
    villagerRing.visible = true
  }

  const selectVillager = (id: number | null): void => {
    selectedVillagerId = id
    if (id === null) villagerRing.visible = false
    followVillager()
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

  /** 镜头飞到这个人脚底 */
  const flyToVillager = (id: number): void => {
    const point = villagerPoints().find((each) => each.id === id)
    if (point === undefined) return
    flyToPoint(point.x, point.z)
  }

  /** 镜头飞到这一格中心 */
  const flyToTile = (coord: TileCoord): void => {
    const center = tileCenter(coord.col, coord.row)
    flyToPoint(center.x, center.z)
  }

  const cancelFly = (): void => {
    fly = null
  }

  /** 推一帧镜头飞行与人圈跟随；返回这一帧镜头有没有动 */
  const advance = (realSeconds: number): boolean => {
    if (selectedVillagerId !== null) followVillager()
    if (fly === null) return false
    fly.at += realSeconds
    const t = Math.min(fly.at / fly.duration, 1)
    const eased = smoothstep(t)
    // 飞行目标是程序指定的格心，不受平移范围夹（扩展地图飞向还没长出来的地）
    rig.moveTo(fly.fromX + (fly.toX - fly.fromX) * eased, fly.fromZ + (fly.toZ - fly.fromZ) * eased, true)
    if (t >= 1) fly = null
    return true
  }

  const dispose = (): void => {
    selectedRing.geometry.dispose()
    villagerRing.geometry.dispose()
    selectedMaterial.dispose()
  }

  return {
    selectedCoord: () => selectedCoord,
    rebuildRings,
    place,
    selectVillager,
    flyToVillager,
    flyToTile,
    cancelFly,
    advance,
    dispose,
  }
}
