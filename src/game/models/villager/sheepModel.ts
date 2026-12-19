/**
 * 绵羊：亮奶白的毛团、暖栗色的脸和细腿，尾端一小撮毛。
 *
 * 两种毛量：旺毛（身子蓬成一团，脖子围一圈毛）与剪毛后（只留贴身的短毛，肩背窄一圈、
 * 脖子和细腿都露出来）。亮眼白、粉耳内、腮红和浅口鼻固定，毛色跟种子走。
 * 部件画在**骨头局部坐标**（原点 = 关节），与 `donkeyModel.ts` 同一套假光照；
 * 运动骨架的另一半在 `render/sheepMount.ts`。
 *
 * 比例对齐小人：肩高约 0.35、旺毛背顶 ≈ 0.44、头顶 ≈ 0.49；
 * 面数按「旺毛 700–900、剪毛后 350–550 三角面」的预算铺（`test/models/villager/sheepModel.test.ts` 守）。
 */
import { Color, type BufferGeometry } from 'three/webgpu'
import { mulberry32 } from '@src/game/core/random'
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
const SHEEP_FACE = new Color('#6f4a31')
const SHEEP_FACE_DARK = new Color('#52331f')
const SHEEP_MUZZLE = new Color('#f7ddc8')
const SHEEP_HOOF = new Color('#4d3324')
const SHEEP_EAR_INNER = new Color('#f7a795')
const SHEEP_BLUSH = new Color('#f39d8c')
const SHEEP_EYE_WHITE = new Color('#fffaf1')
const SHEEP_EYE = new Color('#342419')
const SHEEP_HIGHLIGHT = new Color('#ffffff')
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
 * 羊骨架：躯干一根主骨，颈 → 头 → 双耳，尾，四条腿各两节（大腿 + 小腿带蹄）。
 * 比例：脚底 y = 0、髋 0.20、颈根 0.30、头关节 0.385。
 */
export type SheepBoneName =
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

export const SHEEP_BONES: readonly SheepBone[] = [
  { name: 'body', parent: null, pivot: [0, 0.26, 0] },
  { name: 'neck', parent: 'body', pivot: [0, 0.04, 0.16] },
  { name: 'head', parent: 'neck', pivot: [0, 0.085, 0.085] },
  { name: 'earL', parent: 'head', pivot: [0.045, 0.03, 0] },
  { name: 'earR', parent: 'head', pivot: [-0.045, 0.03, 0] },
  { name: 'tail', parent: 'body', pivot: [0, 0.02, -0.2] },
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

/**
 * 一团羊毛：两圈收口、顶上一撮，像小云朵一样叠在身子上。
 * 每个毛团 32 个三角面，上面亮、侧面暖、底面深。
 */
function pushWoolTuft(
  positions: number[],
  colors: number[],
  center: Vec3,
  radius: Vec3,
  wool: SheepWoolColors,
): void {
  const [cx, cy, cz] = center
  const [rx, ry, rz] = radius
  const belly = oval(cy - ry * 0.5, rx * 0.82, rz * 0.82, cz, cx)
  const crown = oval(cy + ry * 0.25, rx * 0.92, rz * 0.92, cz, cx)
  cap(positions, colors, belly, [cx, cy - ry, cz], wool.deep, DOWN)
  wrap(positions, colors, belly, crown, wool.shade)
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
    const belly = oval(-0.06, 0.08, 0.15, -0.005)
    const lower = oval(-0.015, 0.095, 0.18, -0.008)
    const upper = oval(0.03, 0.087, 0.16, -0.012)
    const back = oval(0.055, 0.072, 0.14, -0.016)
    cap(positions, colors, belly, [0, -0.078, -0.005], wool.skinDark, DOWN)
    wrap(positions, colors, belly, lower, wool.skinDark)
    wrap(positions, colors, lower, upper, wool.skinDark)
    wrap(positions, colors, upper, back, wool.skin)
    cap(positions, colors, back, [0, 0.078, -0.016], wool.skin)
    return
  }
  const belly = oval(-0.07, 0.125, 0.18, -0.005)
  const lower = oval(-0.015, 0.15, 0.22, -0.008)
  const upper = oval(0.04, 0.14, 0.2, -0.012)
  const back = oval(0.075, 0.115, 0.175, -0.018)
  cap(positions, colors, belly, [0, -0.095, -0.005], wool.deep, DOWN)
  wrap(positions, colors, belly, lower, wool.deep)
  wrap(positions, colors, lower, upper, wool.shade)
  wrap(positions, colors, upper, back, wool.light)
  cap(positions, colors, back, [0, 0.1, -0.018], wool.light)
}

