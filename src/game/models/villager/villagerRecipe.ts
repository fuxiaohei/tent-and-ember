/**
 * 村民衣着配方：一份种子抽一个村民 —— 体型、肤色、发型发色、帽子、上装、裤鞋、随身物件。
 *
 * 只做「抽哪一套」，不画几何（几何在 `villagerModel.ts`）。
 * 同一种子永远同一套行头：`mulberry32` 的抽取顺序就是字段顺序。
 */
import { mulberry32 } from '@src/game/core/random'
import {
  HAIR_COLORS,
  HAT_COLORS,
  PANTS_COLORS,
  SHIRT_COLORS,
  SHOE_COLORS,
  SKIN_TONES,
  VILLAGER_BUILDS,
  VILLAGER_COATS,
  VILLAGER_FEET,
  VILLAGER_HAIRS,
  VILLAGER_HATS,
  VILLAGER_PACKS,
  type VillagerBuild,
  type VillagerCoat,
  type VillagerFoot,
  type VillagerHair,
  type VillagerHat,
  type VillagerPack,
} from '@src/game/models/villager/villagerStyle'

/** 一个村民的整套行头；颜色都是色板下标（色板在 `villagerStyle.ts`） */
export interface VillagerRecipe {
  readonly seed: number
  readonly build: VillagerBuild
  readonly skin: number
  readonly hair: VillagerHair
  readonly hairColor: number
  readonly hat: VillagerHat
  readonly hatColor: number
  readonly coat: VillagerCoat
  readonly shirt: number
  readonly pants: number
  readonly foot: VillagerFoot
  readonly shoe: number
  readonly pack: VillagerPack
}

const pick = <T>(random: () => number, values: readonly T[]): T =>
  values[Math.floor(random() * values.length)]!

/** 种子 → 一套行头；确定性，可回放 */
export function villagerRecipe(seed: number): VillagerRecipe {
  const random = mulberry32(seed >>> 0)
  const hat = pick(random, VILLAGER_HATS)
  return {
    seed,
    build: pick(random, VILLAGER_BUILDS),
    skin: Math.floor(random() * SKIN_TONES.length),
    hair: pick(random, VILLAGER_HAIRS),
    hairColor: Math.floor(random() * HAIR_COLORS.length),
    hat,
    // bare 的色板是空表：下标恒 0，画的时候不戴帽子、用不上它
    hatColor: Math.floor(random() * HAT_COLORS[hat].length),
    coat: pick(random, VILLAGER_COATS),
    shirt: Math.floor(random() * SHIRT_COLORS.length),
    pants: Math.floor(random() * PANTS_COLORS.length),
    foot: pick(random, VILLAGER_FEET),
    shoe: Math.floor(random() * SHOE_COLORS.length),
    pack: pick(random, VILLAGER_PACKS),
  }
}
