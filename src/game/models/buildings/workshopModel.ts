/**
 * 工坊的构件画法：帐篷 + 打铁的家当（矮灶、铁砧、工作台、工具架、矿石筐）。
 *
 * 建成态（`buildWorkshopGeometry`）：灶膛烧着（`pushWorkshopFlame` + 夜里的光池），
 * 铁砧上搁着一块烧红的坯料，架上挂着三件打好的工具 ——「工具」这种资源就是这么攒出来的。
 * 建造中（`buildWorkshopSiteGeometry`，在 `workshopSiteModel.ts`）：
 * 帐篷立起、灶只砌了台、砧还是木墩、台子只搭了一半，工具都还没打出来。
 *
 * 比例：家当都比帐篷小一档，件与件之间留出空地 —— 首版家当跟帐篷一样大、全挤在中间。
 *
 * 件都拆成一把把 push 函数（灶分台 / 后墙 / 两帮 / 煤 / 坯料，砧分墩 / 砧体 / 坯料 / 锤，
 * 台与架分架身 / 一件件工具），建成态与施工骨架（`workshopBuildModel.ts`）共用同一份画法，不另画一套。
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

/** 矮灶的石台：灶膛的底 */
export function pushForgeBase(positions: number[], colors: number[]): void {
  pushSlab(positions, colors, [FORGE.x, BASE_Y + 0.003 + 0.075, FORGE.z], [0.26, 0.05, 0.22], FORGE.yaw, C.stone)
}

/** 灶的后墙：下层一道、上头收窄压一层 */
export function pushForgeBack(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const at = localFrame(FORGE.x, FORGE.z, FORGE.yaw)
  const [bx, bz] = at(-0.09, 0)
  pushSlab(positions, colors, [bx, y + 0.155, bz], [0.11, 0.13, 0.28], FORGE.yaw, C.stone)
  pushSlab(positions, colors, [bx, y + 0.255, bz], [0.085, 0.085, 0.23], FORGE.yaw, C.stoneDark)
}

/** 灶膛的两帮：把膛围出个口 */
export function pushForgeWalls(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const at = localFrame(FORGE.x, FORGE.z, FORGE.yaw)
  for (const side of [-1, 1]) {
    const [sx, sz] = at(0.025, side * 0.105)
    pushSlab(positions, colors, [sx, y + 0.145, sz], [0.2, 0.11, 0.065], FORGE.yaw, C.stoneDark)
  }
}

/** 膛里的煤：三块压在灶底 */
export function pushForgeCoal(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const at = localFrame(FORGE.x, FORGE.z, FORGE.yaw)
  for (const [dx, dz, r] of [
    [0.02, -0.02, 0.042],
    [0.05, 0.03, 0.036],
    [-0.01, 0.028, 0.032],
  ] as const) {
    const [cx, cz] = at(dx, dz)
    pushPebble(positions, colors, cx, cz, r, r * 0.75, COAL, y + 0.1)
  }
}

/** 膛里两块烧红的坯料：这座建筑的点缀色 */
export function pushForgeBillet(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const at = localFrame(FORGE.x, FORGE.z, FORGE.yaw)
  for (const [dx, dz, r] of [
    [0.038, 0, 0.03],
    [0, -0.026, 0.024],
  ] as const) {
    const [cx, cz] = at(dx, dz)
    pushPebble(positions, colors, cx, cz, r, r * 0.8, HOT_IRON, y + 0.105)
  }
}

/** 铁砧的砧体：宽面 → 收腰 → 宽座 + 锤角，靠腰身的凹凸出轮廓，不靠色（墩与坯料另件） */
export function pushAnvilBase(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const at = localFrame(ANVIL.x, ANVIL.z, ANVIL.yaw)
  pushSlab(positions, colors, [ANVIL.x, y + 0.17, ANVIL.z], [0.19, 0.04, 0.135], ANVIL.yaw, IRON_DARK)
  pushSlab(positions, colors, [ANVIL.x, y + 0.22, ANVIL.z], [0.075, 0.065, 0.07], ANVIL.yaw, IRON_DARK)
  pushSlab(positions, colors, [ANVIL.x, y + 0.275, ANVIL.z], [0.24, 0.04, 0.1], ANVIL.yaw, IRON_DARK)
  const [hx, hz] = at(0.15, 0)
  pushSlab(positions, colors, [hx, y + 0.28, hz], [0.105, 0.035, 0.052], ANVIL.yaw, IRON_DARK, -0.32)
}

