/**
 * 木作的第二版：每件照着原版改一两处，凑成一对好比较 ——
 * 尖桩栏（立桩替横杆）、锯马（A 架 + 斧替框锯）、三角垛（码法 + 挡桩）、
 * 方木十字垛（料型与码法）、带芽的大树桩（体量 + 新芽）。
 * 工地 / 粗坯两态跟各自的正牌走。
 *
 * 与其余构件同一套做法：明暗按三角形法线做一次假光照烘进顶点色，不依赖灯光；
 * 只往调用方给的数组里推，摆位都在格心，比例与原版同一量级。
 * 原木堆与树桩的画法复用 `lumberWood.ts`，其余用 `kit/` 的图元。
 */
import { BASE_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBeam,
  pushCone,
  pushLog,
  pushPlaneDisc,
  pushSlab,
} from '@src/game/models/kit/primitives'
import type { FenceShape } from '@src/game/models/kit/fence'
import { TAU, localFrame, polarPoint, wobble, type Vec3 } from '@src/game/models/kit/geometry'
import { pushLogStack, pushStump } from '@src/game/models/parts/lumberWood'

const C = PALETTE

/** 木作的落位：中心与朝向（原木长向 / 方木长向跟着 `yaw` 走） */
export interface WoodSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
}

/**
 * 尖桩栏：一排带锥帽的立桩并肩排开，桩身挨着 —— 不用横杆，剪影是一排竖齿。
 * `planted` 之后的桩不立：留两根平放在没插完的那段脚下。
 */
export function pushPicketFence(
  positions: number[],
  colors: number[],
  shape: FenceShape,
  planted = Number.POSITIVE_INFINITY,
): void {
  let index = 0
  for (const section of shape.sections) {
    const steps = section.posts * 2
    for (let step = 0; step <= steps; step++) {
      const angle = (((section.from + ((section.to - section.from) * step) / steps) * TAU) / 360)
      const [x, , z] = polarPoint(0, 0, shape.radius, angle, 0)
      if (index >= planted) {
        if (index === planted || index === planted + 1) {
          const drift = index === planted ? 0.05 : -0.06
          pushBeam(
            positions,
            colors,
            [x - 0.09 + drift, BASE_Y + 0.022, z - 0.05],
            [x + 0.09 + drift, BASE_Y + 0.022, z + 0.07],
            0.022,
            C.wood,
            6,
            C.endGrain,
          )
        }
        index++
        continue
      }
      const h = shape.height * (1 + wobble(index, 11) * 0.12)
      pushBeam(positions, colors, [x, BASE_Y * 0.5, z], [x, BASE_Y + h, z], 0.022, index % 3 === 0 ? C.woodLight : C.wood, 6)
      pushCone(positions, colors, x, z, 0.027, BASE_Y + h - 0.002, 0.05, 6, C.woodLight)
      index++
    }
  }
}

/** 锯马：两组 A 架扛一根原木、木上劈着一把斧 —— 与锯木架（X 架 + 框锯）是一家的两种活 */
export function pushSawbuck(positions: number[], colors: number[], at: WoodSpot): void {
  const place = localFrame(at.x, at.z, at.yaw)
  const p = (lx: number, y: number, lz: number): Vec3 => {
    const [x, z] = place(lx, lz)
    return [x, BASE_Y + y, z]
  }
  for (const lx of [-0.15, 0.15]) {
    pushBeam(positions, colors, p(lx, 0, -0.14), p(lx, 0.21, 0), 0.016, C.woodDark, 5)
    pushBeam(positions, colors, p(lx, 0, 0.14), p(lx, 0.21, 0), 0.016, C.woodDark, 5)
    pushBeam(positions, colors, p(lx, 0.1, -0.075), p(lx, 0.1, 0.075), 0.011, C.wood, 4)
  }
  pushBeam(positions, colors, p(-0.21, 0.22, 0), p(0.21, 0.22, 0), 0.018, C.wood, 5, C.endGrain)
  pushLog(positions, colors, p(-0.22, 0.26, -0.03), p(0.24, 0.27, 0.03), 0.045, 7, C.bark, true)
  // 斧：柄从木面斜着探出来，头咬进木里
  pushBeam(positions, colors, p(0.03, 0.3, 0.02), p(0.15, 0.47, 0.1), 0.011, C.woodDark, 4)
  pushSlab(positions, colors, p(0.02, 0.31, 0), [0.075, 0.022, 0.045], at.yaw + 0.4, C.stoneDark)
}

