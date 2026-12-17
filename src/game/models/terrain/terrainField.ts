/**
 * 游戏地图的地形素材场：每格一层平铺地表 + lite 草叶 / 小花，替代平色填色的「地板感」。
 * 水格（lake / deeplake）铺整格水面，相邻水格连成一片；土岸只长在贴岸的边、
 * 内缘起伏不走直线，三成的浅水格再加石头碎石与两丛水草；水面顶点带波光标记（`waterMix`），不撒草花。
 *
 * 与素材页样张的分工：样张是带台沿的展示块（`tileModel`），这里是平铺的地表 ——
 * 台面压在 y≈0，不挡泥痕 / 地基 / 网格线的层高；草叶花头是 lite 密度，
 * 石地（碎石 / 石板）直接跑样张的整体配方（`pushGravelDetail` / `pushRockyDetail`）。
 * 按行带分批（`BAND_ROWS` 格一带）：带是包围球的单位，镜头转到哪剔到哪；
 * `blocked` 里的格（建筑 / 田地）不撒草，变了只重建受影响的带（`rebuildBand`）。
 *
 * 换季 / 积雪只重算颜色数组（`recolor`），位置与实例矩阵一次建好不动 ——
 * 每根的明度抖动与花瓣色号烤在记录里，石面细节按同一份配方重画颜色，不做几何。
 */
