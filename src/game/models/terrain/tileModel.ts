/**
 * 地形素材几何：一格带细节的地表（草叶 / 小花 / 石板 / 碎石 / 苔 / 土块 / 水面）。
 *
 * 一格一块草皮台（`tileParts`），细节立在台面上，按样张 id 各有一份摆法；
 * 随机全部走样张的 `seed`（`wobble` 流），同一份种子永远同一张样张。
 * 吃风件的柔度逐顶点烘进几何，颜色按当季色板烘进顶点色 ——
 * 换季 / 雪盖只重算颜色（`collectTerrainTileColors`），位置与顶点数不变。
 * 只产出 `BufferGeometry`，材质与场景在 `render/`。
 */
import { BufferGeometry, Float32BufferAttribute, type Color } from 'three/webgpu'
import type { TerrainSpecimen, TerrainTileId } from '@src/game/core/hex/specimens'
import { wobble } from '@src/game/models/kit/geometry'
import type { TerrainTileColors } from '@src/game/models/terrain/tilePalette'
import {
  packBlades,
  packHeads,
  type BladeInstance,
  type HeadInstance,
  type TerrainInstances,
} from '@src/game/models/terrain/bladeModel'
import {
  createTileSway,
  pushBlade,
  pushChip,
  pushChipScatter,
  pushFlower,
  pushGravelDetail,
  pushMushroom,
  pushPatch,
  pushRockyDetail,
  pushLakeStones,
  pushTuft,
  pushTurfSlab,
  pushWaterSlab,
  spots,
  type TileCtx,
  type TileSway,
} from '@src/game/models/terrain/tileParts'

/** 一份样张的几何现场：静态件的顶点 + 吃风件的实例记录 */
interface Composed {
  readonly positions: number[]
  readonly colors: number[]
  readonly sway: TileSway
  /** 波光标记：与顶点同序，1 = 水面 */
  readonly waterMix: number[]
  readonly blades: BladeInstance[]
  readonly heads: HeadInstance[]
}

/** 草叶：高矮、倒幅、摆速各自抖开，一片草才不齐步走 */
function scatterBlades(
  ctx: TileCtx,
  count: number,
  height: number,
  spread: number,
  amp: number,
): void {
  for (const [index, spot] of spots(ctx.seed, count, 0.72, 0).entries()) {
    pushBlade(
      ctx,
      spot.x,
      spot.z,
      spot.yaw,
      height * (0.65 + wobble(index + 301, ctx.seed) * spread),
      0.014 + wobble(index + 401, ctx.seed) * 0.008,
      0.2 + wobble(index + 501, ctx.seed) * 0.35,
      ctx.palette.blade,
      ctx.palette.bladeTip,
      spot.yaw,
      amp * (0.7 + wobble(index + 601, ctx.seed) * 0.6),
      1.6 + wobble(index + 701, ctx.seed) * 1.3,
    )
  }
}

/** 小花：五色轮着开，高矮错开 */
function scatterFlowers(
  ctx: TileCtx,
  count: number,
  height: number,
  offset: number,
): void {
  // 按花期随机序排：前面的花开得早，换季只改 count 就能控开几成
  const ranked = spots(ctx.seed, count, 0.72, offset)
    .map((spot) => ({
      spot,
      rank: wobble(Math.round((spot.x + 3) * 97 + (spot.z + 3) * 31) + 53, ctx.seed),
    }))
    .sort((a, b) => a.rank - b.rank)
  for (const [index, { spot }] of ranked.entries()) {
    pushFlower(
      ctx,
      spot.x,
      spot.z,
      spot.yaw,
      height * (0.75 + wobble(index + 801, ctx.seed) * 0.5),
      ctx.palette.petals[index % ctx.palette.petals.length]!,
      ctx.palette.flowerCore,
      spot.yaw,
      0.012 + wobble(index + 901, ctx.seed) * 0.008,
      1.7 + wobble(index + 101, ctx.seed) * 1.1,
    )
  }
}

/** 草地：厚草皮，草叶密、小花疏，几块深色草斑破匀 */
function composeGrass(ctx: TileCtx): void {
  pushTurfSlab(ctx, ctx.surface[0], ctx.surface[1])
  for (const [index, spot] of spots(ctx.seed, 3, 0.55, 40).entries()) {
    pushPatch(ctx, spot.x, spot.z, 0.14 + wobble(index + 131, ctx.seed) * 0.12, ctx.surface[1])
  }
  scatterBlades(ctx, 173, 0.17, 0.7, 0.022)
  scatterFlowers(ctx, 11, 0.19, 60)
  pushChipScatter(ctx, 8, 0.045, 0.03, 80)
}

