/**
 * 地形素材的零件画法：草叶、小花、石板、碎石、苔、蘑菇、土块、水面 —— 都是贴在一格地表上的小件。
 *
 * 一格 = 一块切出来的草皮台（`pushTurfSlab`，顶面斑驳、侧壁是泥）或水面台（`pushWaterSlab`），
 * 细节立在台面上。
 * 吃风的件（草叶 / 干草 / 花茎 / 花头）不烘顶点，记成实例（`bladeModel` 的记录）——
 * 单件几何画 N 遍，弯、摆与颜色在材质里走实例属性；不动的件（石板 / 碎石 / 土块 / 苔）
 * 照旧烘顶点、风摆属性整段 0。雪盖不加几何，只把颜色往雪色描（`tint`）。
 */
import type { Color } from 'three/webgpu'
import { HEX_CORNERS } from '@src/game/core/hex/coords'
import { tri, quadSide } from '@src/game/models/kit/light'
import { PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushDisc, pushPebble } from '@src/game/models/kit/primitives'
import { TAU, wobble, type Vec3 } from '@src/game/models/kit/geometry'
import type { TerrainTileColors } from '@src/game/models/terrain/tilePalette'
import type { BladeInstance, HeadInstance } from '@src/game/models/terrain/bladeModel'

/** 草皮台的台面高度：细节都立在它上面，侧壁从它落到 y=0 */
export const TERRAIN_TOP_Y = 0.022

/** 水面沉在台面下的份额：0 = 与台面平，1 = 沉到台底 */
const WATER_CUT = 0.545

/** 一份台面高度对应的水面高度 */
export function waterLevelOf(top: number): number {
  return top * (1 - WATER_CUT)
}

/** 素材页样张的水面高度 */
export const WATER_TOP_Y = waterLevelOf(TERRAIN_TOP_Y)

/** 水面色：底色混一点深档、明度微抖，逐面一份，破大平面的死平 */
function waterMottle(surface: Color, surfaceDeep: Color, seed: number) {
  return (bias: number): Color =>
    surface
      .clone()
      .lerp(surfaceDeep, wobble(bias, seed) * 0.35)
      .multiplyScalar(0.99 + wobble(bias + 9, seed) * 0.03)
}

/** 吃风的那几段顶点：柔度 0 钉死、1 摆最开，逐顶点一份 */
export interface TileSway {
  readonly flex: number[]
  readonly phase: number[]
  readonly amp: number[]
  readonly rate: number[]
}

export function createTileSway(): TileSway {
  return { flex: [], phase: [], amp: [], rate: [] }
}

/** 一个零件的画写现场：数组、实例记录、色板与随机流种子 */
export interface TileCtx {
  readonly positions: number[]
  readonly colors: number[]
  readonly sway: TileSway
  /** 波光标记：1 = 这个顶点是水面（波光只打在水上），不是水面的整段 0 */
  readonly waterMix: number[]
  readonly blades: BladeInstance[]
  readonly heads: HeadInstance[]
  readonly palette: TerrainTileColors
  /** 地表主体色（老纯色地板的配色）：[浅，深] 两档出斑驳，由调用方按地形 / 季节给 */
  readonly surface: readonly [Color, Color]
  readonly seed: number
}

/** 雪盖混色：`weight` 是这个面吃雪的份额（顶面大、侧面小） */
function tint(palette: TerrainTileColors, color: Color, weight: number): Color {
  if (palette.snow <= 0) return color
  return color.clone().lerp(PALETTE.snow, palette.snow * weight)
}

/** 一段不动的顶点：柔度整段 0，跟吃风件共用同一份材质；`water` 是波光标记 */
function pushStill(ctx: TileCtx, from: number, to = ctx.positions.length / 3, water = 0): void {
  for (let vertex = from; vertex < to; vertex++) {
    ctx.sway.flex.push(0)
    ctx.sway.phase.push(0)
    ctx.sway.amp.push(0)
    ctx.sway.rate.push(0)
    ctx.waterMix.push(water)
  }
}

/**
 * 草皮台：外沿是六边形描边同一圈角点，台面两环斑驳，台沿斜面与侧壁是泥。
 * 台面比外沿收一圈（0.93），斜面才看得见厚度。
 */