import { BufferGeometry, Color, Float32BufferAttribute, Sphere, Vector3 } from 'three/webgpu'
import { isWaterTerrain, type Terrain } from '@src/game/core/hex/terrain'
import { HEX_CORNERS, tileAt, tileCenter, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { TAU, wobble, type Vec3 } from '@src/game/models/kit/geometry'
import { hash2 } from '@src/game/core/random'
import {
  packBlades,
  packHeads,
  type BladeInstance,
  type HeadInstance,
  type TerrainInstances,
} from '@src/game/models/terrain/bladeModel'
import {
  createTileSway,
  pushGravelDetail,
  pushLakeStones,
  pushRockyDetail,
  pushShoreBand,
  pushWaterTop,
  type TileCtx,
} from '@src/game/models/terrain/tileParts'
import type { TerrainTileColors } from '@src/game/models/terrain/tilePalette'

/** 地表高度：压过填色、落在泥痕（0.004）之下，草叶从它往上长 */
export const FIELD_TOP_Y = 0.002

/** 一带多少行格：包围球按带算，镜头剔除整带 */
const BAND_ROWS = 8

/** 这一格归哪一带：重建找带时按它对号 */
export function bandRowOf(row: number): number {
  return Math.floor(row / BAND_ROWS)
}

/** 草叶 / 花茎的角色：绿草、干草、花茎各吃哪两档色 */
const BLADE_ROLE = { Green: 0, Straw: 1, Stem: 2 } as const
type BladeRole = (typeof BLADE_ROLE)[keyof typeof BLADE_ROLE]

/** 一格的地形素材摆法（lite）：绿草 / 干草 / 花各多少 */
interface FieldScatter {
  readonly green: number
  readonly straw: number
  readonly flowers: number
  readonly height: number
}

/** 每种地形的 lite 摆法：绿格做「草飘动、草上有小花」，石地的碎石 / 石板走样张整体配方 */
const FIELD_SCATTER: Record<Terrain, FieldScatter> = {
  grass: { green: 47, straw: 0, flowers: 5, height: 0.17 },
  meadow: { green: 30, straw: 0, flowers: 8, height: 0.13 },
  forest: { green: 22, straw: 10, flowers: 0, height: 0.1 },
  rocky: { green: 10, straw: 4, flowers: 0, height: 0.08 },
  gravel: { green: 0, straw: 9, flowers: 0, height: 0.07 },
  flat: { green: 12, straw: 6, flowers: 0, height: 0.09 },
  lake: { green: 0, straw: 0, flowers: 0, height: 0 },
  deeplake: { green: 0, straw: 0, flowers: 0, height: 0 },
}

/** 一格的摆位随机流：同一格永远同一片草 */
function tileSeed(seed: number, col: number, row: number): number {
  return Math.floor(hash2(col, row, seed) * 0x7fffffff)
}

/** 浅水的点缀（石头水草）开不开张：按格哈希三成开张，其余纯水面；同 seed 永远同一格同一种 */
const LAKE_DECOR_SALT = 0x9f3a7c15
function lakeDecorOf(cell: TileCoord, seed: number): boolean {
  return hash2(cell.col, cell.row, seed ^ LAKE_DECOR_SALT) < 0.3
}

/** 撒点：格内确定性随机，`index` 分股 */
function scatter(
  seed: number,
  count: number,
  offset: number,
  radius = 0.72,
): { x: number; z: number; yaw: number }[] {
  const out: { x: number; z: number; yaw: number }[] = []
  for (let index = 0; index < count; index++) {
    const angle = wobble(index * 3 + offset, seed) * Math.PI * 2
    const reach = Math.sqrt(wobble(index * 3 + offset + 1, seed)) * radius
    out.push({
      x: Math.cos(angle) * reach,
      z: Math.sin(angle) * reach,
      yaw: wobble(index * 3 + offset + 2, seed) * Math.PI * 2,
    })
  }
  return out
}

/** 一带的几何与实例 */
export interface TerrainFieldBand {
  readonly geometry: BufferGeometry
  readonly blades: TerrainInstances
  readonly heads: TerrainInstances
  /** 非花草叶的条数：花茎排在后面，调显多少花只改 InstancedMesh.count */
  readonly bladeBase: number
  readonly flowerCount: number
}

/** 地表主体色：给格子与地形，回老纯色地板的配色（线性 rgb） */
export type TerrainSurfaceOf = (
  cell: TileCoord,
  terrain: Terrain,
) => readonly [number, number, number]

/** 一格地形素材场：分带几何 + 一份廉价重算颜色的入口 */
export interface TerrainField {
  readonly bands: readonly TerrainFieldBand[]
  /** 这一格归哪一带 */
  bandIndexOf(cell: TileCoord): number
  /**
   * 重算颜色：`which` 选写「当前」还是「换之后」那份（换季淡变两份各写一次）。
   * 只写颜色数组，位置与实例不动；`snow` 是雪量 0~1，往雪色描的份额；
   * `surfaceOf` 给地表主体色（老纯色地板的配色，按格与季节取）。
   */
  recolor(
    which: 'now' | 'next',
    palette: TerrainTileColors,
    snow: number,
    surfaceOf: TerrainSurfaceOf,
  ): void
  /**
   * 重建一带（挡草的格变了）：旧几何就地释放，返回新的一带。
   * 挂在场景里的旧网格由调用方拆，新的一带由调用方挂回去。
   */
  rebuildBand(index: number): TerrainFieldBand
}

/** 建场时记下的摆位配方：重算颜色时按它写回 */
interface BladeRecipe {
  readonly role: BladeRole
  readonly jitter: number
}

interface HeadRecipe {
  readonly petal: number
  readonly jitter: number
}

/** 石面细节的一段：样张整体配方在几何里的哪一段，换季按同一份配方重画颜色 */
interface DetailRecipe {
  readonly from: number
  readonly terrain: Terrain
  readonly seed: number
  /** 水面配方按格取水色（石面只吃色板） */
  readonly cell: TileCoord
  /** 六条边贴不贴岸：土岸按它长 */
  readonly shore: readonly boolean[]
  /** 浅水点缀开不开张：石头水草按它摆 */
  readonly decor: boolean
}

/** 一格六条边贴不贴岸：邻格不是水（含图外）就算岸 */
function shoreFlagsOf(
  cell: TileCoord,
  terrainOf: (coord: TileCoord) => Terrain | undefined,
): boolean[] {
  const at = tileCenter(cell.col, cell.row)
  const flags: boolean[] = []
  for (let edge = 0; edge < 6; edge++) {
    const a = HEX_CORNERS[edge]!
    const b = HEX_CORNERS[(edge + 1) % 6]!
    // 边中点往外一点，落进邻格
    const neighbor = tileAt(at.x + ((a.x + b.x) / 2) * 1.1, at.z + ((a.z + b.z) / 2) * 1.1)
    flags.push(!isWaterTerrain(terrainOf(neighbor)))
  }
  return flags
}

/** 一格水面的整体配方：整格水面 + 沿岸土岸 + 开张的浅水石头；建几何与重算颜色走同一份 */
function pushWaterRecipe(
  ctx: TileCtx,
  shore: readonly boolean[],
  pair: readonly [Color, Color],
  decor: boolean,
): void {
  pushWaterTop(ctx, pair[0], pair[1], FIELD_TOP_Y)
  pushShoreBand(ctx, shore, FIELD_TOP_Y)
  if (decor) pushLakeStones(ctx, FIELD_TOP_Y)
}

interface BandRecipes {
  /** 地表逐顶点：斑驳系数 / 明度抖动 / 属于哪个格 */
  readonly mottle: Float32Array
  readonly jitter: Float32Array
  readonly tileIndex: Uint16Array
  /** 这一带的地表格：`tileIndex` 指它，地表色按它取 */
  readonly tiles: readonly { readonly cell: TileCoord; readonly terrain: Terrain }[]
  readonly blades: readonly BladeRecipe[]
  readonly heads: readonly HeadRecipe[]
  readonly details: readonly DetailRecipe[]
}

/** 打包时颜色还没重算：占位色先填进去，建完立刻 `recolor` 两份 */
const DUMMY = new Color(1, 1, 1)

/** 雪色（线性）：`PALETTE.snow` 同值，展开成常量免得逐顶点建 `Color` */
const SNOW = new Color(0xe8eef2)

/** 雪盖混色：把 (r, g, b) 往雪色按 `weight × snow` 插值，就地写三元组 */
function tintRgb(out: number[], r: number, g: number, b: number, snow: number, weight: number): void {
  const t = snow * weight
  out.push(r + (SNOW.r - r) * t, g + (SNOW.g - g) * t, b + (SNOW.b - b) * t)
}

/** 一格的地表扇面：中心 + 六角，逐顶点记斑驳与抖动（颜色重算时才写） */
function pushSurface(
  positions: number[],
  recipes: { mottle: number[]; jitter: number[]; tiles: number[]; water: number[] },
  center: { x: number; z: number },
  seed: number,
  tileIndex: number,
): void {
  const corners: Vec3[] = []
  for (let corner = 0; corner < 6; corner++) {
    const point = HEX_CORNERS[corner]!
    corners.push([center.x + point.x, FIELD_TOP_Y, center.z + point.z])
  }
  const middle: Vec3 = [center.x, FIELD_TOP_Y, center.z]
  const push = (vertex: Vec3, index: number): void => {
    positions.push(vertex[0], vertex[1], vertex[2])
    recipes.mottle.push(wobble(index + 11, seed))
    recipes.jitter.push(0.97 + wobble(index + 29, seed) * 0.06)
    recipes.tiles.push(tileIndex)
    recipes.water.push(0)
  }
  for (let corner = 0; corner < 6; corner++) {
    const next = (corner + 1) % 6
    push(middle, corner)
    push(corners[corner]!, corner + 3)
    push(corners[next]!, corner + 6)
  }
}

/** 一根草叶（也当花茎）的实例参数：倒幅、风摆与位置都从格内随机流来 */
function bladeRecord(
  at: { x: number; z: number },
  spot: { x: number; z: number; yaw: number },
  height: number,
  widthRoll: number,
  role: BladeRole,
  seed: number,
  index: number,
): BladeInstance {
  const bend = 0.2 + wobble(index + 601, seed) * 0.35
  return {
    x: at.x + spot.x,
    y: FIELD_TOP_Y,
    z: at.z + spot.z,
    yaw: spot.yaw,
    width: (role === BLADE_ROLE.Straw ? 0.012 : 0.014) + widthRoll * 0.008,
    height,
    lean: bend * height,
    phase: spot.yaw,
    amp: (role === BLADE_ROLE.Straw ? 0.012 : 0.02) * (0.7 + wobble(index + 701, seed) * 0.6),
    rate: 1.6 + wobble(index + 801, seed) * 1.3,
    root: DUMMY,
    tip: DUMMY,
  }
}

/** 浅水的水草：两小丛立在水里，同草叶一色、同一条吃风通道 */
function pushReeds(
  at: { x: number; z: number },
  seed: number,
  records: BladeInstance[],
  recipes: BladeRecipe[],
): void {
  for (const [t, center] of scatter(seed, 2, 20, 0.5).entries()) {
    const height = t === 0 ? 0.15 : 0.12
    const count = t === 0 ? 5 : 4
    for (let blade = 0; blade < count; blade++) {
      const index = t * 5 + blade
      const angle = wobble(index + 311, seed) * TAU
      const reach = wobble(index + 312, seed) * 0.05
      const spot = {
        x: center.x + Math.cos(angle) * reach,
        z: center.z + Math.sin(angle) * reach,
        yaw: angle,
      }
      const h = height * (0.7 + wobble(index + 321, seed) * 0.6)
      records.push(bladeRecord(at, spot, h, wobble(index + 411, seed), BLADE_ROLE.Green, seed, index))
      recipes.push({ role: BLADE_ROLE.Green, jitter: 0.94 + wobble(index + 511, seed) * 0.12 })
    }
  }
}

/** 一朵花的风参数：茎与头同一份，摆起来是一体 */
function flowerWind(seed: number, index: number): { phase: number; amp: number; rate: number } {
  return {
    phase: wobble(index + 901, seed) * Math.PI * 2,
    amp: 0.012 + wobble(index + 911, seed) * 0.008,
    rate: 1.7 + wobble(index + 921, seed) * 1.1,
  }
}

/** 一带：位置、实例与重算颜色的配方 */
interface BuiltBand {
  readonly band: TerrainFieldBand
  readonly recipes: BandRecipes
}

function buildBand(
  cells: readonly TileCoord[],
  terrainOf: (coord: TileCoord) => Terrain | undefined,
  options: {
    readonly seed: number
    readonly blocked: () => ReadonlySet<string>
    readonly density: number
    /** 石面细节建几何时的占位色板：颜色反正会被 `recolor` 重写 */
    readonly palette: TerrainTileColors
  },
): BuiltBand {
  const positions: number[] = []
  const mottle: number[] = []
  const jitter: number[] = []
  const tiles: number[] = []
  const water: number[] = []
  const surfaceTiles: { cell: TileCoord; terrain: Terrain }[] = []
  const tileSlot = new Map<string, number>()
  const bladeRecords: BladeInstance[] = []
  const headRecords: HeadInstance[] = []
  const bladeRecipes: BladeRecipe[] = []
  const headRecipes: HeadRecipe[] = []
  const details: DetailRecipe[] = []
  /** 花（茎 + 头）先攒着：按花期随机序排到非花草叶之后 */
  const flowerQueue: {
    readonly rank: number
    readonly stem: BladeInstance
    readonly stemRecipe: BladeRecipe
    readonly head: HeadInstance
    readonly headRecipe: HeadRecipe
  }[] = []
  for (const cell of cells) {
    const terrain = terrainOf(cell)
    if (terrain === undefined) continue
    const at = tileCenter(cell.col, cell.row)
    const seed = tileSeed(options.seed, cell.col, cell.row)
    // 水格不铺平色面、不撒草花：水面走样张整体配方（下面的细节段），开张的浅水格立两丛水草
    if (isWaterTerrain(terrain)) {
      if (terrain === 'lake' && lakeDecorOf(cell, seed)) {
        pushReeds(at, seed, bladeRecords, bladeRecipes)
      }
      continue
    }
    const key = tileKey(cell)
    let slot = tileSlot.get(key)
    if (slot === undefined) {
      slot = surfaceTiles.length
      tileSlot.set(key, slot)
      surfaceTiles.push({ cell, terrain })
    }
    pushSurface(positions, { mottle, jitter, tiles, water }, at, seed, slot)
    if (options.blocked().has(tileKey(cell))) continue
    const recipe = FIELD_SCATTER[terrain]
    const density = options.density
    const height = recipe.height
    for (const [index, spot] of scatter(seed, Math.round(recipe.green * density), 0).entries()) {
      const h = height * (0.65 + wobble(index + 301, seed) * 0.7)
      bladeRecords.push(bladeRecord(at, spot, h, wobble(index + 401, seed), BLADE_ROLE.Green, seed, index))
      bladeRecipes.push({ role: BLADE_ROLE.Green, jitter: 0.94 + wobble(index + 501, seed) * 0.12 })
    }
    // 干草：三根一丛、丛聚一处 —— 逐根均匀撒像撒了一把虚线
    const tufts = Math.max(1, Math.round((recipe.straw * density) / 3))
    for (const [t, center] of scatter(seed, tufts, 60, 0.5).entries()) {
      for (let blade = 0; blade < 3; blade++) {
        const index = t * 3 + blade
        const angle = wobble(index + 311, seed) * TAU
        const reach = wobble(index + 312, seed) * 0.05
        const spot = {
          x: center.x + Math.cos(angle) * reach,
          z: center.z + Math.sin(angle) * reach,
          yaw: angle,
        }
        const h = height * 0.6 * (0.7 + wobble(index + 321, seed) * 0.6)
        bladeRecords.push(bladeRecord(at, spot, h, wobble(index + 411, seed), BLADE_ROLE.Straw, seed, index + 70))
        bladeRecipes.push({ role: BLADE_ROLE.Straw, jitter: 0.94 + wobble(index + 511, seed) * 0.12 })
      }
    }
    for (const [index, spot] of scatter(seed, Math.round(recipe.flowers * density), 120, 0.66).entries()) {
      const h = height * 1.1 * (0.75 + wobble(index + 321, seed) * 0.5)
      const wind = flowerWind(seed, index)
      flowerQueue.push({
        rank: wobble(index * 17 + 53, seed),
        stem: {
          x: at.x + spot.x,
          y: FIELD_TOP_Y,
          z: at.z + spot.z,
          yaw: spot.yaw,
          width: 0.008,
          height: h,
          lean: 0.1 * h,
          phase: wind.phase,
          amp: wind.amp,
          rate: wind.rate,
          root: DUMMY,
          tip: DUMMY,
        },
        stemRecipe: { role: BLADE_ROLE.Stem, jitter: 0.96 + wobble(index + 521, seed) * 0.08 },
        head: {
          x: at.x + spot.x + Math.cos(spot.yaw) * 0.1 * h,
          y: FIELD_TOP_Y + h,
          z: at.z + spot.z + Math.sin(spot.yaw) * 0.1 * h,
          yaw: spot.yaw,
          size: 1,
          phase: wind.phase,
          amp: wind.amp,
          rate: wind.rate,
          petal: DUMMY,
          core: DUMMY,
        },
        headRecipe: { petal: index % 4, jitter: 0.96 + wobble(index + 531, seed) * 0.08 },
      })
    }
  }
  const bladeBase = bladeRecords.length
  flowerQueue.sort((a, b) => a.rank - b.rank)
  for (const flower of flowerQueue) {
    bladeRecords.push(flower.stem)
    bladeRecipes.push(flower.stemRecipe)
    headRecords.push(flower.head)
    headRecipes.push(flower.headRecipe)
  }
  // 石地的碎石 / 石板面与水面：样张的整体配方直接铺（换季 / 积雪按同一份配方重画颜色）
  for (const cell of cells) {
    const terrain = terrainOf(cell)
    if (terrain === undefined) continue
    if (terrain !== 'gravel' && terrain !== 'rocky' && !isWaterTerrain(terrain)) continue
    if (options.blocked().has(tileKey(cell))) continue
    const seed = tileSeed(options.seed, cell.col, cell.row)
    const ctx: TileCtx = {
      positions,
      colors: [],
      sway: createTileSway(),
      waterMix: [],
      blades: [],
      heads: [],
      palette: options.palette,
      surface: [DUMMY, DUMMY],
      seed,
    }
    const from = positions.length / 3
    const shore = isWaterTerrain(terrain) ? shoreFlagsOf(cell, terrainOf) : []
    const decor = terrain === 'lake' && lakeDecorOf(cell, seed)
    if (terrain === 'gravel') pushGravelDetail(ctx)
    else if (terrain === 'rocky') pushRockyDetail(ctx)
    else pushWaterRecipe(ctx, shore, [DUMMY, DUMMY], decor)
    // 配方以格心为原点画，这里按格心平移进世界坐标
    const at = tileCenter(cell.col, cell.row)
    for (let vertex = from; vertex < positions.length / 3; vertex++) {
      positions[vertex * 3] += at.x
      positions[vertex * 3 + 2] += at.z
    }
    details.push({ from, terrain, seed, cell, shore, decor })
    // 水面配方自带波光标记（水面 1、岸与石头 0），石面整段 0 —— 与顶点同序
    water.push(...ctx.waterMix)
  }
  const blades = packBlades(bladeRecords)
  const heads = packHeads(headRecords)
  const geometry = new BufferGeometry().setAttribute(
    'position',
    new Float32BufferAttribute(positions, 3),
  )
  const count = positions.length / 3
  geometry.setAttribute('color', new Float32BufferAttribute(new Float32Array(count * 3), 3))
  geometry.setAttribute('colorNext', new Float32BufferAttribute(new Float32Array(count * 3), 3))
  for (const name of ['swayFlex', 'swayPhase', 'swayAmp', 'swayRate'] as const) {
    geometry.setAttribute(name, new Float32BufferAttribute(new Float32Array(count), 1))
  }
  geometry.setAttribute('waterMix', new Float32BufferAttribute(water, 1))
  // 包围球：一带的格心铺开 + 草高余量。实例网格的包围球共用它 ——
  // 单件几何在原点，不算整带会被镜头整批剔掉
  let cx = 0
  let cz = 0
  for (const cell of cells) {
    const at = tileCenter(cell.col, cell.row)
    cx += at.x
    cz += at.z
  }
  cx /= cells.length
  cz /= cells.length
  let radius = 0
  for (const cell of cells) {
    const at = tileCenter(cell.col, cell.row)
    radius = Math.max(radius, Math.hypot(at.x - cx, at.z - cz))
  }
  radius += 1.6
  geometry.boundingSphere = new Sphere(new Vector3(cx, 0, cz), radius)
  for (const pack of [blades, heads]) {
    pack.geometry.boundingSphere = new Sphere(new Vector3(cx, 0, cz), radius)
  }
  return {
    band: { geometry, blades, heads, bladeBase, flowerCount: flowerQueue.length },
    recipes: {
      mottle: Float32Array.from(mottle),
      jitter: Float32Array.from(jitter),
      tileIndex: Uint16Array.from(tiles),
      tiles: surfaceTiles,
      blades: bladeRecipes,
      heads: headRecipes,
      details,
    },
  }
}

export function buildTerrainField(
  cells: readonly TileCoord[],
  terrainOf: (coord: TileCoord) => Terrain | undefined,
  options: {
    readonly seed: number
    /** 挡草的格：给取值函数，重建一带时读的是当前那份 */
    readonly blocked: () => ReadonlySet<string>
    readonly density: number
    readonly palette: TerrainTileColors
  },
): TerrainField {
  const bands: TerrainFieldBand[] = []
  const allRecipes: BandRecipes[] = []
  const bandCells: TileCoord[][] = []
  /** 行带号 → `bands` 下标：行带有空带时两者对不上，找带走这张表 */
  const bandSlot = new Map<number, number>()
  const byBand = new Map<number, TileCoord[]>()
  for (const cell of cells) {
    const band = bandRowOf(cell.row)
    const list = byBand.get(band)
    if (list === undefined) byBand.set(band, [cell])
    else list.push(cell)
  }
  for (const [band, list] of [...byBand.entries()].sort((a, b) => a[0] - b[0])) {
    const built = buildBand(list, terrainOf, options)
    bandSlot.set(band, bands.length)
    bandCells.push(list)
    bands.push(built.band)
    allRecipes.push(built.recipes)
  }

  const recolor = (
    which: 'now' | 'next',
    palette: TerrainTileColors,
    snow: number,
    surfaceOf: TerrainSurfaceOf,
  ): void => {
    bands.forEach((band, bandIndex) => {
      const recipe = allRecipes[bandIndex]!
      writeSurface(band, which, recipe, palette, snow, surfaceOf)
      writeInstanceColors(which === 'now' ? band.blades.colorsNow : band.blades.colorsNext, band.blades.count, (index, rgb) => {
        const blade = recipe.blades[index]!
        const [root, tip] = bladePairOf(blade.role, palette)
        const jitter = blade.jitter
        tintRgb(rgb.a, root.r * jitter, root.g * jitter, root.b * jitter, snow, 0.25)
        tintRgb(rgb.b, tip.r * jitter, tip.g * jitter, tip.b * jitter, snow, 0.65)
      })
      writeInstanceColors(which === 'now' ? band.heads.colorsNow : band.heads.colorsNext, band.heads.count, (index, rgb) => {
        const head = recipe.heads[index]!
        const petal = palette.petals[head.petal % palette.petals.length]!
        const jitter = head.jitter
        tintRgb(rgb.a, petal.r * jitter, petal.g * jitter, petal.b * jitter, snow, 0.5)
        tintRgb(rgb.b, palette.flowerCore.r, palette.flowerCore.g, palette.flowerCore.b, snow, 0.5)
      })
    })
  }

  return {
    bands,
    bandIndexOf: (cell) => bandSlot.get(bandRowOf(cell.row)) ?? -1,
    recolor,
    rebuildBand(index: number): TerrainFieldBand {
      const old = bands[index]!
      old.geometry.dispose()
      old.blades.geometry.dispose()
      old.heads.geometry.dispose()
      const built = buildBand(bandCells[index] ?? [], terrainOf, options)
      bands[index] = built.band
      allRecipes[index] = built.recipes
      return built.band
    },
  }
}

/** 草叶 / 花茎的角色色 */
function bladePairOf(role: BladeRole, palette: TerrainTileColors): readonly [Color, Color] {
  if (role === BLADE_ROLE.Straw) return [palette.straw, palette.straw]
  if (role === BLADE_ROLE.Stem) return [palette.stem, palette.stem]
  return [palette.blade, palette.bladeTip]
}

/** 写地表色：老纯色地板的主体色 × 斑驳 × 明度抖动 × 雪盖，写进「当前」或「换之后」 */
function writeSurface(
  band: TerrainFieldBand,
  which: 'now' | 'next',
  recipe: BandRecipes,
  palette: TerrainTileColors,
  snow: number,
  surfaceOf: TerrainSurfaceOf,
): void {
  const attribute = (which === 'now'
    ? band.geometry.getAttribute('color')
    : band.geometry.getAttribute('colorNext')) as Float32BufferAttribute
  const out = attribute.array as Float32Array
  const scratch: number[] = []
  for (let vertex = 0; vertex < recipe.mottle.length; vertex++) {
    const tile = recipe.tiles[recipe.tileIndex[vertex]!]!
    const [r, g, b] = surfaceOf(tile.cell, tile.terrain)
    // 斑驳 = 往深里压一点的亮度变化；同格内每顶点各自抖，破大平面的死平
    const shade = (1 - recipe.mottle[vertex]! * 0.07) * recipe.jitter[vertex]!
    scratch.length = 0
    tintRgb(scratch, r * shade, g * shade, b * shade, snow, 0.55)
    out[vertex * 3] = scratch[0]!
    out[vertex * 3 + 1] = scratch[1]!
    out[vertex * 3 + 2] = scratch[2]!
  }
  // 石面细节与水面：按同一份样张配方重画颜色（雪盖走色板自己的 `snow`）
  const detailColors: number[] = []
  for (const detail of recipe.details) {
    const ctx: TileCtx = {
      positions: [],
      colors: detailColors,
      sway: createTileSway(),
      waterMix: [],
      blades: [],
      heads: [],
      palette: { ...palette, snow },
      surface: [DUMMY, DUMMY],
      seed: detail.seed,
    }
    if (detail.terrain === 'gravel') pushGravelDetail(ctx)
    else if (detail.terrain === 'rocky') pushRockyDetail(ctx)
    else {
      const [r, g, b] = surfaceOf(detail.cell, detail.terrain)
      // 水面两档斑驳：主体色 + 压暗一档，与素材页样张同一口径
      pushWaterRecipe(ctx, detail.shore, [
        new Color(r, g, b),
        new Color(r * 0.93, g * 0.93, b * 0.93),
      ], detail.decor)
    }
    out.set(detailColors.splice(0), detail.from * 3)
  }
  attribute.needsUpdate = true
}

/** 写实例色：A/B 交错（根 / 尖 或 花瓣 / 花心），随实例序走 */
function writeInstanceColors(
  buffer: { readonly array: ArrayLike<number>; needsUpdate: boolean },
  count: number,
  at: (index: number, rgb: { a: number[]; b: number[] }) => void,
): void {
  const out = buffer.array as Float32Array
  for (let index = 0; index < count; index++) {
    const rgb = { a: [] as number[], b: [] as number[] }
    at(index, rgb)
    out.set(rgb.a, index * 6)
    out.set(rgb.b, index * 6 + 3)
  }
  buffer.needsUpdate = true
}
