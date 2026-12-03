/**
 * 旗：旗杆、旗面，与「还没升开的旗」—— 所有建筑共用的一面旗。
 *
 * 杆身 + 杆脚压石 + 杆顶尖帽是立件的老做法；旗面分八段、逐段渐窄下垂，两段交替深浅，
 * 每段记下沿旗长的柔度（`flagFlex` 0 根部 → 1 旗尖），交给 `flagMaterial.ts` 逐段摆动。
 * 建造中的那一态：杆立齐、帽没装、旗卷成一筒捆在杆腰，杆顶留一圈绳等挂旗。
 *
 * 位置与体量都由调用方给的 `FlagpoleShape` 决定，画法只有一份。
 */
import { Float32BufferAttribute, type Color } from 'three/webgpu'
import { quadSide } from '@src/game/models/kit/light'
import { BASE_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushCone, pushStoneFoot } from '@src/game/models/kit/primitives'
import {
  TAU,
  buildingGeometryOf,
  wobble,
  type Vec3,
} from '@src/game/models/kit/geometry'
import type { FlagGeometry } from '@src/game/models/types'

const C = PALETTE

/** 一面旗的杆：位置、高度、旗面伸出多长、整杆绕 y 转多少 */
export interface FlagpoleShape {
  readonly x: number
  readonly z: number
  readonly height: number
  /** 旗面从杆身往 +x 伸出多长 */
  readonly length: number
  /** 旗面绕杆转一点，别正对着格子边 */
  readonly yaw: number
}

/** 杆身 + 杆脚压四块石头（两种状态共用，杆顶各做各的） */
export function pushFlagpoleBase(
  positions: number[],
  colors: number[],
  pole: FlagpoleShape,
): void {
  pushBeam(
    positions,
    colors,
    [pole.x, BASE_Y * 0.6, pole.z],
    [pole.x, BASE_Y + pole.height, pole.z],
    0.024,
    C.woodDark,
    6,
    C.woodLight,
  )
  pushStoneFoot(positions, colors, pole.x, pole.z, 0.075, 0.045, 4, 0.6)
}

/** 建成态的杆顶：一枚赤陶色小尖帽 */
export function pushFlagpoleCap(
  positions: number[],
  colors: number[],
  pole: FlagpoleShape,
): void {
  pushCone(positions, colors, pole.x, pole.z, 0.038, BASE_Y + pole.height - 0.01, 0.075, 6, C.band)
}

/** 建造中的杆顶：帽还没装，先把杆头削尖、留一圈绳等挂旗 */
function pushFlagpoleUncapped(
  positions: number[],
  colors: number[],
  pole: FlagpoleShape,
): void {
  pushCone(positions, colors, pole.x, pole.z, 0.026, BASE_Y + pole.height - 0.03, 0.06, 8, C.wood)
  pushBeam(
    positions,
    colors,
    [pole.x, BASE_Y + pole.height - 0.075, pole.z],
    [pole.x, BASE_Y + pole.height - 0.045, pole.z],
    0.03,
    C.rope,
    8,
  )
}

/** 卷成筒捆在杆腰的旗：三段、八面，捆两道绳 */
function pushFlagRoll(positions: number[], colors: number[], pole: FlagpoleShape): void {
  const sides = 8
  const segments = 3
  const bottom = BASE_Y + pole.height * 0.46
  const length = 0.17
  const at = (segment: number, index: number): Vec3 => {
    const along = bottom + (segment / segments) * length
    const wob = 1 + (wobble(index % sides + segment * 3, 47) - 0.5) * 0.07
    const r = 0.042 * wob
    const angle = (index / sides) * TAU
    return [pole.x + Math.cos(angle) * r, along, pole.z + Math.sin(angle) * r]
  }
  for (let segment = 0; segment < segments; segment++) {
    for (let index = 0; index < sides; index++) {
      const angle = ((index + 0.5) / sides) * TAU
      const hint: Vec3 = [Math.cos(angle), 0.3, Math.sin(angle)]
      quadSide(
        positions,
        colors,
        at(segment, index),
        at(segment, index + 1),
        at(segment + 1, index + 1),
        at(segment + 1, index),
        index % 2 === 0 ? C.flag : C.flagLight,
        1,
        hint,
      )
    }
  }
  for (const t of [0.2, 0.8]) {
    const y = bottom + length * t
    pushBeam(
      positions,
      colors,
      [pole.x - 0.045, y, pole.z],
      [pole.x + 0.045, y, pole.z],
      0.005,
      C.rope,
      4,
    )
  }
}

/** 建造中的旗杆：杆立好了、旗还卷着 */
export function pushFlagpoleSite(
  positions: number[],
  colors: number[],
  pole: FlagpoleShape,
): void {
  pushFlagpoleBase(positions, colors, pole)
  pushFlagpoleUncapped(positions, colors, pole)
  pushFlagRoll(positions, colors, pole)
}

/**
 * 三角旗面：在旗杆局部坐标里（x 从 0 向 +x 伸、y 向上），分八段、逐段渐窄下垂，
 * 两段交替深浅。段数多了，飘起来才是一条软带子而不是几块硬纸片。
 * 旗面多高按 `length` 定：短杆上挂小旗，长杆上挂大旗，比例不变。
 */
function pushFlag(
  positions: number[],
  colors: number[],
  pole: FlagpoleShape,
  flex: number[],
  deep: Color,
  light: Color,
): void {
  const segments = 8
  const top = pole.height - 0.04
  const bottom = top - pole.length * 0.68
  const tipY = top - (top - bottom) * 0.38
  for (let index = 0; index < segments; index++) {
    const t0 = index / segments
    const t1 = (index + 1) / segments
    const xa = pole.length * t0
    const xb = pole.length * t1
    const topA = top + (tipY - top) * t0
    const topB = top + (tipY - top) * t1
    const bottomA = bottom + (tipY - bottom) * t0
    const bottomB = bottom + (tipY - bottom) * t1
    const color = index % 2 === 0 ? deep : light
    const topLeft: Vec3 = [xa, topA, 0]
    const topRight: Vec3 = [xb, topB, 0]
    const bottomRight: Vec3 = [xb, bottomB, 0]
    const bottomLeft: Vec3 = [xa, bottomA, 0]
    // 每段两个三角（不带索引）：旗面是双面材质，颜色直接写，不靠受光法线
    for (const corner of [topLeft, topRight, bottomRight, topLeft, bottomRight, bottomLeft]) {
      positions.push(corner[0], corner[1], corner[2])
      colors.push(color.r, color.g, color.b)
    }
    flex.push(t0, t1, t1, t0, t1, t0)
  }
}

/** 建一面旗：八段旗面 + `flagFlex` 属性，交给旗面材质逐段摆动；旗面两段交替深浅，缺省是旗红 */
export function buildFlagGeometry(
  pole: FlagpoleShape,
  deep: Color = C.flag,
  light: Color = C.flagLight,
): FlagGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const flex: number[] = []
  pushFlag(positions, colors, pole, flex, deep, light)
  const geometry = buildingGeometryOf(positions, colors, 'flag')
  geometry.setAttribute('flagFlex', new Float32BufferAttribute(flex, 1))
  return { geometry, yaw: pole.yaw, anchor: { x: pole.x, z: pole.z } }
}