/** 野花草甸：草短花密，四色花瓣轮着开 */
function composeMeadow(ctx: TileCtx): void {
  pushTurfSlab(ctx, ctx.surface[0], ctx.surface[1])
  for (const [index, spot] of spots(ctx.seed, 3, 0.55, 40).entries()) {
    pushPatch(ctx, spot.x, spot.z, 0.14 + wobble(index + 131, ctx.seed) * 0.12, ctx.surface[1])
  }
  scatterBlades(ctx, 120, 0.11, 0.7, 0.018)
  scatterFlowers(ctx, 21, 0.13, 60)
  pushChipScatter(ctx, 6, 0.04, 0.026, 80)
}

/** 林间地：老地板的深绿打底，苔、蘑菇、松果、枯针与几根草 */
function composeForest(ctx: TileCtx): void {
  pushTurfSlab(ctx, ctx.surface[0], ctx.surface[1])
  for (const [index, spot] of spots(ctx.seed, 6, 0.55, 40).entries()) {
    pushPatch(ctx, spot.x, spot.z, 0.12 + wobble(index + 131, ctx.seed) * 0.1, ctx.palette.moss)
  }
  for (const [index, spot] of spots(ctx.seed, 3, 0.6, 60).entries()) {
    pushMushroom(ctx, spot.x, spot.z, 0.8 + wobble(index + 141, ctx.seed) * 0.6)
  }
  // 松果：干草色的小块，比碎石细长
  for (const [index, spot] of spots(ctx.seed, 10, 0.72, 80).entries()) {
    pushChip(
      ctx,
      spot.x,
      spot.z,
      0.028 + wobble(index + 151, ctx.seed) * 0.022,
      0.02 + wobble(index + 161, ctx.seed) * 0.014,
      ctx.palette.soilDark,
      ctx.palette.straw,
    )
  }
  pushTuft(ctx, 0.32, -0.28, 4, 0.055, ctx.palette.straw, ctx.palette.straw, 0.01)
  pushTuft(ctx, -0.38, 0.24, 4, 0.05, ctx.palette.straw, ctx.palette.straw, 0.01)
  pushTuft(ctx, 0.1, 0.46, 3, 0.05, ctx.palette.straw, ctx.palette.straw, 0.01)
  scatterBlades(ctx, 26, 0.09, 0.6, 0.014)
}

/** 石板地：石缝里露着深色台面，板面一块块凸起，缝里长苔与草 */
function composeRocky(ctx: TileCtx): void {
  pushTurfSlab(ctx, ctx.surface[0], ctx.surface[1])
  pushRockyDetail(ctx)
  scatterBlades(ctx, 22, 0.08, 0.6, 0.012)
}

/** 碎石地：老地板的沙尘底上一层碎石，三块大岩压场，干草点缀 */
function composeGravel(ctx: TileCtx): void {
  pushTurfSlab(ctx, ctx.surface[0], ctx.surface[1])
  pushGravelDetail(ctx)
  for (const [index, spot] of spots(ctx.seed, 3, 0.55, 60).entries()) {
    pushChip(
      ctx,
      spot.x,
      spot.z,
      0.13 + wobble(index + 221, ctx.seed) * 0.08,
      0.08 + wobble(index + 231, ctx.seed) * 0.05,
      ctx.palette.stoneDark,
      ctx.palette.stone,
    )
  }
  for (const spot of spots(ctx.seed, 10, 0.72, 80)) {
    pushTuft(ctx, spot.x, spot.z, 3, 0.07, ctx.palette.straw, ctx.palette.straw, 0.012)
  }
}

/** 平地：老地板的极淡绿打底，草稀、干草与碎石点缀，不铺泥 */
function composeFlat(ctx: TileCtx): void {
  pushTurfSlab(ctx, ctx.surface[0], ctx.surface[1])
  pushChipScatter(ctx, 12, 0.05, 0.034, 60)
  for (const spot of spots(ctx.seed, 10, 0.72, 80)) {
    pushTuft(ctx, spot.x, spot.z, 3, 0.06, ctx.palette.straw, ctx.palette.straw, 0.01)
  }
  scatterBlades(ctx, 15, 0.07, 0.6, 0.012)
}

/** 浅水：水面铺满、贴岸泛白，石头碎石落在浅水里，两丛芦苇吃风 */
function composeLake(ctx: TileCtx): void {
  pushWaterSlab(ctx, ctx.surface[0], ctx.surface[1])
  pushLakeStones(ctx)
  pushTuft(ctx, 0.42, -0.3, 5, 0.15, ctx.palette.blade, ctx.palette.bladeTip, 0.02)
  pushTuft(ctx, -0.36, 0.34, 4, 0.12, ctx.palette.blade, ctx.palette.bladeTip, 0.02)
}

