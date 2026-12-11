/**
 * 工坊的构件画法：帐篷 + 打铁的家当（矮灶、铁砧、工作台、工具架、矿石筐）。
 *
 * 建成态（`buildWorkshopGeometry`）：灶膛烧着（`flameAt` + 夜里的光池），
 * 铁砧上搁着一块烧红的坯料，架上挂着三件打好的工具 ——「工具」这种资源就是这么攒出来的。
 * 建造中（`buildWorkshopSiteGeometry`，在 `workshopSiteModel.ts`）：
 * 帐篷立起、灶只砌了台、砧还是木墩、台子只搭了一半，工具都还没打出来。
 *
 * 比例：家当都比帐篷小一档，件与件之间留出空地 —— 首版家当跟帐篷一样大、全挤在中间。
 */
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBeam,
  pushDisc,
  pushPebble,
  pushRingBand,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { buildingGeometryOf, localFrame } from '@src/game/models/kit/geometry'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { IRON_COLORS } from '@src/game/models/nature/depositModel'
import { pushStump } from '@src/game/models/buildings/greatCampModel'
import {
  ANVIL,
  BASKET,
  BENCH,
  COAL,
  FENCE,
  FORGE,
  HOT_IRON,
  IRON_DARK,
  RACK,
  STUMP,
  TENT,
  TREES,
  WOOD,
  WOOD_DEEP,
  WORKSHOP_TENT,
} from './workshopStyle'

const C = PALETTE

/** 矮灶：石台 + 后墙与两帮围个灶膛，膛里压着煤和两块烧红的坯料（这座的点缀色） */
export function pushForge(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const at = localFrame(FORGE.x, FORGE.z, FORGE.yaw)
  pushSlab(positions, colors, [FORGE.x, y + 0.075, FORGE.z], [0.26, 0.05, 0.22], FORGE.yaw, C.stone)
  const [bx, bz] = at(-0.09, 0)
  pushSlab(positions, colors, [bx, y + 0.155, bz], [0.11, 0.13, 0.28], FORGE.yaw, C.stone)
  pushSlab(positions, colors, [bx, y + 0.255, bz], [0.085, 0.085, 0.23], FORGE.yaw, C.stoneDark)
  for (const side of [-1, 1]) {
    const [sx, sz] = at(0.025, side * 0.105)
    pushSlab(positions, colors, [sx, y + 0.145, sz], [0.2, 0.11, 0.065], FORGE.yaw, C.stoneDark)
  }
  for (const [dx, dz, r] of [
    [0.02, -0.02, 0.042],
    [0.05, 0.03, 0.036],
    [-0.01, 0.028, 0.032],
  ] as const) {
    const [cx, cz] = at(dx, dz)
    pushPebble(positions, colors, cx, cz, r, r * 0.75, COAL, y + 0.1)
  }
  for (const [dx, dz, r] of [
    [0.038, 0, 0.03],
    [0, -0.026, 0.024],
  ] as const) {
    const [cx, cz] = at(dx, dz)
    pushPebble(positions, colors, cx, cz, r, r * 0.8, HOT_IRON, y + 0.105)
  }
}

/** 铁砧：木墩托着砧座砧面，一头带锤角；砧上一块烧红的坯料，一把锤斜靠墩边 */
export function pushAnvil(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const at = localFrame(ANVIL.x, ANVIL.z, ANVIL.yaw)
  pushStump(positions, colors, { x: ANVIL.x, z: ANVIL.z })
  // 砧：宽面 → 收腰 → 宽座，靠腰身的凹凸出轮廓，不靠色
  pushSlab(positions, colors, [ANVIL.x, y + 0.17, ANVIL.z], [0.19, 0.04, 0.135], ANVIL.yaw, IRON_DARK)
  pushSlab(positions, colors, [ANVIL.x, y + 0.22, ANVIL.z], [0.075, 0.065, 0.07], ANVIL.yaw, IRON_DARK)
  pushSlab(positions, colors, [ANVIL.x, y + 0.275, ANVIL.z], [0.24, 0.04, 0.1], ANVIL.yaw, IRON_DARK)
  const [hx, hz] = at(0.15, 0)
  pushSlab(positions, colors, [hx, y + 0.28, hz], [0.105, 0.035, 0.052], ANVIL.yaw, IRON_DARK, -0.32)
  const [ix, iz] = at(-0.01, 0.012)
  pushSlab(positions, colors, [ix, y + 0.31, iz], [0.09, 0.025, 0.048], ANVIL.yaw + 0.35, HOT_IRON)
  const [fx, fz] = at(-0.12, 0.085)
  const [tx, tz] = at(-0.06, 0.05)
  pushBeam(positions, colors, [fx, y + 0.01, fz], [tx, y + 0.2, tz], 0.013, WOOD, 6, C.endGrain)
  pushSlab(positions, colors, [tx, y + 0.215, tz], [0.045, 0.055, 0.04], ANVIL.yaw + 1.2, IRON_DARK)
}

