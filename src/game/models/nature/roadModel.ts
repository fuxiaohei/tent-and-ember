/**
 * 土路：把一段段路画成一串断开的泥痕。
 *
 * 每段的落点从格心偏一点，每片泥痕再各自错开、转一点角度 —— 一条路就自己弯起来，
 * 不沿格心拉直线。穿过院子时泥痕收在院子外，由建筑挡着；几条路碰头的格子
 * 中间只铺一块泥，各条路停在它边上 —— 不然几组泥痕叠在一起，看着像铺了两遍。
 * 所有偏移只由格子与地图种子决定，重画不会换样子。
 *
 * 只产出几何，不碰材质与场景。
 */
import { BufferGeometry, Float32BufferAttribute, type Color } from 'three/webgpu'
import { tileCenter, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { linkKey, type RoadLink } from '@src/game/core/hex/roads'
import { hashUnit, mixSeed } from '@src/game/core/random'
import { tri } from '@src/game/models/kit/light'
import { PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import { TAU, type Vec3 } from '@src/game/models/kit/geometry'

/** 路面层高：压在格子面片之上、院子里的泥地与树影之下 */
const ROAD_Y = PATCH_Y - 0.002
/** 路格落点最多离格心多远：路线在这儿打弯，不贴着格心拉直线 */
const NODE_OFFSET = 0.28
/** 离建筑格心多远才开始铺：院子的边就在这一圈 */
const YARD_EDGE = 0.9
/** 离三岔口多远才开始铺：中间那块泥只铺一次 */
const JUNCTION_EDGE = 0.5
/** 一片泥痕的长 / 宽；同一段路上长短不定 */
const DASH_LENGTH: readonly [number, number] = [0.14, 0.34]
const DASH_WIDTH: readonly [number, number] = [0.13, 0.26]
/** 泥痕沿路两侧错开、各自转角：同一段路上不排成一条虚线 */
const DASH_OFFSET = 0.12
const DASH_SKEW = 0.18
/** 两片泥痕之间的平均间距：决定一段路上撒几片 */
const DASH_PITCH = 0.32
/** 短于这个长度就不撒：两座院子挨着时中间不剩路 */
const DASH_MIN_SPAN = 0.3
/** 一片泥痕的边数：椭圆轮廓再逐角收缩，圆乎乎的一块泥 */
const DASH_SIDES = 10
/** 深浅浮动：一片片深浅不一 */
const DASH_SHADE: readonly [number, number] = [0.92, 1.06]
/** 三岔口中间那块泥的大小 */
const JUNCTION_LENGTH = 0.3
const JUNCTION_WIDTH = 0.26
/** 石板路三岔口中间那块石板的大小 */
const STONE_JUNCTION_LENGTH = 0.42
const STONE_JUNCTION_WIDTH = 0.38

/** 路面落点：格心偏一点 */
interface RoadNode {
  readonly x: number
  readonly z: number
}

function rangeAt(range: readonly [number, number], unit: number): number {
  return range[0] + (range[1] - range[0]) * unit
}

/** 落点：普通格子偏一点，院子与三岔口正对格心（边上要按距离收） */
function nodeOf(coord: TileCoord, fixedKeys: ReadonlySet<string>, seed: number): RoadNode {
  const center = tileCenter(coord.col, coord.row)
  if (fixedKeys.has(tileKey(coord))) return center
  const salt = mixSeed(seed, coord.col, coord.row)
  const angle = hashUnit(salt, 1) * Math.PI * 2
  const radius = NODE_OFFSET * (0.25 + 0.75 * hashUnit(salt, 2))
  return { x: center.x + Math.cos(angle) * radius, z: center.z + Math.sin(angle) * radius }
}

/** 一片泥痕：以 (cx, cz) 为心、`ux/uz` 为沿路方向的椭圆 */
function pushDash(
  positions: number[],
  colors: number[],
  cx: number,
  cz: number,
  ux: number,
  uz: number,
  halfLength: number,
  halfWidth: number,
  skew: number,
  base: Color,
  shade: number,
  salt: number,
  jitter: number,
): void {
  const cos = Math.cos(skew)
  const sin = Math.sin(skew)
  // 这一片自己的轴：沿路方向转一点，再铺开宽度
  const ax = ux * cos - uz * sin
  const az = ux * sin + uz * cos
  const bx = -az
  const bz = ax
  const center: Vec3 = [cx, ROAD_Y, cz]
  const rim: Vec3[] = []
  for (let side = 0; side < DASH_SIDES; side++) {
    const angle = (side / DASH_SIDES) * TAU
    // 每个角各自收缩：轮廓不齐，才像踩出来的一块
    const rake = 0.72 + 0.28 * hashUnit(salt, jitter + side)
    const lengthSide = Math.cos(angle) * halfLength * rake
    const widthSide = Math.sin(angle) * halfWidth * rake
    rim.push([
      cx + ax * lengthSide + bx * widthSide,
      ROAD_Y,
      cz + az * lengthSide + bz * widthSide,
    ])
  }
  for (let side = 0; side < DASH_SIDES; side++) {
    const next = rim[(side + 1) % DASH_SIDES]!
    tri(positions, colors, center, rim[side]!, next, base, shade, [0, 1, 0])
  }
}

/** 一片方形石板：沿路方向从 (x0,z0) 到 (x1,z1)，法线方向各铺 halfWidth */
function pushQuad(
  positions: number[],
  colors: number[],
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  nx: number,
  nz: number,
  halfWidth: number,
  base: Color,
  shade: number,
): void {
  const a: Vec3 = [x0 + nx * halfWidth, ROAD_Y, z0 + nz * halfWidth]
  const b: Vec3 = [x1 + nx * halfWidth, ROAD_Y, z1 + nz * halfWidth]
  const c: Vec3 = [x1 - nx * halfWidth, ROAD_Y, z1 - nz * halfWidth]
  const d: Vec3 = [x0 - nx * halfWidth, ROAD_Y, z0 - nz * halfWidth]
  tri(positions, colors, a, b, c, base, shade, [0, 1, 0])
  tri(positions, colors, a, c, d, base, shade, [0, 1, 0])
}

/** 一段路：按两格间距定片数，两头的院子 / 三岔口收一截，每片的形状都各自掷 */
function pushLink(
  positions: number[],
  colors: number[],
  link: RoadLink,
  context: {
    readonly yards: ReadonlySet<string>
    readonly degrees: ReadonlyMap<string, number>
    readonly fixedKeys: ReadonlySet<string>
    readonly seed: number
    readonly stone: boolean
  },
): void {
  const { yards, degrees, fixedKeys, seed, stone } = context
  const fromKey = tileKey(link.from)
  const toKey = tileKey(link.to)
  const a = nodeOf(link.from, fixedKeys, seed)
  const b = nodeOf(link.to, fixedKeys, seed)
  const dx = b.x - a.x
  const dz = b.z - a.z
  const length = Math.hypot(dx, dz)
  if (!(length > 0)) return
  const ux = dx / length
  const uz = dz / length
  // 路的法线：泥痕往两侧错开用
  const nx = -uz
  const nz = ux
  const start = Math.max(
    yards.has(fromKey) ? YARD_EDGE : 0,
    (degrees.get(fromKey) ?? 0) > 2 ? JUNCTION_EDGE : 0,
  )
  const end =
    length -
    Math.max(
      yards.has(toKey) ? YARD_EDGE : 0,
      (degrees.get(toKey) ?? 0) > 2 ? JUNCTION_EDGE : 0,
    )
  const span = end - start
  if (!(span > DASH_MIN_SPAN)) return
  const salt = mixSeed(seed, link.from.col, link.from.row, link.to.col, link.to.row)
  if (stone) {
    // 石板路：沿路线铺一条连续石带，外沿压深一档、内部切成一块块石板
    const startX = a.x + ux * start
    const startZ = a.z + uz * start
    const endX = a.x + ux * end
    const endZ = a.z + uz * end
    pushQuad(positions, colors, startX, startZ, endX, endZ, nx, nz, 0.17, PALETTE.stoneDark, 0.94)
    const count = Math.max(1, Math.round(span / 0.24))
    const pitch = span / count
    for (let index = 0; index < count; index++) {
      const from = start + pitch * index + 0.015
      const to = start + pitch * (index + 1) - 0.015
      const toneRoll = hashUnit(salt, 71 + index * 7)
      const base = toneRoll < 0.34 ? PALETTE.stoneCut : toneRoll < 0.68 ? PALETTE.stone : PALETTE.stoneDark
      const shade = rangeAt([0.9, 1.08], hashUnit(salt, 72 + index * 7))
      const x0 = a.x + ux * from
      const z0 = a.z + uz * from
      const x1 = a.x + ux * to
      const z1 = a.z + uz * to
      pushQuad(
        positions,
        colors,
        x0,
        z0,
        x1,
        z1,
        nx,
        nz,
        0.125 - Math.abs(hashUnit(salt, 73 + index * 7) - 0.5) * 0.02,
        base,
        shade,
      )
    }
    return
  }
  const count = Math.max(1, Math.round(span / DASH_PITCH))
  const pitch = span / count

  for (let index = 0; index < count; index++) {
    const order = index * 16
    const along = start + pitch * (index + 0.5 + (hashUnit(salt, 10 + order) - 0.5) * 0.16)
    const across = (hashUnit(salt, 11 + order) - 0.5) * 2 * DASH_OFFSET
    const halfLength = Math.min(
      rangeAt(DASH_LENGTH, hashUnit(salt, 12 + order)) / 2,
      pitch * 0.42,
    )
    pushDash(
      positions,
      colors,
      a.x + ux * along + nx * across,
      a.z + uz * along + nz * across,
      ux,
      uz,
      halfLength,
      rangeAt(DASH_WIDTH, hashUnit(salt, 13 + order)) / 2,
      (hashUnit(salt, 14 + order) - 0.5) * 2 * DASH_SKEW,
      PALETTE.dirt,
      rangeAt(DASH_SHADE, hashUnit(salt, 15 + order)),
      salt,
      30 + order,
    )
  }
}

/** 三岔口中间那一块：几条路都停这儿，只铺一次 */
function pushJunction(
  positions: number[],
  colors: number[],
  coord: TileCoord,
  roads: readonly RoadLink[],
  seed: number,
  stone: boolean,
): void {
  const key = tileKey(coord)
  const center = tileCenter(coord.col, coord.row)
  // 朝向取连着它的几条路的平均方向
  let dx = 0
  let dz = 0
  for (const link of roads) {
    const fromKey = tileKey(link.from)
    const toKey = tileKey(link.to)
    const other = fromKey === key ? link.to : toKey === key ? link.from : null
    if (other === null) continue
    const point = tileCenter(other.col, other.row)
    dx += point.x - center.x
    dz += point.z - center.z
  }
  const length = Math.hypot(dx, dz)
  const salt = mixSeed(seed, coord.col, coord.row)
  if (stone) {
    const ux = length > 0 ? dx / length : 1
    const uz = length > 0 ? dz / length : 0
    pushDash(
      positions,
      colors,
      center.x,
      center.z,
      ux,
      uz,
      STONE_JUNCTION_LENGTH / 2,
      STONE_JUNCTION_WIDTH / 2,
      (hashUnit(salt, 7) - 0.5) * 2 * DASH_SKEW * 0.3,
      PALETTE.stoneDark,
      0.94,
      salt,
      60,
    )
    pushDash(
      positions,
      colors,
      center.x,
      center.z,
      ux,
      uz,
      STONE_JUNCTION_LENGTH / 2 - 0.045,
      STONE_JUNCTION_WIDTH / 2 - 0.045,
      (hashUnit(salt, 7) - 0.5) * 2 * DASH_SKEW * 0.3,
      hashUnit(salt, 9) < 0.5 ? PALETTE.stone : PALETTE.stoneCut,
      rangeAt([0.92, 1.04], hashUnit(salt, 8)),
      salt,
      90,
    )
    return
  }
  pushDash(
    positions,
    colors,
    center.x,
    center.z,
    length > 0 ? dx / length : 1,
    length > 0 ? dz / length : 0,
    JUNCTION_LENGTH / 2,
    JUNCTION_WIDTH / 2,
    (hashUnit(salt, 7) - 0.5) * 2 * DASH_SKEW,
    PALETTE.dirt,
    rangeAt(DASH_SHADE, hashUnit(salt, 8)),
    salt,
    60,
  )
}

/** 每格连了几段路 */
function degreesOf(roads: readonly RoadLink[]): Map<string, number> {
  const degrees = new Map<string, number>()
  for (const link of roads) {
    for (const coord of [link.from, link.to]) {
      const key = tileKey(coord)
      degrees.set(key, (degrees.get(key) ?? 0) + 1)
    }
  }
  return degrees
}

/**
 * 一组路段 → 一份贴地几何。
 * `yards` 是有建筑的格：泥痕在院子边界上停住，从建筑后面过去。
 * 同一段只画一次，重复的路段不会叠两层踩出 z-fighting。
 */
export function buildRoadBatch(
  roads: readonly RoadLink[],
  yards: readonly TileCoord[],
  seed: number,
  stone = false,
): BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const yardKeys = new Set(yards.map(tileKey))
  const degrees = degreesOf(roads)
  /** 落在格心上的格子：院子与三岔口 */
  const fixedKeys = new Set<string>(yardKeys)
  for (const key of degrees.keys()) {
    if ((degrees.get(key) ?? 0) > 2) fixedKeys.add(key)
  }

  const drawn = new Set<string>()
  for (const link of roads) {
    const key = linkKey(link)
    if (drawn.has(key)) continue
    drawn.add(key)
    pushLink(positions, colors, link, { yards: yardKeys, degrees, fixedKeys, seed, stone })
  }

  const tiles = new Map<string, TileCoord>()
  for (const link of roads) {
    tiles.set(tileKey(link.from), link.from)
    tiles.set(tileKey(link.to), link.to)
  }
  for (const [key, coord] of tiles) {
    const degree = degrees.get(key) ?? 0
    if (degree < 3 || yardKeys.has(key)) continue
    pushJunction(positions, colors, coord, roads, seed, stone)
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}
