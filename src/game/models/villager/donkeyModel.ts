/**
 * 驮驴：商队的牲口 —— 方块化的驴身 + 按骨头分组的部件 + 背上的驮货。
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
import { pushBeam, pushSlab } from '@src/game/models/kit/primitives'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import {
  DONKEY_LOADS,
  pushLoad,
  pushPennant,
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
    body: new Color('#5f4438'),
    belly: new Color('#7a5c4c'),
    mane: new Color('#3c2c23'),
  },
  mid: {
    body: new Color('#8a6752'),
    belly: new Color('#a5836c'),
    mane: new Color('#5f4438'),
  },
  grey: {
    body: new Color('#9a9086'),
    belly: new Color('#b3aa9f'),
    mane: new Color('#6b6259'),
  },
}

/** 白鼻梁 / 蹄 / 耳内：三色驴共用 */
const DONKEY_MUZZLE = new Color('#efe6d6')
const DONKEY_HOOF = new Color('#4a3f38')
const DONKEY_EAR = new Color('#c9a08e')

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
 * 驴骨架：躯干一根主骨，颈 → 头 → 双耳，尾，四条腿各两节（大腿 + 小腿带蹄）。
 * 比例：脚底 y = 0、肩 0.27、背 0.45、头 0.54、耳尖 ≈ 0.70。
 */
export type DonkeyBoneName =
  | 'body'
  | 'neck'
  | 'head'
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