/** 工作台：厚板台面 + 两条腿，台上一把装好柄的工具和一把木槌 */
export function pushWorkbench(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const at = localFrame(BENCH.x, BENCH.z, BENCH.yaw)
  for (const side of [-1, 1]) {
    const [lx, lz] = at(side * 0.18, 0)
    pushBeam(positions, colors, [lx, y, lz], [lx, y + 0.2, lz], 0.022, WOOD_DEEP, 6, C.endGrain)
  }
  pushSlab(positions, colors, [BENCH.x, y + 0.225, BENCH.z], [0.46, 0.045, 0.19], BENCH.yaw, WOOD)
  const [h0x, h0z] = at(-0.09, -0.03)
  const [h1x, h1z] = at(0.06, -0.015)
  pushBeam(positions, colors, [h0x, y + 0.27, h0z], [h1x, y + 0.27, h1z], 0.012, WOOD, 6, C.endGrain)
  pushSlab(positions, colors, [h1x, y + 0.29, h1z], [0.042, 0.042, 0.07], BENCH.yaw + 0.1, IRON_DARK)
  const [m0x, m0z] = at(-0.12, 0.055)
  const [m1x, m1z] = at(0.015, 0.065)
  pushBeam(positions, colors, [m0x, y + 0.27, m0z], [m1x, y + 0.27, m1z], 0.011, WOOD, 6, C.endGrain)
  pushSlab(positions, colors, [m1x, y + 0.288, m1z], [0.05, 0.045, 0.05], BENCH.yaw + 1.35, WOOD_DEEP)
}

/**
 * 工具架：两根立杆挑一根横梁，梁下挂着三件打好的工具（锤、斧、锯）——
 * 件件只是「工具」这种资源的一件，不分具体名目。
 */
export function pushToolRack(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const at = localFrame(RACK.x, RACK.z, RACK.yaw)
  for (const side of [-1, 1]) {
    const [px, pz] = at(side * 0.21, 0)
    pushBeam(positions, colors, [px, y, pz], [px, y + 0.42, pz], 0.022, WOOD_DEEP, 6, C.endGrain)
  }
  const [l0x, l0z] = at(-0.24, 0)
  const [l1x, l1z] = at(0.24, 0)
  pushBeam(positions, colors, [l0x, y + 0.415, l0z], [l1x, y + 0.415, l1z], 0.022, WOOD, 6, C.endGrain)
  const hanging = [
    // 锤：横头；斧：立刃、宽面朝着主视角；锯：薄板也朝主视角 —— 件件轮廓不同，远看才不是三个桶
    { dx: -0.13, head: [0.085, 0.035, 0.042], yaw: 1.35 },
    { dx: 0, head: [0.026, 0.1, 0.085], yaw: 1.29 },
    { dx: 0.13, head: [0.1, 0.042, 0.012], yaw: 2.86 },
  ] as const
  for (const tool of hanging) {
    const [gx, gz] = at(tool.dx, 0.012)
    pushBeam(positions, colors, [gx, y + 0.405, gz], [gx, y + 0.25, gz], 0.011, WOOD, 6, C.endGrain)
    pushSlab(positions, colors, [gx, y + 0.23, gz], tool.head, RACK.yaw + tool.yaw, IRON_DARK)
  }
}

/** 矿石筐：藤筐装着从采矿场运来的铁矿石，筐口一道麻绳箍（筐身与采土场同画法、内容不同） */
export function pushOreBasket(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  pushBeam(
    positions,
    colors,
    [BASKET.x, y, BASKET.z],
    [BASKET.x, y + BASKET.height, BASKET.z],
    BASKET.radius,
    C.endGrain,
    8,
    C.woodLight,
  )
  pushRingBand(
    positions,
    colors,
    BASKET.x,
    BASKET.z,
    BASKET.radius * 0.92,
    BASKET.radius * 1.08,
    y + BASKET.height * 0.86,
    8,
    C.rope,
  )
  const lumps = [
    { dx: -0.026, dz: -0.018, r: 0.044, tone: 0 },
    { dx: 0.03, dz: 0.013, r: 0.04, tone: 1 },
    { dx: 0, dz: 0.04, r: 0.033, tone: 2 },
  ] as const
  for (const lump of lumps) {
    pushPebble(
      positions,
      colors,
      BASKET.x + lump.dx,
      BASKET.z + lump.dz,
      lump.r,
      lump.r * 0.85,
      IRON_COLORS[lump.tone]!,
      y + BASKET.height * 0.82,
    )
  }
}

/**
 * 工坊那部分的早期版本：灶只砌了石台与后墙、膛还是空的，
 * 砧还是木墩、工作台只搭了一条腿 —— 工具架与工具都还没影。
 */
