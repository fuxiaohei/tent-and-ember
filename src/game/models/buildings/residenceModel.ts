import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE as C } from '@src/game/models/kit/palette'
import { pushBarrel, pushBeam, pushDisc, pushLog, pushPebble, pushSlab } from '@src/game/models/kit/primitives'
import { TAU, buildingGeometryOf, localFrame, polarPoint, wobble, type SwayRange, type Vec3 } from '@src/game/models/kit/geometry'
import { quadSide } from '@src/game/models/kit/light'
import { pushFence, type FenceTone } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { pushDoorMat } from './campDetails'
import { BARREL, BENCH, CHILD_FABRIC, FENCE, FENCE_TONE, HEARTH, LINE, RESIDENCE_TENT, SMALL_TENT, TENT, TREES } from './residenceStyle'

const dx = LINE.to.x - LINE.from.x
const dz = LINE.to.z - LINE.from.z
const yaw = Math.atan2(dz, dx)
const top = BASE_Y + LINE.height
const normal: Vec3 = [-Math.sin(yaw), 0, Math.cos(yaw)]

/** 绳、夹子和衣物上沿共用下垂折线。 */
function onLine(t: number, drop = 0, fold = 0): Vec3 {
  return [LINE.from.x + dx * t + normal[0] * fold, top - 0.085 * Math.min(t, 1 - t) - drop,
    LINE.from.z + dz * t + normal[2] * fold]
}

export function pushClotheslineFrame(p: number[], c: number[]): void {
  for (const t of [0, 1]) {
    pushBeam(p, c, onLine(t, LINE.height), onLine(t, -0.025), 0.019, C.wood, 6, C.endGrain)
    pushBeam(p, c, onLine(t, 0.038), onLine(t, 0.014), 0.022, C.woodDark, 6)
  }
  pushBeam(p, c, onLine(0), onLine(0.5), 0.006, C.rope, 4)
  pushBeam(p, c, onLine(0.5), onLine(1), 0.006, C.rope, 4)
}

export function pushClotheslineCloths(p: number[], c: number[]): SwayRange[] {
  const ranges: SwayRange[] = []
  for (const { t, length, color, stripe, shirt } of LINE.cloths) {
    const width = shirt ? 0.112 : 0.12
    for (const side of [-1, 1]) {
      pushSlab(p, c, onLine(t + side * 0.077), [0.02, 0.045, 0.022], yaw, C.woodLight)
    }
    const start = p.length / 3
    const middle = (d: number) => onLine(t, d, d * 0.15)
    const hem = length - 0.028
    for (const side of [-1, 1]) {
      const edge = (d: number) => onLine(t + side * width, d)
      const seam = shirt ? 0.075 : 0
      if (shirt) {
        const sleeve = t + side * 0.188
        quadSide(p, c, edge(0), onLine(sleeve, 0.035), onLine(sleeve, 0.093), edge(seam), color, 1, normal)
        quadSide(p, c, edge(seam), middle(seam), middle(0), edge(0), color, 1, normal)
      }
      quadSide(p, c, edge(hem), middle(hem), middle(seam), edge(seam), color, 1, normal)
      quadSide(p, c, edge(length), middle(length), middle(hem), edge(hem), stripe, 1, normal)
    }
    // 同一块布共用固定线，折脊两侧的重合顶点随风同移。
    const pinned = Math.min(onLine(t - width)[1], middle(0)[1], onLine(t + width)[1])
    ranges.push({ start, end: p.length / 3, flex: y => Math.max(0, (pinned - y) / length) })
  }
  return ranges
}

export function pushWaterBarrel(p: number[], c: number[]): void {
  pushBarrel(p, c, { ...BARREL, top: 'water' })
}

export function pushBench(p: number[], c: number[]): void {
  const { x, z, yaw, width } = BENCH
  const at = localFrame(x, z, yaw)
  const point = (u: number, y: number, v: number): Vec3 => {
    const [px, pz] = at(u, v)
    return [px, BASE_Y + y, pz]
  }
  pushSlab(p, c, point(0, 0.09, 0), [width, 0.033, 0.125], yaw, C.woodLight)
  for (const side of [-1, 1]) {
    const u = side * (width / 2 - 0.041)
    pushSlab(p, c, point(u, 0.039, 0), [0.046, 0.078, 0.096], yaw, C.bark)
    pushBeam(p, c, point(u, 0.08, 0.052), point(u, 0.212, 0.077), 0.015, C.woodDark, 5)
  }
  pushSlab(p, c, point(0, 0.175, 0.048), [width, 0.077, 0.025], yaw, C.wood, 0.18)
  pushSlab(p, c, point(0.063, 0.122, -0.01), [0.134, 0.031, 0.104], yaw + 0.08, CHILD_FABRIC.accent[0])
}

