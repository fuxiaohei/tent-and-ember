/**
 * 建筑配色：帆布奶白 + 暖棕木 + 麻绳，赤陶色只作一处点缀。
 * 点缀色（赤陶）别到处撒 —— 一座建筑一处才显得是特意挑过的。
 */
import { Color } from 'three/webgpu'

export const PALETTE = {
  canvas: new Color('#efdfbe'),
  canvasShade: new Color('#dcc79c'),
  canvasDeep: new Color('#c1a678'),
  band: new Color('#c07a5c'),
  trim: new Color('#f7eeda'),
  door: new Color('#5b4636'),
  wood: new Color('#a97c50'),
  woodLight: new Color('#c79a68'),
  woodDark: new Color('#7b5533'),
  bark: new Color('#8b6440'),
  endGrain: new Color('#d9b98a'),
  stone: new Color('#b0a594'),
  stoneDark: new Color('#8a7f70'),
  /** 劈开的石肉：刚断开的新鲜切面，比石皮浅两档 —— 「劈开 / 没劈开」就靠它分 */
  stoneCut: new Color('#d6cbb2'),
  dirt: new Color('#c8b58d'),
  ash: new Color('#7d7466'),
  flame: new Color('#ff7a33'),
  flameLight: new Color('#ffd06b'),
  flag: new Color('#c0654c'),
  flagLight: new Color('#cc6d50'),
  /** 兽骨的角 / 吻部再压深一档：远看骨白也能把角分出来 */
  boneDeep: new Color('#a8875c'),
  /** 商队的小旗：琥珀黄，与默认旗红不同源 */
  pennant: new Color('#e0a63c'),
  /** 琥珀黄的浅一档：旗面两段交替用 */
  pennantLight: new Color('#eec47c'),
  rope: new Color('#8a7350'),
  /** 桶里那点水：比湖面深两档，木桶边上才读得出是水 */
  water: new Color('#7aa8b4'),
  /** 鱼：暖木头堆里唯一的冷色，压在台面上才一眼认得出是渔获 */
  fish: new Color('#5f93ab'),
  smoke: new Color('#ab9f92'),
  /** 鱼背 / 鱼尾：比鱼身深两档 */
  fishDark: new Color('#3f6d85'),
  /** 苗盘里的嫩芽：浅浅的黄绿，只给刚出苗的那一茬 */
  sprout: new Color('#9cbd63'),
  /** 嫩芽的根脚 / 小株：比芽尖深一档 */
  sproutDark: new Color('#7c9a4e'),
  /** 藤筐里的果：种植园收的红果，跟赤陶腰带同一个暖调 */
  fruit: new Color('#c25340'),
  /** 果子的阴面：比果面深两档 */
  fruitDark: new Color('#96392b'),
  /** 莓田的叶：比嫩芽深、比松针黄一点，一眼分得出「苗」与「长成的秧」 */
  crop: new Color('#6c8f4f'),
  /** 叶子背面 / 老叶：比叶面深一档 */
  cropDark: new Color('#52703c'),
  /** 翻过的土：比 `dirt` 深一档，床边靠它分出来 */
  soilDark: new Color('#ab9068'),
  /** 收完开始枯的叶：黄里带一点绿 */
  wither: new Color('#a5904f'),
  /** 半枯的叶丛 / 株心：绿退了一半的黄绿，比叶面钝 */
  cropFading: new Color('#8d9a4d'),
  /** 枯叶的背面 / 落在地上的老叶：比叶面深一档 */
  witherDark: new Color('#7f6c3a'),
} as const

/** 阴影颜色与透明度：比树影略深、略暖（建筑压着一片踩实的土），偏暖褐红不发灰 */
export const BUILDING_SHADOW_COLOR = '#54403a'
export const BUILDING_SHADOW_OPACITY = 0.16

/** 所有立件的落地高度：压在格子面片之上一点，避开 z-fighting */
export const BASE_Y = 0.02
/** 泥地 / 灰烬这类贴地件的层高（低于阴影 0.006、网格线 0.01） */
export const PATCH_Y = 0.004

/** 火光洒在地上那一片光池的颜色 */
export const GLOW_TINT = new Color('#ffa150')
/** 光池压在网格线之上，才像照亮了地面 */
export const GLOW_Y = 0.012
