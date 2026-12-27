/**
 * 村民造型：每个部件在关节局部坐标里画，顶点与关节最后一起按体型缩放。
 * 整人 500–600 三角面；贴片与底面错开至少 0.002，避免动作中闪面。
 */
import type { BufferGeometry, Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import { cap, oval, pushBeam, pushCone, wrap } from '@src/game/models/kit/primitives'
import { quadSide, tri } from '@src/game/models/kit/light'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf, type Vec3 } from '@src/game/models/kit/geometry'
import type { VillagerRecipe } from '@src/game/models/villager/villagerRecipe'
import {
  BLUSH,
  BUILD_SHAPES,
  EYE_COLOR,
  HEAD_HEIGHT,
  HEAD_WIDTH,
  HAT_COLORS,
  HAIR_COLORS,
  PANTS_COLORS,
  SHIRT_COLORS,
  SHOE_COLORS,
  SKIN_TONES,
  VILLAGER_BONES,
  type VillagerBoneName,
  type VillagerCoat,
  type VillagerHair,
  type VillagerHat,
} from '@src/game/models/villager/villagerStyle'

export interface VillagerBone {
  readonly name: VillagerBoneName
  readonly parent: VillagerBoneName | null
  readonly pivot: Vec3
}

export interface VillagerPart {
  readonly bone: VillagerBoneName
  readonly geometry: BufferGeometry
}

export interface VillagerFigure {
  readonly bones: readonly VillagerBone[]
  readonly parts: readonly VillagerPart[]
  readonly shadow: BufferGeometry
}

type Draw = (positions: number[], colors: number[]) => void
const FRONT: Vec3 = [0, 0, 1]
const DOWN: Vec3 = [0, -1, 0]

function pushEyes(positions: number[], colors: number[]): void {
  for (const side of [-1, 1]) {
    const x = side * 0.029
    const eye: Vec3[] = [
      [x - 0.013, 0, 0.071], [x - 0.009, 0.014, 0.071], [x, 0.018, 0.071], [x + 0.009, 0.014, 0.071],
      [x + 0.013, 0, 0.071], [x + 0.009, -0.013, 0.071], [x, -0.017, 0.071], [x - 0.009, -0.013, 0.071],
    ]
    cap(positions, colors, eye, [x, 0, 0.075], EYE_COLOR, FRONT)
    quadSide(positions, colors, [x - 0.008, 0.005, 0.076], [x - 0.003, 0, 0.077],
      [x + 0.002, 0.006, 0.077], [x - 0.003, 0.012, 0.076], PALETTE.trim, 1, FRONT, true)
  }
}

function pushFace(positions: number[], colors: number[], skin: Color): void {
  const chin = oval(0.008, 0.048, 0.046, 0.009)
  const cheeks = oval(0.035, 0.076, 0.065, 0.003)
  cap(positions, colors, chin, [0, -0.003, 0.011], skin, DOWN)
  wrap(positions, colors, chin, cheeks, skin)
  wrap(positions, colors, cheeks, oval(0.117, 0.073, 0.065, 0.003), skin)

  for (const side of [-1, 1]) {
    const ear: Vec3[] = [[side * 0.072, 0.069, 0.017], [side * 0.072, 0.051, 0.036],
      [side * 0.072, 0.032, 0.018], [side * 0.072, 0.05, 0.002]]
    cap(positions, colors, ear, [side * 0.092, 0.051, 0.021], skin, [side, 0, 0])
    const brow = (u: number, y: number): Vec3 => [side * u, y, 0.071]
    quadSide(positions, colors, brow(0.02, 0.084), brow(0.039, 0.082), brow(0.035, 0.087), brow(0.025, 0.089), PALETTE.door, 1, FRONT)
    const blush = (u: number, y: number): Vec3 => [side * u, y, 0.071 - Math.max(0, u - 0.041)]
    cap(positions, colors, [blush(0.027, 0.036), blush(0.036, 0.043), blush(0.052, 0.044),
      blush(0.063, 0.036), blush(0.05, 0.028), blush(0.036, 0.029)], blush(0.042, 0.036), BLUSH, FRONT)
  }
  cap(positions, colors, [[-0.006, 0.043, 0.069], [0, 0.052, 0.069], [0.006, 0.043, 0.069]],
    [0, 0.044, 0.076], skin, FRONT)
  for (const side of [-1, 1]) {
    tri(positions, colors, [0, 0.02, 0.062], [side * 0.014, 0.033, 0.07], [0, 0.027, 0.066], EYE_COLOR, 1, FRONT)
  }
}