/** 砧上一块烧红的坯料 */
export function pushAnvilIron(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const at = localFrame(ANVIL.x, ANVIL.z, ANVIL.yaw)
  const [ix, iz] = at(-0.01, 0.012)
  pushSlab(positions, colors, [ix, y + 0.31, iz], [0.09, 0.025, 0.048], ANVIL.yaw + 0.35, HOT_IRON)
}

/** 搁在墩边的锤：柄斜搭、锤头压在砧角旁 */
export function pushAnvilHammer(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const at = localFrame(ANVIL.x, ANVIL.z, ANVIL.yaw)
  const [fx, fz] = at(-0.12, 0.085)
  const [tx, tz] = at(-0.06, 0.05)
  pushBeam(positions, colors, [fx, y + 0.01, fz], [tx, y + 0.2, tz], 0.013, WOOD, 6, C.endGrain)
  pushSlab(positions, colors, [tx, y + 0.215, tz], [0.045, 0.055, 0.04], ANVIL.yaw + 1.2, IRON_DARK)
}

/** 工作台的架身：两条腿顶一块厚板台面 */
export function pushWorkbenchFrame(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const at = localFrame(BENCH.x, BENCH.z, BENCH.yaw)
  for (const side of [-1, 1]) {
    const [lx, lz] = at(side * 0.18, 0)
    pushBeam(positions, colors, [lx, y, lz], [lx, y + 0.2, lz], 0.022, WOOD_DEEP, 6, C.endGrain)
  }
  pushSlab(positions, colors, [BENCH.x, y + 0.225, BENCH.z], [0.46, 0.045, 0.19], BENCH.yaw, WOOD)
}

/** 台上的两件工具：装好柄的铁头工具与一把木槌（柄斜搁台面，头压在柄尾） */
const BENCH_TOOLS = [
  { from: [-0.09, -0.03], to: [0.06, -0.015], radius: 0.012, headY: 0.29, head: [0.042, 0.042, 0.07], headYaw: 0.1, headColor: IRON_DARK },
  { from: [-0.12, 0.055], to: [0.015, 0.065], radius: 0.011, headY: 0.288, head: [0.05, 0.045, 0.05], headYaw: 1.35, headColor: WOOD_DEEP },
] as const

/** 台上工具的件数：施工动画按这个件数排队 */
export const BENCH_TOOL_COUNT = BENCH_TOOLS.length

/** 台上的一件工具：`index` 按 `BENCH_TOOLS` 表 —— 施工动画一件件搁时用 */
export function pushWorkbenchTool(positions: number[], colors: number[], index: number): void {
  const tool = BENCH_TOOLS[index]
  if (tool === undefined) return
  const y = BASE_Y + 0.003
  const at = localFrame(BENCH.x, BENCH.z, BENCH.yaw)
  const [fx, fz] = at(tool.from[0], tool.from[1])
  const [tx, tz] = at(tool.to[0], tool.to[1])
  pushBeam(positions, colors, [fx, y + 0.27, fz], [tx, y + 0.27, tz], tool.radius, WOOD, 6, C.endGrain)
  pushSlab(positions, colors, [tx, y + tool.headY, tz], tool.head, BENCH.yaw + tool.headYaw, tool.headColor)
}

/** 工具架的架身：两根立杆挑一根横梁（挂着的工具另由 `pushToolRackTool` 一件件挂上） */
export function pushToolRackFrame(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const at = localFrame(RACK.x, RACK.z, RACK.yaw)
  for (const side of [-1, 1]) {
    const [px, pz] = at(side * 0.21, 0)
    pushBeam(positions, colors, [px, y, pz], [px, y + 0.42, pz], 0.022, WOOD_DEEP, 6, C.endGrain)
  }
  const [l0x, l0z] = at(-0.24, 0)
  const [l1x, l1z] = at(0.24, 0)
  pushBeam(positions, colors, [l0x, y + 0.415, l0z], [l1x, y + 0.415, l1z], 0.022, WOOD, 6, C.endGrain)
}

