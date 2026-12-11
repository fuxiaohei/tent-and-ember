/**
 * 砖窑（建成态）：一座鼓肚的圆窑是全场主角 —— 矮圆筒窑身、一肚穹顶、两道砖缝箍带，
 * 窑口朝 +z 开（暗膛 + 两块立砖 + 膛里的余烬，夜里膛口的火光会亮）；
 * 烧窑的烟从窑顶烟道口冒出去。干活帐篷缩到最小一档贴在左后，只当料具棚。
 *
 * 左前晾砖场：砖坯一行行摊在地上走水（泥色取矿点的黏土色档）；窑边码着烧好的
 * 砖垛，层与层十字交叉；右前码着烧窑的柴；中间是和好的泥堆（插着铲）与水桶 ——
 * 泥、水、柴、窑、砖，从左到右就是烧砖这一套动作的顺序。
 *
 * 与其它建筑同一套做法：明暗按三角形法线烘进顶点色，不依赖灯光；
 * 树不在建筑几何里（走 `treeModel.ts`，会摆、会换季）。拆成几份几何 ——
 * 本体、阴影、门洞暖光、火苗、膛口光池、烟。
 * 全部只产出 `BufferGeometry`，不含材质与场景。
 */
import type { Color } from 'three/webgpu'
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBarrel,
  pushBeam,
  pushDisc,
  pushPebble,
  pushRingBand,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { buildingGeometryOf, wobble } from '@src/game/models/kit/geometry'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import type { FinishedBuilding, SmokeColumn } from '@src/game/models/types'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { buildSmokeColumn } from '@src/game/models/parts/smokeModel'
import { CLAY_COLORS, CLAY_WET } from '@src/game/models/nature/depositModel'
import {
  BARREL,
  BRICK_KILN_TENT,
  FENCE,
  FIRED_BRICK,
  KILN,
  KILN_BAND,
  KILN_BODY,
  KILN_MOUTH,
  LOGS,
  MUD,
  RAW_ROWS,
  STACKS,
  TENT,
  TREES,
  type BrickSpot,
} from '@src/game/models/buildings/brickKilnStyle'

const C = PALETTE

/** 一块砖：扁方块，各块歪一点 —— 块与块之间的缝才看得出是一块块的 */
function pushBrick(
  positions: number[],
  colors: number[],
  spot: BrickSpot,
  y: number,
  color: Color,
  size: readonly [number, number, number],
  index = 0,
): void {
  const jitter = (wobble(index, 29) - 0.5) * 0.012
  pushSlab(
    positions,
    colors,
    [spot.x, y + size[1] / 2, spot.z],
    size,
    spot.yaw + jitter,
    color,
  )
}

/** 晾砖场：砖坯一行行摊在地上走水，行内等分、行与行错开半块 */
function pushRawRows(positions: number[], colors: number[]): void {
  let index = 0
  for (const row of RAW_ROWS) {
    const dirX = Math.cos(row.yaw)
    const dirZ = Math.sin(row.yaw)
    for (let i = 0; i < row.count; i++) {
      const along = (i - (row.count - 1) / 2) * 0.105
      pushBrick(
        positions,
        colors,
        { x: row.x + dirX * along, z: row.z + dirZ * along, yaw: row.yaw },
        BASE_Y + 0.003,
        CLAY_COLORS[(index % 2) + 2]!,
        [0.085, 0.024, 0.055],
        index,
      )
      index++
    }
  }
}

/** 砖垛：烧好的砖层与层错开半块码（跑砖式），缝才透气 */
function pushBrickStacks(positions: number[], colors: number[]): void {
  let index = 0
  for (const stack of STACKS) {
    const dirX = Math.cos(stack.yaw)
    const dirZ = Math.sin(stack.yaw)
    for (let course = 0; course < stack.courses; course++) {
      const shift = (course % 2) * 0.039
      for (let i = 0; i < 3; i++) {
        const along = (i - 1) * 0.078 + shift
        pushBrick(
          positions,
          colors,
          { x: stack.x + dirX * along, z: stack.z + dirZ * along, yaw: stack.yaw },
          BASE_Y + 0.003 + course * 0.034,
          FIRED_BRICK,
          [0.075, 0.03, 0.05],
          index,
        )
        index++
      }
    }
  }
}