function pushHair(
  positions: number[], colors: number[], hair: VillagerHair, color: Color, hat: VillagerHat,
): void {
  const hairline = [0.104, 0.1, 0.068, 0.037, 0.021, 0.021, 0.037, 0.071]
  const fringe = oval(0, 0.08, 0.075, -0.003).map(([x, , z], i): Vec3 => [x, hairline[i]!, z])
  const bare = hat === 'bare'
  const crown = bare ? oval(0.121, 0.084, 0.078, -0.003) : hatBase(hat)
  wrap(positions, colors, fringe, crown, color)
  if (bare) {
    const top = oval(0.151, 0.057, 0.056, -0.006)
    wrap(positions, colors, crown, top, color)
    cap(positions, colors, top, [0, 0.166, -0.006], color)
  }
  for (const [x, y] of [[-0.035, 0.089], [-0.005, 0.082], [0.03, 0.095]] as const) {
    const tip: Vec3 = [x + 0.01, y, 0.074]
    const ridge: Vec3 = [x, 0.105, 0.082]
    const left: Vec3 = [x - 0.02, 0.119, 0.07]
    const right: Vec3 = [x + 0.019, 0.119, 0.07]
    tri(positions, colors, left, ridge, tip, color, 1.1, FRONT)
    tri(positions, colors, ridge, right, tip, color, 0.9, FRONT)
    tri(positions, colors, left, right, ridge, color, 1, FRONT)
  }
  for (const side of [-1, 1]) {
    const tip: Vec3 = [side * 0.069, hair === 'short' ? 0.062 : 0.046, 0.047]
    const ridge: Vec3 = [side * 0.072, 0.084, 0.056]
    tri(positions, colors, [side * 0.046, 0.105, 0.074], ridge, tip, color, 1, FRONT)
    tri(positions, colors, ridge, [side * 0.081, 0.102, 0.031], tip, color, 0.93, [side, 0, 1])
  }
  if (hair === 'short') return
  const bun = hair === 'bun'
  const y = bun ? (bare ? 0.177 : 0.068) : 0.04
  const z = bun && bare ? -0.038 : -0.089
  const knot = oval(y, 0.043, 0.039, z)
  cap(positions, colors, knot, [0, y + (bun ? 0.04 : 0.053), z + 0.01], color)
  cap(positions, colors, knot, [0, y - (bun ? 0.04 : 0.072), z - 0.008], color, DOWN)
  pushBeam(positions, colors, [0, y - 0.02, z], [0, y - 0.007, z], 0.04, PALETTE.band, 5)
}

/** 前檐微翘，帽带与发顶沿着同一圈接合。 */
const tilt = ([x, y, z]: Vec3): Vec3 => [x, y + z * 0.21, z]

function hatBase(hat: VillagerHat): Vec3[] {
  return hat === 'wide' || hat === 'straw'
    ? oval(0.131, 0.084, 0.079, -0.004).map(tilt)
    : oval(0.119, 0.085, 0.08, -0.003)
}

