/** 建镇后三格连院：主帐门廊朝向两条踏石路，东边围火，东南三顶住帐围成小院。 */
import { localFrame, TILE_STEP_X } from '@src/game/models/kit/geometry'
import { PALETTE } from '@src/game/models/kit/palette'
import type { FenceLineShape, FenceTone } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import { tentFabricOf } from '@src/game/models/parts/tentPalette'
import type { TreeItem } from '@src/game/models/types'
import { BASE_FABRIC, BASE_TENT, BASE_TREES, RAM_POST } from './campStyle'
import { ANNEX_FABRIC, BACK_FENCE, STUB_FENCE } from './grandCampStyle'

export { BACK_FENCE, STUB_FENCE as STUB_EAST_FENCE }
export const STONE_TONE = { dark: PALETTE.stoneDark, mid: PALETTE.stone, top: PALETTE.stoneCut }
export const STONE_FENCE: FenceTone = {
  post: STONE_TONE.dark,
  postAlt: STONE_TONE.mid,
  cap: STONE_TONE.top,
  railTop: STONE_TONE.mid,
  railBottom: STONE_TONE.dark,
  end: STONE_TONE.top,
  girth: 1.8,
}

export const WING_X = TILE_STEP_X
export const YARD_X = TILE_STEP_X / 2
export const YARD_Z = 1.5

export const SOUTH_FENCE = {
  points: [
    { x: 2.54, z: 0.47 },
    { x: 1.67, z: 0.96 },
    { x: 1.67, z: 1.94 },
    { x: YARD_X, z: 2.43 },
    { x: 0.06, z: 1.94 },
    { x: 0.06, z: 0.99 },
  ],
  posts: 2,
  height: 0.18,
} satisfies FenceLineShape
export const STUB_WEST_FENCE = {
  points: [{ x: -0.81, z: -0.2 }, { x: -0.81, z: 0.2 }],
  posts: 2,
  height: 0.18,
} satisfies FenceLineShape

/** 扩建骨架套着旧主帐生长，门、窗和前廊沿原来的朝向。 */
export const TENT = { ...BASE_TENT, radius: 0.525, height: 1.19 }
export const HOOP_T = 0.76
export const porchFrame = localFrame(TENT.x, TENT.z, TENT.yaw)
export const PORCH = {
  postX: 0.27, postZ: 0.68, height: 0.913,
  backZ: 0.135, frontZ: 0.74, backY: 0.8, frontY: 0.635, sag: 0.045,
}
export const PENNANTS = [-1, 1].map(side => {
  const [x, z] = porchFrame(side * PORCH.postX, PORCH.postZ)
  return { x, z, height: PORCH.height, length: 0.19, yaw: side < 0 ? Math.PI + 0.23 : 0.23 }
})
export const FLAGPOLE = { x: -0.57, z: 0.38, height: 1.36, length: 0.59, yaw: 0.065 }
export const TOTEM = { ...RAM_POST, x: 0.793, z: -0.307, height: 0.73, yaw: -0.72 }
export const HEARTH = { x: 0.93, z: 0.155, baseY: 0.06 }
export const HEARTH_LOGS = { x: 1.22, z: 0.129, yaw: 0.7 }

export const BONFIRE = { x: WING_X + 0.055, z: 0.095, baseY: 0.07 }
export const STUMP_RADIUS = 0.1
export const STUMPS = [
  { x: WING_X - 0.34, z: 0.57 },
  { x: WING_X + 0.45, z: 0.48 },
  { x: WING_X + 0.57, z: -0.235 },
]
export const DRUM = { x: WING_X - 0.455, z: -0.221, yaw: -0.65 }
export const RACK = { x: WING_X + 0.125, z: -0.515, yaw: -0.32 }
export const WOOD_PILE = { x: WING_X - 0.265, z: -0.575, yaw: -0.42 }
export const FIRE_BUCKET = { x: WING_X + 0.635, z: 0.12 }

