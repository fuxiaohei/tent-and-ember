/**
 * 村民简模：身 / 头 / 双臂双腿 + 右臂一把手斧。
 *
 * 服色三档按 seed 抽（`villagerRecipe`），身高跟着 seed 微差（场景缩放）。
 * 部件画在**关节局部坐标**（臂以肩为原点），不做关节树 ——
 * 走位与姿态在 `render/sceneVillagers.ts`，只摆整人朝向、摆臂与颠簸。
 * 比例对齐小人：肩高约 0.35、头顶 ≈ 0.55；面数按简模预算铺
 * （`test/models/villager/villagerModel.test.ts` 守）。
 */
import { Color, type BufferGeometry } from 'three/webgpu'
import { hashUnit, mulberry32 } from '@src/game/core/random'
import { buildingGeometryOf, type Vec3 } from '@src/game/models/kit/geometry'
import { cap, oval, pushBeam, wrap } from '@src/game/models/kit/primitives'
import { pushSoftShadow } from '@src/game/models/kit/shadow'

/** 行头三档 */
export type VillagerStyle = 'apron' | 'indigo' | 'rust'

export const VILLAGER_STYLES: readonly VillagerStyle[] = ['apron', 'indigo', 'rust']

/** 身高微差的盐 */
const HEIGHT_SALT = 7717

interface VillagerColors {
  readonly skin: Color
  readonly hair: Color
  readonly shirt: Color
}

const SKIN = new Color('#e8b891')
const TROUSERS = new Color('#4a4038')
const BOOT = new Color('#2e2822')
const HANDLE = new Color('#8a6a45')
const STEEL = new Color('#9aa0a8')
const EYE = new Color('#271923')

const VILLAGER_STYLE_COLORS: Record<VillagerStyle, VillagerColors> = {
  apron: { skin: SKIN, hair: new Color('#6b4a2f'), shirt: new Color('#c8b28a') },
  indigo: { skin: SKIN, hair: new Color('#2e2620'), shirt: new Color('#5b6bbf') },
  rust: { skin: SKIN, hair: new Color('#4a3426'), shirt: new Color('#b3643f') },
}

/** 一个人的配方：行头 + 身高缩放；同种子永远同一种 */
export interface VillagerRecipe {
  readonly style: VillagerStyle
  /** 整人缩放：0.92 ~ 1.08 */
  readonly height: number
}

/** 种子 → 配方；确定性，可回放 */
export function villagerRecipe(seed: number): VillagerRecipe {
  const random = mulberry32(seed >>> 0)
  return {
    style: VILLAGER_STYLES[Math.floor(random() * VILLAGER_STYLES.length)]!,
    height: 0.92 + hashUnit(seed, HEIGHT_SALT) * 0.16,
  }
}

/** 肩关节：挂臂枢轴（离中线多宽、离地多高） */
export const VILLAGER_SHOULDER = { x: 0.105, y: 0.4 } as const

/** 一个人：躯干 + 头 + 腿合成一份，两条臂以肩为原点各一份，脚下一团软影 */
export interface VillagerFigure {
  readonly body: BufferGeometry
  readonly armL: BufferGeometry
  readonly armR: BufferGeometry
  readonly shadow: BufferGeometry
}

type Draw = (positions: number[], colors: number[]) => void

/** 腿：裤管 + 短靴，左右镜像 */
function pushLeg(positions: number[], colors: number[], side: 1 | -1): void {
  pushBeam(positions, colors, [side * 0.052, 0.245, 0], [side * 0.06, 0.035, 0.008], 0.04, TROUSERS, 5)
  pushBeam(positions, colors, [side * 0.06, 0.038, 0.004], [side * 0.06, 0.028, 0.062], 0.034, BOOT, 5)
}

/** 躯干：衬衫从髋收到肩，底下露出一截裤腰 */
function pushTorso(positions: number[], colors: number[], shirt: Color): void {
  const hip = oval(0.235, 0.088, 0.058)
  const shoulder = oval(0.415, 0.093, 0.06)
  cap(positions, colors, hip, [0, 0.212, 0], TROUSERS, [0, -1, 0])
  wrap(positions, colors, hip, shoulder, shirt)
  cap(positions, colors, shoulder, [0, 0.432, 0], shirt)
}