/** 背上三团、两胁、肩侧、胸口和腚后各堆一团，轮廓才是一朵云 */
function pushFleece(
  positions: number[],
  colors: number[],
  wool: SheepWoolColors,
): void {
  const tufts: readonly [Vec3, Vec3][] = [
    [[0, 0.112, -0.155], [0.08, 0.052, 0.072]],
    [[0, 0.125, -0.045], [0.09, 0.056, 0.078]],
    [[0, 0.11, 0.065], [0.08, 0.052, 0.07]],
    [[0.13, 0.025, -0.075], [0.06, 0.07, 0.095]],
    [[-0.13, 0.025, -0.075], [0.06, 0.07, 0.095]],
    [[0.1, 0.04, 0.075], [0.05, 0.055, 0.065]],
    [[-0.1, 0.04, 0.075], [0.05, 0.055, 0.065]],
    [[0, 0.05, 0.195], [0.075, 0.065, 0.06]],
    [[0, 0.045, -0.205], [0.07, 0.07, 0.05]],
  ]
  for (const [center, radius] of tufts) pushWoolTuft(positions, colors, center, radius, wool)
}

function pushLeg(positions: number[], colors: number[], upper: boolean): void {
  if (upper) {
    pushBeam(positions, colors, [0, 0.01, -0.004], [0, -0.07, 0.006], 0.024, SHEEP_FACE, 6)
    return
  }
  pushBeam(positions, colors, [0, 0.008, 0], [0, -0.092, 0.004], 0.016, SHEEP_FACE, 6)
  const sole = oval(-0.12, 0.023, 0.027, 0.007)
  wrap(positions, colors, sole, oval(-0.09, 0.019, 0.023, 0.003), SHEEP_HOOF)
  cap(positions, colors, sole, [0, -0.12, 0.015], SHEEP_HOOF, DOWN)
}

function pushEar(positions: number[], colors: number[], sign: 1 | -1): void {
  const root: Vec3[] = [
    [sign * 0.004, 0.026, 0.005],
    [sign * 0.012, 0.004, 0.032],
    [sign * 0.004, -0.02, 0.005],
    [sign * 0.006, 0.006, -0.026],
  ]
  const tip: Vec3 = [sign * 0.105, -0.028, -0.012]
  cap(positions, colors, root, tip, SHEEP_FACE, [sign * 0.3, 0.8, 0.4])
  // 耳内：朝外的一小片浅色，长在耳的正面
  const inner: Vec3[] = [
    [sign * 0.022, 0.017, 0.02],
    [sign * 0.065, 0.004, 0.014],
    [sign * 0.028, -0.006, 0.016],
  ]
  cap(positions, colors, inner, [sign * 0.052, 0.002, 0.027], SHEEP_EAR_INNER, [sign * 0.3, 0.8, 0.5])
}

