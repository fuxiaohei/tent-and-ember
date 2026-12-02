/**
 * 木材厂（建成态）：一顶精致帐篷（`living` 档）当主帐，锯木台在正前开锯 ——
 * 台面立着圆锯片、一块待锯的板搭在台上，是全场的第二主角；
 * 原木堆、板堆、木牌与树桩围着它转，树比别家多几棵（圆冠与松混着）。
 *
 * 与伐木场同一套木头件：原木堆 / 板堆 / 树桩复用 `parts/lumberWood.ts`，
 * 帐篷复用 `tentModel.ts`，木牌的横原木用 `kit/primitives.ts` 的 `pushLog`（自带年轮端面）。
 * 锯木台与木牌只此一家，画法在本文件里。
 * 明暗按三角形法线烘进顶点色，不依赖灯光；树不在建筑几何里（走 `treeModel.ts`，会摆、会换季）。
 * 拆成三份几何 —— 本体、阴影、门洞暖光。
 * 全部只产出 `BufferGeometry`，不含材质与场景。
 */
import { BASE_Y, GLOW_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushLog, pushSlab, pushStoneFoot } from '@src/game/models/kit/primitives'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf, localFrame, type Vec3 } from '@src/game/models/kit/geometry'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import {
  pushLogStack,
  pushPlankStack,
  pushStump,
} from '@src/game/models/parts/lumberWood'
import type { FinishedBuilding } from '@src/game/models/types'
import type { StumpSpot } from '@src/game/models/buildings/sawmillStyle'
import {
  FENCE,
  LOOSE_LOG,
  LOG_SIGN,
  LOG_STACK,
  PLANK_STACK,
  SAW_TABLE,
  STUMPS,
  TENT,
  TREES,
  type LogSignSpot,
  type SawTableSpot,
} from '@src/game/models/buildings/sawmillStyle'

const C = PALETTE

/**
 * 锯木台：四腿一方台，圆锯片从台面立起来、轴心一枚深色轮毂，
 * 一块待锯的板斜搭在台上、正好从锯口里过去。
 * 台面的长向是局部 x，锯片顺着它立（薄片沿局部 z）。
 */
export function pushSawTable(
  positions: number[],
  colors: number[],
  spot: SawTableSpot,
  built: { readonly blade: boolean; readonly plank: boolean },
): void {
  const place = localFrame(spot.x, spot.z, spot.yaw)
  const at = (lx: number, ly: number, lz: number): Vec3 => {
    const [x, z] = place(lx, lz)
    return [x, ly, z]
  }
  // 台面与四条腿
  pushSlab(positions, colors, at(0, 0.24, 0), [0.44, 0.022, 0.24], spot.yaw, C.woodLight)
  for (const lx of [-0.18, 0.18]) {
    for (const lz of [-0.09, 0.09]) {
      pushBeam(positions, colors, at(lx, BASE_Y * 0.6, lz), at(lx, 0.235, lz), 0.016, C.wood, 6, C.woodDark)
    }
    // 侧横撑：两头各一根，把四条腿箍住
    pushBeam(positions, colors, at(lx, 0.1, -0.09), at(lx, 0.1, 0.09), 0.011, C.woodDark, 5)
  }
  if (!built.blade) return
  // 圆锯片：立着的薄圆片 + 轮毂，从台面的缝里探出头
  pushBeam(positions, colors, at(-0.03, 0.305, -0.006), at(-0.03, 0.305, 0.006), 0.075, C.stoneDark, 14, C.stone)
  pushBeam(positions, colors, at(-0.03, 0.305, -0.012), at(-0.03, 0.305, 0.012), 0.02, C.door, 8)
  if (!built.plank) return
  // 待锯的板：斜搭在台面上，一头探出台边、正好压着锯口
  pushSlab(positions, colors, at(0.07, 0.262, 0.03), [0.36, 0.016, 0.09], spot.yaw + 0.08, C.endGrain)
}

