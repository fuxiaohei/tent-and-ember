/**
 * 绵羊：云朵般的卷毛、栗色圆脸、桃色垂耳和短靴般的蹄子。
 *
 * 两种毛量：旺毛（身子蓬成一团，脖子围一圈毛）与剪毛后（只留贴身的短毛，肩背窄一圈、
 * 脖子和腿都露出来）。亮眼睛、粉耳内、腮红和浅口鼻固定，毛色跟种子走。
 * 部件画在**骨头局部坐标**（原点 = 关节），与 `donkeyModel.ts` 同一套假光照；
 * 运动骨架的另一半在 `render/sheepMount.ts`。
 *
 * 比例对齐小人：肩高约 0.35、旺毛背顶 ≈ 0.45、头顶 ≈ 0.53；
 * 面数按「旺毛 700–900、剪毛后 350–550 三角面」的预算铺（`test/models/villager/sheepModel.test.ts` 守）。
 */
import { Color, type BufferGeometry } from 'three/webgpu'
import { mulberry32 } from '@src/game/core/random'
import { pushAnimalEyes } from './animalEyes'
import { buildingGeometryOf, type Vec3 } from '@src/game/models/kit/geometry'
import { cap, oval, pushBeam, wrap } from '@src/game/models/kit/primitives'
import { tri } from '@src/game/models/kit/light'
import { pushSoftShadow } from '@src/game/models/kit/shadow'

/** 羊毛色调：奶白 / 燕麦 / 灰 */
export type SheepWoolTone = 'cream' | 'oat' | 'grey'

export const SHEEP_WOOL_TONES: readonly SheepWoolTone[] = ['cream', 'oat', 'grey']

interface SheepWoolColors {
  readonly light: Color
  readonly shade: Color
  readonly deep: Color
  readonly skin: Color
  readonly skinDark: Color
}

const SHEEP_WOOL_COLORS: Record<SheepWoolTone, SheepWoolColors> = {
  cream: {
    light: new Color('#fff7e6'),
    shade: new Color('#f2e1c2'),
    deep: new Color('#dec59c'),
    skin: new Color('#f4d6bf'),
    skinDark: new Color('#e2b89d'),
  },
  oat: {
    light: new Color('#faefd6'),
    shade: new Color('#ecd8b3'),
    deep: new Color('#d4b88a'),
    skin: new Color('#f3d3b8'),
    skinDark: new Color('#dfb394'),
  },
  grey: {
    light: new Color('#f5f2ec'),
    shade: new Color('#e2ddd2'),
    deep: new Color('#cbc2b2'),
    skin: new Color('#f3d7c4'),
    skinDark: new Color('#e0b9a3'),
  },
}

/** 脸、眼、耳、蹄：三种毛色共用 */
const SHEEP_FACE = new Color('#a36a49')
const SHEEP_FACE_DARK = new Color('#76452f')
const SHEEP_MUZZLE = new Color('#ffe1be')
const SHEEP_HOOF = new Color('#53362e')
const SHEEP_EAR_INNER = new Color('#ffac9b')
const SHEEP_BLUSH = new Color('#ff9989')
const SHEEP_NOSE = new Color('#793f39')
const DOWN: Vec3 = [0, -1, 0]

/** 一头羊的毛色；同一种子永远同一头（`mulberry32` 的抽取顺序就是字段顺序） */
export interface SheepRecipe {
  readonly seed: number
  readonly wool: SheepWoolTone
}

const pick = <T>(random: () => number, values: readonly T[]): T =>
  values[Math.floor(random() * values.length)]!

/** 种子 → 一头羊；确定性，可回放 */
export function sheepRecipe(seed: number): SheepRecipe {
  const random = mulberry32(seed >>> 0)
  return {
    seed,
    wool: pick(random, SHEEP_WOOL_TONES),
  }
}

export interface SheepBone {
  readonly name: SheepBoneName
  readonly parent: SheepBoneName | null
  readonly pivot: Vec3
}

/**
 * 羊骨架：躯干一根主骨，颈 → 头 → 双眼和双耳，尾，四条腿各两节（大腿 + 小腿带蹄）。
 * 比例：脚底 y = 0、髋 0.20、颈根 0.30、头关节 0.385。
 */
export type SheepBoneName =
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

const HEAD_PIVOT: Vec3 = [0, 0.085, 0.106]

