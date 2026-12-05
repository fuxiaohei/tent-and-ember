/**
 * 熏鱼坊（建成态）：精致帐篷当主帐，熏炉 / 熏鱼架 / 烧鱼堆三件干活的家伙围着它 ——
 * 烧鱼堆上吊着鱼、火苗从石圈里立起来，烟一串串往上冒（停 / 放归渲染层）。
 *
 * 与其它建筑同一套做法：帐篷复用 `tentModel.ts`、鱼复用 `parts/fishModel.ts`、
 * 鱼箱复用渔场的 `pushFishBox`，明暗按三角形法线烘进顶点色，不依赖灯光。
 * 拆成几份几何 —— 本体、阴影、门洞暖光、火苗、光池、烟。全部只产出 `BufferGeometry`。
 */
import { BASE_Y, GLOW_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBeam,
  pushDisc,
  pushLog,
  pushPebble,
  pushRingBand,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf, localFrame, type Vec3 } from '@src/game/models/kit/geometry'
import type { FinishedBuilding, SmokeColumn } from '@src/game/models/types'
import { pushFireplace, pushFireplaceUnlit, type CampFireSpot } from '@src/game/models/buildings/campModel'
import { pushFishBox } from '@src/game/models/buildings/fisheryModel'
import { pushFish } from '@src/game/models/parts/fishModel'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { pushLogStack } from '@src/game/models/parts/lumberWood'
import { buildSmokeColumn } from '@src/game/models/parts/smokeModel'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import {
  FISH_BOX,
  FIRE,
  JAR,
  KILN,
  LOG_STACK,
  PEBBLES,
  RACK,
  ROAST,
  SMOKE_ROOT,
  SMOKEHOUSE_TENT,
  TENT,
  TREES,
  type KilnSpot,
  type RackSpot,
  type RoastSpot,
} from '@src/game/models/buildings/smokehouseStyle'

const C = PALETTE

/** 局部坐标 → 世界（y 不变换）：熏炉 / 熏鱼架 / 烧鱼堆共用一份 */
function frameOf(spot: { readonly x: number; readonly z: number; readonly yaw: number }): (
  lx: number,
  ly: number,
  lz: number,
) => Vec3 {
  const place = localFrame(spot.x, spot.z, spot.yaw)
  return (lx, ly, lz) => {
    const [x, z] = place(lx, lz)
    return [x, ly, z]
  }
}

/**
 * 熏炉：短圆木叠出来的圆筒（两圈圆木头、两道黑箍），顶上一片木盖，
 * 火口开在正前方 —— 洞里埋着亮炭，白天也看得见那点红。
 * `built` 为 false 只码到一半高：没盖、没火口。
 */
export function pushKiln(
  positions: number[],
  colors: number[],
  spot: KilnSpot,
  built = true,
): void {
  const at = frameOf(spot)
  const top = BASE_Y + spot.height * (built ? 1 : 0.66)
  pushBeam(positions, colors, at(0, BASE_Y, 0), at(0, top, 0), spot.radius * 0.92, C.woodDark, 10, C.endGrain)
  // 叠在外面的一圈圈圆木头：两层、每层五根，年轮朝着外头
  const courses = built ? 2 : 1
  for (let course = 0; course < courses; course++) {
    const y = BASE_Y + 0.07 + course * 0.11
    for (let index = 0; index < 5; index++) {
      const angle = (index / 5) * Math.PI * 2 + course * 0.35
      const radius = spot.radius * 0.88
      const along = 0.052
      // 一根短圆木沿切线方向贴在筒身上（局部极坐标摆，随炉子转）
      const [fx, fy, fz] = at(
        Math.cos(angle) * radius - Math.sin(angle) * along,
        y,
        Math.sin(angle) * radius + Math.cos(angle) * along,
      )
      const [tx, , tz] = at(
        Math.cos(angle) * radius + Math.sin(angle) * along,
        y,
        Math.sin(angle) * radius - Math.cos(angle) * along,
      )
      pushLog(positions, colors, [fx, fy, fz], [tx, fy, tz], 0.03, 6, C.wood, true)
    }
  }
  if (!built) return
  // 两道黑箍把这摞木头箍成一只桶
  for (const y of [0.1, 0.215]) {
    pushRingBand(positions, colors, spot.x, spot.z, spot.radius * 0.88, spot.radius * 1.02, BASE_Y + y, 12, C.door)
  }
  // 盖：一片圆木板 + 顶上一枚小把手
  const lidY = top + 0.002
  pushDisc(positions, colors, spot.x, spot.z, spot.radius * 0.86, 10, lidY, C.woodLight, 1.06)
  pushBeam(positions, colors, at(0, lidY, 0), at(0, lidY + 0.032, 0), 0.012, C.door, 6, C.endGrain)
  // 火口：一块凹进去的黑洞，里头两粒埋着的亮炭
  const [sx, , sz] = at(spot.radius * 0.86, BASE_Y + 0.058, 0)
  pushSlab(positions, colors, [sx, BASE_Y + 0.058, sz], [0.016, 0.075, 0.1], spot.yaw, C.door)
  const [ex, , ez] = at(spot.radius * 0.76, 0, 0.03)
  pushPebble(positions, colors, ex, ez, 0.028, 0.022, C.flame, BASE_Y + 0.03)
  const [gx, , gz] = at(spot.radius * 0.7, 0, -0.042)
  pushPebble(positions, colors, gx, gz, 0.02, 0.016, C.flameLight, BASE_Y + 0.028)
}