function pushHat(positions: number[], colors: number[], hat: VillagerHat, color: Color): void {
  const base = hatBase(hat)
  if (hat === 'wide' || hat === 'straw') {
    const wide = hat === 'wide'
    const radius = wide ? 0.121 : 0.113
    const brim = base.map((_, i): Vec3 => {
      const a = (i - 0.5) * Math.PI / 4
      return tilt([-Math.sin(a) * radius, wide ? 0.132 : 0.112, Math.cos(a) * radius * 0.94 - 0.005])
    })
    const band = oval(0.15, 0.076, 0.072, -0.004).map(tilt)
    wrap(positions, colors, brim, base, color)
    wrap(positions, colors, base, band, wide ? PALETTE.band : PALETTE.rope)
    cap(positions, colors, band, [0, wide ? 0.185 : 0.207, -0.006], color)
    if (wide) {
      cap(positions, colors, [[-0.016, 0.155, 0.079], [0, 0.17, 0.073], [0.016, 0.155, 0.079],
        [0, 0.143, 0.082]], [0, 0.157, 0.085], PALETTE.pennantLight, FRONT)
    } else {
      const sprig: Vec3 = [0.044, 0.151, 0.07]
      tri(positions, colors, sprig, [0.078, 0.165, 0.058], [0.087, 0.194, 0.046], PALETTE.cropDark, 1, FRONT)
      tri(positions, colors, sprig, [0.087, 0.194, 0.046], [0.056, 0.184, 0.057], PALETTE.crop, 1, FRONT)
    }
    return
  }
  const top = oval(0.157, 0.068, 0.064, -0.007)
  wrap(positions, colors, base, top, color)
  cap(positions, colors, top, [0, 0.165, -0.008], color)
  if (hat === 'bandana') {
    const knot = oval(0.129, 0.026, 0.024, -0.058, 0.061)
    cap(positions, colors, knot, [0.062, 0.15, -0.054], color)
    cap(positions, colors, knot, [0.059, 0.108, -0.054], color, DOWN)
    for (const side of [-1, 1]) {
      tri(positions, colors, [0.065, 0.13, -0.063], [0.12, 0.115 + side * 0.04, -0.067],
        [0.099, 0.116, -0.081], color, 1, [0, 1, -1])
    }
    for (const x of [-0.03, 0.03]) {
      quadSide(positions, colors, [x, 0.123, 0.08], [x + 0.009, 0.132, 0.077],
        [x, 0.141, 0.073], [x - 0.009, 0.132, 0.077], PALETTE.trim, 1, FRONT)
    }
  } else {
    cap(positions, colors, oval(0.122, 0.064, 0.031, 0.074), [0, 0.131, 0.074], color)
    pushCone(positions, colors, 0, -0.008, 0.012, 0.162, 0.012, 6, PALETTE.rope)
  }
}

function pushCoat(positions: number[], colors: number[], coat: VillagerCoat, shirt: Color): void {
  const hem = oval(-0.035, 0.083, 0.06)
  const shoulder = oval(0.083, 0.077, 0.057)
  const collar = oval(0.112, 0.045, 0.04)
  wrap(positions, colors, oval(-0.053, 0.08, 0.058), hem, PALETTE.canvasShade)
  wrap(positions, colors, hem, shoulder, shirt)
  wrap(positions, colors, shoulder, collar, shirt)
  cap(positions, colors, collar, [0, 0.12, 0], PALETTE.trim)
  for (const side of [-1, 1]) {
    tri(positions, colors, [0, 0.107, 0.056], [side * 0.022, 0.07, 0.064],
      [side * 0.05, 0.099, 0.05], PALETTE.trim, 1, FRONT)
  }
  cap(positions, colors, [[-0.012, 0.091, 0.064], [0, 0.103, 0.061], [0.012, 0.091, 0.064],
    [0, 0.076, 0.066]], [0, 0.09, 0.076], PALETTE.band, FRONT)
  if (coat === 'shirt') {
    for (const y of [0.043, 0.006]) {
      quadSide(positions, colors, [0, y - 0.009, 0.062], [0.009, y, 0.062],
        [0, y + 0.009, 0.062], [-0.009, y, 0.062], PALETTE.trim, 1, FRONT)
    }
  } else if (coat === 'patched') {
    quadSide(positions, colors, [0.003, 0.004, 0.063], [0.044, 0.009, 0.063],
      [0.038, 0.046, 0.063], [-0.002, 0.041, 0.063], PALETTE.canvasShade, 1, FRONT)
    for (const x of [0.008, 0.027]) {
      quadSide(positions, colors, [x, 0.032, 0.066], [x + 0.005, 0.032, 0.066],
        [x + 0.008, 0.05, 0.066], [x + 0.003, 0.05, 0.066], PALETTE.band, 1, FRONT)
    }
  } else if (coat === 'apron') {
    quadSide(positions, colors, [-0.042, -0.015, 0.064], [0.042, -0.015, 0.064],
      [0.033, 0.068, 0.062], [-0.033, 0.068, 0.062], PALETTE.canvasShade, 1, FRONT)
    cap(positions, colors, [[-0.042, -0.015, 0.064], [0.042, -0.015, 0.064], [0.059, -0.09, 0.05],
      [0.041, -0.112, 0.066], [-0.041, -0.112, 0.066], [-0.059, -0.09, 0.05]],
      [0, -0.056, 0.07], PALETTE.canvasShade, FRONT)
    quadSide(positions, colors, [-0.028, -0.068, 0.074], [0.028, -0.068, 0.074],
      [0.033, -0.022, 0.072], [-0.033, -0.022, 0.072], PALETTE.canvasDeep, 1, FRONT)
    quadSide(positions, colors, [-0.033, -0.022, 0.072], [0.033, -0.022, 0.072],
      [0.033, -0.011, 0.071], [-0.033, -0.011, 0.071], PALETTE.trim, 1, FRONT)
  }
}

