/**
 * 叶子与玉米叶共用的一套画法：叶柄在 (x, y, z)，朝 yaw 伸出去，叶尖抬 `tilt` 高（负数就是垂下去）。
 *
 * 叶面顺着叶脉分三段，每段左右各一片三角、叶缘比叶脉低一点（`fold`）：
 * 中间起一道脊、两半各自吃光 —— 这段折线就是「像片叶子」的全部秘诀。
 * 两头的宽度曲线由 `profile` 给：叶子两头收尖、玉米叶根部就撑开。
 */
import type { Color } from 'three/webgpu'
import type { Vec3 } from '@src/game/models/kit/geometry'
import { tri } from '@src/game/models/kit/light'

/** 一条叶面的三段：沿叶脉的位置、该处的宽度比、叶缘压低多少 */
interface LeafProfile {
  readonly along: readonly [number, number, number, number]
  readonly span: readonly [number, number, number, number]
  readonly fold: number
}

/** 一片叶子：两头收尖、中段最宽 */
const LEAF: LeafProfile = { along: [0, 0.3, 0.62, 1], span: [0, 0.62, 1, 0], fold: 0.014 }

/** 一片带子叶（玉米叶）：根部就撑开、中段一整条直边，到叶尖才收成一点 */
const BLADE: LeafProfile = { along: [0, 0.28, 0.72, 1], span: [0.55, 1, 0.9, 0], fold: 0.01 }

function pushLeafShape(
  positions: number[],
  colors: number[],
  x: number,
  y: number,
  z: number,
  yaw: number,
  length: number,
  width: number,
  tilt: number,
  base: Color,
  profile: LeafProfile,
): void {
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  const mid: Vec3[] = []
  const left: Vec3[] = []
  const right: Vec3[] = []
  for (let index = 0; index < profile.along.length; index++) {
    const t = profile.along[index]!
    const scale = profile.span[index]!
    const half = (scale * width) / 2
    const lift = tilt * t * t
    const fold = profile.fold * scale
    mid.push([x + cos * length * t, y + lift, z + sin * length * t])
    left.push([
      x + cos * length * t - sin * half,
      y + lift - fold,
      z + sin * length * t + cos * half,
    ])
    right.push([
      x + cos * length * t + sin * half,
      y + lift - fold,
      z + sin * length * t - cos * half,
    ])
  }
  const hint: Vec3 = [0, 1, 0]
  for (let index = 0; index < profile.along.length - 1; index++) {
    const next = index + 1
    tri(positions, colors, mid[index]!, left[index]!, left[next]!, base, 1, hint)
    tri(positions, colors, mid[index]!, left[next]!, mid[next]!, base, 1.04, hint)
    tri(positions, colors, mid[index]!, mid[next]!, right[next]!, base, 1.04, hint)
    tri(positions, colors, mid[index]!, right[next]!, right[index]!, base, 1, hint)
  }
}

/** 一片叶子：莓果、玉米的雄穗鞘这些两头收尖的叶 */
export function pushLeaf(
  positions: number[],
  colors: number[],
  x: number,
  y: number,
  z: number,
  yaw: number,
  length: number,
  width: number,
  tilt: number,
  base: Color,
): void {
  pushLeafShape(positions, colors, x, y, z, yaw, length, width, tilt, base, LEAF)
}

/** 一片带子叶：玉米的茎叶，直边到梢才收 */
export function pushBlade(
  positions: number[],
  colors: number[],
  x: number,
  y: number,
  z: number,
  yaw: number,
  length: number,
  width: number,
  tilt: number,
  base: Color,
): void {
  pushLeafShape(positions, colors, x, y, z, yaw, length, width, tilt, base, BLADE)
}
