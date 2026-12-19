/**
 * 驮驴：长耳、白鼻、深鬃，驮货与鞍毯随躯干起伏。
 *
 * 部件画在**骨头局部坐标**（原点 = 关节），与 `villagerModel.ts` 同一套假光照；
 * 运动骨架的另一半（关节树与动作）在 `render/donkeyMount.ts`。
 *
 * 比例对齐村民（头顶 ≈ 0.53）：肩高 0.44、耳尖过头 —— 驴比人壮，不比人高多少。
 * 面数按「每驴 + 货 700–900 三角面」的预算铺（`test/models/villager/donkeyModel.test.ts` 守）。
 */
import { Color, type BufferGeometry } from 'three/webgpu'
import { mulberry32 } from '@src/game/core/random'
import { buildingGeometryOf, type Vec3 } from '@src/game/models/kit/geometry'
import { PALETTE } from '@src/game/models/kit/palette'
import { pushAnimalEyes } from './animalEyes'
import { cap, oval, pushBeam, wrap } from '@src/game/models/kit/primitives'
import { tri } from '@src/game/models/kit/light'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import {
  DONKEY_LOADS,
  pushPennant,
  pushSaddle,
  type DonkeyLoad,
} from '@src/game/models/villager/donkeyLoad'

/** 毛色：深棕 / 中棕 / 灰，各有自己的肚皮与鬃毛 */
export type DonkeyCoat = 'dark' | 'mid' | 'grey'

const DONKEY_COATS: readonly DonkeyCoat[] = ['dark', 'mid', 'grey']

interface DonkeyCoatColors {
  readonly body: Color
  readonly belly: Color
  readonly mane: Color
}

const DONKEY_COAT_COLORS: Record<DonkeyCoat, DonkeyCoatColors> = {
  dark: {
    body: new Color('#986247'),
    belly: new Color('#d8a77a'),
    mane: new Color('#4b3029'),
  },
  mid: {
    body: new Color('#bd8756'),
    belly: new Color('#edc894'),
    mane: new Color('#694234'),
  },
  grey: {
    body: new Color('#aaa19a'),
    belly: new Color('#eadaca'),
    mane: new Color('#574956'),
  },
}

/** 白鼻梁 / 蹄 / 耳内：三色驴共用 */
const DONKEY_MUZZLE = new Color('#fff0d3')
const DONKEY_HOOF = new Color('#51352e')
const DONKEY_EAR = new Color('#ffa995')
const DONKEY_BLUSH = new Color('#ff9989')
const DONKEY_NOSE = new Color('#774641')

/** 一头驴的毛色与货搭配；同一种子永远同一头（`mulberry32` 的抽取顺序就是字段顺序） */
export interface DonkeyRecipe {
  readonly seed: number
  readonly coat: DonkeyCoat
  readonly load: DonkeyLoad
}

const pick = <T>(random: () => number, values: readonly T[]): T =>
  values[Math.floor(random() * values.length)]!

/** 种子 → 一头驴；确定性，可回放 */
export function donkeyRecipe(seed: number): DonkeyRecipe {
  const random = mulberry32(seed >>> 0)
  return {
    seed,
    coat: pick(random, DONKEY_COATS),
    load: pick(random, DONKEY_LOADS),
  }
}

/** 骨头一根：关节位置（父骨局部）+ 名字 */
export interface DonkeyBone {
  readonly name: DonkeyBoneName
  readonly parent: DonkeyBoneName | null
  readonly pivot: Vec3
}

/**
 * 驴骨架：躯干一根主骨，颈 → 头 → 双眼和双耳，尾，四条腿各两节（大腿 + 小腿带蹄）。
 */
export type DonkeyBoneName =
  | 'body'
  | 'neck'
  | 'head'
  | 'eyes'
  | 'earL'
  | 'earR'
  | 'tail'
  | 'legFL'
  | 'shinFL'
  | 'legFR'
  | 'shinFR'
  | 'legBL'
  | 'shinBL'
  | 'legBR'
  | 'shinBR'

const HEAD_PIVOT: Vec3 = [0, 0.099, 0.112]

