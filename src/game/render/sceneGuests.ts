/**
 * 门外的客人：从入口点走到中心、在门口等答复；请回 / 超时后沿原路折返再拆。
 * 摆位与路线进度由世界给，这一层只管把小人画出来并走完折返。
 */
import { Group, type BufferGeometry, type Material } from 'three/webgpu'
import type { TileCoord } from '@src/game/core/hex/coords'
import { buildVillagerGeometry } from '@src/game/models/villager/villagerModel'
import { villagerRecipe } from '@src/game/models/villager/villagerRecipe'
import { mountVillager } from '@src/game/render/villagerMount'
import { centerOf, routePointAt } from '@src/game/render/villagerMotion'

/** 门外客人：世界给进度与门口坐标，场景只摆位 */
export interface GuestScene {
  readonly phase: 'walking' | 'waiting'
  /** 走到哪一步 0~1（`walking` 用） */
  readonly progress: number
  /** 入口点 → 中心的路线（含两端） */
  readonly route: readonly TileCoord[]
  /** 中心主格与门口世界坐标 */
  readonly center: TileCoord
  readonly door: { readonly x: number; readonly z: number }
  readonly people: readonly { readonly seed: number }[]
}

interface Guest {
  readonly index: number
  readonly seed: number
  readonly group: Group
  readonly geometries: BufferGeometry[]
  readonly mounted: ReturnType<typeof mountVillager>
  /** 这一波的路线世界坐标（含两端）：折返也走它 */
  readonly points: readonly { readonly x: number; readonly z: number }[]
  /** 沿路线 0~1：走到中心是 1，请回往 0 走，走完拆 */
  phase: number
  leaving: boolean
  x: number
  z: number
  yaw: number
}

/** 请回折返的脚速：每场景秒走这么多路线进度 */
const GUEST_LEAVE_RATE = 0.25

export interface GuestLayer {
  /** `null` = 人没了：`leaving` 为真就沿路走回入口点再拆，为假就地拆 */
  set(next: GuestScene | null, leaving?: boolean): void
  /** 推进折返（场景秒）；返回这一帧动没动 */
  advance(seconds: number, clock: number): boolean
  dispose(): void
}

export interface GuestLayerOptions {
  readonly root: Group
  readonly bodyMaterial: Material
  readonly shadowMaterial: Material
}

export function createGuestLayer(options: GuestLayerOptions): GuestLayer {
  const { root, bodyMaterial, shadowMaterial } = options
  let guests: Guest[] = []

  const drop = (guest: Guest): void => {
    root.remove(guest.group)
    for (const geometry of guest.geometries) geometry.dispose()
  }

  /** 门外客人挂一个小人：与村民同一套素材，不进闲人名册 */
  const spawn = (
    seed: number,
    index: number,
    points: readonly { readonly x: number; readonly z: number }[],
  ): Guest => {
    const group = new Group()
    group.visible = true
    root.add(group)
    const geometries: BufferGeometry[] = []
    const track = <T extends BufferGeometry>(geometry: T): T => {
      geometries.push(geometry)
      return geometry
    }
    const mounted = mountVillager(
      group,
      buildVillagerGeometry(villagerRecipe(seed)),
      bodyMaterial,
      shadowMaterial,
      { track },
    )
    return {
      index,
      seed,
      group,
      geometries,
      mounted,
      points,
      phase: 1,
      leaving: false,
      x: 0,
      z: 0,
      yaw: 0,
    }
  }

  return {
    set(next, leaving = false): void {
      if (next === null) {
        for (const guest of guests) {
          if (leaving) {
            guest.leaving = true
          } else {
            drop(guest)
          }
        }
        if (!leaving) guests = []
        return
      }
      const points = next.route.map((coord) => centerOf(coord))
      const center = centerOf(next.center)
      const outLength = Math.hypot(next.door.x - center.x, next.door.z - center.z) || 1
      const outX = (next.door.x - center.x) / outLength
      const outZ = (next.door.z - center.z) / outLength
      // 人数对齐只看还在场的：折返中的自会走完拆掉，不占新人的位
      const staying = guests.filter((guest) => !guest.leaving)
      for (const guest of staying.slice(next.people.length)) drop(guest)
      const dropped = new Set(staying.slice(next.people.length))
      guests = guests.filter((guest) => !dropped.has(guest))
      while (guests.filter((guest) => !guest.leaving).length < next.people.length) {
        const index = guests.filter((guest) => !guest.leaving).length
        guests.push(spawn(next.people[index]!.seed, index, points))
      }
      for (const guest of guests) {
        if (guest.leaving) continue
        if (next.phase === 'walking') {
          // 一列纵队拉点距离，免得叠成一个人
          const at = routePointAt(points, Math.max(0, next.progress - guest.index * 0.03))
          guest.x = at.x
          guest.z = at.z
          guest.yaw = at.yaw
          guest.mounted.setAction('walk')
        } else {
          // 门口沿出向散开站定，面朝中心
          const side =
            (guest.index % 2 === 0 ? 1 : -1) * (0.35 + Math.floor(guest.index / 2) * 0.3)
          guest.x = next.door.x + outX * (0.5 + guest.index * 0.55) - outZ * side
          guest.z = next.door.z + outZ * (0.5 + guest.index * 0.55) + outX * side
          guest.yaw = Math.atan2(center.x - guest.x, center.z - guest.z)
          guest.mounted.setAction('idle')
        }
        guest.group.position.set(guest.x, 0, guest.z)
        guest.group.rotation.y = guest.yaw
      }
    },

    advance(seconds, clock): boolean {
      if (!guests.some((guest) => guest.leaving)) return false
      for (const guest of guests) {
        if (!guest.leaving) continue
        guest.phase = Math.max(0, guest.phase - seconds * GUEST_LEAVE_RATE)
        const at = routePointAt(guest.points, guest.phase)
        guest.x = at.x
        guest.z = at.z
        guest.yaw = at.yaw + Math.PI
        guest.group.position.set(guest.x, 0, guest.z)
        guest.group.rotation.y = guest.yaw
        guest.mounted.setAction('walk')
        guest.mounted.pose(clock + guest.index)
      }
      const gone = guests.filter((guest) => guest.leaving && guest.phase <= 0)
      for (const guest of gone) drop(guest)
      if (gone.length > 0) guests = guests.filter((guest) => !gone.includes(guest))
      return true
    },

    dispose(): void {
      for (const guest of guests) drop(guest)
      guests = []
    },
  }
}