/** 窑口的中心：贴着筒壁外沿（`1.02 × radius`），暗膛与砖才嵌在窑面上而不被筒身吃掉 */
function mouthOf(): { readonly x: number; readonly z: number } {
  return {
    x: KILN.x + Math.cos(KILN.yaw) * KILN.radius * 1.02,
    z: KILN.z + Math.sin(KILN.yaw) * KILN.radius * 1.02,
  }
}

/**
 * 砖窑：矮圆筒窑身 + 鼓肚穹顶 + 两道砖缝箍带，正对镜头开窑口 ——
 * 暗膛、口沿两块立砖、膛里的余烬，顶上一个烟道口。
 */
function pushKiln(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  pushBeam(
    positions,
    colors,
    [KILN.x, y, KILN.z],
    [KILN.x, y + KILN.drum, KILN.z],
    KILN.radius,
    KILN_BODY,
    12,
    KILN_BODY,
  )
  pushPebble(positions, colors, KILN.x, KILN.z, KILN.radius * 1.02, KILN.dome, KILN_BODY, y + KILN.drum * 0.72)
  for (const tier of [0.3, 0.64]) {
    pushRingBand(
      positions,
      colors,
      KILN.x,
      KILN.z,
      KILN.radius * 0.98,
      KILN.radius * 1.05,
      y + KILN.drum * tier,
      12,
      KILN_BAND,
    )
  }
  // 窑口：暗膛贴着窑身，口沿两块立砖护住门框 —— 上方不压砖，火苗不能被挡
  const { x: mx, z: mz } = mouthOf()
  pushSlab(positions, colors, [mx, y + 0.105, mz], [0.06, 0.19, 0.18], KILN.yaw, KILN_MOUTH)
  const px = -Math.sin(KILN.yaw)
  const pz = Math.cos(KILN.yaw)
  for (const side of [-1, 1]) {
    pushSlab(
      positions,
      colors,
      [mx + px * side * 0.115, y + 0.075, mz + pz * side * 0.115],
      [0.055, 0.13, 0.075],
      KILN.yaw,
      FIRED_BRICK,
    )
  }
  // 膛里的余烬：两粒半埋的火种
  pushPebble(positions, colors, mx - 0.02, mz + 0.03, 0.032, 0.022, C.flame, y + 0.022)
  pushPebble(positions, colors, mx + 0.035, mz - 0.018, 0.024, 0.018, C.flameLight, y + 0.022)
  // 窑顶烟道口
  pushDisc(positions, colors, KILN.x, KILN.z, 0.065, 8, y + KILN.drum * 0.72 + KILN.dome * 0.86, KILN_MOUTH, 1, 5)
}

/** 柴堆：三根短圆木码成一摞，断口朝着外头 */
function pushLogs(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const dirX = Math.cos(LOGS.yaw)
  const dirZ = Math.sin(LOGS.yaw)
  for (const [index, offset] of [-0.045, 0.045].entries()) {
    pushBeam(
      positions,
      colors,
      [LOGS.x - dirX * 0.13 + dirZ * offset, y + 0.035 + index * 0.006, LOGS.z - dirZ * 0.13 - dirX * offset],
      [LOGS.x + dirX * 0.13 + dirZ * offset, y + 0.035 + index * 0.006, LOGS.z + dirZ * 0.13 - dirX * offset],
      0.035,
      C.woodDark,
      7,
      C.endGrain,
    )
  }
  pushBeam(
    positions,
    colors,
    [LOGS.x - dirX * 0.11, y + 0.105, LOGS.z - dirZ * 0.11],
    [LOGS.x + dirX * 0.11, y + 0.105, LOGS.z + dirZ * 0.11],
    0.035,
    C.wood,
    7,
    C.endGrain,
  )
}