function pushHead(
  positions: number[],
  colors: number[],
  wool: SheepWoolColors,
  shorn: boolean,
): void {
  const jaw = oval(-0.045, 0.045, 0.047, 0.025)
  const cheeks = oval(0, 0.059, 0.059, 0.012)
  const brow = oval(0.043, 0.047, 0.05, 0.002)
  cap(positions, colors, jaw, [0, -0.06, 0.03], SHEEP_FACE_DARK, DOWN)
  wrap(positions, colors, jaw, cheeks, SHEEP_FACE)
  wrap(positions, colors, cheeks, brow, SHEEP_FACE)
  cap(positions, colors, brow, [0, 0.062, 0], SHEEP_FACE)

  // 浅口鼻：鼻子和嘴一圈比脸浅，远看也知道脸朝哪边
  const lip = oval(-0.05, 0.033, 0.032, 0.082)
  const nose = oval(-0.018, 0.042, 0.038, 0.093)
  cap(positions, colors, lip, [0, -0.063, 0.085], SHEEP_MUZZLE, DOWN)
  wrap(positions, colors, lip, nose, SHEEP_MUZZLE)
  cap(positions, colors, nose, [0, 0.028, 0.07], SHEEP_MUZZLE)
  for (const side of [-1, 1]) {
    const x = side * 0.018
    cap(positions, colors, [
      [x - 0.008, -0.028, 0.132],
      [x, -0.016, 0.122],
      [x + 0.008, -0.028, 0.132],
      [x, -0.04, 0.13],
    ], [x, -0.027, 0.135], SHEEP_FACE_DARK, [0, 0, 1])
  }

  for (const side of [-1, 1]) {
    const face: Vec3 = [side, 0, 1]
    const eye = (u: number, y: number, lift = 0): Vec3 => [side * (0.045 + u + lift), y, 0.057 - u + lift]
    // 白眼球 + 深瞳 + 高光：深色脸上眼睛也能读出来
    const white = [eye(-0.011, 0.014), eye(-0.0085, 0.0285), eye(0.0055, 0.0305), eye(0.012, 0.018), eye(0.002, 0.006)]
    cap(positions, colors, white, eye(0, 0.019, 0.0025), SHEEP_EYE_WHITE, face)
    const pupil = [
      eye(-0.0055, 0.013, 0.004),
      eye(-0.0035, 0.0235, 0.004),
      eye(0.004, 0.025, 0.004),
      eye(0.0065, 0.017, 0.004),
      eye(0.001, 0.008, 0.004),
    ]
    cap(positions, colors, pupil, eye(0, 0.018, 0.007), SHEEP_EYE, face)
    tri(positions, colors, eye(-0.003, 0.023, 0.007), eye(0.001, 0.0235, 0.007), eye(-0.001, 0.018, 0.007), SHEEP_HIGHLIGHT, 1, face, true)

    // 腮红：一丁点暖粉，脸不至于全是深色
    const blush: Vec3[] = [
      [side * 0.053, -0.002, 0.039],
      [side * 0.059, -0.01, 0.031],
      [side * 0.051, -0.023, 0.036],
      [side * 0.044, -0.014, 0.044],
    ]
    cap(positions, colors, blush, [side * 0.058, -0.012, 0.041], SHEEP_BLUSH, [side, 0, 0.7])
  }

  if (shorn) {
    // 剪毛后头顶还留一小撮短毛，轮廓上仍认得出是羊
    pushWoolTuft(positions, colors, [0, 0.05, -0.004], [0.042, 0.028, 0.042], wool)
  } else {
    pushWoolTuft(positions, colors, [0, 0.058, -0.005], [0.07, 0.046, 0.062], wool)
    // 额前一小撮刘海，正脸更亮、更像一只软乎乎的羊
    pushWoolTuft(positions, colors, [0, 0.05, 0.045], [0.045, 0.03, 0.038], wool)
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
    pushBeam(positions, colors, [0, -0.015, -0.015], [0, 0.085, 0.085], 0.033, wool.skin, 6)
    if (!shorn) {
      pushWoolTuft(positions, colors, [0, 0.005, 0.02], [0.085, 0.075, 0.075], wool)
      pushWoolTuft(positions, colors, [0, 0.055, 0.055], [0.065, 0.055, 0.055], wool)
    }
  })

  into('head', (positions, colors) => pushHead(positions, colors, wool, shorn))
  into('earL', (positions, colors) => pushEar(positions, colors, 1))
  into('earR', (positions, colors) => pushEar(positions, colors, -1))

  into('tail', (positions, colors) => {
    if (shorn) {
      pushBeam(positions, colors, [0, 0.005, 0], [0, -0.065, -0.015], 0.014, wool.skinDark, 6)
      const tip = oval(-0.073, 0.019, 0.019, -0.016)
      cap(positions, colors, tip, [0, -0.1, -0.02], wool.light, DOWN)
      return
    }
    pushWoolTuft(positions, colors, [0, -0.035, -0.012], [0.045, 0.055, 0.05], wool)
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
