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

/** 小腿收细，蹄尖略向前探。 */
function pushLeg(
  positions: number[],
  colors: number[],
  body: Color,
  hoof: Color,
  upper: boolean,
): void {
  if (upper) {
    pushBeam(positions, colors, [0, 0.018, -0.01], [0, -0.143, 0.012], 0.05, body, 6, body)
    return
  }
  pushBeam(positions, colors, [0, 0.009, 0], [0, -0.128, 0.008], 0.032, body, 6)
  const sole = oval(-0.155, 0.037, 0.042, 0.016)
  wrap(positions, colors, sole, oval(-0.115, 0.032, 0.031, 0.008), hoof)
  cap(positions, colors, sole, [0, -0.155, 0.016], hoof, [0, -1, 0])
}

/** 笼头：鼻梁上一圈粗带 + 两条颊带 + 一条颌带，牵绳就拴在下颌前 */
function pushHalter(positions: number[], colors: number[]): void {
  pushBeam(positions, colors, [0, -0.019, 0.092], [0, -0.024, 0.115], 0.067, PALETTE.woodDark, 10)
  for (const side of [-1, 1] as const) {
    pushBeam(
      positions,
      colors,
      [side * 0.063, -0.02, 0.104],
      [side * 0.082, 0.015, -0.032],
      0.008,
      PALETTE.woodDark,
      5,
    )
  }
  pushBeam(positions, colors, [0, -0.082, 0.1], HALTER_LOCAL, 0.009, PALETTE.rope, 5)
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
    const belly = oval(-0.085, 0.103, 0.2, -0.008)
    const ribs = oval(-0.018, 0.135, 0.248, -0.008)
    const shoulder = oval(0.071, 0.13, 0.237, -0.008)
    const back = oval(0.119, 0.094, 0.193, -0.018)
    cap(positions, colors, belly, [0, -0.114, 0], coat.belly, [0, -1, 0])
    wrap(positions, colors, belly, ribs, coat.belly)
    wrap(positions, colors, ribs, shoulder, coat.body)
    wrap(positions, colors, shoulder, back, coat.body)
    cap(positions, colors, back, [0, 0.129, -0.018], coat.body)
    if (gear !== 'camp') {
      pushBeam(positions, colors, [0, 0.012, -0.033], [0, 0.012, 0.002], 0.136, PALETTE.bark, 10)
      pushSaddle(positions, colors, recipe.load)
      if (gear === 'leader') pushPennant(positions, colors)
    }
  })

  // 鬃毛沿颈背连到两耳之间。
  into('neck', (positions, colors) => {
    pushBeam(positions, colors, [0, -0.01, -0.02], [0, 0.115, 0.085], 0.08, coat.body, 10)
    pushBeam(positions, colors, [0, 0.037, -0.07], [0, 0.162, 0.038], 0.027, coat.mane, 6, coat.mane)
    pushBeam(positions, colors, [0, 0.02, 0.05], [0, -0.02, 0.1], 0.055, coat.belly, 8)
  })

  into('head', (positions, colors) => {
    const jaw = oval(-0.063, 0.062, 0.06, 0.027)
    const cheeks = oval(0.025, 0.087, 0.081, 0.014)
    const brow = oval(0.082, 0.064, 0.064, 0.002)
    cap(positions, colors, jaw, [0, -0.076, 0.035], coat.belly, [0, -1, 0])
    wrap(positions, colors, jaw, cheeks, coat.body)
    wrap(positions, colors, cheeks, brow, coat.body)
    cap(positions, colors, brow, [0, 0.093, 0], coat.mane)
    const lip = oval(-0.072, 0.049, 0.049, 0.118)
    const nose = oval(-0.021, 0.065, 0.058, 0.121)
    cap(positions, colors, lip, [0, -0.083, 0.117], DONKEY_MUZZLE, [0, -1, 0])
    wrap(positions, colors, lip, nose, DONKEY_MUZZLE)
    cap(positions, colors, nose, [0, 0.039, 0.069], DONKEY_MUZZLE)
    for (const side of [-1, 1]) {
      const face: Vec3 = [side, 0, 1]
      const eye = (u: number, y: number, lift = 0): Vec3 => [side * (0.064 + u + lift), y, 0.075 - u + lift]
      const lid = [eye(-0.012, 0.035), eye(-0.008, 0.051), eye(0.007, 0.054), eye(0.013, 0.036), eye(0, 0.02)]
      cap(positions, colors, lid, eye(0, 0.038, 0.003), DONKEY_HOOF, face)
      tri(positions, colors, eye(-0.006, 0.048, 0.005), eye(0.002, 0.048, 0.005), eye(-0.002, 0.038, 0.005), PALETTE.trim, 1, face, true)
      const x = side * 0.025
      cap(positions, colors, [[x - 0.01, -0.022, 0.181], [x, -0.012, 0.167], [x + 0.01, -0.022, 0.181], [x, -0.033, 0.179]],
        [x, -0.022, 0.183], DONKEY_HOOF, [0, 0, 1])
    }
    pushHalter(positions, colors)
  })

  // 耳根随骨头转，耳尖向外分开。
  for (const side of [
    { bone: 'earL', sign: 1 },
    { bone: 'earR', sign: -1 },
  ] as const) {
    into(side.bone, (positions, colors) => {
      const x = side.sign * 0.023
      const ear = oval(0.056, 0.029, 0.019, -0.009, x)
      wrap(positions, colors, oval(-0.012, 0.018, 0.014), ear, coat.body)
      cap(positions, colors, ear, [x * 1.8, 0.132, -0.021], coat.mane)
      const pad: Vec3[] = [[x * 0.4, 0.013, 0.016], [x - 0.016, 0.058, 0.013],
        [x * 1.6, 0.112, -0.009], [x + 0.016, 0.058, 0.013]]
      cap(positions, colors, pad, [x, 0.056, 0.017], DONKEY_EAR, [0, 0, 1])
    })
  }

  // 尾：细棍 + 一撮圆尾穗
  into('tail', (positions, colors) => {
    pushBeam(positions, colors, [0, 0.005, 0], [0, -0.15, -0.032], 0.018, coat.body, 6)
    const tuft = oval(-0.17, 0.029, 0.023, -0.038)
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