export function pushTurfSlab(ctx: TileCtx, surface: Color, surfaceDeep: Color): void {
  const from = ctx.positions.length / 3
  const { positions, colors, palette, seed } = ctx
  const top = TERRAIN_TOP_Y
  const edge = top * 0.5
  const mid: Vec3[] = []
  const rim: Vec3[] = []
  const bevel: Vec3[] = []
  const foot: Vec3[] = []
  for (let index = 0; index < 6; index++) {
    const corner = HEX_CORNERS[index]!
    mid.push([corner.x * 0.52, top, corner.z * 0.52])
    rim.push([corner.x * 0.93, top, corner.z * 0.93])
    bevel.push([corner.x, edge, corner.z])
    foot.push([corner.x, 0, corner.z])
  }
  /** 台面色：底色混一点深档、明度微抖，破大平面的死平 */
  const mottle = (bias: number): Color =>
    surface
      .clone()
      .lerp(surfaceDeep, wobble(bias, seed) * 0.4)
      .multiplyScalar(0.98 + wobble(bias + 9, seed) * 0.04)
  const center: Vec3 = [0, top, 0]
  for (let index = 0; index < 6; index++) {
    const next = (index + 1) % 6
    const face = tint(palette, mottle(index), 0.55)
    tri(positions, colors, center, mid[next]!, mid[index]!, face, 1, [0, 1, 0])
    const face2 = tint(palette, mottle(index + 3), 0.55)
    tri(positions, colors, mid[index]!, mid[next]!, rim[next]!, face2, 1, [0, 1, 0])
    tri(positions, colors, mid[index]!, rim[next]!, rim[index]!, face2, 1, [0, 1, 0])
    // 台沿斜面与侧壁：泥色，吃雪比台面少
    quadSide(
      positions,
      colors,
      rim[index]!,
      rim[next]!,
      bevel[next]!,
      bevel[index]!,
      tint(palette, palette.soil, 0.35),
      1,
      [0, 0.5, 0],
    )
    quadSide(
      positions,
      colors,
      bevel[index]!,
      bevel[next]!,
      foot[next]!,
      foot[index]!,
      palette.soilDark,
      1,
      [0, 0.2, 0],
    )
  }
  pushStill(ctx, from)
}

/**
 * 水面台：台沿一圈湿泥坡围着一片沉下去的水面，水色两环斑驳、贴岸一环泛白当浪沫。
 * 水面顶点打波光标记（`waterMix` 1），岸沿 / 侧壁同草皮台的泥色、标记 0。
 */
export function pushWaterSlab(
  ctx: TileCtx,
  surface: Color,
  surfaceDeep: Color,
  top = TERRAIN_TOP_Y,
): void {
  const from = ctx.positions.length / 3
  const { positions, colors, palette, seed } = ctx
  const edge = top * 0.5
  const waterY = waterLevelOf(top)
  const mid: Vec3[] = []
  const water: Vec3[] = []
  const rim: Vec3[] = []
  const bevel: Vec3[] = []
  const foot: Vec3[] = []
  for (let index = 0; index < 6; index++) {
    const corner = HEX_CORNERS[index]!
    mid.push([corner.x * 0.5, waterY, corner.z * 0.5])
    water.push([corner.x * 0.82, waterY, corner.z * 0.82])
    rim.push([corner.x * 0.93, top, corner.z * 0.93])
    bevel.push([corner.x, edge, corner.z])
    foot.push([corner.x, 0, corner.z])
  }
  const mottle = waterMottle(surface, surfaceDeep, seed)
  /** 贴岸浪沫：同一片水色往雪白提一小截，逐块抖开 */
  const foam = surface.clone().lerp(PALETTE.snow, 0.4)
  const wash = (bias: number): Color => mottle(bias).lerp(foam, 0.1 + wobble(bias + 3, seed) * 0.16)
  const center: Vec3 = [0, waterY, 0]
  for (let index = 0; index < 6; index++) {
    const next = (index + 1) % 6
    const face = tint(palette, mottle(index), 0.55)
    tri(positions, colors, center, mid[next]!, mid[index]!, face, 1, [0, 1, 0])
    const face2 = tint(palette, wash(index + 3), 0.45)
    tri(positions, colors, mid[index]!, mid[next]!, water[next]!, face2, 1, [0, 1, 0])
    tri(positions, colors, mid[index]!, water[next]!, water[index]!, face2, 1, [0, 1, 0])
  }
  pushStill(ctx, from, ctx.positions.length / 3, 1)
  const shoreFrom = ctx.positions.length / 3
  for (let index = 0; index < 6; index++) {
    const next = (index + 1) % 6
    // 水缘到台沿的湿泥坡，台沿斜面与泥脚同草皮台
    quadSide(
      positions,
      colors,
      water[index]!,
      water[next]!,
      rim[next]!,
      rim[index]!,
      tint(palette, palette.soilDark, 0.3),
      1,
      [0, 0.5, 0],
    )
    quadSide(
      positions,
      colors,
      rim[index]!,
      rim[next]!,
      bevel[next]!,
      bevel[index]!,
      tint(palette, palette.soil, 0.35),
      1,
      [0, 0.5, 0],
    )
    quadSide(
      positions,
      colors,
      bevel[index]!,
      bevel[next]!,
      foot[next]!,
      foot[index]!,
      palette.soilDark,
      1,
      [0, 0.2, 0],
    )
  }
  pushStill(ctx, shoreFrom)
}