/** 泥料堆：两块和好的泥，铲子插在堆边 */
function pushMudHeap(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  pushPebble(positions, colors, MUD.x, MUD.z, MUD.radius, 0.09, CLAY_WET, y)
  pushPebble(positions, colors, MUD.x + 0.09, MUD.z - 0.06, MUD.radius * 0.62, 0.055, CLAY_COLORS[1]!, y)
  // 铲：木柄斜插进泥堆，宽石铲头插在泥缝里
  pushBeam(positions, colors, [MUD.x - 0.02, y + 0.3, MUD.z - 0.1], [MUD.x - 0.12, y + 0.06, MUD.z - 0.16], 0.011, C.wood, 6)
  pushSlab(positions, colors, [MUD.x - 0.13, y + 0.04, MUD.z - 0.17], [0.062, 0.075, 0.014], -0.55, C.stoneDark)
}

/** 窑、砖垛、泥堆、柴堆、水桶各自的软阴影（树影由树那套自己画） */
export function pushBrickKilnShadow(positions: number[], options: { readonly stacks?: boolean } = {}): void {
  const { stacks = true } = options
  pushSoftShadow(positions, [
    { x: TENT.x, z: TENT.z, radius: 0.7 },
    { x: KILN.x, z: KILN.z, radius: 0.62 },
    { x: MUD.x, z: MUD.z, radius: 0.26 },
    { x: LOGS.x, z: LOGS.z, radius: 0.26 },
    ...(stacks
      ? [
          { x: STACKS[0]!.x, z: STACKS[0]!.z, radius: 0.3 },
          { x: STACKS[1]!.x, z: STACKS[1]!.z, radius: 0.26 },
          { x: BARREL.x, z: BARREL.z, radius: 0.2 },
        ]
      : []),
  ])
}

/** 窑顶冒的烟：五团一份几何，烟根交给渲染层 */
export function buildBrickKilnSmoke(): SmokeColumn {
  return buildSmokeColumn({ x: KILN.x, y: BASE_Y + 0.78, z: KILN.z })
}

/**
 * 窑那部分的早期版本：窑身只起到一半、箍带只有一道，窑口还没砌立砖、膛是空的；
 * 砖坯只晾了一排、柴只搬来两根，泥堆与水桶先到场。
 */
export function pushBrickKilnSite(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  pushBeam(
    positions,
    colors,
    [KILN.x, y, KILN.z],
    [KILN.x, y + KILN.drum * 0.55, KILN.z],
    KILN.radius,
    KILN_BODY,
    12,
    KILN_BODY,
  )
  pushRingBand(
    positions,
    colors,
    KILN.x,
    KILN.z,
    KILN.radius * 0.98,
    KILN.radius * 1.05,
    y + KILN.drum * 0.3,
    12,
    KILN_BAND,
  )
  const { x: mx, z: mz } = mouthOf()
  pushSlab(positions, colors, [mx, y + 0.105, mz], [0.06, 0.19, 0.18], KILN.yaw, KILN_MOUTH)
  const row = RAW_ROWS[0]!
  const dirX = Math.cos(row.yaw)
  const dirZ = Math.sin(row.yaw)
  for (let i = 0; i < 3; i++) {
    const along = (i - 1) * 0.105
    pushBrick(
      positions,
      colors,
      { x: row.x + dirX * along, z: row.z + dirZ * along, yaw: row.yaw },
      BASE_Y + 0.003,
      CLAY_COLORS[2]!,
      [0.085, 0.024, 0.055],
      i,
    )
  }
  const logDirX = Math.cos(LOGS.yaw)
  const logDirZ = Math.sin(LOGS.yaw)
  for (const [index, offset] of [-0.045, 0.045].entries()) {
    pushBeam(
      positions,
      colors,
      [LOGS.x - logDirX * 0.13 + logDirZ * offset, y + 0.035 + index * 0.006, LOGS.z - logDirZ * 0.13 - logDirX * offset],
      [LOGS.x + logDirX * 0.13 + logDirZ * offset, y + 0.035 + index * 0.006, LOGS.z + logDirZ * 0.13 - logDirX * offset],
      0.035,
      C.woodDark,
      7,
      C.endGrain,
    )
  }
  pushMudHeap(positions, colors)
  pushBarrel(positions, colors, {
    x: BARREL.x,
    z: BARREL.z,
    radius: BARREL.radius,
    height: BARREL.height,
    top: 'water',
  })
}