export const YARD_TENT = {
  x: YARD_X, z: YARD_Z + 0.49, radius: 0.301, height: 0.69,
  sides: 10, poles: 4, yaw: Math.PI,
} satisfies TentShape
const YARD_MINIS = [-1, 1].map(side => ({
  x: YARD_X + side * 0.525, z: YARD_Z + 0.16, radius: 0.224, height: 0.48,
  sides: 8, poles: 3, yaw: -side * 1.96,
}))
const yardFabric = tentFabricOf({ ...ANNEX_FABRIC, accent: [PALETTE.water, BASE_FABRIC.canvasShade] })
/** 帐篷与脚边的帆布卷按主帐、中帐、左右小帐的顺序进场。 */
export const TENTS = [
  { id: 'main', shape: TENT, variant: 'hearth', fabric: BASE_FABRIC, angle: 0.25, shadow: 1.15 },
  { id: 'yard', shape: YARD_TENT, variant: 'home', fabric: yardFabric, angle: -1.57, shadow: 0.8 },
  ...YARD_MINIS.map((shape, i) => ({
    id: i === 0 ? 'miniA' : 'miniB', shape, variant: 'mini', fabric: BASE_FABRIC,
    angle: i === 0 ? -1.35 : -1.76, shadow: 0.6,
  } as const)),
] as const

export const SITE_TENTS = TENTS.filter(tent => tent.id !== 'miniB')

export const CLOTHESLINE = {
  ax: YARD_X - 0.5, az: YARD_Z - 0.38,
  bx: YARD_X + 0.235, bz: YARD_Z - 0.505,
  height: 0.44, strips: [0.205, 0.5, 0.795],
} as const
export const LINE_SHADOWS = [
  { x: CLOTHESLINE.ax, z: CLOTHESLINE.az, radius: 0.13 },
  { x: CLOTHESLINE.bx, z: CLOTHESLINE.bz, radius: 0.13 },
]
export const BENCH = { x: YARD_X + 0.51, z: YARD_Z - 0.3, yaw: -0.75 }
export const YARD_HEARTH = { x: YARD_X, z: YARD_Z - 0.055, baseY: 0.06 }
export const YARD_LOGS = { x: YARD_X - 0.335, z: YARD_Z - 0.185, yaw: 0.54 }
export const BUCKET = { x: YARD_X + 0.305, z: YARD_Z + 0.005 }
export const STONES = [
  { x: 0.585, z: 0.377, size: 0.088 },
  { x: 0.764, z: 0.45, size: 0.078 },
  { x: 0.955, z: 0.478, size: 0.087 },
  { x: 1.148, z: 0.407, size: 0.082 },
  { x: 1.308, z: 0.32, size: 0.076 },
  { x: 0.51, z: 0.545, size: 0.08 },
  { x: 0.435, z: 0.72, size: 0.093 },
  { x: 0.52, z: 0.895, size: 0.08 },
  { x: 0.645, z: 1.04, size: 0.075 },
]

export const SAPLINGS: readonly TreeItem[] = [
  { ...BASE_TREES[0]!, x: -0.635, z: -0.375, scale: 0.39 },
  { ...BASE_TREES[1]!, x: 0.446, z: -0.536, scale: 0.31 },
  { ...BASE_TREES[2]!, x: -0.4, z: 0.56, scale: 0.37 },
]
export const WING_TREES: readonly TreeItem[] = [
  { ...BASE_TREES[0]!, x: WING_X + 0.615, z: -0.45, yaw: 1.2, scale: 0.44 },
  { ...BASE_TREES[1]!, x: WING_X - 0.542, z: -0.52, yaw: 3.3, scale: 0.37 },
]
export const YARD_TREES: readonly TreeItem[] = [
  { ...BASE_TREES[2]!, x: YARD_X + 0.62, z: YARD_Z - 0.56, yaw: 2.2, scale: 0.35 },
  { ...BASE_TREES[1]!, x: YARD_X - 0.68, z: YARD_Z - 0.36, yaw: 4.6, scale: 0.4 },
]