/**
 * 整格水面：铺满六边形的两环斑驳水面，顶点全打波光标记（`waterMix` 1）。
 * 相邻水格同高无缝连成一片；岸线由 `pushShoreBand` 单独画。
 */
export function pushWaterTop(ctx: TileCtx, surface: Color, surfaceDeep: Color, top: number): void {
  const from = ctx.positions.length / 3
  const { positions, colors, palette, seed } = ctx
  const waterY = waterLevelOf(top)
  const mid: Vec3[] = []
  const outer: Vec3[] = []
  for (let index = 0; index < 6; index++) {
    const corner = HEX_CORNERS[index]!
    mid.push([corner.x * 0.5, waterY, corner.z * 0.5])
    outer.push([corner.x, waterY, corner.z])
  }
  const mottle = waterMottle(surface, surfaceDeep, seed)
  const center: Vec3 = [0, waterY, 0]
  for (let index = 0; index < 6; index++) {
    const next = (index + 1) % 6
    tri(positions, colors, center, mid[next]!, mid[index]!, tint(palette, mottle(index), 0.55), 1, [0, 1, 0])
    const face = tint(palette, mottle(index + 3), 0.55)
    tri(positions, colors, mid[index]!, mid[next]!, outer[next]!, face, 1, [0, 1, 0])
    tri(positions, colors, mid[index]!, outer[next]!, outer[index]!, face, 1, [0, 1, 0])
  }
  pushStill(ctx, from, ctx.positions.length / 3, 1)
}

/**
 * 岸边土岸：只在贴岸的边（`shore[edge]`）向内长一条土带，内缘起伏、不走直线。
 * 角上定宽：同格拐弯与跨格续上的两条岸线在交界处对齐成一条，不打结不缺口；
 * 水格之间的边不画，相邻水面连成一片。
 */
export function pushShoreBand(ctx: TileCtx, shore: readonly boolean[], top: number): void {
  const from = ctx.positions.length / 3
  const { positions, colors, palette, seed } = ctx
  const waterY = waterLevelOf(top)
  /** 每条边分几段：内缘按段插值起伏，段间不折锯齿 */
  const SUB = 6
  /** 角上的宽度：定宽，跨格续上的两条岸线靠它对齐 */
  const CORNER_W = 0.08
  const topColor = tint(palette, palette.soil, 0.35)
  const slopeColor = tint(palette, palette.soilDark, 0.3)
  for (let edge = 0; edge < 6; edge++) {
    if (!shore[edge]) continue
    const a = HEX_CORNERS[edge]!
    const b = HEX_CORNERS[(edge + 1) % 6]!
    /** 两股缓坡的鼓包：逐边抖开，内缘逐段插值成一条缓线 */
    const swell = [
      (wobble(edge * 7 + 1, seed) - 0.5) * 0.05,
      (wobble(edge * 7 + 2, seed) - 0.5) * 0.04,
    ]
    const outer: Vec3[] = []
    const inner: Vec3[] = []
    for (let step = 0; step <= SUB; step++) {
      const t = step / SUB
      const x = a.x + (b.x - a.x) * t
      const z = a.z + (b.z - a.z) * t
      const width =
        step === 0 || step === SUB
          ? CORNER_W
          : CORNER_W + Math.sin(t * Math.PI) * swell[0]! + Math.sin(t * Math.PI * 2) * swell[1]!
      const reach = Math.hypot(x, z) || 1
      outer.push([x, top, z])
      inner.push([(x / reach) * (reach - width), top, (z / reach) * (reach - width)])
    }
    for (let step = 0; step < SUB; step++) {
      const o0 = outer[step]!
      const o1 = outer[step + 1]!
      const i0 = inner[step]!
      const i1 = inner[step + 1]!
      // 带顶：外沿贴着格边（与陆地台面平），内缘起伏
      quadSide(positions, colors, o0, o1, i1, i0, topColor, 1, [0, 0.5, 0])
      // 岸坡：内缘落到水面，湿泥色
      const d0: Vec3 = [i0[0], waterY, i0[2]]
      const d1: Vec3 = [i1[0], waterY, i1[2]]
      quadSide(positions, colors, i0, i1, d1, d0, slopeColor, 1, [0, 0.5, 0])
    }
  }
  pushStill(ctx, from)
}