function scalePositions(positions: number[], girth: number, height: number): void {
  for (let index = 0; index < positions.length; index += 3) {
    positions[index] = positions[index]! * girth
    positions[index + 1] = positions[index + 1]! * height
    positions[index + 2] = positions[index + 2]! * girth
  }
}

export function buildVillagerGeometry(recipe: VillagerRecipe): VillagerFigure {
  const shape = BUILD_SHAPES[recipe.build]
  const skin = SKIN_TONES[recipe.skin]!
  const hair = HAIR_COLORS[recipe.hairColor]!
  const shirt = SHIRT_COLORS[recipe.shirt]!
  const pants = PANTS_COLORS[recipe.pants]!
  const shoe = SHOE_COLORS[recipe.shoe]!
  const hatColor = recipe.hat === 'bare' ? null : HAT_COLORS[recipe.hat][recipe.hatColor]!

  const buffers = new Map<VillagerBoneName, { positions: number[]; colors: number[] }>()
  const into = (bone: VillagerBoneName, draw: Draw): void => {
    const buffer = buffers.get(bone) ?? { positions: [], colors: [] }
    buffers.set(bone, buffer)
    draw(buffer.positions, buffer.colors)
  }

  into('hips', (positions, colors) => {
    const seat = oval(-0.052, 0.068, 0.048)
    wrap(positions, colors, seat, oval(0.015, 0.071, 0.052), pants)
    cap(positions, colors, seat, [0, -0.063, 0], pants, DOWN)
  })
  into('chest', (positions, colors) => {
    pushCoat(positions, colors, recipe.coat, shirt)
    pushBeam(positions, colors, [0, 0.106, 0], [0, 0.144, 0], 0.035, skin, 4)
  })
  into('head', (positions, colors) => {
    pushFace(positions, colors, skin)
    pushHair(positions, colors, recipe.hair, hair, recipe.hat)
    if (hatColor !== null) pushHat(positions, colors, recipe.hat, hatColor)
    scalePositions(positions, HEAD_WIDTH, HEAD_HEIGHT)
  })
  into('eyes', (positions, colors) => {
    pushEyes(positions, colors)
    scalePositions(positions, HEAD_WIDTH, HEAD_HEIGHT)
  })

  for (const side of [
    { upper: 'armL', fore: 'foreArmL' },
    { upper: 'armR', fore: 'foreArmR' },
  ] as const) {
    into(side.upper, (positions, colors) => {
      const shoulder = oval(-0.026, 0.038, 0.039)
      const cuff = oval(-0.071, 0.032, 0.033)
      cap(positions, colors, shoulder, [0, 0.009, 0], shirt)
      wrap(positions, colors, cuff, shoulder, shirt)
      wrap(positions, colors, oval(-0.089, 0.033, 0.034), cuff, PALETTE.canvasShade)
    })
    into(side.fore, (positions, colors) => {
      pushBeam(positions, colors, [0, 0.008, 0], [0, -0.094, 0], 0.026, skin, 5)
      const hand = oval(-0.097, 0.03, 0.03)
      cap(positions, colors, hand, [0, -0.064, 0], skin)
      cap(positions, colors, hand, [0, -0.127, 0.003], skin, DOWN)
    })
  }

  for (const side of [
    { thigh: 'legL', shin: 'shinL' },
    { thigh: 'legR', shin: 'shinR' },
  ] as const) {
    into(side.thigh, (positions, colors) => {
      pushBeam(positions, colors, [0, -0.008, 0], [0, -0.111, 0], 0.039, pants, 5)
    })
    into(side.shin, (positions, colors) => {
      pushBeam(positions, colors, [0, 0.008, 0], [0, -0.061, 0], 0.034, pants, 5)
      const bare = recipe.foot === 'bare'
      const upperColor = bare ? skin : shoe
      const soleColor = bare ? skin : PALETTE.woodDark
      const sole = oval(-0.101, 0.037, 0.051, 0.016)
      const toe = oval(-0.086, 0.039, 0.054, 0.016)
      const ankle = oval(-0.054, 0.032, 0.034, 0.002)
      cap(positions, colors, sole, [0, -0.103, 0.014], soleColor, DOWN)
      wrap(positions, colors, sole, toe, soleColor)
      wrap(positions, colors, toe, ankle, upperColor)
      cap(positions, colors, ankle, [0, -0.05, 0], upperColor)
    })
  }

  if (recipe.pack === 'basket') {
    into('chest', (positions, colors) => {
      const mouth = oval(0.077, 0.05, 0.039, -0.084)
      wrap(positions, colors, oval(-0.014, 0.035, 0.026, -0.072), mouth, PALETTE.woodLight)
      cap(positions, colors, mouth, [0, 0.055, -0.084], PALETTE.woodDark)
      pushBeam(positions, colors, [-0.05, 0.079, -0.084], [0.05, 0.079, -0.084], 0.007, PALETTE.rope, 4)
    })
  }
  if (recipe.pack === 'pouch') {
    into('hips', (positions, colors) => {
      const bag = oval(-0.019, 0.021, 0.024, 0.042, 0.07)
      cap(positions, colors, bag, [0.066, 0.01, 0.041], PALETTE.canvasDeep)
      cap(positions, colors, bag, [0.069, -0.042, 0.04], PALETTE.canvasDeep, DOWN)
    })
    into('chest', (positions, colors) => {
      pushBeam(positions, colors, [-0.056, 0.106, 0.044], [0.068, -0.027, 0.064], 0.008, PALETTE.rope, 4)
    })
  }

  const parts = [...buffers].map(([bone, buffer]) => {
    scalePositions(buffer.positions, shape.girth, shape.height)
    return { bone, geometry: buildingGeometryOf(buffer.positions, buffer.colors, `villager-${bone}`) }
  })
  const shadowPositions: number[] = []
  pushSoftShadow(shadowPositions, [{ x: 0, z: 0, radius: 0.45 }])
  scalePositions(shadowPositions, shape.girth, 1)
  const bones: VillagerBone[] = VILLAGER_BONES.map((spec) => ({
    name: spec.name,
    parent: spec.parent,
    pivot: [spec.pivot[0] * shape.girth, spec.pivot[1] * shape.height, spec.pivot[2] * shape.girth],
  }))
  return { bones, parts, shadow: buildingGeometryOf(shadowPositions, [], 'villager-shadow') }
}
