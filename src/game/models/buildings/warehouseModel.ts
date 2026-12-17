/**
 * 仓库（建成态）：一顶大号干活帐篷 —— `work2` 档，麻绳细腰带、方窗与补丁；
 * 帐篷是主体，货是它的家当：货箱码在右前、木桶在左前、麻袋靠右侧、吊臂立在货堆右后，
 * 木栏只拦左右两侧，三棵松贴栏站着。
 *
 * 比例按一格地（`HEX_SIZE = 1`）算：帐篷半径 0.4、高 0.92，比营地那顶大一圈；
 * 家当按四宫格视线沿轴摆，四个方位看过去都不叠。
 *
 * 与营地 / 伐木场同一套做法：帐篷复用 `tentModel.ts`，木栏复用 `kit/fence.ts` 的围栏，
 * 明暗按三角形法线烘进顶点色，不依赖灯光；树不在建筑几何里（走 `treeModel.ts`，会摆、会换季）。
 * 拆成三份几何 —— 本体、阴影、门洞暖光。
 * 全部只产出 `BufferGeometry`，不含材质与场景。
 */
import { BASE_Y, GLOW_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBarrel,
  pushBeam,
  pushCone,
  pushPebble,
  pushRingBand,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf, localFrame, type Vec3 } from '@src/game/models/kit/geometry'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import {
  BARRELS,
  CRATE,
  CRATES,
  crateTop,
  FENCE,
  HOIST,
  PALLET,
  SACKS,
  TENT,
  TREES,
  WAREHOUSE_TENT,
  type BarrelSpot,
  type CrateSpot,
  type SackSpot,
} from '@src/game/models/buildings/warehouseStyle'

const C = PALETTE

/** 货箱：侧帮两道木箍，盖板与两端的压条相接。 */
export function pushCrate(positions: number[], colors: number[], spot: CrateSpot): void {
  const height = spot.size * CRATE.heightRatio
  const centerY = crateTop(spot) - height / 2
  const center: readonly [number, number, number] = [spot.x, centerY, spot.z]
  pushSlab(positions, colors, center, [spot.size, height, spot.size], spot.yaw, C.woodLight)

  const at = localFrame(spot.x, spot.z, spot.yaw)
  const width = spot.size * 0.1
  for (const side of [-1, 1]) {
    const offset = side * spot.size * CRATE.strapOffset
    const [x, z] = at(offset, 0)
    pushSlab(positions, colors, [x, centerY + height / 2, z], [width, 0.009, spot.size + 0.01], spot.yaw, C.woodDark)
    for (const end of [-1, 1]) {
      const [sx, sz] = at(offset, end * spot.size / 2)
      pushSlab(positions, colors, [sx, centerY, sz], [width, height, 0.01], spot.yaw, C.woodDark)
    }
    const [ex, ez] = at(side * spot.size / 2, 0)
    for (const level of [-0.35, 0.35]) {
      pushSlab(positions, colors, [ex, centerY + height * level, ez], [0.01, width, spot.size], spot.yaw, C.wood)
    }
  }
}

/** 货箱底下垫的木托：两根底条 + 三块面板，货不直接压在土上 */
export function pushPallet(positions: number[], colors: number[], x: number, z: number, width: number, depth: number): void {
  const y = BASE_Y + 0.012
  for (const side of [-1, 1]) {
    pushBeam(
      positions,
      colors,
      [x - width / 2, y - 0.008, z + side * depth / 2],
      [x + width / 2, y - 0.008, z + side * depth / 2],
      0.008,
      C.woodDark,
      5,
    )
  }
  for (const side of [-1, 0, 1]) {
    pushSlab(positions, colors, [x, y, z + side * depth * 0.3], [width, 0.012, depth * 0.26], 0, C.wood)
  }
}

/** 一只麻袋：底下鼓、腰上一道绳、顶上收口，口上再扎一截 */
export function pushSack(positions: number[], colors: number[], spot: SackSpot): void {
  const y = BASE_Y + 0.003
  pushPebble(positions, colors, spot.x, spot.z, spot.radius, spot.height, C.canvasDeep, y)
  pushRingBand(
    positions,
    colors,
    spot.x,
    spot.z,
    spot.radius * 0.82,
    spot.radius * 1.04,
    y + spot.height * 0.55,
    8,
    C.rope,
  )
  pushCone(
    positions,
    colors,
    spot.x,
    spot.z,
    spot.radius * 0.24,
    y + spot.height * 0.9,
    0.022,
    6,
    C.rope,
  )
}

/** 吊臂的架子：一根立柱、一根斜探出去的臂、一根撑杆 */
export function pushCargoHoistFrame(positions: number[], colors: number[]): void {
  const foot: Vec3 = [HOIST.x, BASE_Y, HOIST.z]
  const top: Vec3 = [HOIST.x, BASE_Y + HOIST.height, HOIST.z]
  pushBeam(positions, colors, foot, top, 0.019, C.woodDark, 6, C.woodLight)
  const tip: Vec3 = [HOIST.tip.x, BASE_Y + HOIST.tip.y, HOIST.tip.z]
  // 臂：从柱腰探出去，越往尖越高；撑杆从柱脚斜顶到臂腰
  const arm: Vec3 = [HOIST.x, BASE_Y + HOIST.height * 0.86, HOIST.z]
  pushBeam(positions, colors, arm, tip, 0.013, C.wood, 5, C.woodDark)
  const armMid: Vec3 = [(arm[0] + tip[0]) / 2, (arm[1] + tip[1]) / 2, (arm[2] + tip[2]) / 2]
  pushBeam(positions, colors, [HOIST.x, BASE_Y + HOIST.height * 0.52, HOIST.z], armMid, 0.009, C.woodDark, 5)
}