/**
 * 浅水的石头碎石：两块石头冒头、几颗碎石落浅，坐在 `top` 对应的水面上。
 * 深水一块不放；素材页样张与游戏地表共用这一份摆法。
 */
export function pushLakeStones(ctx: TileCtx, top = TERRAIN_TOP_Y): void {
  const y = waterLevelOf(top)
  for (const [index, spot] of spots(ctx.seed, 2, 0.52, 20).entries()) {
    pushChip(
      ctx,
      spot.x,
      spot.z,
      0.08 + wobble(index + 241, ctx.seed) * 0.05,
      0.05 + wobble(index + 251, ctx.seed) * 0.03,
      ctx.palette.stoneDark,
      ctx.palette.stone,
      y,
    )
  }
  pushChipScatter(ctx, 4, 0.045, 0.026, 60, y)
}

/**
 * 一根吃风的草叶（也当花茎用）：根在台面上，朝 `yaw` 倒过去，倒幅是 `bend × 高度`。
 * 只记实例参数，形状与颜色由单件几何与材质重复画 N 遍。
 */
export function pushBlade(
  ctx: TileCtx,
  x: number,
  z: number,
  yaw: number,
  height: number,
  width: number,
  bend: number,
  root: Color,
  tip: Color,
  phase: number,
  amp: number,
  rate: number,
): void {
  ctx.blades.push({
    x,
    y: TERRAIN_TOP_Y,
    z,
    yaw,
    width,
    height,
    lean: bend * height,
    phase,
    amp,
    rate,
    root: tint(ctx.palette, root, 0.25),
    tip: tint(ctx.palette, tip, 0.65),
  })
}

/** 一小丛草 / 干草：同处几根，朝向、高矮各自抖开 */
export function pushTuft(
  ctx: TileCtx,
  x: number,
  z: number,
  count: number,
  height: number,
  root: Color,
  tip: Color,
  amp: number,
): void {
  for (let index = 0; index < count; index++) {
    const angle = wobble(index * 3 + 1, ctx.seed) * TAU
    const reach = wobble(index * 3 + 2, ctx.seed) * 0.05
    pushBlade(
      ctx,
      x + Math.cos(angle) * reach,
      z + Math.sin(angle) * reach,
      angle + wobble(index * 3 + 3, ctx.seed) * 1.4,
      height * (0.7 + wobble(index + 41, ctx.seed) * 0.6),
      0.023,
      0.22 + wobble(index + 57, ctx.seed) * 0.5,
      root,
      tip,
      wobble(index + 77, ctx.seed) * TAU,
      amp,
      1.6 + wobble(index + 91, ctx.seed) * 1.3,
    )
  }
}

/**
 * 一朵小花：细茎顶着一圈花瓣与花心，整朵一起吃风。
 * 茎是一根细草叶，花头一个实例：花瓣吃 A 色、花心吃 B 色，风参数与茎同一份。
 */
export function flowerAt(
  x: number, y: number, z: number, yaw: number, height: number,
  palette: TerrainTileColors, petal: Color,
  wind: { phase: number; amp: number; rate: number },
): { stem: BladeInstance; head: HeadInstance } {
  const lean = 0.1 * height
  return {
    stem: {
      x, y, z, yaw, height, lean, width: 0.012, ...wind,
      root: tint(palette, palette.blade, 0.25),
      tip: tint(palette, palette.blade, 0.65),
    },
    head: {
      x: x + Math.cos(yaw) * lean,
      y: y + height,
      z: z + Math.sin(yaw) * lean,
      yaw,
      size: 0.97 + 0.2 * Math.sin(yaw * 3),
      ...wind,
      petal: tint(palette, petal, 0.5),
      core: tint(palette, palette.flowerCore, 0.5),
    },
  }
}

