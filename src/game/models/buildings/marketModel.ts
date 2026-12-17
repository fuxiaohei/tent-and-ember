/**
 * 市场（建成态）：一顶精致帐篷（`living` 档）当主帐，左前一座小货摊，
 * 右前火堆、右后招牌小旗，果箱与藤筐贴边各据一角，木栏只拦左右两侧，三棵松贴栏站着。
 *
 * 货摊只有帐篷一半高，但货摆得足：四柱一方台一顶双坡布棚，台面与下层货架各摆一排果，
 * 棚沿挂着几条干货，一眼是「摆摊卖货」，但不跟帐篷抢主体。
 * 与营地 / 仓库同一套做法：帐篷复用 `tentModel.ts`，火塘复用 `campModel.ts`，
 * 藤筐复用 `plantationModel.ts`，货箱复用 `warehouseModel.ts`，招牌是共用的那面旗。
 * 明暗按三角形法线烘进顶点色，不依赖灯光；树不在建筑几何里（走 `treeModel.ts`，会摆、会换季）。
 * 拆成六份几何 —— 本体、阴影、门洞暖光、火焰、地面光池，旗面单挂一件。
 * 全部只产出 `BufferGeometry`，不含材质与场景。
 */
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushDisc, pushPebble, pushSlab } from '@src/game/models/kit/primitives'
import { quadSide, tri } from '@src/game/models/kit/light'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf, type Vec3 } from '@src/game/models/kit/geometry'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { pushFireplace } from '@src/game/models/buildings/campModel'
import { buildFlagGeometry, pushFlagpoleBase, pushFlagpoleCap } from '@src/game/models/parts/flagModel'
import { pushBaskets } from '@src/game/models/buildings/plantationModel'
import { pushCrate } from '@src/game/models/buildings/warehouseModel'
import type { FinishedBuilding } from '@src/game/models/types'
import type { BasketSpot } from '@src/game/models/buildings/plantationStyle'
import { crateTop, type CrateSpot } from '@src/game/models/buildings/warehouseStyle'
import {
  BASKETS,
  CRATES,
  FENCE,
  FIRE,
  MARKET_TENT,
  SIGNPOLE,
  STALL,
  STALLS,
  TENT,
  TREES,
  type StallSpot,
} from '@src/game/models/buildings/marketStyle'

const C = PALETTE

/** 货摊局部坐标 → 世界：长沿摊的正面轴，绕摊心转 `yaw` */
function stallPoint(spot: StallSpot, lx: number, ly: number, lz: number): Vec3 {
  const cos = Math.cos(spot.yaw)
  const sin = Math.sin(spot.yaw)
  return [spot.x + lx * cos - lz * sin, ly, spot.z + lx * sin + lz * cos]
}

/**
 * 一座货摊：四柱 + 四根顶梁 + 方台与下层货架；`built` 为 true 再加双坡布棚、
 * 棚沿挂的干货与台面 / 货架上的果。
 * 建造中的摊子只立到台面（`built` 为 false），位置与尺寸和建成态共用一份数据。
 */
/** 货摊脚下的泥地：一块踩实的土 */
export function pushStallGround(positions: number[], colors: number[], spot: StallSpot): void {
  const halfW = STALL.width / 2
  const halfD = STALL.depth / 2
  pushDisc(positions, colors, spot.x, spot.z, Math.hypot(halfW, halfD), 10, PATCH_Y, C.dirt)
}

/** 货摊的架子：四柱、四根顶梁、方台与下层货架、两条台腿 */
export function pushStallFrame(positions: number[], colors: number[], spot: StallSpot): void {
  const halfW = STALL.width / 2
  const halfD = STALL.depth / 2
  // 柱：四根一样高，棚子罩得住摆台
  for (const [lx, lz] of [
    [-halfW, -halfD],
    [halfW, -halfD],
    [-halfW, halfD],
    [halfW, halfD],
  ] as const) {
    pushBeam(
      positions,
      colors,
      stallPoint(spot, lx, BASE_Y * 0.6, lz),
      stallPoint(spot, lx, BASE_Y + STALL.postHeight, lz),
      STALL.postRadius,
      C.woodDark,
      6,
      C.woodLight,
    )
  }
  // 顶梁：四根把柱子箍成一个棚架
  const beam = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): void => {
    pushBeam(positions, colors, stallPoint(spot, ax, ay, az), stallPoint(spot, bx, by, bz), 0.01, C.wood, 5, C.woodDark)
  }
  const top = BASE_Y + STALL.postHeight
  beam(-halfW, top, halfD, halfW, top, halfD)
  beam(-halfW, top, -halfD, halfW, top, -halfD)
  beam(-halfW, top, halfD, -halfW, top, -halfD)
  beam(halfW, top, halfD, halfW, top, -halfD)
  // 方台与下层货架：横在正面柱之间，底下两条台腿一路撑上去
  const counterZ = halfD - STALL.counterDepth / 2 - 0.01
  pushSlab(
    positions,
    colors,
    stallPoint(spot, 0, STALL.counterY, counterZ),
    [STALL.width - 0.05, 0.02, STALL.counterDepth],
    spot.yaw,
    C.woodLight,
  )
  pushSlab(
    positions,
    colors,
    stallPoint(spot, 0, 0.09, counterZ),
    [STALL.width - 0.08, 0.018, STALL.counterDepth - 0.01],
    spot.yaw,
    C.wood,
  )
  for (const lx of [-(halfW - 0.05), halfW - 0.05]) {
    pushBeam(
      positions,
      colors,
      stallPoint(spot, lx, BASE_Y, counterZ),
      stallPoint(spot, lx, STALL.counterY, counterZ),
      0.012,
      C.wood,
      5,
      C.woodDark,
    )
  }
}