/** 锯马粗坯：两组 A 架立好、横撑上齐，脊梁还平放在地上 */
export function pushSawbuckRough(positions: number[], colors: number[], at: WoodSpot): void {
  const place = localFrame(at.x, at.z, at.yaw)
  const p = (lx: number, y: number, lz: number): Vec3 => {
    const [x, z] = place(lx, lz)
    return [x, BASE_Y + y, z]
  }
  for (const lx of [-0.15, 0.15]) {
    pushBeam(positions, colors, p(lx, 0, -0.14), p(lx, 0.21, 0), 0.016, C.woodDark, 5)
    pushBeam(positions, colors, p(lx, 0, 0.14), p(lx, 0.21, 0), 0.016, C.woodDark, 5)
    pushBeam(positions, colors, p(lx, 0.1, -0.075), p(lx, 0.1, 0.075), 0.011, C.wood, 4)
  }
  pushBeam(positions, colors, p(-0.22, 0.022, 0.2), p(0.22, 0.022, 0.24), 0.018, C.wood, 5, C.endGrain)
}

/** 三角垛：三排码成金字塔（3-2-1），两头各一根插地的挡桩斜撑着 */
export function pushLogPile(positions: number[], colors: number[], at: WoodSpot): void {
  pushLogStack(positions, colors, { x: at.x, z: at.z, yaw: at.yaw, rows: [3, 2, 1], length: 0.42, radius: 0.046 })
  const place = localFrame(at.x, at.z, at.yaw)
  for (const side of [-1, 1]) {
    const [x, z] = place(0, side * 0.27)
    const [tx, tz] = place(0, side * 0.19)
    pushBeam(positions, colors, [x, BASE_Y * 0.5, z], [tx, BASE_Y + 0.18, tz], 0.018, C.woodDark, 5)
  }
}

/** 方木十字垛：锯方的木料三层交叉码（3-3-2），侧棱是一排整齐的方头 */
export function pushTimberCrib(positions: number[], colors: number[], at: WoodSpot): void {
  const place = localFrame(at.x, at.z, at.yaw)
  const rows: readonly { count: number; alongX: boolean; y: number }[] = [
    { count: 3, alongX: true, y: 0.034 },
    { count: 3, alongX: false, y: 0.092 },
    { count: 2, alongX: true, y: 0.15 },
  ]
  rows.forEach((row, layer) => {
    for (let index = 0; index < row.count; index++) {
      const spread = (index - (row.count - 1) / 2) * 0.1
      const [x, z] = row.alongX ? place(0, spread) : place(spread, 0)
      pushSlab(
        positions,
        colors,
        [x, BASE_Y + row.y, z],
        row.alongX ? [0.36, 0.052, 0.082] : [0.082, 0.052, 0.36],
        at.yaw,
        (index + layer) % 2 === 0 ? C.wood : C.woodLight,
      )
    }
  })
}

/**
 * 带芽的大树桩：比树桩粗一倍、三根张开的根压住桩脚，年轮边冒两片新芽 ——
 * 砍完了还在长的那一截。
 */
export function pushStumpSprout(
  positions: number[],
  colors: number[],
  at: { x: number; z: number; radius: number; height: number },
): void {
  pushStump(positions, colors, at.x, at.z, at.radius, at.height)
  for (let index = 0; index < 3; index++) {
    const angle = (index / 3) * TAU + 0.7
    const [x, , z] = polarPoint(at.x, at.z, at.radius * 1.9, angle, 0)
    const [tx, , tz] = polarPoint(at.x, at.z, at.radius * 0.7, angle, 0)
    pushBeam(positions, colors, [x, BASE_Y * 0.5, z], [tx, BASE_Y + at.height * 0.5, tz], at.radius * 0.3, C.bark, 5)
  }
  for (const side of [-1, 1]) {
    const [x, , z] = polarPoint(at.x, at.z, at.radius * 0.55, side * 1.2 + 2.1, 0)
    const tip: Vec3 = [x + side * 0.015, BASE_Y + at.height + 0.09, z + 0.01]
    pushBeam(positions, colors, [x, BASE_Y + at.height, z], tip, 0.007, C.sproutDark, 4)
    pushPlaneDisc(positions, colors, tip, [side * 0.6, 0.75, 0.3], 0.026, 5, C.sprout)
    pushPlaneDisc(positions, colors, [x - side * 0.02, BASE_Y + at.height + 0.07, z - 0.01], [-side * 0.5, 0.8, -0.25], 0.021, 5, C.sproutDark)
  }
}
