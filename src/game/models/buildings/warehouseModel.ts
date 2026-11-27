/**
 * 仓库（建成态）：一顶大号干活帐篷 —— `work2` 档，麻绳细腰带、方窗与补丁；
 * 帐篷是主体，货是它的家当：货箱码在右前、木桶在左前、麻袋靠右侧，木栏只拦左右两侧，三棵松贴栏站着。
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
  pushBeam,
  pushCone,
  pushDisc,
  pushPebble,
  pushRingBand,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import {
  BARRELS,
  CRATES,
  FENCE,
  PALLET,
  SACKS,
  TENT,
  TREES,
  type BarrelSpot,
  type CrateSpot,
  type SackSpot,
} from '@src/game/models/buildings/warehouseStyle'

const C = PALETTE

/** 一只货箱：六面箱体 + 四面各两道压条，箱盖朝上 */
export function pushCrate(positions: number[], colors: number[], spot: CrateSpot): void {
  const height = spot.size * 0.82
  const centerY = BASE_Y + 0.003 + spot.y + height / 2
  const center: readonly [number, number, number] = [spot.x, centerY, spot.z]
  pushSlab(positions, colors, center, [spot.size, height, spot.size], spot.yaw, C.woodLight)

  const cos = Math.cos(spot.yaw)
  const sin = Math.sin(spot.yaw)
  const offset = spot.size / 2 + 0.004
  // 正面与背面各两道横压条
  for (const side of [1, -1]) {
    for (const level of [-0.26, 0.26]) {
      pushSlab(
        positions,
        colors,
        [center[0] - sin * offset * side, centerY + height * level, center[2] + cos * offset * side],
        [spot.size * 1.02, 0.012, 0.009],
        spot.yaw,
        C.woodDark,
      )
    }
  }
  // 左右两面各一道竖压条
  for (const side of [1, -1]) {
    pushSlab(
      positions,
      colors,
      [center[0] + cos * offset * side, centerY, center[2] + sin * offset * side],
      [0.009, height * 0.92, spot.size * 1.02],
      spot.yaw,
      C.woodDark,
    )
  }
}

/** 一只木桶：立着是圆柱桶身 + 两道箍 + 桶盖；躺倒时横过来，端面朝着路上 */
export function pushBarrel(positions: number[], colors: number[], spot: BarrelSpot): void {
  if (spot.lying) {
    const y = BASE_Y + spot.radius + 0.003
    const half = spot.height / 2
    pushBeam(
      positions,
      colors,
      [spot.x - half, y, spot.z],
      [spot.x + half, y, spot.z],
      spot.radius,
      C.wood,
      10,
      C.endGrain,
    )
    for (const level of [-0.3, 0.3]) {
      const cx = spot.x + half * level * 2
      pushBeam(positions, colors, [cx - 0.011, y, spot.z], [cx + 0.011, y, spot.z], spot.radius * 1.06, C.woodDark, 10)
    }
    return
  }
  const y0 = BASE_Y + 0.003
  const top = y0 + spot.height
  pushBeam(positions, colors, [spot.x, y0, spot.z], [spot.x, top, spot.z], spot.radius, C.wood, 10, C.endGrain)
  for (const level of [0.22, 0.74]) {
    pushBeam(
      positions,
      colors,
      [spot.x, y0 + spot.height * level, spot.z],
      [spot.x, y0 + spot.height * (level + 0.08), spot.z],
      spot.radius * 1.05,
      C.woodDark,
      10,
    )
  }
  pushDisc(positions, colors, spot.x, spot.z, spot.radius * 0.9, 10, top + 0.002, C.woodLight, 1.05)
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
  for (const barrel of goods.barrels) pushBarrel(positions, colors, barrel)
  for (const sack of goods.sacks) pushSack(positions, colors, sack)
}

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
    { x: TENT.x, z: TENT.z, radius: 1 },
    ...goods.crates.map((crate) => ({ x: crate.x, z: crate.z, radius: 0.52 })),
    ...goods.barrels.map((barrel) => ({ x: barrel.x, z: barrel.z, radius: 0.3 })),
    ...goods.sacks.map((sack) => ({ x: sack.x, z: sack.z, radius: 0.26 })),
  ])
}

/** 建一座仓库（建成态）：位置都以格心为原点 */
export function buildWarehouseGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'work2')
  pushFence(bodyPositions, bodyColors, FENCE)
  pushPallet(bodyPositions, bodyColors, PALLET.x, PALLET.z, PALLET.width, PALLET.depth)
  pushWarehouseGoods(bodyPositions, bodyColors, { crates: CRATES, barrels: BARRELS, sacks: SACKS })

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
