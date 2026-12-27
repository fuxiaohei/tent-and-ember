/**
 * 头像要用的几个颜色：同一个种子先按 `villagerRecipe` 抽一套行头，再把色板下标换成 CSS 色值。
 *
 * 与场景里那个小人共用一份配方和色板，换行头时头像跟着变。
 */
import type { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import { villagerRecipe } from '@src/game/models/villager/villagerRecipe'
import {
  BLUSH,
  BUILD_SHAPES,
  HAIR_COLORS,
  HAT_COLORS,
  SHIRT_COLORS,
  SKIN_TONES,
  type VillagerCoat,
  type VillagerHair,
  type VillagerHat,
} from '@src/game/models/villager/villagerStyle'

/** 色板按 sRGB 存，取回来与写进去一致 */
const cssColorOf = (color: Color): string => `#${color.getHexString()}`

/** 一个村民的半身像要用的颜色与体型；颜色都是 `#rrggbb` */
export interface VillagerSwatch {
  readonly skin: string
  readonly hair: string
  readonly hairKind: VillagerHair
  readonly shirt: string
  readonly coat: VillagerCoat
  readonly hat: VillagerHat
  /** 不戴帽子（`bare`）时为 null */
  readonly hatColor: string | null
  /** 补丁 / 围裙 / 下摆卷边：与三维模型同一个布边色 */
  readonly trim: string
  readonly blush: string
  /** 体型横向缩放：头像肩线跟着胖瘦走 */
  readonly girth: number
}

export function villagerSwatch(seed: number): VillagerSwatch {
  const recipe = villagerRecipe(seed)
  return {
    skin: cssColorOf(SKIN_TONES[recipe.skin]!),
    hair: cssColorOf(HAIR_COLORS[recipe.hairColor]!),
    hairKind: recipe.hair,
    shirt: cssColorOf(SHIRT_COLORS[recipe.shirt]!),
    coat: recipe.coat,
    hat: recipe.hat,
    hatColor: recipe.hat === 'bare' ? null : cssColorOf(HAT_COLORS[recipe.hat][recipe.hatColor]!),
    trim: cssColorOf(PALETTE.canvasShade),
    blush: cssColorOf(BLUSH),
    girth: BUILD_SHAPES[recipe.build].girth,
  }
}