/** 花茎从草丛中心长出，花期只控制茎与花头。 */
export function grassSpots(seed: number, count: number) {
  return spots(seed, count, 0.69, 0)
}

/** 三片叶从同一处朝外舒展，中心叶高、两侧叶低。样张与地图只差丛数。 */
export function grassBlades(seed: number, count: number, height: number) {
  const blades = []
  for (const [index, spot] of grassSpots(seed, Math.ceil(count / 3)).entries()) {
    const h = height * (0.61 + wobble(index + 301, seed) * 0.64)
    for (const side of [0, -1, 1]) {
      if (blades.length >= count) break
      const roll = wobble(blades.length + 401, seed)
      const yaw = spot.yaw + Math.PI + side * (1.7 + roll * 0.8)
      blades.push({
        x: spot.x + Math.cos(yaw) * 0.012,
        z: spot.z + Math.sin(yaw) * 0.012,
        yaw,
        height: side === 0 ? h : h * (0.58 + roll * 0.31),
        width: (0.026 + roll * 0.019) * Math.min(1, height / 0.112),
        bend: side === 0 ? 0.2 + roll * 0.24 : 0.54 + roll * 0.26,
      })
    }
  }
  return blades
}

/** 一格里撒 `count` 个落点：确定性随机流，都落在台面内切圆里 */
export function spots(
  seed: number,
  count: number,
  radius: number,
  offset: number,
): { x: number; z: number; yaw: number }[] {
  const out: { x: number; z: number; yaw: number }[] = []
  for (let index = 0; index < count; index++) {
    const angle = wobble(index * 3 + offset, seed) * TAU
    const reach = Math.sqrt(wobble(index * 3 + offset + 1, seed)) * radius
    out.push({
      x: Math.cos(angle) * reach,
      z: Math.sin(angle) * reach,
      yaw: wobble(index * 3 + offset + 2, seed) * TAU,
    })
  }
  return out
}

/** 碎石散粒：大小、深浅两色轮着来 */
export function pushChipScatter(
  ctx: TileCtx,
  count: number,
  radius: number,
  height: number,
  offset: number,
  y: number = TERRAIN_TOP_Y,
): void {
  for (const [index, spot] of spots(ctx.seed, count, 0.68, offset).entries()) {
    const dark = index % 2 === 1
    pushChip(
      ctx,
      spot.x,
      spot.z,
      radius * (0.55 + wobble(index + 111, ctx.seed) * 0.9),
      height * (0.5 + wobble(index + 211, ctx.seed) * 1),
      dark ? ctx.palette.stoneDark : ctx.palette.stone,
      dark ? ctx.palette.stone : ctx.palette.stoneDark,
      y,
    )
  }
}

/**
 * 碎石地的碎石面：两三滩碎石滩 —— 滩心石大、滩边渐小渐稀，滩间留空地。
 * 均匀撒满会成「每格一圈」的甜甜圈，铺开全是噪点；碎石压扁嵌地，不摆成骰子块。
 */
export function pushGravelDetail(ctx: TileCtx): void {
  const { seed } = ctx
  // 滩往格子一侧聚：碎石场是一片滩，不是绕着格心的环（道具石碓就坐在格心）
  const base = wobble(305, seed) * TAU
  const patches = 2 + Math.round(wobble(11, seed) * 1.2) // 2~3 滩，格格不一样
  for (let patch = 0; patch < patches; patch++) {
    const angle = base + (wobble(patch * 7 + 301, seed) - 0.5) * 1.3
    const reach = 0.18 + wobble(patch * 7 + 302, seed) * 0.28
    const px = Math.cos(angle) * reach
    const pz = Math.sin(angle) * reach
    const spread = 0.12 + wobble(patch * 7 + 303, seed) * 0.1
    const count = 7 + Math.round(wobble(patch * 7 + 304, seed) * 5)
    for (const [index, chip] of spots(seed, count, spread, 320 + patch * 60).entries()) {
      // 滩心石大、滩边石小：一颗滩心当锚，边上碎砾渐收
      const tide = Math.min(Math.hypot(chip.x, chip.z) / spread, 1)
      const size = (0.085 - tide * 0.05) * (0.65 + wobble(index + 331, seed) * 0.7)
      const dark = (index + patch) % 2 === 1
      pushChip(
        ctx,
        px + chip.x,
        pz + chip.z,
        size,
        size * 0.42,
        dark ? ctx.palette.stoneDark : ctx.palette.stone,
        dark ? ctx.palette.stone : ctx.palette.stoneDark,
      )
    }
  }
  // 滩外孤砾破边：滩与滩之间的空地不空得死板
  for (const [index, spot] of spots(seed, 4, 0.62, 380).entries()) {
    pushChip(
      ctx,
      spot.x,
      spot.z,
      0.022 + wobble(index + 341, seed) * 0.018,
      0.012,
      ctx.palette.stoneDark,
      ctx.palette.stone,
    )
  }
}

