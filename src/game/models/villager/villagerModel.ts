/**
 * 村民造型：一套行头 + 一副骨架 → 几何数据。部件按骨头分组，骨头带关节位置 ——
 * 旋转哪根骨头就带动哪堆几何，运动骨架的另一半（关节树与动作）在 `render/villagerMount.ts`。
 *
 * 部件全部画在**骨头局部坐标**里（原点 = 关节），比例按 `villagerStyle.ts` 的绑定姿态摆；
 * 体型缩放（胖瘦 × 身高）在最后对顶点与关节位置统一乘一遍。
 * 明暗与其它模型同一套假光照，烘进顶点色；只产出 `BufferGeometry`。
 *
 * 造型走「村里十几岁的孩子」：头大、肩窄、手脚粗短，脸上一块腮红；
 * 衣裳是洗旧的粗布衫 —— 素衫 / 打补丁 / 系围裙，脚上是一双旧布鞋或干脆光脚。
 *
 * 细节按「每人 500–600 三角面」的预算铺，发型 / 帽子 / 上装 / 随身件互相让位，
 * 各种组合的面数才拉得平（`test/villagerModel.test.ts` 守预算）。
 *
 * 叠层约束：贴在别的件上的小件（纽扣 / 补丁 / 鞋底 / 腮红……）的面**不许与邻件完全共面**，
 * 探出或埋进至少 0.002 —— 两个面贴死（错位 0）就会 z-fighting 狂闪。
 */