export const DONKEY_BONES: readonly DonkeyBone[] = [
  { name: 'body', parent: null, pivot: [0, 0.365, 0] },
  { name: 'neck', parent: 'body', pivot: [0, 0.09, 0.22] },
  { name: 'head', parent: 'neck', pivot: [0, 0.11, 0.09] },
  { name: 'earL', parent: 'head', pivot: [0.048, 0.075, -0.03] },
  { name: 'earR', parent: 'head', pivot: [-0.048, 0.075, -0.03] },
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

/** 啃草姿态的两个转角：`donkeyMount` 的待机啃草与牵绳落点共用这一份 */
export const GRAZE_NECK_X = 1.25
export const GRAZE_HEAD_X = 0.75

/** 笼头系绳点（头骨局部）：下颌前 */
export const HALTER_LOCAL: Vec3 = [0, -0.05, 0.15]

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
  const headAngle = grazing ? GRAZE_HEAD_X : 0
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
    bodyPivot[1] + neckPivot[1] + tilted[1],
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

/** 腿：圆腿两节 + 一块方蹄（蹄本来就方） */
function pushLeg(
  positions: number[],
  colors: number[],
  body: Color,
  hoof: Color,
  upper: boolean,
): void {
  if (upper) {
    pushBeam(positions, colors, [0, 0.012, -0.01], [0, -0.14, 0.012], 0.05, body, 8)
    return
  }
  pushBeam(positions, colors, [0, -0.004, 0], [0, -0.125, 0.008], 0.037, body, 8)
  pushSlab(positions, colors, [0, -0.14, 0.016], [0.07, 0.03, 0.082], 0, hoof)
}

/** 笼头：鼻梁上一圈粗带 + 两条颊带 + 一条颌带，牵绳就拴在下颌前 */
function pushHalter(positions: number[], colors: number[]): void {
  pushBeam(positions, colors, [0, -0.018, 0.1], [0, -0.021, 0.135], 0.063, PALETTE.rope, 10)
  for (const side of [-1, 1] as const) {
    pushBeam(
      positions,
      colors,
      [side * 0.05, -0.012, 0.112],
      [side * 0.056, 0.058, -0.002],
      0.011,
      PALETTE.rope,
      5,
    )
  }
  pushBeam(positions, colors, [0, -0.072, 0.068], [0, -0.032, -0.03], 0.01, PALETTE.rope, 5)
}

/**
 * 一头驮驴的几何。`pennant` 只给领队那头：货里插一面琥珀黄小旗。
 */
export function buildDonkeyGeometry(recipe: DonkeyRecipe, pennant = false): DonkeyFigure {
  const coat = DONKEY_COAT_COLORS[recipe.coat]
  const buffers = new Map<DonkeyBoneName, { positions: number[]; colors: number[] }>()
  const into = (bone: DonkeyBoneName, draw: Draw): void => {
    const buffer = buffers.get(bone) ?? { positions: [], colors: [] }
    buffers.set(bone, buffer)
    draw(buffer.positions, buffer.colors)
  }

  // 躯干：圆筒拼的胸 / 腹 / 臀，肚皮一块浅色贴在圆肚下，背上是货
  into('body', (positions, colors) => {
    pushBeam(positions, colors, [0, 0.015, -0.225], [0, 0.015, 0.185], 0.115, coat.body, 12, coat.body)
    pushBeam(positions, colors, [0, 0.012, -0.245], [0, 0.012, -0.13], 0.125, coat.body, 12)
    pushBeam(positions, colors, [0, 0.02, 0.12], [0, 0.025, 0.225], 0.108, coat.body, 12)
    pushSlab(positions, colors, [0, -0.092, -0.01], [0.19, 0.022, 0.33], 0, coat.belly)
    // 肚带：一圈勒在货底下的粗带
    pushBeam(positions, colors, [0, 0.015, -0.035], [0, 0.015, 0.005], 0.12, PALETTE.bark, 12)
    pushLoad(positions, colors, recipe.load)
    if (pennant) pushPennant(positions, colors)
  })

  // 颈：圆棍斜上 + 背侧一溜深色鬃毛
  into('neck', (positions, colors) => {
    pushBeam(positions, colors, [0, -0.01, -0.02], [0, 0.115, 0.085], 0.08, coat.body, 10)
    pushBeam(positions, colors, [0, 0.05, -0.005], [0, 0.155, 0.075], 0.038, coat.mane, 6)
    pushBeam(positions, colors, [0, 0.02, 0.05], [0, -0.02, 0.1], 0.055, coat.belly, 8)
  })

  // 头：圆颅 + 渐细的长鼻（白鼻梁一直伸到脑门）+ 下颌；笼头拴绳；耳朵单挂两根骨头才会自己扇
  into('head', (positions, colors) => {
    pushBeam(positions, colors, [0, 0.012, -0.05], [0, 0.012, 0.055], 0.075, coat.body, 10)
    pushBeam(positions, colors, [0, -0.015, 0.02], [0, -0.022, 0.115], 0.058, DONKEY_MUZZLE, 10)
    pushBeam(positions, colors, [0, -0.022, 0.115], [0, -0.03, 0.168], 0.048, DONKEY_MUZZLE, 10)
    pushBeam(positions, colors, [0, -0.058, 0.005], [0, -0.062, 0.085], 0.042, DONKEY_MUZZLE, 8)
    for (const side of [-1, 1] as const) {
      pushSlab(positions, colors, [side * 0.07, 0.035, 0.045], [0.016, 0.03, 0.024], 0, DONKEY_HOOF)
      pushSlab(positions, colors, [side * 0.02, -0.028, 0.172], [0.015, 0.013, 0.016], 0, DONKEY_HOOF)
    }
    pushHalter(positions, colors)
  })

  // 耳：两节渐细的圆锥棍 + 耳内一条浅色
  for (const side of [
    { bone: 'earL', sign: 1 },
    { bone: 'earR', sign: -1 },
  ] as const) {
    into(side.bone, (positions, colors) => {
      pushBeam(positions, colors, [0, -0.005, 0], [side.sign * 0.008, 0.05, -0.01], 0.028, coat.body, 6)
      pushBeam(
        positions,
        colors,
        [side.sign * 0.008, 0.05, -0.01],
        [side.sign * 0.014, 0.088, -0.017],
        0.017,
        coat.body,
        6,
      )
      pushSlab(positions, colors, [side.sign * 0.01, 0.05, 0.012], [0.022, 0.07, 0.012], 0, DONKEY_EAR)
    })
  }

  // 尾：细棍 + 一撮圆尾穗
  into('tail', (positions, colors) => {
    pushBeam(positions, colors, [0, 0.005, 0], [0, -0.15, -0.032], 0.018, coat.body, 6)
    pushBeam(positions, colors, [0, -0.15, -0.032], [0, -0.195, -0.042], 0.028, coat.mane, 6)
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
    { x: 0, z: 0.06, radius: 0.42 },
    { x: 0, z: -0.2, radius: 0.34 },
  ])

  return {
    bones: DONKEY_BONES,
    parts,
    shadow: buildingGeometryOf(shadowPositions, [], 'donkey-shadow'),
  }
}