/** 头：脸 + 一顶盖到眉上的短发 */
function pushHead(positions: number[], colors: number[], colorsOf: VillagerColors): void {
  const jaw = oval(0.445, 0.055, 0.052, 0.012)
  const face = oval(0.485, 0.077, 0.072, 0.008)
  const crown = oval(0.525, 0.062, 0.058)
  cap(positions, colors, jaw, [0, 0.426, 0.016], colorsOf.skin, [0, -1, 0])
  wrap(positions, colors, jaw, face, colorsOf.skin)
  wrap(positions, colors, face, crown, colorsOf.skin)
  cap(positions, colors, crown, [0, 0.552, -0.004], colorsOf.skin)
  // 短发：从额上一圈收到头顶
  const fringe = oval(0.505, 0.082, 0.076, -0.002)
  wrap(positions, colors, fringe, oval(0.535, 0.07, 0.062, -0.004), colorsOf.hair)
  cap(positions, colors, oval(0.535, 0.07, 0.062, -0.004), [0, 0.562, -0.008], colorsOf.hair)
  // 眼睛：两粒深色，落在脸的平面前
  const eye: Vec3[] = oval(0.487, 0.011, 0.008, 0.078, 0.03)
  cap(positions, colors, eye, [0.03, 0.487, 0.086], EYE, [0, 0, 1])
  const eye2: Vec3[] = oval(0.487, 0.011, 0.008, 0.078, -0.03)
  cap(positions, colors, eye2, [-0.03, 0.487, 0.086], EYE, [0, 0, 1])
}

/** 臂：袖 + 小臂 + 手；右臂多一把垂着的手斧 */
function pushArm(positions: number[], colors: number[], shirt: Color, axe: boolean): void {
  pushBeam(positions, colors, [0, 0, 0], [0, -0.14, 0.012], 0.027, shirt, 5)
  pushBeam(positions, colors, [0, -0.14, 0.012], [0, -0.235, 0.02], 0.023, SKIN, 5)
  cap(positions, colors, oval(-0.252, 0.026, 0.024, 0.022), [0, -0.272, 0.022], SKIN, [0, -1, 0])
  if (!axe) return
  pushBeam(positions, colors, [0.012, -0.23, 0.03], [0.02, -0.4, 0.14], 0.013, HANDLE, 4)
  pushBeam(positions, colors, [-0.028, -0.415, 0.165], [0.062, -0.408, 0.152], 0.03, STEEL, 4)
}

export function buildVillagerGeometry(style: VillagerStyle): VillagerFigure {
  const colorsOf = VILLAGER_STYLE_COLORS[style]
  const buffers = new Map<string, { positions: number[]; colors: number[] }>()
  const into = (name: string, draw: Draw): void => {
    const buffer = buffers.get(name) ?? { positions: [], colors: [] }
    buffers.set(name, buffer)
    draw(buffer.positions, buffer.colors)
  }

  into('body', (positions, colors) => {
    pushLeg(positions, colors, 1)
    pushLeg(positions, colors, -1)
    pushTorso(positions, colors, colorsOf.shirt)
    pushBeam(positions, colors, [0, 0.415, 0], [0, 0.455, 0.006], 0.032, colorsOf.skin, 5)
    pushHead(positions, colors, colorsOf)
  })
  into('armL', (positions, colors) => pushArm(positions, colors, colorsOf.shirt, false))
  into('armR', (positions, colors) => pushArm(positions, colors, colorsOf.shirt, true))

  const shadowPositions: number[] = []
  pushSoftShadow(shadowPositions, [{ x: 0, z: 0, radius: 0.16 }])

  const part = (name: string): BufferGeometry => {
    const buffer = buffers.get(name)!
    return buildingGeometryOf(buffer.positions, buffer.colors, `villager-${name}`)
  }
  return {
    body: part('body'),
    armL: part('armL'),
    armR: part('armR'),
    shadow: buildingGeometryOf(shadowPositions, [], 'villager-shadow'),
  }
}