/** 吊臂上挂着的一整副吊货：滑轮、两股吊索与一只待入库的箱子 */
export function pushCargoHoistLoad(positions: number[], colors: number[]): void {
  const tip: Vec3 = [HOIST.tip.x, BASE_Y + HOIST.tip.y, HOIST.tip.z]
  // 吊索分两股扣到箱盖的两道压条上。
  pushPebble(positions, colors, tip[0], tip[2], 0.021, 0.03, C.woodDark, tip[1] - 0.03)
  const load = { ...HOIST.load, x: tip[0], z: tip[2] }
  const topY = crateTop(load)
  const knot: Vec3 = [load.x, topY + 0.08, load.z]
  const at = localFrame(load.x, load.z, load.yaw)
  pushBeam(positions, colors, tip, knot, 0.005, C.rope, 4)
  for (const side of [-1, 1]) {
    const [x, z] = at(side * load.size * CRATE.strapOffset, 0)
    pushBeam(positions, colors, knot, [x, topY, z], 0.005, C.rope, 4)
  }
  pushCrate(positions, colors, load)
}

/**
 * 吊臂：一根立柱、一根斜探出去的臂、一根撑杆；臂尖的小滑轮下垂著绳，绳头吊着一只待入库的箱子。
 * `loaded` 为 false 只立柱与臂 —— 工地上的吊臂还没吊货。
 */
export function pushCargoHoist(positions: number[], colors: number[], loaded = true): void {
  pushCargoHoistFrame(positions, colors)
  if (!loaded) return
  pushCargoHoistLoad(positions, colors)
}

/** 一只带盖的木桶：仓库的桶口盖着盖 */
export function pushWarehouseBarrel(positions: number[], colors: number[], barrel: BarrelSpot): void {
  pushBarrel(positions, colors, { ...barrel, top: 'lid' })
}

/** 场上的货：货箱、木桶、麻袋都由调用方挑 —— 建造中只搬来一部分 */
export function pushWarehouseGoods(
  positions: number[],
  colors: number[],
  goods: {
    readonly crates: readonly CrateSpot[]
    readonly barrels: readonly BarrelSpot[]
    readonly sacks: readonly SackSpot[]
  },
): void {
  for (const crate of goods.crates) pushCrate(positions, colors, crate)
  for (const barrel of goods.barrels) pushWarehouseBarrel(positions, colors, barrel)
  for (const sack of goods.sacks) pushSack(positions, colors, sack)
}

/** 帐篷与吊臂的静态阴影点 */
export const WAREHOUSE_SHADOW = {
  tent: { x: TENT.x, z: TENT.z, radius: 1 },
  hoist: { x: HOIST.x, z: HOIST.z, radius: 0.24 },
} as const

/** 一只货箱的软阴影点 */
export const crateShadowSpot = (crate: CrateSpot): { x: number; z: number; radius: number } => ({
  x: crate.x,
  z: crate.z,
  radius: 0.52,
})

/** 一只木桶的软阴影点 */
export const barrelShadowSpot = (barrel: BarrelSpot): { x: number; z: number; radius: number } => ({
  x: barrel.x,
  z: barrel.z,
  radius: 0.3,
})

/** 一只麻袋的软阴影点 */
export const sackShadowSpot = (sack: SackSpot): { x: number; z: number; radius: number } => ({
  x: sack.x,
  z: sack.z,
  radius: 0.26,
})

/** 帐篷与场上每件货各自的软阴影（树影由树那套自己画） */
export function pushWarehouseShadow(
  positions: number[],
  goods: {
    readonly crates: readonly CrateSpot[]
    readonly barrels: readonly BarrelSpot[]
    readonly sacks: readonly SackSpot[]
  } = { crates: CRATES, barrels: BARRELS, sacks: SACKS },
): void {
  pushSoftShadow(positions, [
    WAREHOUSE_SHADOW.tent,
    WAREHOUSE_SHADOW.hoist,
    ...goods.crates.map(crateShadowSpot),
    ...goods.barrels.map(barrelShadowSpot),
    ...goods.sacks.map(sackShadowSpot),
  ])
}

/** 建一座仓库（建成态）：位置都以格心为原点 */
export function buildWarehouseGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'work2', WAREHOUSE_TENT)
  pushFence(bodyPositions, bodyColors, FENCE)
  pushPallet(bodyPositions, bodyColors, PALLET.x, PALLET.z, PALLET.width, PALLET.depth)
  pushWarehouseGoods(bodyPositions, bodyColors, { crates: CRATES, barrels: BARRELS, sacks: SACKS })
  pushCargoHoist(bodyPositions, bodyColors)

  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushTentGlow(glowPositions, glowColors, TENT, tentSway, { floorY: GLOW_Y })

  const shadowPositions: number[] = []
  pushWarehouseShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'warehouse-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'warehouse-shadow'),
      doorGlow: buildingGeometryOf(glowPositions, glowColors, 'warehouse-door-glow'),
    },
    flags: [],
    trees: TREES,
  }
}