export const DONKEY_BONES: readonly DonkeyBone[] = [
  { name: 'body', parent: null, pivot: [0, 0.365, 0] },
  { name: 'neck', parent: 'body', pivot: [0, 0.09, 0.22] },
  { name: 'head', parent: 'neck', pivot: HEAD_PIVOT },
  { name: 'eyes', parent: 'head', pivot: [0, 0.034, 0] },
  { name: 'earL', parent: 'head', pivot: [0.064, 0.082, -0.018] },
  { name: 'earR', parent: 'head', pivot: [-0.064, 0.082, -0.018] },
  { name: 'tail', parent: 'body', pivot: [0, 0.08, -0.245] },
  { name: 'legFL', parent: 'body', pivot: [0.105, -0.07, 0.15] },
  { name: 'shinFL', parent: 'legFL', pivot: [0, -0.14, 0.012] },
  { name: 'legFR', parent: 'body', pivot: [-0.105, -0.07, 0.15] },
  { name: 'shinFR', parent: 'legFR', pivot: [0, -0.14, 0.012] },
  { name: 'legBL', parent: 'body', pivot: [0.105, -0.07, -0.16] },
  { name: 'shinBL', parent: 'legBL', pivot: [0, -0.14, 0.012] },
  { name: 'legBR', parent: 'body', pivot: [-0.105, -0.07, -0.16] },
  { name: 'shinBR', parent: 'legBR', pivot: [0, -0.14, 0.012] },
]

/** 牵绳按走路和啃草的基准姿态落在笼头上。 */
export const WALK_HEAD_X = -0.12
export const GRAZE_NECK_X = 1.39
export const GRAZE_HEAD_X = 0.23
export const GRAZE_DROP = 0.151

/** 笼头系绳点（头骨局部）：朝牵驴人的左颊铜扣。 */
export const HALTER_LOCAL: Vec3 = [-0.128, -0.043, 0.045]

/**
 * 笼头点在驴脚下局部的位置：`grazing` 时按啃草转角把头转到底，
 * 牵绳的驴端就落在这里（`caravanModel` 的绳、`donkeyMount` 的啃草同源）。
 */
export function halterPoint(grazing: boolean): Vec3 {
  const pivot = (name: DonkeyBoneName): Vec3 => DONKEY_BONES.find((bone) => bone.name === name)!.pivot
  const tilt = (point: Vec3, angle: number): Vec3 => [
    point[0],
    point[1] * Math.cos(angle) - point[2] * Math.sin(angle),
    point[1] * Math.sin(angle) + point[2] * Math.cos(angle),
  ]
  const headAngle = grazing ? GRAZE_HEAD_X : WALK_HEAD_X
  const neckAngle = grazing ? GRAZE_NECK_X : 0
  const headPivot = pivot('head')
  const headEnd = tilt(HALTER_LOCAL, headAngle)
  const inNeck: Vec3 = [
    headPivot[0] + headEnd[0],
    headPivot[1] + headEnd[1],
    headPivot[2] + headEnd[2],
  ]
  const neckPivot = pivot('neck')
  const bodyPivot = pivot('body')
  const tilted = tilt(inNeck, neckAngle)
  return [
    bodyPivot[0] + neckPivot[0] + tilted[0],
    bodyPivot[1] + neckPivot[1] + tilted[1] - (grazing ? GRAZE_DROP : 0),
    bodyPivot[2] + neckPivot[2] + tilted[2],
  ]
}

/** 一件挂在骨头上的几何：坐标以关节为原点 */
export interface DonkeyPart {
  readonly bone: DonkeyBoneName
  readonly geometry: BufferGeometry
}

/** 一头驴：骨架 + 按骨头分组的部件 + 贴地软阴影 */
export interface DonkeyFigure {
  readonly bones: readonly DonkeyBone[]
  readonly parts: readonly DonkeyPart[]
  readonly shadow: BufferGeometry
}

type Draw = (positions: number[], colors: number[]) => void

/** 小腿收细，蹄尖略向前探。 */
function pushLeg(
  positions: number[],
  colors: number[],
  body: Color,
  hoof: Color,
  upper: boolean,
): void {
  if (upper) {
    pushBeam(positions, colors, [0, 0.018, -0.01], [0, -0.143, 0.012], 0.057, body, 4, body)
    return
  }
  pushBeam(positions, colors, [0, 0.009, 0], [0, -0.118, 0.008], 0.037, body, 5)
  const sole = oval(-0.155, 0.046, 0.053, 0.016)
  wrap(positions, colors, sole, oval(-0.103, 0.038, 0.042, 0.008), hoof)
  cap(positions, colors, sole, [0, -0.155, 0.016], hoof, [0, -1, 0])
}

