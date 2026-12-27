/**
 * 帐篷的调色板：帆布三档、花边与缝边、腰带、麻绳，加上拼布条。
 * 全场默认一套奶白（`TENT_FABRIC`），哪座建筑要自己的色就做一套传进 `pushTent`。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'

/** 帆布上用得着的几档色：剖面、腰带、纹饰、花边都只从这里面取 */
export type TentInk = 'canvas' | 'canvasShade' | 'canvasDeep' | 'trim' | 'band' | 'rope'

export interface TentFabric extends Record<TentInk, Color> {
  /** 彩拼布里那两道跳色：住人三档才有，干活的帐篷只在本色之间轮换 */
  readonly accent: readonly [Color, Color]
  /** 锥面十二块布的配色（由上面几档排出来，别自己填） */
  readonly cloth: readonly Color[]
  /** 干活帐篷的拼布：只在帆布本色三档之间轮换 */
  readonly workCloth: readonly Color[]
}

export interface TentInks {
  readonly canvas: Color
  readonly canvasShade: Color
  readonly canvasDeep: Color
  readonly trim: Color
  readonly band: Color
  readonly rope: Color
  readonly accent?: readonly [Color, Color]
}

/** 把几档色排成一张完整的调色板：拼布条按帆布 / 跳色 / 缝边轮换，远看还是一顶整色的帐篷 */
export function tentFabricOf(inks: TentInks): TentFabric {
  const { canvas, canvasShade, canvasDeep, trim, band, rope } = inks
  const accent = inks.accent ?? [new Color('#e4683c'), new Color('#ffd166')]
  const linen = canvas.clone().lerp(trim, 0.42)
  const fold = canvas.clone().lerp(canvasShade, 0.65)
  const cloth = [canvas, accent[0], fold, linen, accent[1], canvas, fold, accent[0], linen, fold, accent[1], canvas]
  const workCloth = [canvas, canvasShade, linen]
  return { canvas, canvasShade, canvasDeep, trim, band, rope, accent, cloth, workCloth }
}

/** 全场默认：奶白帆布 + 赤陶腰带 + 麻绳，赤陶色只作点缀 */
export const TENT_FABRIC: TentFabric = tentFabricOf({
  canvas: new Color('#fbf0d6'),
  canvasShade: new Color('#ecd09a'),
  canvasDeep: new Color('#cfa86a'),
  trim: new Color('#ffd166'),
  band: new Color('#cc4a2a'),
  rope: PALETTE.rope,
  accent: [new Color('#e4683c'), new Color('#ffd166')],
})
