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
import { BASE_Y, GLOW_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushPebble, pushSlab } from '@src/game/models/kit/primitives'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf, type Vec3 } from '@src/game/models/kit/geometry'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { pushFireplace } from '@src/game/models/buildings/campModel'
import { buildFlagGeometry, pushFlagpoleBase, pushFlagpoleCap } from '@src/game/models/parts/flagModel'
import { pushBaskets } from '@src/game/models/buildings/plantationModel'
import { pushWarehouseGoods } from '@src/game/models/buildings/warehouseModel'
import type { FinishedBuilding } from '@src/game/models/types'
import type { BasketSpot } from '@src/game/models/buildings/plantationStyle'
import type { CrateSpot } from '@src/game/models/buildings/warehouseStyle'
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
export function pushStall(
  positions: number[],
  colors: number[],
  spot: StallSpot,
  built = true,
): void {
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
  if (!built) return
  // 双坡布棚：两块布在棚脊上合龙，前檐探出摆台；脊梁压在接缝上
  const ridgeY = top + 0.045
  pushSlab(positions, colors, stallPoint(spot, 0, ridgeY - 0.04, 0.08), [STALL.width + 0.06, 0.014, 0.2], spot.yaw, C.canvasDeep, 0.36)
  pushSlab(positions, colors, stallPoint(spot, 0, ridgeY - 0.025, -0.07), [STALL.width + 0.06, 0.014, 0.18], spot.yaw, C.canvasShade, -0.32)
  beam(-halfW - 0.03, ridgeY + 0.004, 0, halfW + 0.03, ridgeY + 0.004, 0)
  // 前檐的布边 + 棚沿挂的干货：三条短垂布，深浅相间
  pushSlab(positions, colors, stallPoint(spot, 0, 0.335, 0.175), [STALL.width + 0.06, 0.04, 0.012], spot.yaw, C.canvasDeep)
  for (let index = 0; index < 3; index++) {
    pushSlab(
      positions,
      colors,
      stallPoint(spot, (index - 1) * 0.09, 0.285, 0.15),
      [0.013, 0.065, 0.011],
      spot.yaw,
      index % 2 === 0 ? C.fruit : C.fruitDark,
    )
  }
  // 台面与货架上各一排果：红绿相间，只露头
  for (let index = 0; index < 3; index++) {
    const [x, z] = stallFruit(spot, index, 3, counterZ)
    pushPebble(positions, colors, x, z, 0.015, 0.018, index === 1 ? C.sprout : C.fruit, STALL.counterY + 0.008)
  }
  for (let index = 0; index < 2; index++) {
    const [x, z] = stallFruit(spot, index, 2, counterZ)
    pushPebble(positions, colors, x, z, 0.014, 0.017, index === 0 ? C.fruitDark : C.fruit, 0.107)
  }
}

/** 摆台上一颗果的世界坐标：沿台面横排，`count` 颗均分 */
function stallFruit(spot: StallSpot, index: number, count: number, z: number): [number, number] {
  const lx = (index - (count - 1) / 2) * 0.1
  const cos = Math.cos(spot.yaw)
  const sin = Math.sin(spot.yaw)
  return [spot.x + lx * cos - z * sin, spot.z + lx * sin + z * cos]
}

/** 场上的货：藤筐与果箱都由调用方挑 —— 建造中只搬来一部分 */
export interface MarketGoods {
  readonly baskets: readonly BasketSpot[]
  readonly crates: readonly CrateSpot[]
}

/** 藤筐 + 果箱：箱顶再摆几颗果，货都是能吃的 */
export function pushMarketGoods(
  positions: number[],
  colors: number[],
  goods: MarketGoods,
): void {
  pushBaskets(positions, colors, goods.baskets)
  pushWarehouseGoods(positions, colors, { crates: goods.crates, barrels: [], sacks: [] })
  goods.crates.forEach((crate, crateIndex) => {
    const top = BASE_Y + 0.003 + crate.y + crate.size * 0.82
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
  })
}

/** 每件立着的货各自的软阴影（树影由树那套自己画） */
export function pushMarketShadow(
  positions: number[],
  goods: MarketGoods = { baskets: BASKETS, crates: CRATES },
): void {
  pushSoftShadow(positions, [
    { x: TENT.x, z: TENT.z, radius: 1 },
    ...STALLS.map((stall) => ({ x: stall.x, z: stall.z, radius: 0.5 })),
    { x: SIGNPOLE.x, z: SIGNPOLE.z, radius: 0.3 },
    ...goods.crates.map((crate) => ({ x: crate.x, z: crate.z, radius: 0.5 })),
    ...goods.baskets.map((basket) => ({ x: basket.x, z: basket.z, radius: 0.26 })),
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