export const SHEEP_BONES: readonly SheepBone[] = [
  { name: 'body', parent: null, pivot: [0, 0.26, 0] },
  { name: 'neck', parent: 'body', pivot: [0, 0.04, 0.16] },
  { name: 'head', parent: 'neck', pivot: HEAD_PIVOT },
  { name: 'eyes', parent: 'head', pivot: [0, 0.009, 0] },
  { name: 'earL', parent: 'head', pivot: [0.08, 0.036, 0.005] },
  { name: 'earR', parent: 'head', pivot: [-0.08, 0.036, 0.005] },
  { name: 'tail', parent: 'body', pivot: [0, 0.018, -0.21] },
  { name: 'legFL', parent: 'body', pivot: [0.085, -0.06, 0.12] },
  { name: 'shinFL', parent: 'legFL', pivot: [0, -0.08, 0.006] },
  { name: 'legFR', parent: 'body', pivot: [-0.085, -0.06, 0.12] },
  { name: 'shinFR', parent: 'legFR', pivot: [0, -0.08, 0.006] },
  { name: 'legBL', parent: 'body', pivot: [0.085, -0.06, -0.12] },
  { name: 'shinBL', parent: 'legBL', pivot: [0, -0.08, 0.006] },
  { name: 'legBR', parent: 'body', pivot: [-0.085, -0.06, -0.12] },
  { name: 'shinBR', parent: 'legBR', pivot: [0, -0.08, 0.006] },
]

/** 一件挂在骨头上的几何：坐标以关节为原点 */
export interface SheepPart {
  readonly bone: SheepBoneName
  readonly geometry: BufferGeometry
}

/** 一头羊：骨架 + 按骨头分组的部件 + 贴地软阴影 */
export interface SheepFigure {
  readonly bones: readonly SheepBone[]
  readonly parts: readonly SheepPart[]
  readonly shadow: BufferGeometry
}

type Draw = (positions: number[], colors: number[]) => void

/** 毛团的中圈与上下圈错开半格，轮廓从腹面到背面逐渐收圆。 */
function pushWoolTuft(
  positions: number[],
  colors: number[],
  center: Vec3,
  radius: Vec3,
  wool: SheepWoolColors,
): void {
  const [cx, cy, cz] = center
  const [rx, ry, rz] = radius
  const ring = (height: number, width: number, offset: number): Vec3[] =>
    Array.from({ length: 6 }, (_, index) => {
      const angle = (index + offset) * Math.PI / 3
      return [cx + Math.cos(angle) * rx * width, cy + height * ry, cz + Math.sin(angle) * rz * width]
    })
  const belly = ring(-0.65, 0.78, 0.5)
  const middle = ring(0, 1, 0)
  const crown = ring(0.68, 0.77, -0.5)
  cap(positions, colors, belly, [cx, cy - ry, cz], wool.deep, DOWN)
  wrap(positions, colors, belly, middle, wool.shade)
  wrap(positions, colors, middle, crown, wool.light)
  cap(positions, colors, crown, [cx, cy + ry, cz], wool.light)
}

/** 躯干：旺毛是一团鼓起来的毛，剪毛后只留贴身的一圈，肩背和肚子都窄进去 */
function pushBody(
  positions: number[],
  colors: number[],
  wool: SheepWoolColors,
  shorn: boolean,
): void {
  if (shorn) {
    const belly = oval(-0.073, 0.098, 0.161, -0.005)
    const lower = oval(-0.025, 0.124, 0.196, -0.008)
    const upper = oval(0.04, 0.122, 0.194, -0.012)
    const back = oval(0.084, 0.086, 0.155, -0.016)
    cap(positions, colors, belly, [0, -0.097, -0.005], wool.skinDark, DOWN)
    wrap(positions, colors, belly, lower, wool.skinDark)
    wrap(positions, colors, lower, upper, wool.skin)
    wrap(positions, colors, upper, back, wool.shade)
    cap(positions, colors, back, [0, 0.106, -0.016], wool.shade)
    return
  }
  const belly = oval(-0.094, 0.128, 0.179, -0.005)
  const back = oval(0.056, 0.149, 0.21, -0.012)
  cap(positions, colors, belly, [0, -0.132, -0.005], wool.deep, DOWN)
  wrap(positions, colors, belly, back, wool.shade)
  cap(positions, colors, back, [0, 0.137, -0.018], wool.light)
}