/** 建一座砖窑（建成态）：位置都以格心为原点 */
export function buildBrickKilnGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'work3', BRICK_KILN_TENT)
  pushFence(bodyPositions, bodyColors, FENCE)
  // 家当脚下各垫一片踩实的土
  pushDisc(bodyPositions, bodyColors, -0.46, 0.48, 0.3, 12, PATCH_Y, C.dirt, 1, 3)
  pushDisc(bodyPositions, bodyColors, STACKS[0]!.x, STACKS[0]!.z, 0.22, 10, PATCH_Y, C.dirt, 1, 5)
  pushDisc(bodyPositions, bodyColors, STACKS[1]!.x, STACKS[1]!.z, 0.2, 10, PATCH_Y, C.dirt, 1, 7)
  pushDisc(bodyPositions, bodyColors, MUD.x, MUD.z, 0.22, 10, PATCH_Y, C.dirt, 1, 9)
  pushDisc(bodyPositions, bodyColors, LOGS.x, LOGS.z, 0.2, 10, PATCH_Y, C.dirt, 1, 11)
  pushDisc(bodyPositions, bodyColors, BARREL.x, BARREL.z, 0.15, 10, PATCH_Y, C.dirt, 1, 13)
  pushKiln(bodyPositions, bodyColors)
  pushRawRows(bodyPositions, bodyColors)
  pushBrickStacks(bodyPositions, bodyColors)
  pushLogs(bodyPositions, bodyColors)
  pushMudHeap(bodyPositions, bodyColors)
  pushBarrel(bodyPositions, bodyColors, {
    x: BARREL.x,
    z: BARREL.z,
    radius: BARREL.radius,
    height: BARREL.height,
    top: 'water',
  })

  const doorGlowPositions: number[] = []
  const doorGlowColors: number[] = []
  pushTentGlow(doorGlowPositions, doorGlowColors, TENT, tentSway, { floorY: GLOW_Y })
  const glowPositions: number[] = []
  const glowColors: number[] = []
  const mouth = mouthOf()
  // 光池往膛前挪：中心压在窑口会被窑身吃掉大半，可见的光圈就退到火苗外面了
  pushGlow(
    glowPositions,
    glowColors,
    mouth.x + Math.cos(KILN.yaw) * 0.16,
    mouth.z + Math.sin(KILN.yaw) * 0.16,
    0.55,
    GLOW_Y,
  )

  const flamePositions: number[] = []
  const flameHeights: number[] = []
  const flameCores: number[] = []
  pushFlame(flamePositions, flameHeights, flameCores)

  const shadowPositions: number[] = []
  pushBrickKilnShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'brick-kiln-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'brick-kiln-shadow'),
      doorGlow: buildingGeometryOf(doorGlowPositions, doorGlowColors, 'brick-kiln-door-glow'),
      glow: buildingGeometryOf(glowPositions, glowColors, 'brick-kiln-glow'),
      flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'brick-kiln-flame'),
      flameAt: {
        x: mouth.x + Math.cos(KILN.yaw) * 0.05,
        y: BASE_Y + 0.045,
        z: mouth.z + Math.sin(KILN.yaw) * 0.05,
      },
      smoke: buildBrickKilnSmoke(),
    },
    flags: [],
    trees: TREES,
  }
}