/**
 * 木牌：一根粗桩顶着一截横原木（年轮端面朝着镜头），木下挂一面小布招 ——
 * 「这儿锯木头」的招牌。桩脚压四块石头，跟旗杆同一套收尾。
 * 建造中只立桩（`built` 为 false），横木与布招是后来上的。
 */
export function pushLogSign(
  positions: number[],
  colors: number[],
  spot: LogSignSpot,
  built = true,
): void {
  const place = localFrame(spot.x, spot.z, spot.yaw)
  const at = (lx: number, ly: number, lz: number): Vec3 => {
    const [x, z] = place(lx, lz)
    return [x, ly, z]
  }
  pushBeam(positions, colors, at(0, BASE_Y * 0.6, 0), at(0, BASE_Y + 0.44, 0), 0.03, C.woodDark, 7, C.woodLight)
  pushStoneFoot(positions, colors, spot.x, spot.z, 0.085, 0.05, 4, 0.6)
  if (!built) return
  pushLog(positions, colors, at(-0.13, 0.42, 0), at(0.13, 0.42, 0), 0.055, 8, C.bark, true)
  pushSlab(positions, colors, at(0.02, 0.335, 0.06), [0.15, 0.11, 0.008], spot.yaw, C.flag)
}

/** 躺在地上的一根原木：梢头朝外，等着上台 */
function pushLooseLog(positions: number[], colors: number[]): void {
  const place = localFrame(LOOSE_LOG.x, LOOSE_LOG.z, LOOSE_LOG.yaw)
  const half = LOOSE_LOG.length / 2
  const [fx, fz] = place(-half, 0)
  const [tx, tz] = place(half, 0)
  const y = BASE_Y + LOOSE_LOG.radius
  pushLog(positions, colors, [fx, y, fz], [tx, y, tz], LOOSE_LOG.radius, 7, C.wood, false)
}

/**
 * 脚下每件立着的货各自的软阴影（树影由树那套自己画）。
 * 建造态只给工地上已经有的那几件，位置与建成态共用。
 */
export function pushSawmillShadow(
  positions: number[],
  items: {
    readonly stumps: readonly StumpSpot[]
    readonly looseLog: boolean
  } = { stumps: STUMPS, looseLog: true },
): void {
  pushSoftShadow(positions, [
    { x: TENT.x, z: TENT.z, radius: 1 },
    { x: SAW_TABLE.x, z: SAW_TABLE.z, radius: 0.7 },
    { x: LOG_STACK.x, z: LOG_STACK.z, radius: 0.55 },
    { x: LOG_SIGN.x, z: LOG_SIGN.z, radius: 0.35 },
    { x: PLANK_STACK.x, z: PLANK_STACK.z, radius: 0.5 },
    ...items.stumps.map((stump) => ({ x: stump.x, z: stump.z, radius: 0.26 })),
    ...(items.looseLog ? [{ x: LOOSE_LOG.x, z: LOOSE_LOG.z, radius: 0.3 }] : []),
  ])
}

/** 建一座木材厂（建成态）：位置都以格心为原点 */
export function buildSawmillGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'living')
  pushSawTable(bodyPositions, bodyColors, SAW_TABLE, { blade: true, plank: true })
  pushLogStack(bodyPositions, bodyColors, LOG_STACK)
  pushLogSign(bodyPositions, bodyColors, LOG_SIGN)
  pushPlankStack(bodyPositions, bodyColors, PLANK_STACK)
  for (const stump of STUMPS) pushStump(bodyPositions, bodyColors, stump.x, stump.z, stump.radius, stump.height)
  pushLooseLog(bodyPositions, bodyColors)
  pushFence(bodyPositions, bodyColors, FENCE)

  const doorGlowPositions: number[] = []
  const doorGlowColors: number[] = []
  pushTentGlow(doorGlowPositions, doorGlowColors, TENT, tentSway, { floorY: GLOW_Y })

  const shadowPositions: number[] = []
  pushSawmillShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'sawmill-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'sawmill-shadow'),
      doorGlow: buildingGeometryOf(doorGlowPositions, doorGlowColors, 'sawmill-door-glow'),
    },
    flags: [],
    trees: TREES,
  }
}