/** 背毛和两胁的毛团错开，俯视时轮廓连在一起。 */
function pushFleece(
  positions: number[],
  colors: number[],
  wool: SheepWoolColors,
): void {
  pushWoolTuft(positions, colors, [0.008, 0.07, -0.111], [0.163, 0.117, 0.171], wool)
  pushWoolTuft(positions, colors, [-0.008, 0.077, 0.06], [0.166, 0.124, 0.174], wool)
  for (const side of [-1, 1]) {
    pushWoolTuft(positions, colors, [side * 0.098, 0.014, -0.141], [0.117, 0.14, 0.132], wool)
    pushWoolTuft(positions, colors, [side * 0.126, 0.016, -0.009], [0.113, 0.153, 0.129], wool)
    pushWoolTuft(positions, colors, [side * 0.103, 0.013, 0.128], [0.112, 0.14, 0.131], wool)
  }
}

function pushLeg(positions: number[], colors: number[], upper: boolean): void {
  if (upper) {
    pushBeam(positions, colors, [0, 0.034, -0.004], [0, -0.08, 0.006], 0.035, SHEEP_FACE, 4, SHEEP_FACE)
    return
  }
  pushBeam(positions, colors, [0, 0.012, 0], [0, -0.086, 0.004], 0.026, SHEEP_FACE_DARK, 6)
  const sole = oval(-0.12, 0.032, 0.039, 0.01)
  wrap(positions, colors, sole, oval(-0.078, 0.027, 0.028, 0.004), SHEEP_HOOF)
  cap(positions, colors, sole, [0, -0.12, 0.015], SHEEP_HOOF, DOWN)
}

function pushEar(positions: number[], colors: number[], sign: 1 | -1): void {
  const rim: Vec3[] = [
    [0, 0, 0], [sign * 0.046, 0.018, -0.012], [sign * 0.09, 0.008, -0.019],
    [sign * 0.126, -0.02, -0.009], [sign * 0.118, -0.041, 0.008],
    [sign * 0.082, -0.051, 0.02], [sign * 0.037, -0.032, 0.018],
  ]
  const front: Vec3 = [0, 0.6, 1]
  cap(positions, colors, rim, [sign * 0.059, 0.005, 0.022], SHEEP_FACE, front)
  cap(positions, colors, rim, [sign * 0.056, -0.022, -0.022], SHEEP_FACE_DARK, [0, -0.6, -1])
  const inner: Vec3[] = [
    [sign * 0.025, 0, 0.013], [sign * 0.062, 0.008, 0.017], [sign * 0.109, -0.021, 0.007],
    [sign * 0.088, -0.036, 0.019], [sign * 0.052, -0.024, 0.022],
  ]
  cap(positions, colors, inner, [sign * 0.059, 0.005, 0.024], SHEEP_EAR_INNER, front)
}