export function pushHearthDirt(p: number[], c: number[]): void {
  pushDisc(p, c, HEARTH.x, HEARTH.z, HEARTH.radius + 0.06, 12, PATCH_Y, C.dirt, 1, 2)
  pushDisc(p, c, HEARTH.x, HEARTH.z, HEARTH.radius, 12, PATCH_Y + 0.001, C.ash)
}

export const HEARTH_STONE_COUNT = 8
export function pushHearthStone(p: number[], c: number[], index: number): void {
  const angle = (index / HEARTH_STONE_COUNT) * TAU + 0.2
  const size = 0.05 + wobble(index, 17) * 0.011
  const [x, , z] = polarPoint(HEARTH.x, HEARTH.z, HEARTH.radius, angle, 0)
  pushPebble(p, c, x, z, size, size * 1.12, index % 3 === 0 ? C.stoneDark : C.stone, PATCH_Y + 0.002)
}

export function pushHearthLogs(p: number[], c: number[]): void {
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.6
    pushLog(p, c, polarPoint(HEARTH.x, HEARTH.z, 0.11, a, PATCH_Y + 0.03),
      polarPoint(HEARTH.x, HEARTH.z, -0.06, a, PATCH_Y + 0.06), 0.024, 7, i % 2 === 0 ? C.wood : C.bark, false)
  }
}

export function pushHearth(p: number[], c: number[]): void {
  pushHearthDirt(p, c)
  for (let i = 0; i < HEARTH_STONE_COUNT; i++) pushHearthStone(p, c, i)
  pushHearthLogs(p, c)
}

export function residenceFire(name: string) {
  const flame: number[] = [], heights: number[] = [], cores: number[] = []
  pushFlame(flame, heights, cores)
  const pool: number[] = [], colors: number[] = []
  pushGlow(pool, colors, HEARTH.x, HEARTH.z, 0.42, GLOW_Y)
  return {
    flame: flameGeometryOf(flame, heights, cores, `${name}-flame`),
    flameAt: { x: HEARTH.x, y: PATCH_Y + 0.05, z: HEARTH.z },
    glow: buildingGeometryOf(pool, colors, `${name}-glow`),
  }
}

export const RESIDENCE_SHADOW = {
  tent: { x: TENT.x, z: TENT.z, radius: 0.86 },
  smallTent: { x: SMALL_TENT.x, z: SMALL_TENT.z, radius: 0.46 },
  lineFrom: { ...LINE.from, radius: 0.13 }, lineTo: { ...LINE.to, radius: 0.13 },
  barrel: { x: BARREL.x, z: BARREL.z, radius: 0.22 },
  bench: { x: BENCH.x, z: BENCH.z, radius: 0.29 },
  hearth: { x: HEARTH.x, z: HEARTH.z, radius: 0.3 },
} as const

export function pushResidenceYard(p: number[], c: number[]): SwayRange[] {
  pushDoorMat(p, c, TENT)
  pushClotheslineFrame(p, c)
  pushWaterBarrel(p, c)
  pushBench(p, c)
  pushHearth(p, c)
  return pushClotheslineCloths(p, c)
}

/** 扩建只换围栏，旧院本体、灯火与风摆区间原样保留。 */
export function residenceYard(tone: FenceTone) {
  const p: number[] = [], c: number[] = [], glow: number[] = [], tint: number[] = [], shadow: number[] = []
  const main = pushTent(p, c, TENT, 'family', RESIDENCE_TENT)
  const small = pushTent(p, c, SMALL_TENT, 'mini', CHILD_FABRIC)
  pushFence(p, c, FENCE, tone)
  const ranges = [...tentSwayRanges(main, TENT), ...tentSwayRanges(small, SMALL_TENT), ...pushResidenceYard(p, c)]
  pushTentGlow(glow, tint, TENT, main, { floorY: GLOW_Y })
  pushTentGlow(glow, tint, SMALL_TENT, small, { floorY: GLOW_Y })
  pushSoftShadow(shadow, Object.values(RESIDENCE_SHADOW))
  return { p, c, glow, tint, ranges, shadow }
}

export function finishResidence(name: string, yard: ReturnType<typeof residenceYard>, trees: FinishedBuilding['trees']): FinishedBuilding {
  const { p, c, glow, tint, ranges, shadow } = yard
  return {
    parts: {
      body: buildingGeometryOf(p, c, `${name}-body`, ranges),
      shadow: buildingGeometryOf(shadow, [], `${name}-shadow`),
      doorGlow: buildingGeometryOf(glow, tint, `${name}-door-glow`),
      ...residenceFire(name),
    },
    flags: [], trees,
  }
}

export function buildResidenceGeometry(): FinishedBuilding {
  return finishResidence('residence', residenceYard(FENCE_TONE), TREES)
}