/**
 * 熏鱼架：两根立柱撑起上下两根横梁，鱼尾巴挂在梁上、头朝下倒吊着晾；
 * 架子底下一口没点火的火塘 —— 烟要省着用，烧鱼堆那口才冒烟。
 * `built` 为 false 只立柱与下梁：上梁和鱼是后来挂的。
 */
export function pushFishRack(
  positions: number[],
  colors: number[],
  spot: RackSpot,
  built = true,
): void {
  const at = frameOf(spot)
  const half = spot.width / 2
  const top = BASE_Y + spot.height
  for (const side of [-1, 1]) {
    const [x, , z] = at(side * half, 0, 0)
    pushBeam(positions, colors, [x, BASE_Y, z], [x, top, z], 0.022, C.wood, 6, C.endGrain)
    // 顶上一小块叉口，横梁搁得稳
    pushSlab(positions, colors, [x, top + 0.008, z], [0.05, 0.018, 0.05], spot.yaw, C.woodDark)
  }
  const railY = BASE_Y + spot.height * 0.62
  pushBeam(positions, colors, at(-half, railY, 0), at(half, railY, 0), 0.013, C.woodDark, 6)
  if (!built) return
  // 上梁与鱼是后来挂的
  pushBeam(positions, colors, at(-half, top, 0), at(half, top, 0), 0.015, C.woodDark, 6, C.endGrain)
  // 鱼倒挂着：上梁两条、下梁三条，尾巴挂在梁上
  for (const [index, side] of [-1, 1].entries()) {
    const [x, , z] = at(side * spot.width / 3.2, 0, 0)
    pushFish(positions, colors, {
      x,
      z,
      y: top - 0.075,
      yaw: spot.yaw + Math.PI / 2,
      length: 0.12,
      width: 0.05,
      tone: index === 1 ? 1 : 0,
      vertical: true,
    })
  }
  for (const [index, side] of [-1, 0, 1].entries()) {
    const [x, , z] = at(side * spot.width / 2.8, 0, 0)
    pushFish(positions, colors, {
      x,
      z,
      y: railY - 0.07,
      yaw: spot.yaw + Math.PI / 2 + side * 0.12,
      length: 0.115,
      width: 0.048,
      tone: index === 1 ? 1 : 0,
      vertical: true,
    })
  }
  // 底下的火塘：石头圈、灰与柴都码好，只是还没点
  pushFireplaceUnlit(positions, colors, { x: spot.x, z: spot.z, baseY: 0.06 })
}

/**
 * 烧鱼堆：石圈火塘里立着火苗，两根叉口立柱架一根横杆，三条鱼吊在火上熏。
 * 烟从这里冒（`SMOKE_ROOT`）；`built` 为 false 只留火塘与立柱。
 */