/** 货摊的双坡布棚：棚脊与斜梁、五瓣拼布垂边、檐下挂的三束干货 */
export function pushStallRoof(positions: number[], colors: number[], spot: StallSpot): void {
  const halfW = STALL.width / 2
  const halfD = STALL.depth / 2
  const top = BASE_Y + STALL.postHeight
  const beam = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): void => {
    pushBeam(positions, colors, stallPoint(spot, ax, ay, az), stallPoint(spot, bx, by, bz), 0.01, C.wood, 5, C.woodDark)
  }
  // 棚脊、柱顶与檐口共用一条坡线，前檐的五瓣垂边顺着拼布落下。
  const ridge = top + 0.065
  const edge = halfD + 0.045
  const eave = ridge - (ridge - top - STALL.postRadius) * edge / halfD
  const span = halfW + 0.03
  const at = (x: number, y: number, z: number) => stallPoint(spot, x, y, z)
  const front: Vec3 = [-Math.sin(spot.yaw), 0, Math.cos(spot.yaw)]
  beam(-span, ridge, 0, span, ridge, 0)
  for (const side of [-1, 1]) beam(side * halfW, top, 0, side * halfW, ridge, 0)
  for (let i = 0; i < 5; i++) {
    const left = span * (2 * i / 5 - 1)
    const right = span * (2 * (i + 1) / 5 - 1)
    const tone = i % 2 === 0 ? C.flag : C.trim
    for (const z of [-edge, edge]) {
      quadSide(positions, colors, at(left, eave, z), at(right, eave, z), at(right, ridge, 0), at(left, ridge, 0), tone, 1, [0, 1, 0])
    }
    const a = at(left, eave - 0.04, edge)
    const b = at(right, eave - 0.04, edge)
    quadSide(positions, colors, a, b, at(right, eave, edge), at(left, eave, edge), tone, 1, front)
    tri(positions, colors, a, b, at((left + right) / 2, eave - 0.059, edge), tone, 1, front)
  }
  for (const x of [-0.09, 0, 0.09]) {
    pushBeam(positions, colors, at(x, top, halfD), at(x, top - 0.115, halfD), 0.009, C.wheatEar, 5, C.wheatEarDark)
  }
}

/** 货摊台面上的挡板与红、黄、绿三堆果，下层货架各压一颗 */
export function pushStallFront(positions: number[], colors: number[], spot: StallSpot): void {
  const halfD = STALL.depth / 2
  const counterZ = halfD - STALL.counterDepth / 2 - 0.01
  const at = (x: number, y: number, z: number) => stallPoint(spot, x, y, z)
  pushSlab(positions, colors, at(0, STALL.counterY + 0.014, halfD - 0.01), [STALL.width - 0.05, 0.03, 0.01], spot.yaw, C.wood)
  for (const [i, tone] of [C.fruit, C.pennant, C.sprout].entries()) {
    const cx = (i - 1) * 0.1
    for (const [dx, dz] of [[-0.023, 0.018], [0.023, 0.018], [0, -0.022]] as const) {
      const [x, y, z] = at(cx + dx, STALL.counterY + 0.01, counterZ + dz)
      pushPebble(positions, colors, x, z, 0.024, 0.042, tone, y)
    }
    const [x, y, z] = at(cx, 0.099, counterZ)
    pushPebble(positions, colors, x, z, 0.033, 0.045, C.fruitDark, y)
  }
}

/**
 * 一座货摊：四柱 + 四根顶梁 + 方台与下层货架；`built` 为 true 再加双坡布棚、
 * 棚沿挂的干货与台面 / 货架上的果。
 * 建造中的摊子只立到台面（`built` 为 false），位置与尺寸和建成态共用一份数据。
 */
