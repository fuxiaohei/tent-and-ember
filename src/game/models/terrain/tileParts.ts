/**
 * 地形素材的零件画法：草叶、小花、石板、碎石、苔、蘑菇、土块 —— 都是贴在一格地表上的小件。
 *
 * 一格 = 一块切出来的草皮台（`pushTurfSlab`，顶面斑驳、侧壁是泥），细节立在台面上。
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
  readonly blades: BladeInstance[]
  readonly heads: HeadInstance[]
  readonly palette: TerrainTileColors
  readonly seed: number
}

/** 雪盖混色：`weight` 是这个面吃雪的份额（顶面大、侧面小） */
function tint(palette: TerrainTileColors, color: Color, weight: number): Color {
  if (palette.snow <= 0) return color
  return color.clone().lerp(PALETTE.snow, palette.snow * weight)
}

/** 一段不动的顶点：柔度整段 0，跟吃风件共用同一份材质 */
function pushStill(ctx: TileCtx, from: number, to = ctx.positions.length / 3): void {
  for (let vertex = from; vertex < to; vertex++) {
    ctx.sway.flex.push(0)
    ctx.sway.phase.push(0)
    ctx.sway.amp.push(0)
    ctx.sway.rate.push(0)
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
      0.014,
      0.18 + wobble(index + 57, ctx.seed) * 0.5,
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
export function pushFlower(
  ctx: TileCtx,
  x: number,
  z: number,
  yaw: number,
  height: number,
  petal: Color,
  core: Color,
  phase: number,
  amp: number,
  rate: number,
): void {
  const { palette } = ctx
  const lean = 0.1 * height
  pushBlade(ctx, x, z, yaw, height, 0.008, 0.1, palette.stem, palette.stem, phase, amp, rate)
  ctx.heads.push({
    x: x + Math.cos(yaw) * lean,
    y: TERRAIN_TOP_Y + height,
    z: z + Math.sin(yaw) * lean,
    yaw,
    size: 1,
    phase,
    amp,
    rate,
    petal: tint(palette, petal, 0.5),
    core: tint(palette, core, 0.5),
  })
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
