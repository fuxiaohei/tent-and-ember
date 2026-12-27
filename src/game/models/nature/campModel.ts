/**
 * 营地住处：彩绘锥形帐篷 + 两段矮木栏 + 火堆（泥地 / 围石 / 柴 / 炭）+ 一小垛柴 + 门前的垫子。
 *
 * 布局照 tiny-town 的基础营地（`models/buildings/campModel.ts`）取建成摆件，
 * 门朝 +z（`tentDoorAngle` = π/2 + yaw，yaw 取 0）；旗杆 / 图腾不取。
 * 火焰与光池是两份独立几何（`parts/fire.ts`）：火焰着色在 shader、光池加色混合；
 * 门洞暖光走 `parts/tentGlow.ts`。挂法在 `render/sceneVillagers.ts`。
 * 比例按一格地（`HEX_SIZE = 1`）算：木栏贴着格边（半径 0.78），帐篷居中偏后、
 * 火堆正前；栏只拦左右两侧，正面（门口那面）与背面都开着。
 *
 * 与树 / 石头同一套做法：明暗烘进顶点色，不依赖灯光；全部只产出 `BufferGeometry`。
 * 落在营地格心（调用方平移），门口站位见 `campDoorSpot`。
 */
import { Color, type BufferGeometry } from 'three/webgpu'
import { PALETTE, BASE_Y, PATCH_Y, GLOW_Y } from '@src/game/models/kit/palette'
import {
  pushBeam,
  pushDisc,
  pushLog,
  pushPebble,
} from '@src/game/models/kit/primitives'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { pushFenceLine, type FenceLineShape } from '@src/game/models/kit/fence'
import { quadSide } from '@src/game/models/kit/light'
import {
  TAU,
  buildingGeometryOf,
  localFrame,
  polarPoint,
  wobble,
  type Vec3,
} from '@src/game/models/kit/geometry'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { pushTent, pushTentGlow, tentRadius, type TentShape } from '@src/game/models/parts/tentModel'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

const C = PALETTE

/** 帐篷：居中偏后、门朝 +z；十二面锥，细节都花在它身上 */
export const CAMP_TENT: TentShape = {
  x: -0.04,
  z: -0.26,
  radius: 0.42,
  height: 0.92,
  sides: 12,
  poles: 6,
  yaw: 0,
  windowAngle: 5 * Math.PI / 6,
}

/** 帐篷布：象牙白帆布、赤红腰带与黄铜花边 */
export const CAMP_FABRIC: TentFabric = tentFabricOf({
  canvas: new Color('#fff6dc'),
  canvasShade: new Color('#ffdf9e'),
  canvasDeep: new Color('#d9995c'),
  trim: new Color('#ffca4b'),
  band: new Color('#e74933'),
  rope: PALETTE.rope,
  accent: [new Color('#ff8051'), new Color('#ffcd72')],
})

/** 火堆：正前，进门就是它 */
export const CAMP_FIRE = { x: 0.08, z: 0.5, baseY: 0.06 } as const

/** 木栏：贴格边的两段短栏，各四根桩 + 两道横杆；0° 是 +x、90° 是 +z（门口那面） */
export const CAMP_FENCE = {
  radius: 0.78,
  height: 0.18,
  sections: [
    { from: 145, to: 215, posts: 4 },
    { from: -35, to: 35, posts: 4 },
  ],
} as const

/** 一段弧栏采样成折线（`posts` 根桩 = `posts - 1` 段），走 `pushFenceLine` 拉桩与横杆 */
function fenceSectionLine(section: {
  readonly from: number
  readonly to: number
  readonly posts: number
}): FenceLineShape {
  const points = Array.from({ length: section.posts }, (_, step) => {
    const angle =
      ((section.from + ((section.to - section.from) * step) / (section.posts - 1)) * Math.PI) / 180
    return { x: Math.cos(angle) * CAMP_FENCE.radius, z: Math.sin(angle) * CAMP_FENCE.radius }
  })
  return { points, posts: 2, height: CAMP_FENCE.height }
}

const TURQUOISE = new Color('#219b94')

/** 火堆的位置 */
export interface CampFireSpot {
  readonly x: number
  readonly z: number
  /** 火苗根部高度（相对地面） */
  readonly baseY: number
}

/** 门口站位：帐篷门前一步，面朝门（-z）；进出都走这里 */
export function campDoorSpot(): { readonly x: number; readonly z: number; readonly yaw: number } {
  return { x: CAMP_TENT.x, z: CAMP_TENT.z + tentRadius(CAMP_TENT, 0) + 0.18, yaw: Math.PI }
}

/** 火堆的地面与围石：一圈泥地 + 八块六边围石 */
export function pushFireRing(positions: number[], colors: number[], fire: CampFireSpot): void {
  pushDisc(positions, colors, fire.x, fire.z, 0.24, 12, PATCH_Y, C.dirt, 1, 2)
  for (let index = 0; index < 8; index++) {
    const angle = (index / 8) * TAU + 0.2
    const size = 0.04 + wobble(index, 17) * 0.014
    const [x, , z] = polarPoint(fire.x, fire.z, 0.176, angle, 0)
    pushPebble(
      positions,
      colors,
      x,
      z,
      size,
      size * 0.9,
      index % 3 === 0 ? C.stoneDark : C.stone,
      PATCH_Y + 0.002,
    )
  }
}

