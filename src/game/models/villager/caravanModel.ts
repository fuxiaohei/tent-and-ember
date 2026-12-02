/**
 * 商队一格：2 人 + 3 头驮驴的站位（休息聚拢 / 走动斜纵队）与一根牵绳。
 *
 * 人与驴各带自己的骨架数据，动作在 render 侧（`villagerMount` / `donkeyMount`）；
 * 牵绳是静几何（两端点按绑定姿态烤死，走动绷直、休息垂落），
 * 驴端落在 `donkeyModel` 的 `halterPoint`（啃草的驴按啃草姿态的落点）。
 */
import type { BufferGeometry } from 'three/webgpu'
import { buildingGeometryOf, type Vec3 } from '@src/game/models/kit/geometry'
import { PALETTE } from '@src/game/models/kit/palette'
import { pushBeam } from '@src/game/models/kit/primitives'
import {
  donkeyRecipe,
  halterPoint,
  type DonkeyRecipe,
} from '@src/game/models/villager/donkeyModel'

/** 一格里的站位与朝向（脚下为原点，+z 是面朝方向） */
export interface CaravanSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
}

export interface CaravanPerson {
  readonly seed: number
  readonly spot: CaravanSpot
}

export interface CaravanDonkey {
  readonly recipe: DonkeyRecipe
  readonly spot: CaravanSpot
  /** 休息时低头啃草的那头（领队） */
  readonly grazing: boolean
  /** 货里插小旗的那头（领队） */
  readonly pennant: boolean
}

export interface CaravanSetup {
  readonly people: readonly CaravanPerson[]
  readonly donkeys: readonly CaravanDonkey[]
  /** 人手 ↔ 领队笼头的牵绳（世界坐标静几何） */
  readonly rope: BufferGeometry
}

/** 商队的人与驴的种子：两人的行头、两驴的毛色货配都由种子定（深棕箱货领队、灰桶货第二头） */
const PEOPLE_SEEDS = [30, 22] as const
const DONKEY_SEEDS = [7, 5] as const

/** 牵绳点：人的右手（脚下局部） */
const HAND_POINT: Vec3 = [0.1, 0.21, 0.04]

/** 走动：斜纵队穿格子，人 1 在队前牵绳、人 2 殿后；左右错开拉大间距，四个机位都不叠 */
const WALK: readonly CaravanSpot[] = [
  { x: -0.36, z: 0.56, yaw: 0.06 },
  { x: 0.26, z: 0.08, yaw: 0.04 },
  { x: -0.3, z: -0.42, yaw: -0.04 },
  { x: 0.24, z: -0.72, yaw: -0.06 },
]

/** 休息：驴站成一小堆（领队低头啃草），两人站在旁边；间距拉开，四个机位都不叠 */
const REST: readonly CaravanSpot[] = [
  { x: -0.18, z: 0.62, yaw: 0.55 },
  { x: 0.42, z: 0.28, yaw: -2.35 },
  { x: -0.34, z: -0.34, yaw: 1.25 },
  { x: 0.36, z: -0.62, yaw: 1.75 },
]

/** 站位局部点 → 世界（绕 y 转朝向再平移） */
function worldPoint(spot: CaravanSpot, local: Vec3): Vec3 {
  const cos = Math.cos(spot.yaw)
  const sin = Math.sin(spot.yaw)
  return [
    spot.x + local[0] * cos + local[2] * sin,
    local[1],
    spot.z - local[0] * sin + local[2] * cos,
  ]
}

/**
 * 牵绳：笼头 → 手（中段垂一段）→ 再沿绳向探出一截。
 * 探出的那截让摆臂的手始终贴着绳走，不脱手。
 */
function ropeGeometry(hand: Vec3, halter: Vec3, sag: number): BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const mid: Vec3 = [
    (halter[0] + hand[0]) / 2,
    (halter[1] + hand[1]) / 2 - sag,
    (halter[2] + hand[2]) / 2,
  ]
  const toward: Vec3 = [hand[0] - halter[0], hand[1] - halter[1], hand[2] - halter[2]]
  const length = Math.hypot(toward[0], toward[1], toward[2]) || 1
  const end: Vec3 = [
    hand[0] + (toward[0] / length) * 0.13,
    hand[1] + (toward[1] / length) * 0.13,
    hand[2] + (toward[2] / length) * 0.13,
  ]
  for (const [from, to] of [
    [halter, mid],
    [mid, hand],
    [hand, end],
  ] as const) {
    pushBeam(positions, colors, from, to, 0.011, PALETTE.rope, 5)
  }
  return buildingGeometryOf(positions, colors, 'caravan-rope')
}

/**
 * 一格商队：休息（idle）聚拢散站、领队驴啃草；走动（walk）斜纵队、牵绳绷直。
 * 人用既有的行头种子，驴的毛色货配由驴种子定，领队带小旗与牵绳。
 */
export function buildCaravan(action: 'idle' | 'walk'): CaravanSetup {
  const spots = action === 'walk' ? WALK : REST
  const people: CaravanPerson[] = PEOPLE_SEEDS.map((seed, index) => ({
    seed,
    spot: spots[index === 0 ? 0 : 3]!,
  }))
  const donkeys: CaravanDonkey[] = DONKEY_SEEDS.map((seed, index) => ({
    recipe: donkeyRecipe(seed),
    spot: spots[index + 1]!,
    grazing: action === 'idle' && index === 0,
    pennant: index === 0,
  }))
  const leader = donkeys[0]!
  const halter = worldPoint(leader.spot, halterPoint(leader.grazing))
  const hand = worldPoint(people[0]!.spot, HAND_POINT)
  return {
    people,
    donkeys,
    rope: ropeGeometry(hand, halter, action === 'walk' ? 0.03 : 0.08),
  }
}