/** 石板地的石面：中心一块 + 一圈 + 外圈小石板 + 缝里苔与碎石（样张「石板地」的整体配方） */
/**
 * 石板地的石面：两三摊石板滩 —— 滩心大板当锚、滩边小板渐散，缝里苔与碎石。
 * 不摆同心花环（中心板 + 环 + 外环）：单格好看，铺开全是同一个图案。
 */
export function pushRockyDetail(ctx: TileCtx): void {
  const { seed } = ctx
  const patches = 2 + Math.round(wobble(21, seed) * 1.2)
  for (let patch = 0; patch < patches; patch++) {
    const angle = wobble(patch * 7 + 401, seed) * TAU
    const reach = 0.12 + wobble(patch * 7 + 402, seed) * 0.26
    const px = Math.cos(angle) * reach
    const pz = Math.sin(angle) * reach
    const spread = 0.14 + wobble(patch * 7 + 403, seed) * 0.1
    const count = 3 + Math.round(wobble(patch * 7 + 404, seed) * 2)
    for (const [index, plate] of spots(seed, count, spread, 420 + patch * 60).entries()) {
      // 滩心大板、滩边小板：石板滩的骨架，不摆环
      const tide = Math.min(Math.hypot(plate.x, plate.z) / spread, 1)
      const size = (0.3 - tide * 0.16) * (0.7 + wobble(index + 431, seed) * 0.6)
      pushPlate(
        ctx,
        px + plate.x,
        pz + plate.z,
        size,
        6 + (index % 3),
        plate.yaw,
        0.006 + wobble(index + 441, seed) * 0.012,
        ctx.palette.stone,
        ctx.palette.stoneDark,
      )
    }
  }
  for (const [index, spot] of spots(seed, 4, 0.62, 460).entries()) {
    pushPatch(ctx, spot.x, spot.z, 0.07 + wobble(index + 451, seed) * 0.07, ctx.palette.moss)
  }
  pushChipScatter(ctx, 6, 0.04, 0.028, 80)
}

/**
 * 一块碎石 / 土块：两圈收顶的小石块，顶面亮、侧面深。
 * 大小件都走它 —— 碎石散粒、泥地土块、松果都是它换个颜色尺寸。
 */
export function pushChip(
  ctx: TileCtx,
  x: number,
  z: number,
  radius: number,
  height: number,
  side: Color,
  top: Color,
  y: number = TERRAIN_TOP_Y,
): void {
  const from = ctx.positions.length / 3
  const { positions, colors, palette } = ctx
  // 每块按自己的位置换一股随机流：形状各不相同，同一位置永远同一块
  const piece = ctx.seed + Math.round((x + 3) * 613 + (z + 3) * 389)
  const bottom: Vec3[] = []
  const shoulder: Vec3[] = []
  for (let index = 0; index < 6; index++) {
    // 角度与半径都抖：一圈下来不是正六边形，才像碎石 / 土块
    const angle = (index / 6) * TAU + wobble(index + 17, piece) * 0.9
    const r = radius * (0.72 + wobble(index + 3, piece) * 0.5)
    bottom.push([x + Math.cos(angle) * r, y, z + Math.sin(angle) * r])
    shoulder.push([x + Math.cos(angle) * r * 0.82, y + height * 0.55, z + Math.sin(angle) * r * 0.82])
  }
  const apex: Vec3 = [
    x + (wobble(41, piece) - 0.5) * radius * 0.5,
    y + height,
    z + (wobble(43, piece) - 0.5) * radius * 0.5,
  ]
  const sideColor = tint(palette, side, 0.25)
  const topColor = tint(palette, top, 0.7)
  for (let index = 0; index < 6; index++) {
    const next = (index + 1) % 6
    const hint: Vec3 = [(bottom[index]![0] - x) / radius, 0.5, (bottom[index]![2] - z) / radius]
    quadSide(
      positions,
      colors,
      bottom[index]!,
      bottom[next]!,
      shoulder[next]!,
      shoulder[index]!,
      sideColor,
      1,
      hint,
    )
    tri(positions, colors, shoulder[index]!, shoulder[next]!, apex, topColor, 1.06, [0, 1, 0])
  }
  pushStill(ctx, from)
}