/** 火堆的静态部分：泥地、灰烬、围石、六根搭成小锥的木柴、几块烧黑的炭 */
export function pushFireplace(positions: number[], colors: number[], fire: CampFireSpot): void {
  pushFireRing(positions, colors, fire)
  pushDisc(positions, colors, fire.x, fire.z, 0.16, 10, PATCH_Y + 0.001, C.ash, 1, 4)
  for (let index = 0; index < 6; index++) {
    const angle = (index / 6) * TAU + 0.5
    const radius = 0.13 + wobble(index, 19) * 0.03
    pushBeam(
      positions,
      colors,
      [fire.x + Math.cos(angle) * radius, BASE_Y * 0.7, fire.z + Math.sin(angle) * radius],
      [fire.x + Math.cos(angle) * 0.02, fire.baseY + 0.02 + wobble(index, 23) * 0.03, fire.z + Math.sin(angle) * 0.02],
      0.024,
      index % 2 === 0 ? C.wood : C.bark,
      6,
      C.endGrain,
    )
  }
  for (let index = 0; index < 2; index++) {
    const angle = (index / 2) * TAU + 1.1
    pushPebble(
      positions,
      colors,
      fire.x + Math.cos(angle) * 0.07,
      fire.z + Math.sin(angle) * 0.07,
      0.022,
      0.016,
      C.door,
      PATCH_Y + 0.004,
    )
  }
}

/** 火堆边备的一小垛柴：三根劈好的短柴码在火堆左前，底下垫两块压石 */
export function pushFirewood(positions: number[], colors: number[], fire: CampFireSpot): void {
  const y = BASE_Y + 0.024
  const logs: readonly (readonly [number, number, number, number])[] = [
    [-0.38, 0.08, -0.2, 0],
    [-0.37, 0.12, -0.19, 0],
    [-0.365, 0.1, -0.195, 0.036],
  ]
  logs.forEach(([fx, fz, tx, lift], index) => {
    pushLog(
      positions,
      colors,
      [fire.x + fx, y + lift, fire.z + fz],
      [fire.x + tx, y + lift, fire.z + fz],
      0.022,
      7,
      index % 2 === 0 ? C.bark : C.wood,
      false,
    )
  })
  pushPebble(positions, colors, fire.x - 0.42, fire.z + 0.16, 0.032, 0.026, C.stone, PATCH_Y + 0.002)
  pushPebble(positions, colors, fire.x - 0.15, fire.z + 0.17, 0.026, 0.022, C.stoneDark, PATCH_Y + 0.002)
}

/** 门前的垫子：青绿底、两道橙边、一排流苏 */
export function pushDoorMat(positions: number[], colors: number[]): void {
  const frame = localFrame(CAMP_TENT.x, CAMP_TENT.z, CAMP_TENT.yaw ?? 0)
  const radius = tentRadius(CAMP_TENT, 0)
  const at = (u: number, v: number): Vec3 => {
    const [x, z] = frame(u, radius + v)
    return [x, 0.008, z]
  }
  const strip = (u: number, w: number, a: number, b: number, ink: Color): void => {
    quadSide(positions, colors, at(u, a), at(u + w, a), at(u + w, b), at(u, b), ink, 1, [0, 1, 0])
  }
  strip(-0.132, 0.264, 0, 0.12, TURQUOISE)
  strip(-0.132, 0.264, 0.12, 0.14, CAMP_FABRIC.trim)
  strip(-0.132, 0.264, 0.14, 0.16, TURQUOISE)
  for (let i = 0; i < 9; i++) strip(-0.127 + 0.029 * i, 0.02, 0.16, 0.186, C.trim)
}

/** 营地脚下的一片软阴影：帐篷与火堆各一块 */
export function pushCampShadow(positions: number[]): void {
  pushSoftShadow(positions, [
    { x: CAMP_TENT.x, z: CAMP_TENT.z, radius: 1 },
    { x: CAMP_FIRE.x, z: CAMP_FIRE.z, radius: 0.34 },
  ])
}

/** 营地的五份几何：本体（帐篷 / 火堆 / 柴 / 垫子）、火焰、地面光池、门洞暖光与贴地软影 */
export interface CampFigure {
  readonly body: BufferGeometry
  /** 火焰：颜色在 shader，摆在 `CAMP_FIRE` 的位置上（根在原点） */
  readonly flame: BufferGeometry
  /** 地面光池：贴着火堆的地表，加色混合 */
  readonly glow: BufferGeometry
  /** 门洞与窗里的暖光：夜里才点（透明度由材质按夜色给） */
  readonly doorGlow: BufferGeometry
  readonly shadow: BufferGeometry
}

export function buildCampGeometry(): CampFigure {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, CAMP_TENT, 'hearth', CAMP_FABRIC)
  pushDoorMat(bodyPositions, bodyColors)
  for (const section of CAMP_FENCE.sections) {
    pushFenceLine(bodyPositions, bodyColors, fenceSectionLine(section))
  }
  pushFireplace(bodyPositions, bodyColors, CAMP_FIRE)
  pushFirewood(bodyPositions, bodyColors, CAMP_FIRE)
  const flamePositions: number[] = []
  const flameHeights: number[] = []
  const flameCores: number[] = []
  pushFlame(flamePositions, flameHeights, flameCores)
  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushGlow(glowPositions, glowColors, CAMP_FIRE.x, CAMP_FIRE.z, 0.6, GLOW_Y)
  const doorPositions: number[] = []
  const doorColors: number[] = []
  pushTentGlow(doorPositions, doorColors, CAMP_TENT, tentSway, { floorY: GLOW_Y })
  const shadowPositions: number[] = []
  pushCampShadow(shadowPositions)
  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, 'camp-body'),
    flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'camp-flame'),
    glow: buildingGeometryOf(glowPositions, glowColors, 'camp-glow'),
    doorGlow: buildingGeometryOf(doorPositions, doorColors, 'camp-door-glow'),
    shadow: buildingGeometryOf(shadowPositions, [], 'camp-shadow'),
  }
}