/** 两侧颊带系上铜扣，再绕过下颌。 */
function pushHalter(positions: number[], colors: number[]): void {
  for (const side of [-1, 1]) {
    const [leftX, y, z] = HALTER_LOCAL
    const cheek: Vec3 = [side * 0.111, y, z]
    pushBeam(positions, colors, [side * 0.118, 0.038, -0.035], cheek, 0.012, PALETTE.woodDark, 4)
    pushBeam(positions, colors, cheek, [0, -0.101, 0.122], 0.011, PALETTE.woodDark, 4)
    const x = side * 0.119
    cap(positions, colors, [
      [x, y + 0.021, z], [x, y, z + 0.02], [x, y - 0.021, z], [x, y, z - 0.02],
    ], [-side * leftX, y, z], PALETTE.pennant, [side, 0, 0])
  }
}

export type DonkeyGear = 'leader' | 'pack' | 'camp'

export function buildDonkeyGeometry(recipe: DonkeyRecipe, gear: DonkeyGear = 'pack'): DonkeyFigure {
  const coat = DONKEY_COAT_COLORS[recipe.coat]
  const buffers = new Map<DonkeyBoneName, { positions: number[]; colors: number[] }>()
  const into = (bone: DonkeyBoneName, draw: Draw): void => {
    const buffer = buffers.get(bone) ?? { positions: [], colors: [] }
    buffers.set(bone, buffer)
    draw(buffer.positions, buffer.colors)
  }

  into('body', (positions, colors) => {
    const belly = oval(-0.111, 0.118, 0.206, -0.008)
    const ribs = oval(-0.044, 0.155, 0.258, -0.008)
    const shoulder = oval(0.052, 0.149, 0.25, -0.008)
    const back = oval(0.113, 0.105, 0.199, -0.018)
    cap(positions, colors, belly, [0, -0.139, 0], coat.belly, [0, -1, 0])
    wrap(positions, colors, belly, ribs, coat.belly)
    wrap(positions, colors, ribs, shoulder, coat.body)
    wrap(positions, colors, shoulder, back, coat.body)
    cap(positions, colors, back, [0, 0.129, -0.018], coat.body)
    if (gear !== 'camp') {
      pushBeam(positions, colors, [0, -0.003, -0.033], [0, -0.003, 0.002], 0.157, PALETTE.bark, 8)
      pushSaddle(positions, colors, recipe.load)
      if (gear === 'leader') pushPennant(positions, colors)
    }
  })

  // 鬃毛沿颈背连到两耳之间。
  into('neck', (positions, colors) => {
    pushBeam(positions, colors, [0, -0.042, -0.025], HEAD_PIVOT, 0.096, coat.body, 8)
    pushBeam(positions, colors, [0, 0.024, -0.056], [0, 0.162, 0.061], 0.042, coat.mane, 5, coat.mane)
    const ruff = oval(0.008, 0.071, 0.056, 0.07)
    cap(positions, colors, ruff, [0, -0.095, 0.045], coat.belly, [0, -1, 1])
    cap(positions, colors, ruff, [0, 0.079, 0.089], coat.belly)
  })

  into('head', (positions, colors) => {
    const jaw = oval(-0.077, 0.082, 0.08, 0.038)
    const cheeks = oval(-0.022, 0.123, 0.098, 0.02)
    const brow = oval(0.064, 0.123, 0.098, 0.02)
    const crown = oval(0.106, 0.092, 0.079, 0.006)
    cap(positions, colors, jaw, [0, -0.097, 0.045], coat.belly, [0, -1, 0])
    wrap(positions, colors, jaw, cheeks, coat.body)
    wrap(positions, colors, cheeks, brow, coat.body)
    wrap(positions, colors, brow, crown, coat.body)
    cap(positions, colors, crown, [0, 0.126, 0], coat.mane)
    // 错开两撮鬃毛，发梢避开眼睛。
    for (const [x, y, size] of [[-0.024, 0.122, 0.058], [0.046, 0.107, 0.04]] as const) {
      const fringe = oval(y, size, 0.058, 0.072, x)
      cap(positions, colors, fringe, [x - 0.028, y + size * 0.73, 0.05], coat.mane)
      cap(positions, colors, fringe, [x + 0.026, y - size, 0.129], coat.mane, [0, 0, 1])
    }

    const lip = oval(-0.08, 0.074, 0.044, 0.133)
    const nose = oval(-0.029, 0.088, 0.057, 0.134)
    cap(positions, colors, lip, [0, -0.101, 0.123], DONKEY_MUZZLE, [0, -1, 0])
    wrap(positions, colors, lip, nose, DONKEY_MUZZLE)
    cap(positions, colors, nose, [0, 0.02, 0.09], DONKEY_MUZZLE)
    for (const side of [-1, 1]) {
      const x = side * 0.033
      cap(positions, colors, [
        [x - 0.013, -0.033, 0.193], [x - 0.008, -0.025, 0.187], [x + 0.008, -0.025, 0.187],
        [x + 0.013, -0.033, 0.193], [x + 0.008, -0.044, 0.19], [x - 0.008, -0.044, 0.19],
      ], [x, -0.034, 0.197], DONKEY_NOSE, [0, 0.4, 1])
      tri(positions, colors, [0, -0.07, 0.183], [side * 0.035, -0.055, 0.187],
        [0, -0.061, 0.186], DONKEY_NOSE, 1, [0, 0, 1])
      cap(positions, colors, [
        [side * 0.079, -0.008, 0.11], [side * 0.097, 0.002, 0.092],
        [side * 0.115, -0.008, 0.074], [side * 0.097, -0.02, 0.092],
      ], [side * 0.1, -0.008, 0.095], DONKEY_BLUSH, [side, 0, 1])
    }
    if (gear !== 'camp') pushHalter(positions, colors)
  })

  into('eyes', (positions, colors) => pushAnimalEyes(positions, colors, 0.078, 0.112, 1.24))

  // 耳根随骨头转，耳尖向外分开。
  for (const side of [
    { bone: 'earL', sign: 1 },
    { bone: 'earR', sign: -1 },
  ] as const) {
    into(side.bone, (positions, colors) => {
      const at = (x: number, y: number, z = 0): Vec3 => [side.sign * x, y, z - y * 0.15]
      const rim = [at(-0.018, 0), at(-0.008, 0.081), at(0.028, 0.143), at(0.064, 0.16),
        at(0.091, 0.145), at(0.096, 0.105), at(0.063, 0.034), at(0.016, -0.01)]
      cap(positions, colors, rim, at(0.04, 0.083, -0.037), coat.mane, [0, 0, -1])
      cap(positions, colors, rim, at(0.042, 0.079, 0.023), coat.body, [0, 0, 1])
      const pad = [at(0.006, 0.024, 0.014), at(0.013, 0.088, 0.015), at(0.052, 0.135, 0.012),
        at(0.073, 0.116, 0.013), at(0.061, 0.072, 0.017)]
      cap(positions, colors, pad, at(0.042, 0.079, 0.026), DONKEY_EAR, [0, 0, 1])
    })
  }

  // 尾：细棍 + 一撮圆尾穗
  into('tail', (positions, colors) => {
    pushBeam(positions, colors, [0, 0.005, 0], [0, -0.15, -0.032], 0.018, coat.body, 6)
    const tuft = oval(-0.17, 0.041, 0.034, -0.038)
    cap(positions, colors, tuft, [0, -0.119, -0.023], coat.mane)
    cap(positions, colors, tuft, [0, -0.218, -0.055], coat.mane, [0, -1, 0])
  })

  for (const leg of ['legFL', 'legFR', 'legBL', 'legBR'] as const) {
    const shin = (`shin${leg.slice(3)}` as DonkeyBoneName)
    into(leg, (positions, colors) => pushLeg(positions, colors, coat.body, DONKEY_HOOF, true))
    into(shin, (positions, colors) => pushLeg(positions, colors, coat.body, DONKEY_HOOF, false))
  }

  const parts = [...buffers].map(([bone, buffer]) => ({
    bone,
    geometry: buildingGeometryOf(buffer.positions, buffer.colors, `donkey-${bone}`),
  }))

  const shadowPositions: number[] = []
  pushSoftShadow(shadowPositions, [
    { x: 0, z: 0.12, radius: 0.54 },
    { x: 0, z: -0.14, radius: 0.53 },
  ])

  return {
    bones: DONKEY_BONES,
    parts,
    shadow: buildingGeometryOf(shadowPositions, [], 'donkey-shadow'),
  }
}