/**
 * 一块石板：台面上凸起的不规则多边形石面，四周一圈断面。
 * 板与板之间留缝，缝里露出的台面就是石缝。
 */
export function pushPlate(
  ctx: TileCtx,
  x: number,
  z: number,
  radius: number,
  sides: number,
  yaw: number,
  lift: number,
  top: Color,
  side: Color,
): void {
  const from = ctx.positions.length / 3
  const { positions, colors, palette } = ctx
  // 每块石板按自己的位置换一股随机流：轮廓各不相同，同一位置永远同一块
  const piece = ctx.seed + Math.round((x + 3) * 557 + (z + 3) * 353)
  const ring: Vec3[] = []
  for (let index = 0; index < sides; index++) {
    const angle = yaw + (index / sides) * TAU
    const r = radius * (0.78 + wobble(index + piece, piece) * 0.44)
    ring.push([
      x + Math.cos(angle) * r,
      TERRAIN_TOP_Y + lift + wobble(index + 21, piece) * 0.002,
      z + Math.sin(angle) * r,
    ])
  }
  const crown: Vec3 = [x, TERRAIN_TOP_Y + lift + 0.003, z]
  const topColor = tint(palette, top, 0.65)
  const sideColor = tint(palette, side, 0.2)
  for (let index = 0; index < sides; index++) {
    const next = (index + 1) % sides
    tri(
      positions,
      colors,
      crown,
      ring[next]!,
      ring[index]!,
      topColor,
      1 + wobble(index + 5, piece) * 0.12,
      [0, 1, 0],
    )
    const foot: Vec3 = [ring[index]![0], TERRAIN_TOP_Y, ring[index]![2]]
    const footNext: Vec3 = [ring[next]![0], TERRAIN_TOP_Y, ring[next]![2]]
    quadSide(positions, colors, foot, footNext, ring[next]!, ring[index]!, sideColor, 1, [0, 0.3, 0])
  }
  pushStill(ctx, from)
}

/** 一小片贴地圆斑：苔、深色草斑都走它，比台面亮 / 暗一档才分得出来 */
export function pushPatch(ctx: TileCtx, x: number, z: number, radius: number, color: Color): void {
  const from = ctx.positions.length / 3
  pushDisc(
    ctx.positions,
    ctx.colors,
    x,
    z,
    radius,
    7,
    TERRAIN_TOP_Y + 0.002,
    tint(ctx.palette, color, 0.45),
    1,
    ctx.seed,
  )
  pushStill(ctx, from)
}

/** 一块土块：圆滚的土蛋（`pushPebble`），泥地踩出来的那种，不是带断面的碎石 */
export function pushClod(
  ctx: TileCtx,
  x: number,
  z: number,
  radius: number,
  height: number,
  color: Color,
): void {
  const from = ctx.positions.length / 3
  pushPebble(ctx.positions, ctx.colors, x, z, radius, height, tint(ctx.palette, color, 0.35), TERRAIN_TOP_Y)
  pushStill(ctx, from)
}

/** 一朵蘑菇：细柄顶一顶小伞 */
export function pushMushroom(ctx: TileCtx, x: number, z: number, scale: number): void {
  const from = ctx.positions.length / 3
  const { positions, colors, palette } = ctx
  const height = 0.07 * scale
  pushBeam(
    positions,
    colors,
    [x, TERRAIN_TOP_Y, z],
    [x, TERRAIN_TOP_Y + height, z],
    0.013 * scale,
    tint(palette, palette.stem, 0.3),
    5,
  )
  pushStill(ctx, from)
  pushChip(
    ctx,
    x,
    z,
    0.055 * scale,
    0.03 * scale,
    palette.cap.clone().multiplyScalar(0.82),
    palette.cap,
    TERRAIN_TOP_Y + height * 0.86,
  )
}