function pushHead(
  positions: number[],
  colors: number[],
  wool: SheepWoolColors,
  shorn: boolean,
): void {
  const jaw = oval(-0.072, 0.072, 0.063, 0.027)
  const cheeks = oval(-0.031, 0.107, 0.084, 0.018)
  const brow = oval(0.036, 0.107, 0.084, 0.018)
  const crown = oval(0.075, 0.082, 0.072, 0.008)
  cap(positions, colors, jaw, [0, -0.088, 0.028], SHEEP_FACE_DARK, DOWN)
  wrap(positions, colors, jaw, cheeks, SHEEP_FACE)
  wrap(positions, colors, cheeks, brow, SHEEP_FACE)
  wrap(positions, colors, brow, crown, SHEEP_FACE)
  cap(positions, colors, crown, [0, 0.087, 0], SHEEP_FACE)

  const lip = oval(-0.064, 0.052, 0.031, 0.104)
  const nose = oval(-0.032, 0.06, 0.04, 0.102)
  cap(positions, colors, lip, [0, -0.078, 0.104], SHEEP_MUZZLE, DOWN)
  wrap(positions, colors, lip, nose, SHEEP_MUZZLE)
  cap(positions, colors, nose, [0, -0.004, 0.099], SHEEP_MUZZLE)
  const front: Vec3 = [0, 0.35, 1]
  cap(positions, colors, [
    [-0.02, -0.024, 0.134], [-0.011, -0.017, 0.126], [0.011, -0.017, 0.126],
    [0.02, -0.024, 0.134], [0, -0.041, 0.143],
  ], [0, -0.027, 0.15], SHEEP_NOSE, front)
  for (const side of [-1, 1]) {
    const corner: Vec3 = [side * 0.014, -0.055, 0.14]
    tri(positions, colors, [0, -0.038, 0.145], [0, -0.047, 0.141], corner, SHEEP_NOSE, 1, front)
    tri(positions, colors, corner, [side * 0.009, -0.05, 0.142], [side * 0.028, -0.045, 0.141], SHEEP_NOSE, 1, front)

    cap(positions, colors, [
      [side * 0.066, -0.024, 0.097], [side * 0.074, -0.016, 0.089], [side * 0.088, -0.016, 0.075],
      [side * 0.095, -0.024, 0.068], [side * 0.088, -0.032, 0.075], [side * 0.074, -0.032, 0.089],
    ], [side * 0.083, -0.024, 0.086], SHEEP_BLUSH, [side, 0, 1])
  }

  if (shorn) {
    // 剪毛后头顶还留一小撮短毛，轮廓上仍认得出是羊
    pushWoolTuft(positions, colors, [0, 0.077, 0.018], [0.084, 0.038, 0.078], wool)
  } else {
    pushWoolTuft(positions, colors, [0, 0.076, -0.006], [0.135, 0.071, 0.116], wool)
    pushWoolTuft(positions, colors, [-0.039, 0.089, 0.067], [0.084, 0.06, 0.069], wool)
    pushWoolTuft(positions, colors, [0.056, 0.078, 0.067], [0.071, 0.048, 0.065], wool)
  }
}

export function buildSheepGeometry(
  recipe: SheepRecipe,
  shorn = false,
): SheepFigure {
  const wool = SHEEP_WOOL_COLORS[recipe.wool]
  const buffers = new Map<SheepBoneName, { positions: number[]; colors: number[] }>()
  const into = (bone: SheepBoneName, draw: Draw): void => {
    const buffer = buffers.get(bone) ?? { positions: [], colors: [] }
    buffers.set(bone, buffer)
    draw(buffer.positions, buffer.colors)
  }

  into('body', (positions, colors) => {
    pushBody(positions, colors, wool, shorn)
    if (!shorn) pushFleece(positions, colors, wool)
  })

  into('neck', (positions, colors) => {
    pushBeam(positions, colors, [0, -0.015, -0.015], HEAD_PIVOT, 0.058, wool.skin, 6)
    if (!shorn) pushWoolTuft(positions, colors, [0, -0.007, 0.037], [0.134, 0.135, 0.114], wool)
  })

  into('head', (positions, colors) => pushHead(positions, colors, wool, shorn))
  into('eyes', (positions, colors) => pushAnimalEyes(positions, colors, 0.065, 0.098))
  into('earL', (positions, colors) => pushEar(positions, colors, 1))
  into('earR', (positions, colors) => pushEar(positions, colors, -1))

  into('tail', (positions, colors) => {
    if (shorn) {
      pushWoolTuft(positions, colors, [0, -0.025, -0.014], [0.036, 0.053, 0.037], wool)
      return
    }
    pushWoolTuft(positions, colors, [0, 0.001, -0.05], [0.064, 0.071, 0.073], wool)
  })

  for (const leg of ['legFL', 'legFR', 'legBL', 'legBR'] as const) {
    const shin = (`shin${leg.slice(3)}` as SheepBoneName)
    into(leg, (positions, colors) => pushLeg(positions, colors, true))
    into(shin, (positions, colors) => pushLeg(positions, colors, false))
  }

  const parts = [...buffers].map(([bone, buffer]) => ({
    bone,
    geometry: buildingGeometryOf(buffer.positions, buffer.colors, `sheep-${bone}`),
  }))

  const shadowPositions: number[] = []
  pushSoftShadow(
    shadowPositions,
    shorn
      ? [{ x: 0, z: 0.02, radius: 0.27 }, { x: 0, z: -0.1, radius: 0.25 }]
      : [{ x: 0, z: 0.02, radius: 0.34 }, { x: 0, z: -0.12, radius: 0.32 }],
  )

  return {
    bones: SHEEP_BONES,
    parts,
    shadow: buildingGeometryOf(shadowPositions, [], 'sheep-shadow'),
  }
}