import type { BufferGeometry, Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import {
  pushBeam,
  pushCone,
  pushRingBand,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf, type Vec3 } from '@src/game/models/kit/geometry'
import type { VillagerRecipe } from '@src/game/models/villager/villagerRecipe'
import {
  BLUSH,
  BUILD_SHAPES,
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

/** 骨头一根：关节位置（父骨局部）+ 骨头自己的名字 */
export interface VillagerBone {
  readonly name: VillagerBoneName
  readonly parent: VillagerBoneName | null
  readonly pivot: Vec3
}

/** 一件挂在骨头上的几何：坐标以关节为原点 */
export interface VillagerPart {
  readonly bone: VillagerBoneName
  readonly geometry: BufferGeometry
}

/** 一个村民：骨架 + 按骨头分组的部件 + 贴地软阴影 */
export interface VillagerFigure {
  readonly bones: readonly VillagerBone[]
  readonly parts: readonly VillagerPart[]
  readonly shadow: BufferGeometry
}

type Draw = (positions: number[], colors: number[]) => void

/** 脸：下巴、耳朵、眼眉、腮红、鼻子、嘴 —— 全员固定，不随行头变 */
function pushFace(positions: number[], colors: number[], skin: Color): void {
  // 下颌比脑袋窄一圈，脑袋才不是一块方砖
  pushSlab(positions, colors, [0, 0.008, 0.004], [0.108, 0.032, 0.098], 0, skin)
  pushSlab(positions, colors, [0, 0.068, 0], [0.126, 0.138, 0.112], 0, skin)
  // 眼睛白 + 小瞳仁，眼距拉开、位置压低 —— 脸上留白多就是「年纪小」
  for (const side of [-1, 1] as const) {
    pushSlab(positions, colors, [side * 0.03, 0.072, 0.051], [0.022, 0.024, 0.014], 0, PALETTE.trim)
    pushSlab(positions, colors, [side * 0.03, 0.071, 0.059], [0.009, 0.014, 0.014], 0, PALETTE.door)
    pushSlab(positions, colors, [side * 0.031, 0.092, 0.055], [0.024, 0.005, 0.012], 0, PALETTE.door)
    pushSlab(positions, colors, [side * 0.045, 0.04, 0.052], [0.02, 0.014, 0.012], 0, BLUSH)
  }
  pushSlab(positions, colors, [0, 0.052, 0.058], [0.016, 0.016, 0.014], 0, skin)
  pushSlab(positions, colors, [0, 0.028, 0.058], [0.021, 0.007, 0.01], 0, PALETTE.door)
}

/**
 * 头发：后脑 + 刘海 + 发型一件；头顶那块只在光着脑袋时画（帽壳盖着，画了也看不见）。
 * 三档发型面数拉平：短发两绺鬓角、丸子头（发髻 + 发圈）、马尾（尾 + 发带）都是两件。
 */
function pushHair(
  positions: number[],
  colors: number[],
  hair: VillagerHair,
  color: Color,
  withTop: boolean,
): void {
  if (withTop) pushSlab(positions, colors, [0, 0.131, -0.004], [0.136, 0.03, 0.124], 0, color)
  pushSlab(positions, colors, [0, 0.066, -0.06], [0.12, 0.114, 0.024], 0, color)
  pushSlab(positions, colors, [0, 0.113, 0.053], [0.118, 0.034, 0.02], 0, color)
  pushSlab(positions, colors, [-0.06, 0.09, -0.002], [0.012, 0.062, 0.1], 0, color)
  pushSlab(positions, colors, [0.06, 0.09, -0.002], [0.012, 0.062, 0.1], 0, color)
  if (hair === 'bun') {
    pushSlab(positions, colors, [0, 0.14, -0.072], [0.048, 0.048, 0.048], 0, PALETTE.door)
    pushSlab(positions, colors, [0, 0.116, -0.078], [0.054, 0.014, 0.044], 0, PALETTE.band)
    return
  }
  if (hair === 'tail') {
    pushSlab(positions, colors, [0, 0.004, -0.084], [0.042, 0.128, 0.03], 0, color)
    pushSlab(positions, colors, [0, 0.014, -0.086], [0.05, 0.016, 0.038], 0, PALETTE.band)
  }
}

/** 帽子：草帽（檐 + 尖顶）、布帽（壳 + 帽舌 + 帽纽）、头巾（箍 + 结扣 + 飘带）、宽沿帽（宽檐 + 低锥冠） */
function pushHat(positions: number[], colors: number[], hat: VillagerHat, color: Color): void {
  if (hat === 'straw') {
    // 斗笠：一圈平檐 + 一整顶锥壳，锥壳够高才不像飞碟
    pushRingBand(positions, colors, 0, 0, 0.048, 0.132, 0.137, 8, color)
    pushCone(positions, colors, 0, 0, 0.126, 0.133, 0.098, 8, color)
    return
  }
  if (hat === 'bandana') {
    // 头巾：包住头顶的一圈布 + 脑后结扣与两截飘带
    pushSlab(positions, colors, [0, 0.134, -0.004], [0.142, 0.032, 0.128], 0, color)
    pushSlab(positions, colors, [0, 0.11, -0.074], [0.05, 0.034, 0.026], 0, color)
    pushSlab(positions, colors, [-0.014, 0.082, -0.09], [0.03, 0.052, 0.01], 0, color)
    pushSlab(positions, colors, [0.02, 0.076, -0.09], [0.026, 0.044, 0.01], 0, color)
    return
  }
  if (hat === 'wide') {
    // 宽沿帽：一圈宽檐 + 低锥冠
    pushRingBand(positions, colors, 0, -0.004, 0.05, 0.185, 0.127, 10, color)
    pushCone(positions, colors, 0, -0.004, 0.108, 0.133, 0.072, 10, color)
    return
  }
  pushSlab(positions, colors, [0, 0.145, -0.004], [0.136, 0.036, 0.122], 0, color)
  pushSlab(positions, colors, [0, 0.139, 0.076], [0.096, 0.012, 0.054], 0, color)
  pushSlab(positions, colors, [0, 0.167, 0], [0.018, 0.012, 0.018], 0, color)
}

/** 上装：两截布衫（下摆略窄）+ 领口 + 下摆卷边，再按样式加补丁 / 围裙 */
function pushCoat(
  positions: number[],
  colors: number[],
  coat: VillagerCoat,
  shirt: Color,
): void {
  pushSlab(positions, colors, [0, 0.008, 0], [0.124, 0.082, 0.094], 0, shirt)
  pushSlab(positions, colors, [0, 0.074, 0], [0.152, 0.068, 0.104], 0, shirt)
  pushSlab(positions, colors, [0, -0.036, 0], [0.128, 0.016, 0.098], 0, PALETTE.canvasShade)
  if (coat === 'patched') {
    pushSlab(positions, colors, [0.03, 0.058, 0.049], [0.042, 0.032, 0.014], 0, PALETTE.canvasShade)
    return
  }
  if (coat === 'apron') {
    pushSlab(positions, colors, [0, -0.046, 0.056], [0.126, 0.14, 0.014], 0, PALETTE.canvasShade)
  }
}

/** 体型缩放：x/z 乘胖瘦、y 乘身高（顶点与关节同一套数） */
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

  // 髋骨：骨盆
  into('hips', (positions, colors) => {
    pushSlab(positions, colors, [0, -0.02, 0], [0.138, 0.085, 0.102], 0, pants)
  })

  // 胸骨：布衫；脖子上那段露出的皮肤自己画，不靠脑袋压下来
  into('chest', (positions, colors) => {
    pushCoat(positions, colors, recipe.coat, shirt)
    pushBeam(positions, colors, [0, 0.106, 0], [0, 0.148, 0], 0.03, skin, 6)
  })

  // 头骨：脸、头发与帽子；帽壳罩住头顶那块头发
  into('head', (positions, colors) => {
    pushFace(positions, colors, skin)
    pushHair(positions, colors, recipe.hair, hair, recipe.hat === 'bare')
    if (hatColor !== null) pushHat(positions, colors, recipe.hat, hatColor)
  })

  // 肩 → 肘：上臂 + 卷起的袖口；肘 → 手：小臂 + 手 + 拇指
  const sleeve = shirt
  for (const side of [
    { upper: 'armL', fore: 'foreArmL' },
    { upper: 'armR', fore: 'foreArmR' },
  ] as const) {
    into(side.upper, (positions, colors) => {
      pushBeam(positions, colors, [0, -0.008, 0], [0, -0.092, 0], 0.024, sleeve, 6)
      pushBeam(positions, colors, [0, -0.078, 0], [0, -0.096, 0], 0.028, sleeve, 6)
    })
    into(side.fore, (positions, colors) => {
      pushBeam(positions, colors, [0, -0.006, 0], [0, -0.082, 0], 0.021, skin, 6)
      pushSlab(positions, colors, [0, -0.098, 0], [0.04, 0.044, 0.038], 0, skin)
    })
  }

  // 髋 → 膝：大腿；膝 → 脚：小腿 + 卷起的裤脚 + 鞋或光脚
  for (const side of [
    { thigh: 'legL', shin: 'shinL' },
    { thigh: 'legR', shin: 'shinR' },
  ] as const) {
    into(side.thigh, (positions, colors) => {
      pushBeam(positions, colors, [0, -0.008, 0], [0, -0.098, 0], 0.031, pants, 6)
    })
    into(side.shin, (positions, colors) => {
      pushBeam(positions, colors, [0, -0.002, 0], [0, -0.064, 0], 0.026, pants, 6)
      pushBeam(positions, colors, [0, -0.052, 0], [0, -0.068, 0], 0.029, pants, 6)
      if (recipe.foot === 'bare') {
        pushBeam(positions, colors, [0, -0.06, 0], [0, -0.078, 0], 0.024, skin, 6)
        pushSlab(positions, colors, [0, -0.084, 0.018], [0.048, 0.026, 0.08], 0, skin)
        pushSlab(positions, colors, [0, -0.089, 0.058], [0.04, 0.015, 0.016], 0, skin)
        return
      }
      pushSlab(positions, colors, [0, -0.08, 0.014], [0.05, 0.03, 0.08], 0, shoe)
      pushSlab(positions, colors, [0, -0.097, 0.014], [0.056, 0.008, 0.086], 0, PALETTE.woodDark)
      pushSlab(positions, colors, [0, -0.066, 0.043], [0.046, 0.011, 0.012], 0, PALETTE.rope)
    })
  }

  // 随身物件：背篓（胸骨背后）或布袋（髋侧 + 胸前一条斜挎绳）
  if (recipe.pack === 'basket') {
    into('chest', (positions, colors) => {
      pushSlab(positions, colors, [0, 0.03, -0.075], [0.08, 0.08, 0.062], 0, PALETTE.woodLight)
      pushBeam(
        positions,
        colors,
        [-0.032, 0.078, -0.075],
        [0.032, 0.078, -0.075],
        0.008,
        PALETTE.rope,
        4,
      )
    })
  }
  if (recipe.pack === 'pouch') {
    into('hips', (positions, colors) => {
      pushSlab(positions, colors, [0.072, -0.016, 0.042], [0.024, 0.042, 0.04], 0, PALETTE.canvasDeep)
    })
    into('chest', (positions, colors) => {
      pushBeam(
        positions,
        colors,
        [0.07, 0.118, 0.045],
        [-0.055, -0.005, 0.052],
        0.008,
        PALETTE.rope,
        4,
      )
    })
  }

  const parts = [...buffers].map(([bone, buffer]) => {
    scalePositions(buffer.positions, shape.girth, shape.height)
    return {
      bone,
      geometry: buildingGeometryOf(buffer.positions, buffer.colors, `villager-${bone}`),
    }
  })

  const shadowPositions: number[] = []
  pushSoftShadow(shadowPositions, [{ x: 0, z: 0, radius: 0.45 }])
  scalePositions(shadowPositions, shape.girth, 1)

  const bones: VillagerBone[] = VILLAGER_BONES.map((spec) => ({
    name: spec.name,
    parent: spec.parent,
    pivot: [spec.pivot[0] * shape.girth, spec.pivot[1] * shape.height, spec.pivot[2] * shape.girth],
  }))

  return {
    bones,
    parts,
    shadow: buildingGeometryOf(shadowPositions, [], 'villager-shadow'),
  }
}