export function pushStall(
  positions: number[],
  colors: number[],
  spot: StallSpot,
  built = true,
): void {
  pushStallGround(positions, colors, spot)
  pushStallFrame(positions, colors, spot)
  if (!built) return
  pushStallRoof(positions, colors, spot)
  pushStallFront(positions, colors, spot)
}

/** 场上的货：藤筐与果箱都由调用方挑 —— 建造中只搬来一部分 */
export interface MarketGoods {
  readonly baskets: readonly BasketSpot[]
  readonly crates: readonly CrateSpot[]
}

/** 一只果箱：箱体加箱顶摆的两颗果 */
export function pushMarketCrate(
  positions: number[],
  colors: number[],
  crate: CrateSpot,
  crateIndex: number,
): void {
  pushCrate(positions, colors, crate)
  const top = crateTop(crate)
  for (let index = 0; index < 2; index++) {
    const angle = index * Math.PI + crateIndex * 1.7
    pushPebble(
      positions,
      colors,
      crate.x + Math.cos(angle) * crate.size * 0.24,
      crate.z + Math.sin(angle) * crate.size * 0.24,
      0.016,
      0.018,
      index % 2 === 0 ? C.fruit : C.fruitDark,
      top - 0.005,
    )
  }
}

/** 藤筐 + 果箱：箱顶再摆几颗果，货都是能吃的 */
export function pushMarketGoods(
  positions: number[],
  colors: number[],
  goods: MarketGoods,
): void {
  pushBaskets(positions, colors, goods.baskets)
  goods.crates.forEach((crate, crateIndex) => pushMarketCrate(positions, colors, crate, crateIndex))
}

/** 帐篷与招牌杆的静态阴影点 */
export const MARKET_SHADOW = {
  tent: { x: TENT.x, z: TENT.z, radius: 1 },
  signpole: { x: SIGNPOLE.x, z: SIGNPOLE.z, radius: 0.3 },
} as const

/** 一座货摊的软阴影点 */
export const stallShadowSpot = (stall: StallSpot): { x: number; z: number; radius: number } => ({
  x: stall.x,
  z: stall.z,
  radius: 0.5,
})

/** 一只果箱的软阴影点 */
export const marketCrateShadowSpot = (crate: CrateSpot): { x: number; z: number; radius: number } => ({
  x: crate.x,
  z: crate.z,
  radius: 0.5,
})

/** 一只藤筐的软阴影点 */
export const marketBasketShadowSpot = (basket: BasketSpot): { x: number; z: number; radius: number } => ({
  x: basket.x,
  z: basket.z,
  radius: 0.26,
})

/** 每件立着的货各自的软阴影（树影由树那套自己画） */
export function pushMarketShadow(
  positions: number[],
  goods: MarketGoods = { baskets: BASKETS, crates: CRATES },
): void {
  pushSoftShadow(positions, [
    MARKET_SHADOW.tent,
    ...STALLS.map(stallShadowSpot),
    MARKET_SHADOW.signpole,
    ...goods.crates.map(marketCrateShadowSpot),
    ...goods.baskets.map(marketBasketShadowSpot),
  ])
}

/** 建一座市场（建成态）：位置都以格心为原点 */
export function buildMarketGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'living', MARKET_TENT)
  for (const stall of STALLS) pushStall(bodyPositions, bodyColors, stall)
  pushMarketGoods(bodyPositions, bodyColors, { baskets: BASKETS, crates: CRATES })
  pushFireplace(bodyPositions, bodyColors, FIRE)
  pushFlagpoleBase(bodyPositions, bodyColors, SIGNPOLE)
  pushFlagpoleCap(bodyPositions, bodyColors, SIGNPOLE)
  pushFence(bodyPositions, bodyColors, FENCE)

  const flamePositions: number[] = []
  const flameHeights: number[] = []
  const flameCores: number[] = []
  pushFlame(flamePositions, flameHeights, flameCores)

  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushGlow(glowPositions, glowColors, FIRE.x, FIRE.z, 0.6, GLOW_Y)

  const doorGlowPositions: number[] = []
  const doorGlowColors: number[] = []
  pushTentGlow(doorGlowPositions, doorGlowColors, TENT, tentSway, { floorY: GLOW_Y })

  const shadowPositions: number[] = []
  pushMarketShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'market-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'market-shadow'),
      doorGlow: buildingGeometryOf(doorGlowPositions, doorGlowColors, 'market-door-glow'),
      flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'market-flame'),
      flameAt: { x: FIRE.x, y: FIRE.baseY, z: FIRE.z },
      glow: buildingGeometryOf(glowPositions, glowColors, 'market-glow'),
    },
    flags: [buildFlagGeometry(SIGNPOLE)],
    trees: TREES,
  }
}
