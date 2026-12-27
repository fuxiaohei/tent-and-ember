/**
 * 村民的造型词表与比例：部件有哪几种、各几档颜色、运动骨架怎么摆。
 *
 * 村里的孩子和年轻人：头大、肩窄、手脚粗短（约三个头高），穿的是洗旧的粗布衣 ——
 * 没有礼服大衣和正经包袋，只有补丁、围裙、竹篓。
 *
 * 配方（抽哪一套）在 `villagerRecipe.ts`，几何在 `villagerModel.ts`，
 * 关节树与待机动作在 `render/villagerMount.ts`。
 */
import { Color } from 'three/webgpu'
import type { Vec3 } from '@src/game/models/kit/geometry'

/** 体型：横向胖瘦 */
export type VillagerBuild = 'slim' | 'regular' | 'stout'
/** 发型 */
export type VillagerHair = 'short' | 'bun' | 'tail'
/** 头上戴的：bare 头发露出来 */
export type VillagerHat = 'bare' | 'straw' | 'cap' | 'bandana' | 'wide'
/** 上装：素布衫 / 打补丁的布衫 / 系围裙 */
export type VillagerCoat = 'shirt' | 'patched' | 'apron'
/** 随身物件：空手 / 背篓 / 腰上别个布袋 */
export type VillagerPack = 'none' | 'basket' | 'pouch'
/** 脚：草鞋面的便鞋 / 光脚 */
export type VillagerFoot = 'shoe' | 'bare'

export const VILLAGER_BUILDS: readonly VillagerBuild[] = ['slim', 'regular', 'stout']
export const VILLAGER_HAIRS: readonly VillagerHair[] = ['short', 'bun', 'tail']
export const VILLAGER_HATS: readonly VillagerHat[] = ['bare', 'straw', 'cap', 'bandana', 'wide']
export const VILLAGER_COATS: readonly VillagerCoat[] = ['shirt', 'patched', 'apron']
export const VILLAGER_PACKS: readonly VillagerPack[] = ['none', 'basket', 'pouch']
export const VILLAGER_FEET: readonly VillagerFoot[] = ['shoe', 'bare']
/** 色板：配方存下标。粗布色都洗淡一档，别太浓 —— 浓色是衣裳新，淡色才是家常穿旧的 */
export const SKIN_TONES = [
  new Color('#ffdab3'),
  new Color('#f3bc92'),
  new Color('#dc9e74'),
  new Color('#b77c59'),
] as const

export const HAIR_COLORS = [
  new Color('#54372d'),
  new Color('#804931'),
  new Color('#392c32'),
  new Color('#da9d50'),
  new Color('#81757a'),
] as const

export const SHIRT_COLORS = [
  new Color('#e4804d'),
  new Color('#71a779'),
  new Color('#599fb5'),
  new Color('#f3ba49'),
  new Color('#de7c73'),
  new Color('#aa89c9'),
  new Color('#f0d9a8'),
] as const

export const PANTS_COLORS = [
  new Color('#9a8464'),
  new Color('#7b7a70'),
  new Color('#6b7a86'),
  new Color('#8a7350'),
  new Color('#6f6252'),
] as const

export const SHOE_COLORS = [new Color('#8a6a48'), new Color('#6b5540')] as const

/** 帽子按帽种各有一档；bare 是空表（不戴帽子） */
export const HAT_COLORS: Record<VillagerHat, readonly Color[]> = {
  bare: [],
  straw: [new Color('#f0c882'), new Color('#e3ad63')],
  cap: [new Color('#d5644c'), new Color('#6699af'), new Color('#76a66a')],
  // 红头巾赤陶红系、宽沿帽棕黄系，都按粗布的洗淡口径
  bandana: [new Color('#e3644c'), new Color('#bd5042')],
  wide: [new Color('#d2a16a'), new Color('#af885e')],
}

export const BLUSH = new Color('#fc907c')
export const EYE_COLOR = new Color('#34232a')
export const HEAD_WIDTH = 1.48
export const HEAD_HEIGHT = 1.32

/** 体型对几何的两档缩放：横向宽度与纵向高度 */
export interface BuildShape {
  readonly girth: number
  readonly height: number
}

export const BUILD_SHAPES: Record<VillagerBuild, BuildShape> = {
  slim: { girth: 0.92, height: 1.03 },
  regular: { girth: 1, height: 1 },
  stout: { girth: 1.12, height: 0.96 },
}

/**
 * 运动骨架：每根骨头的名字、父骨与关节位置（父骨局部、绑定姿态）。
 * 部件几何按骨头分组（`villagerModel.ts`），渲染端把骨头摆成关节树再做动作。
 *
 * 比例：脚底 y = 0，髋 0.21、肩 0.375、露发时头顶约 0.59。
 */
export type VillagerBoneName =
  | 'hips'
  | 'chest'
  | 'head'
  | 'eyes'
  | 'armL'
  | 'foreArmL'
  | 'armR'
  | 'foreArmR'
  | 'legL'
  | 'shinL'
  | 'legR'
  | 'shinR'

export interface VillagerBoneSpec {
  readonly name: VillagerBoneName
  readonly parent: VillagerBoneName | null
  /** 关节在父骨局部的位置（绑定姿态） */
  readonly pivot: Vec3
}

export const VILLAGER_BONES: readonly VillagerBoneSpec[] = [
  { name: 'hips', parent: null, pivot: [0, 0.21, 0] },
  { name: 'chest', parent: 'hips', pivot: [0, 0.05, 0] },
  { name: 'head', parent: 'chest', pivot: [0, 0.126, 0] },
  { name: 'eyes', parent: 'head', pivot: [0, 0.061 * HEAD_HEIGHT, 0] },
  { name: 'armL', parent: 'chest', pivot: [0.076, 0.115, 0] },
  { name: 'foreArmL', parent: 'armL', pivot: [0, -0.092, 0] },
  { name: 'armR', parent: 'chest', pivot: [-0.076, 0.115, 0] },
  { name: 'foreArmR', parent: 'armR', pivot: [0, -0.092, 0] },
  { name: 'legL', parent: 'hips', pivot: [0.045, 0, 0] },
  { name: 'shinL', parent: 'legL', pivot: [0, -0.105, 0] },
  { name: 'legR', parent: 'hips', pivot: [-0.045, 0, 0] },
  { name: 'shinR', parent: 'legR', pivot: [0, -0.105, 0] },
]