/** 深水：一整片深水面，什么细节都不放 */
function composeDeeplake(ctx: TileCtx): void {
  pushWaterSlab(ctx, ctx.surface[0], ctx.surface[1])
}

/** 每种地形素材的摆法：加一种就是这里多一行 + 一份画法 */
const TERRAIN_TILE_COMPOSERS: Record<TerrainTileId, (ctx: TileCtx) => void> = {
  'grass-tile': composeGrass,
  'meadow-tile': composeMeadow,
  'forest-tile': composeForest,
  'rocky-tile': composeRocky,
  'gravel-tile': composeGravel,
  'flat-tile': composeFlat,
  'lake-tile': composeLake,
  'deeplake-tile': composeDeeplake,
}

/** 画一份样张：静态件的顶点与吃风件的实例记录一起出来（换季重算时位置丢掉） */
function compose(
  specimen: TerrainSpecimen,
  palette: TerrainTileColors,
  surface: readonly [Color, Color],
): Composed {
  const ctx: TileCtx = {
    positions: [],
    colors: [],
    sway: createTileSway(),
    waterMix: [],
    blades: [],
    heads: [],
    palette,
    surface,
    seed: specimen.seed,
  }
  TERRAIN_TILE_COMPOSERS[specimen.id](ctx)
  return ctx
}

/** 一批地形素材几何：静态件挂树材质（换季淡变 + 昼夜色调），草叶花头挂实例材质 */
export interface TerrainTileBatch {
  readonly geometry: BufferGeometry
  /** 换季淡入淡出的两份顶点色：`colors` 是当前显示的，`colorsNext` 是「换之后」 */
  readonly colors: Float32BufferAttribute
  readonly colorsNext: Float32BufferAttribute
  /** 草叶 / 干草 / 花茎与花头：单件几何 × N 实例 */
  readonly blades: TerrainInstances
  readonly heads: TerrainInstances
  /** 非花草叶条数：花茎排在最后，调花期只改 InstancedMesh.count */
  readonly bladeBase: number
  readonly flowerCount: number
}

export function buildTerrainTile(
  specimen: TerrainSpecimen,
  palette: TerrainTileColors,
  surface: readonly [Color, Color],
): TerrainTileBatch {
  const { positions, colors, sway, waterMix, blades, heads } = compose(specimen, palette, surface)
  const geometry = new BufferGeometry().setAttribute(
    'position',
    new Float32BufferAttribute(positions, 3),
  )
  const colorsAttribute = new Float32BufferAttribute(colors, 3)
  const colorsNextAttribute = new Float32BufferAttribute(colors, 3)
  geometry.setAttribute('color', colorsAttribute)
  geometry.setAttribute('colorNext', colorsNextAttribute)
  geometry.setAttribute('swayFlex', new Float32BufferAttribute(sway.flex, 1))
  geometry.setAttribute('swayPhase', new Float32BufferAttribute(sway.phase, 1))
  geometry.setAttribute('swayAmp', new Float32BufferAttribute(sway.amp, 1))
  geometry.setAttribute('swayRate', new Float32BufferAttribute(sway.rate, 1))
  geometry.setAttribute('waterMix', new Float32BufferAttribute(waterMix, 1))
  return {
    geometry,
    colors: colorsAttribute,
    colorsNext: colorsNextAttribute,
    blades: packBlades(blades),
    heads: packHeads(heads),
    bladeBase: blades.length - heads.length,
    flowerCount: heads.length,
  }
}

/** 一份样张换季后的颜色：静态件一份，两组实例各一份（A/B 交错，与实例同序） */
export interface TerrainTileColorSets {
  readonly surface: number[]
  readonly blades: number[]
  readonly heads: number[]
}

/** 一份样张的全部颜色：换季 / 雪盖重算用。位置照画一遍后丢掉，顺序与建几何时一致 */
export function collectTerrainTileColors(
  specimen: TerrainSpecimen,
  palette: TerrainTileColors,
  surface: readonly [Color, Color],
): TerrainTileColorSets {
  const { colors, blades, heads } = compose(specimen, palette, surface)
  return {
    surface: colors,
    blades: blades.flatMap((blade) => [blade.root.r, blade.root.g, blade.root.b, blade.tip.r, blade.tip.g, blade.tip.b]),
    heads: heads.flatMap((head) => [head.petal.r, head.petal.g, head.petal.b, head.core.r, head.core.g, head.core.b]),
  }
}