export function pushWorkshopSite(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const at = localFrame(FORGE.x, FORGE.z, FORGE.yaw)
  pushSlab(positions, colors, [FORGE.x, y + 0.075, FORGE.z], [0.26, 0.05, 0.22], FORGE.yaw, C.stone)
  const [bx, bz] = at(-0.09, 0)
  pushSlab(positions, colors, [bx, y + 0.155, bz], [0.11, 0.13, 0.28], FORGE.yaw, C.stone)
  pushStump(positions, colors, { x: ANVIL.x, z: ANVIL.z })
  const atBench = localFrame(BENCH.x, BENCH.z, BENCH.yaw)
  const [lx, lz] = atBench(-0.18, 0)
  pushBeam(positions, colors, [lx, y, lz], [lx, y + 0.2, lz], 0.022, WOOD_DEEP, 6, C.endGrain)
  pushSlab(positions, colors, [BENCH.x, y + 0.225, BENCH.z], [0.46, 0.045, 0.19], BENCH.yaw, WOOD)
  pushOreBasket(positions, colors)
}

/** 帐篷、灶、砧、台、架、筐各自的软阴影（树影由树那套自己画；工地态架还没立，不给影） */
export function pushWorkshopShadow(
  positions: number[],
  options: { readonly rack?: boolean } = {},
): void {
  const { rack = true } = options
  pushSoftShadow(positions, [
    { x: TENT.x, z: TENT.z, radius: 0.7 },
    { x: FORGE.x, z: FORGE.z, radius: 0.26 },
    { x: ANVIL.x, z: ANVIL.z, radius: 0.22 },
    { x: BENCH.x, z: BENCH.z, radius: 0.28 },
    ...(rack ? [{ x: RACK.x, z: RACK.z, radius: 0.26 }] : []),
    { x: BASKET.x, z: BASKET.z, radius: 0.16 },
    { x: STUMP.x, z: STUMP.z, radius: 0.13 },
  ])
}

/** 建一座工坊（建成态）：位置都以格心为原点 */
export function buildWorkshopGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'work4', WORKSHOP_TENT)
  pushFence(bodyPositions, bodyColors, FENCE)
  // 家当脚下各垫一片踩实的土
  pushDisc(bodyPositions, bodyColors, FORGE.x, FORGE.z, 0.25, 12, PATCH_Y, C.dirt, 1, 3)
  pushDisc(bodyPositions, bodyColors, ANVIL.x, ANVIL.z, 0.2, 10, PATCH_Y, C.dirt, 1, 5)
  pushDisc(bodyPositions, bodyColors, BENCH.x, BENCH.z, 0.26, 10, PATCH_Y, C.dirt, 1, 7)
  pushDisc(bodyPositions, bodyColors, RACK.x, RACK.z, 0.23, 10, PATCH_Y, C.dirt, 1, 9)
  pushDisc(bodyPositions, bodyColors, BASKET.x, BASKET.z, 0.14, 8, PATCH_Y, C.dirt, 1, 11)
  pushDisc(bodyPositions, bodyColors, STUMP.x, STUMP.z, 0.12, 8, PATCH_Y, C.dirt, 1, 13)
  pushForge(bodyPositions, bodyColors)
  pushAnvil(bodyPositions, bodyColors)
  pushWorkbench(bodyPositions, bodyColors)
  pushToolRack(bodyPositions, bodyColors)
  pushOreBasket(bodyPositions, bodyColors)
  pushStump(bodyPositions, bodyColors, STUMP)

  const doorGlowPositions: number[] = []
  const doorGlowColors: number[] = []
  pushTentGlow(doorGlowPositions, doorGlowColors, TENT, tentSway, { floorY: GLOW_Y })
  // 灶火的光池：贴着灶口铺开
  const glowPositions: number[] = []
  const glowColors: number[] = []
  const at = localFrame(FORGE.x, FORGE.z, FORGE.yaw)
  const [gx, gz] = at(0.15, 0)
  pushGlow(glowPositions, glowColors, gx, gz, 0.36, GLOW_Y)

  const flamePositions: number[] = []
  const flameHeights: number[] = []
  const flameCores: number[] = []
  pushFlame(flamePositions, flameHeights, flameCores)
  // 灶小火也小：整簇从根部缩到 0.7（`heights` 是 0~1 的归一高度，缩顶点不影响）
  for (let i = 0; i < flamePositions.length; i++) flamePositions[i] *= 0.7

  const shadowPositions: number[] = []
  pushWorkshopShadow(shadowPositions)

  const [fx, fz] = at(0.03, 0)
  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'workshop-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'workshop-shadow'),
      doorGlow: buildingGeometryOf(doorGlowPositions, doorGlowColors, 'workshop-door-glow'),
      glow: buildingGeometryOf(glowPositions, glowColors, 'workshop-glow'),
      flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'workshop-flame'),
      flameAt: { x: fx, y: BASE_Y + 0.11, z: fz },
    },
    flags: [],
    trees: TREES,
  }
}