export function pushRoastPit(
  positions: number[],
  colors: number[],
  spot: RoastSpot,
  built = true,
): void {
  const at = frameOf(spot)
  const fire: CampFireSpot = { x: spot.x, z: spot.z, baseY: 0.06 }
  if (built) {
    pushFireplace(positions, colors, fire)
  } else {
    pushFireplaceUnlit(positions, colors, fire)
  }
  const half = 0.17
  for (const side of [-1, 1]) {
    const [x, , z] = at(side * half, 0, 0)
    pushBeam(positions, colors, [x, BASE_Y, z], [x, BASE_Y + spot.poleHeight, z], 0.024, C.wood, 6, C.endGrain)
  }
  if (!built) return
  pushBeam(positions, colors, at(-half, BASE_Y + spot.poleHeight, 0), at(half, BASE_Y + spot.poleHeight, 0), 0.016, C.woodDark, 6, C.endGrain)
  // 三条鱼吊在火上：尾巴挂在杆上、正对着火苗
  for (const [index, side] of [-1, 0, 1].entries()) {
    const [x, , z] = at(side * 0.115, 0, 0)
    pushFish(positions, colors, {
      x,
      z,
      y: BASE_Y + spot.poleHeight - 0.075,
      yaw: spot.yaw + Math.PI / 2 + side * 0.15,
      length: 0.12,
      width: 0.05,
      tone: index === 1 ? 1 : 0,
      vertical: true,
    })
  }
}

/** 陶罐：鼓身子、细颈、外翻的口沿，口里一片黑 */
function pushClayJar(
  positions: number[],
  colors: number[],
  spot: { readonly x: number; readonly z: number },
): void {
  pushBeam(positions, colors, [spot.x, BASE_Y, spot.z], [spot.x, BASE_Y + 0.1, spot.z], 0.052, C.band, 9, C.trim)
  pushBeam(positions, colors, [spot.x, BASE_Y + 0.1, spot.z], [spot.x, BASE_Y + 0.135, spot.z], 0.03, C.band, 8)
  pushRingBand(positions, colors, spot.x, spot.z, 0.03, 0.046, BASE_Y + 0.138, 9, C.dirt, 1.04)
  pushDisc(positions, colors, spot.x, spot.z, 0.028, 8, BASE_Y + 0.139, C.door, 1)
}

/**
 * 脚下每件立着的货各自的软阴影（树影由树那套自己画）。
 * 建造态只给工地上已经有的那几件，位置与建成态共用。
 */
export function pushSmokehouseShadow(
  positions: number[],
  items: { readonly jar: boolean; readonly logs: boolean } = { jar: true, logs: true },
): void {
  pushSoftShadow(positions, [
    { x: TENT.x, z: TENT.z, radius: 1 },
    { x: KILN.x, z: KILN.z, radius: 0.35 },
    { x: RACK.x, z: RACK.z, radius: 0.5 },
    { x: ROAST.x, z: ROAST.z, radius: 0.55 },
    { x: FISH_BOX.x, z: FISH_BOX.z, radius: 0.3 },
    ...(items.jar ? [{ x: JAR.x, z: JAR.z, radius: 0.18 }] : []),
    ...(items.logs ? [{ x: LOG_STACK.x, z: LOG_STACK.z, radius: 0.3 }] : []),
  ])
}

/** 烟：烧鱼堆上一串烟团（停 / 放在渲染层，几何只是烟团的形状） */
export function buildSmokehouseSmoke(): SmokeColumn {
  return buildSmokeColumn(SMOKE_ROOT)
}

/** 建一座熏鱼坊（建成态）：位置都以格心为原点 */
export function buildSmokehouseGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'living', SMOKEHOUSE_TENT)
  pushKiln(bodyPositions, bodyColors, KILN)
  pushFishRack(bodyPositions, bodyColors, RACK)
  pushRoastPit(bodyPositions, bodyColors, ROAST)
  pushFishBox(bodyPositions, bodyColors, FISH_BOX)
  pushClayJar(bodyPositions, bodyColors, JAR)
  pushLogStack(bodyPositions, bodyColors, LOG_STACK)
  for (const pebble of PEBBLES) {
    pushPebble(bodyPositions, bodyColors, pebble.x, pebble.z, pebble.radius, pebble.radius * 0.8, C.stone, BASE_Y)
  }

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
  pushSmokehouseShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'smokehouse-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'smokehouse-shadow'),
      doorGlow: buildingGeometryOf(doorGlowPositions, doorGlowColors, 'smokehouse-door-glow'),
      flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'smokehouse-flame'),
      flameAt: { x: FIRE.x, y: FIRE.baseY, z: FIRE.z },
      glow: buildingGeometryOf(glowPositions, glowColors, 'smokehouse-glow'),
      smoke: buildSmokehouseSmoke(),
    },
    flags: [],
    trees: TREES,
  }
}
