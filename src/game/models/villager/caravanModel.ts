/**
 * 商队一格：2 人 + 2 头驮驴的站位（休息聚拢 / 走动斜纵队）与一根牵绳；
 * 驻扎是过夜的那一格 —— 一顶行帐 + 一堆火 + 两头趴着歇的驴。
 *
 * 人与驴各带自己的骨架数据，动作在 render 侧（`villagerMount` / `donkeyMount`）；
 * 牵绳是静几何（两端点按绑定姿态烤死，走动绷直、休息垂落），
 * 驴端落在 `donkeyModel` 的 `halterPoint`（啃草的驴按啃草姿态的落点）。
 * 驻扎的帐篷与火堆是建成态的件（火焰 / 门洞暖光 / 光池），挂载走 `mountFinishedBuilding`。
 */
import { Color, type BufferGeometry } from 'three/webgpu'
import { buildingGeometryOf, type Vec3 } from '@src/game/models/kit/geometry'
import { BASE_Y, GLOW_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushLog } from '@src/game/models/kit/primitives'
import { pushTripodPot } from '@src/game/models/buildings/migrantCampModel'
import { buildFlagGeometry, pushFlagpoleBase, pushFlagpoleCap } from '@src/game/models/parts/flagModel'
import { pushLoad } from './donkeyLoad'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { pushFireplace, type CampFireSpot } from '@src/game/models/buildings/campModel'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import {
  pushTent,
  pushTentGlow,
  tentSwayRanges,
  type TentShape,
} from '@src/game/models/parts/tentModel'
import type { FinishedBuilding } from '@src/game/models/types'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'
import {
  donkeyRecipe,
  halterPoint,
  type DonkeyGear,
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
  readonly gear: DonkeyGear
  /** 这一格的驴画多大；不写 = 原大 */
  readonly scale?: number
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
 * 一格商队：休息（rest）聚拢散站、领队驴啃草；走动（walk）斜纵队、牵绳绷直。
 * 人用既有的行头种子，驴的毛色货配由驴种子定，领队带小旗与牵绳。
 */
export function buildCaravan(setup: 'rest' | 'walk'): CaravanSetup {
  const spots = setup === 'walk' ? WALK : REST
  const people: CaravanPerson[] = PEOPLE_SEEDS.map((seed, index) => ({
    seed,
    spot: spots[index === 0 ? 0 : 3]!,
  }))
  const donkeys: CaravanDonkey[] = DONKEY_SEEDS.map((seed, index) => ({
    recipe: donkeyRecipe(seed),
    spot: spots[index + 1]!,
    grazing: setup === 'rest' && index === 0,
    gear: index === 0 ? 'leader' : 'pack',
  }))
  const leader = donkeys[0]!
  const halter = worldPoint(leader.spot, halterPoint(leader.grazing))
  const hand = worldPoint(people[0]!.spot, HAND_POINT)
  return {
    people,
    donkeys,
    rope: ropeGeometry(hand, halter, setup === 'walk' ? 0.03 : 0.08),
  }
}

/** 驻扎的一格：帐篷 + 火堆的建成态件，与趴着歇的两头驴（人进帐睡了，外面只有牲口） */
export interface CaravanCamp {
  readonly site: FinishedBuilding
  /** 两头驴卸下行囊，趴在火塘两侧。 */
  readonly donkeys: readonly CaravanDonkey[]
}

/** 行帐：干活档的小帐（带补丁），门朝火堆；比市场主帐小一圈，别压过驴 */
const TENT: TentShape = {
  x: 0,
  z: -0.43,
  radius: 0.26,
  height: 0.58,
  sides: 10,
  poles: 5,
}

/**
 * 行帐的配色：帆布淡紫（商队路上沾的尘土压成这一档），腰带与门框杆留赤陶，
 * 花边留米白 —— 一格地里只有这一顶帐篷，紫要够，但暖色不能丢。
 */
const CARAVAN_TENT: TentFabric = tentFabricOf({
  canvas: new Color('#cfc3dc'),
  canvasShade: new Color('#b3a6c4'),
  canvasDeep: new Color('#968aa8'),
  trim: PALETTE.trim,
  band: PALETTE.band,
  rope: PALETTE.rope,
})

/** 火堆：帐篷门前，驴围在两侧 */
const CAMP_FIRE: CampFireSpot = { x: 0, z: 0.29, baseY: 0.06 }
const CAMP_POLE = { x: -0.66, z: -0.23, height: 0.68, length: 0.245, yaw: 0.12 }
const CARGO_SPOTS: readonly CaravanSpot[] = [
  { x: -0.46, z: -0.425, yaw: 0.26 },
  { x: 0.49, z: -0.4, yaw: -0.42 },
]

/** 两头驴一头朝外、一头朝帐门，口鼻都避开火塘。 */
const CAMP_DONKEY_SCALE = 0.8
const CAMP_DONKEYS: readonly CaravanSpot[] = [
  { x: -0.48, z: 0.205, yaw: 0.42 },
  { x: 0.48, z: 0.25, yaw: -2.85 },
]

/** 过夜的驻扎：一顶行帐 + 一堆火 + 两头趴着的驴，位置都以格心为原点 */
export function buildCaravanCamp(): CaravanCamp {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'work1', CARAVAN_TENT)
  pushFireplace(bodyPositions, bodyColors, CAMP_FIRE)
  pushTripodPot(bodyPositions, bodyColors, CAMP_FIRE)
  pushFlagpoleBase(bodyPositions, bodyColors, CAMP_POLE)
  pushFlagpoleCap(bodyPositions, bodyColors, CAMP_POLE)
  for (const i of [-1, 0, 1]) {
    const y = BASE_Y + (i === 0 ? 0.073 : 0.027)
    const z = 0.64 + i * 0.03
    pushLog(bodyPositions, bodyColors, [-0.14, y, z], [0.115, y, z + 0.04], 0.03, 6, PALETTE.bark, false)
  }

  const donkeys: CaravanDonkey[] = DONKEY_SEEDS.map((seed, index) => ({
    recipe: donkeyRecipe(seed),
    spot: CAMP_DONKEYS[index]!,
    grazing: false,
    gear: 'camp',
    scale: CAMP_DONKEY_SCALE,
  }))
  for (const [index, donkey] of donkeys.entries()) {
    const start = bodyPositions.length
    pushLoad(bodyPositions, bodyColors, donkey.recipe.load, 0)
    for (let i = start; i < bodyPositions.length; i += 3) {
      const [x, y, z] = worldPoint(CARGO_SPOTS[index]!, [
        bodyPositions[i]! * CAMP_DONKEY_SCALE,
        BASE_Y + bodyPositions[i + 1]! * CAMP_DONKEY_SCALE,
        bodyPositions[i + 2]! * CAMP_DONKEY_SCALE,
      ])
      bodyPositions[i] = x
      bodyPositions[i + 1] = y
      bodyPositions[i + 2] = z
    }
  }

  const flamePositions: number[] = []
  const flameHeights: number[] = []
  const flameCores: number[] = []
  pushFlame(flamePositions, flameHeights, flameCores)

  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushGlow(glowPositions, glowColors, CAMP_FIRE.x, CAMP_FIRE.z, 0.6, GLOW_Y)

  const doorGlowPositions: number[] = []
  const doorGlowColors: number[] = []
  pushTentGlow(doorGlowPositions, doorGlowColors, TENT, tentSway, { floorY: GLOW_Y })

  const shadowPositions: number[] = []
  pushSoftShadow(shadowPositions, [
    { x: TENT.x, z: TENT.z, radius: 0.73 },
    { x: CAMP_FIRE.x, z: CAMP_FIRE.z, radius: 0.5 },
    { x: CAMP_POLE.x, z: CAMP_POLE.z, radius: 0.28 },
    { x: 0, z: 0.66, radius: 0.31 },
    ...CARGO_SPOTS.map((spot) => ({ ...spot, radius: 0.43 })),
  ])

  return {
    site: {
      parts: {
        body: buildingGeometryOf(bodyPositions, bodyColors, 'caravan-camp-body', [
          ...tentSwayRanges(tentSway, TENT),
        ]),
        shadow: buildingGeometryOf(shadowPositions, [], 'caravan-camp-shadow'),
        doorGlow: buildingGeometryOf(doorGlowPositions, doorGlowColors, 'caravan-camp-door-glow'),
        flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'caravan-camp-flame'),
        flameAt: { x: CAMP_FIRE.x, y: CAMP_FIRE.baseY, z: CAMP_FIRE.z },
        glow: buildingGeometryOf(glowPositions, glowColors, 'caravan-camp-glow'),
      },
      flags: [buildFlagGeometry(CAMP_POLE, PALETTE.pennant, PALETTE.pennantLight)],
      trees: [],
    },
    donkeys,
  }
}
