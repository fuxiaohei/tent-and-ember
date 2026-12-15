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
  /** 积雪：树冠顶 / 石顶 / 矿石顶的雪盖共用一色 */
  snow: new Color('#e8eef2'),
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
  /** 玉米叶：比莓田的叶亮一档的黄绿，两种田摆在一起分得出 */
  cornLeaf: new Color('#7d9c4b'),
  /** 玉米叶背面 / 下层老叶 */
  cornLeafDark: new Color('#5c793c'),
  /** 玉米茎与叶鞘：发黄的浅绿，一竖道就看得出是茎 */
  cornStalk: new Color('#8c9d53'),
  /** 玉米棒：亮黄，一格玉米地里最跳的色 */
  cornCob: new Color('#f6c342'),
  /** 玉米棒尖 / 雄穗：比棒身深一档的赭黄 */
  cornCobDark: new Color('#cf9726'),
  /** 麦穗：比麦秆亮一档的金，一格麦田里最跳的色 */
  wheatEar: new Color('#e8b44e'),
  /** 麦穗底 / 麦穗尖 / 麦芒：比穗身深一档 */
  wheatEarDark: new Color('#b1863a'),
  /** 小麦秆：熟了的麦秆金，收获完的麦茬与麦秸也用它 */
  wheatStalk: new Color('#c9b069'),
  /** 小麦叶：翠一点的黄绿，细长的一条，青麦熟麦都是它 */
  wheatLeaf: new Color('#8bb551'),
  /** 小麦叶背面 / 老叶：比叶面深一档 */
  wheatLeafDark: new Color('#668c3d'),
  /** 菜心：浅绿近白，一格卷心菜里最跳的色 */
  cabbageHead: new Color('#cfe0a2'),
  /** 菜心的包叶缝 / 阴面：比心面深一档 */
  cabbageHeadDark: new Color('#aec47e'),
  /** 卷心菜外叶：深绿，压在菜心底下 */
  cabbageLeaf: new Color('#56853f'),
  /** 卷心菜外叶阴面 / 老叶：比叶面深一档 */
  cabbageLeafDark: new Color('#3f652f'),
  /** 翻过的土：比 `dirt` 深一档，床边靠它分出来 */
  soilDark: new Color('#ab9068'),
  /** 收完开始枯的叶：黄里带一点绿 */
  wither: new Color('#a5904f'),
  /** 枯叶的背面 / 枯掉的株心 / 落在地上的老叶：比叶面深一档 */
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