/** 架上挂着的三件工具：锤、斧、锯 —— 件件只是「工具」这种资源的一件，不分具体名目 */
const RACK_TOOLS = [
  // 锤：横头；斧：立刃、宽面朝着主视角；锯：薄板也朝主视角 —— 件件轮廓不同，远看才不是三个桶
  { dx: -0.13, head: [0.085, 0.035, 0.042], yaw: 1.35 },
  { dx: 0, head: [0.026, 0.1, 0.085], yaw: 1.29 },
  { dx: 0.13, head: [0.1, 0.042, 0.012], yaw: 2.86 },
] as const

/** 架上工具的件数：施工动画按这个件数排队 */
export const RACK_TOOL_COUNT = RACK_TOOLS.length

/** 架上挂着的一件工具：`index` 按 `RACK_TOOLS` 表 —— 施工动画一件件挂时用 */
export function pushToolRackTool(positions: number[], colors: number[], index: number): void {
  const tool = RACK_TOOLS[index]
  if (tool === undefined) return
  const y = BASE_Y + 0.003
  const at = localFrame(RACK.x, RACK.z, RACK.yaw)
  const [gx, gz] = at(tool.dx, 0.012)
  pushBeam(positions, colors, [gx, y + 0.405, gz], [gx, y + 0.25, gz], 0.011, WOOD, 6, C.endGrain)
  pushSlab(positions, colors, [gx, y + 0.23, gz], tool.head, RACK.yaw + tool.yaw, IRON_DARK)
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

/** 家当脚下各垫一片踩实的土 */
export const GROUND_PATCHES = [
  { x: FORGE.x, z: FORGE.z, radius: 0.25, sides: 12, seed: 3, color: C.dirt },
  { x: ANVIL.x, z: ANVIL.z, radius: 0.2, sides: 10, seed: 5, color: C.dirt },
  { x: BENCH.x, z: BENCH.z, radius: 0.26, sides: 10, seed: 7, color: C.dirt },
  { x: RACK.x, z: RACK.z, radius: 0.23, sides: 10, seed: 9, color: C.dirt },
  { x: BASKET.x, z: BASKET.z, radius: 0.14, sides: 8, seed: 11, color: C.dirt },
  { x: STUMP.x, z: STUMP.z, radius: 0.12, sides: 8, seed: 13, color: C.dirt },
] as const

/** 一片踩实的土：`index` 按 `GROUND_PATCHES` 表 —— 施工动画一片片铺时用 */
export function pushWorkshopGroundPatch(positions: number[], colors: number[], index: number): void {
  const patch = GROUND_PATCHES[index]
  if (patch === undefined) return
  pushDisc(positions, colors, patch.x, patch.z, patch.radius, patch.sides, PATCH_Y, patch.color, 1, patch.seed)
}

/** 帐篷、灶、砧、台、架、筐、树墩各自的软阴影落点（树影由树那套自己画） */
export const WORKSHOP_SHADOW = {
  tent: { x: TENT.x, z: TENT.z, radius: 0.7 },
  forge: { x: FORGE.x, z: FORGE.z, radius: 0.26 },
  anvil: { x: ANVIL.x, z: ANVIL.z, radius: 0.22 },
  bench: { x: BENCH.x, z: BENCH.z, radius: 0.28 },
  rack: { x: RACK.x, z: RACK.z, radius: 0.26 },
  basket: { x: BASKET.x, z: BASKET.z, radius: 0.16 },
  stump: { x: STUMP.x, z: STUMP.z, radius: 0.13 },
} as const

/** 帐篷、灶、砧、台、架、筐、树墩各自的软阴影（工地态架还没立，不给架的影子） */
export function pushWorkshopShadow(
  positions: number[],
  options: { readonly rack?: boolean } = {},
): void {
  const { rack = true } = options
  pushSoftShadow(positions, [
    WORKSHOP_SHADOW.tent,
    WORKSHOP_SHADOW.forge,
    WORKSHOP_SHADOW.anvil,
    WORKSHOP_SHADOW.bench,
    ...(rack ? [WORKSHOP_SHADOW.rack] : []),
    WORKSHOP_SHADOW.basket,
    WORKSHOP_SHADOW.stump,
  ])
}

/** 灶口的地面光池：贴着灶口铺开 */
export function pushWorkshopGlow(glowPositions: number[], glowColors: number[]): void {
  const at = localFrame(FORGE.x, FORGE.z, FORGE.yaw)
  const [gx, gz] = at(0.15, 0)
  pushGlow(glowPositions, glowColors, gx, gz, 0.36, GLOW_Y)
}

/** 灶火的火苗：整簇从根部缩到 0.7（`heights` 是 0~1 的归一高度，缩顶点不影响），挂点见 `workshopFlameAt` */
export function pushWorkshopFlame(
  flamePositions: number[],
  flameHeights: number[],
  flameCores: number[],
): void {
  pushFlame(flamePositions, flameHeights, flameCores)
  for (let i = 0; i < flamePositions.length; i++) flamePositions[i] *= 0.7
}

/** 火苗挂点：灶膛口 */
export function workshopFlameAt(): { readonly x: number; readonly y: number; readonly z: number } {
  const at = localFrame(FORGE.x, FORGE.z, FORGE.yaw)
  const [fx, fz] = at(0.03, 0)
  return { x: fx, y: BASE_Y + 0.11, z: fz }
}

/** 建一座工坊（建成态）：位置都以格心为原点 */
export function buildWorkshopGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'work4', WORKSHOP_TENT)
  pushFence(bodyPositions, bodyColors, FENCE)
  for (let index = 0; index < GROUND_PATCHES.length; index++) {
    pushWorkshopGroundPatch(bodyPositions, bodyColors, index)
  }
  pushForgeBase(bodyPositions, bodyColors)
  pushForgeBack(bodyPositions, bodyColors)
  pushForgeWalls(bodyPositions, bodyColors)
  pushForgeCoal(bodyPositions, bodyColors)
  pushForgeBillet(bodyPositions, bodyColors)
  pushStump(bodyPositions, bodyColors, { x: ANVIL.x, z: ANVIL.z })
  pushAnvilBase(bodyPositions, bodyColors)
  pushAnvilIron(bodyPositions, bodyColors)
  pushAnvilHammer(bodyPositions, bodyColors)
  pushWorkbenchFrame(bodyPositions, bodyColors)
  for (let index = 0; index < BENCH_TOOLS.length; index++) {
    pushWorkbenchTool(bodyPositions, bodyColors, index)
  }
  pushToolRackFrame(bodyPositions, bodyColors)
  for (let index = 0; index < RACK_TOOLS.length; index++) {
    pushToolRackTool(bodyPositions, bodyColors, index)
  }
  pushOreBasket(bodyPositions, bodyColors)
  pushStump(bodyPositions, bodyColors, STUMP)

  const doorGlowPositions: number[] = []
  const doorGlowColors: number[] = []
  pushTentGlow(doorGlowPositions, doorGlowColors, TENT, tentSway, { floorY: GLOW_Y })
  // 灶火的光池：贴着灶口铺开
  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushWorkshopGlow(glowPositions, glowColors)

  const flamePositions: number[] = []
  const flameHeights: number[] = []
  const flameCores: number[] = []
  pushWorkshopFlame(flamePositions, flameHeights, flameCores)

  const shadowPositions: number[] = []
  pushWorkshopShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'workshop-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'workshop-shadow'),
      doorGlow: buildingGeometryOf(doorGlowPositions, doorGlowColors, 'workshop-door-glow'),
      glow: buildingGeometryOf(glowPositions, glowColors, 'workshop-glow'),
      flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'workshop-flame'),
      flameAt: workshopFlameAt(),
    },
    flags: [],
    trees: TREES,
  }
}
