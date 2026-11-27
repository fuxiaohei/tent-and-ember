/**
 * 木围栏：两段短栏，不围成一圈。
 *
 * 营地只把左右两侧拦起来（正面与背面留空）—— 栏不是城墙，是「这儿有人住了」；
 * 贴近格边摆，圈里剩下的地还大半是空的，家当才摆得开。
 * 每段两头那两根桩高一点，标出栏到哪儿为止。
 */
import type { Color } from 'three/webgpu'
import { pushBeam, pushCone, pushPebble } from '@src/game/models/kit/primitives'
import { BASE_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import { wobble } from '@src/game/models/kit/geometry'

export interface FenceSection {
  /** 这一段的起与止（度，0 = +x、90 = +z）；`to` 可以比 `from` 小 */
  readonly from: number
  readonly to: number
  readonly posts: number
}

export interface FenceShape {
  readonly radius: number
  readonly height: number
  readonly sections: readonly FenceSection[]
}

/** 围栏上的一根桩：位置与高度（每段头尾那两根高一点，标出栏到哪儿为止） */
interface FencePost {
  readonly x: number
  readonly z: number
  readonly height: number
}

/** 桩位按段摊平成一个列表：建造态就照这个顺序一根根插下去 */
function fencePosts(shape: FenceShape): FencePost[] {
  const posts: FencePost[] = []
  for (const section of shape.sections) {
    const from = (section.from * Math.PI) / 180
    const span = ((section.to - section.from) * Math.PI) / 180
    for (let step = 0; step < section.posts; step++) {
      const t = section.posts === 1 ? 0 : step / (section.posts - 1)
      const angle = from + span * t
      const end = step === 0 || step === section.posts - 1
      posts.push({
        x: Math.cos(angle) * shape.radius,
        z: Math.sin(angle) * shape.radius,
        height: shape.height + (wobble(posts.length, 3) - 0.5) * 0.024 + (end ? 0.05 : 0),
      })
    }
  }
  return posts
}

/** 段内相邻两根桩之间才拉杆：两段交界那道空着（那就是开口） */
function fenceRailPairs(shape: FenceShape): readonly (readonly [number, number])[] {
  const pairs: (readonly [number, number])[] = []
  let start = 0
  for (const section of shape.sections) {
    for (let step = 0; step < section.posts - 1; step++) pairs.push([start + step, start + step + 1])
    start += section.posts
  }
  return pairs
}

/** 一根削过的矮桩：不是工厂出来的直杆，是一根削圆了头、歪歪插进土里的桩 */
function pushFencePost(
  positions: number[],
  colors: number[],
  post: FencePost,
  index: number,
): void {
  const lean = (wobble(index, 9) - 0.5) * 0.02
  pushBeam(
    positions,
    colors,
    [post.x, BASE_Y * 0.6, post.z],
    [post.x + lean, post.height + BASE_Y, post.z - lean],
    0.016,
    index % 2 === 0 ? PALETTE.wood : PALETTE.woodLight,
    6,
    PALETTE.endGrain,
  )
  // 桩顶削成一个小圆头
  pushCone(
    positions,
    colors,
    post.x + lean,
    post.z - lean,
    0.019,
    post.height + BASE_Y - 0.002,
    0.022,
    6,
    PALETTE.woodLight,
  )
}

/** 围栏的两道横杆：高度、颜色，以及施工态最多先上几段 */
const FENCE_RAILS = [
  { y: 0.125, color: PALETTE.woodLight, siteMax: 5 },
  { y: 0.058, color: PALETTE.wood, siteMax: 3 },
] as const

/** 两根桩之间的一道横杆 */
function pushFenceRail(
  positions: number[],
  colors: number[],
  from: FencePost,
  to: FencePost,
  y: number,
  color: Color,
): void {
  pushBeam(
    positions,
    colors,
    [from.x, BASE_Y + y, from.z],
    [to.x, BASE_Y + y, to.z],
    0.011,
    color,
    6,
  )
}

export function pushFence(positions: number[], colors: number[], shape: FenceShape): void {
  const posts = fencePosts(shape)
  posts.forEach((post, index) => pushFencePost(positions, colors, post, index))
  for (const [from, to] of fenceRailPairs(shape)) {
    for (const rail of FENCE_RAILS) {
      pushFenceRail(positions, colors, posts[from]!, posts[to]!, rail.y, rail.color)
    }
  }
}

/** 木围栏施工到一半：插了一半的桩 + 上了一部分的横杆 + 还没上架的横杆斜靠在桩边 */
export function pushFenceSite(
  positions: number[],
  colors: number[],
  shape: FenceShape,
  built: number,
): void {
  // 已经插好的桩：按段顺序连续一段（头尾那两根高桩也在里头）
  const posts = fencePosts(shape)
  for (let index = 0; index < built; index++) {
    pushFencePost(positions, colors, posts[index]!, index)
  }

  // 横杆只上了一部分：只连插好的桩，最多上到上面那道五段、下面那道三段
  const pairs = fenceRailPairs(shape)
  for (const rail of FENCE_RAILS) {
    let done = 0
    for (const [from, to] of pairs) {
      if (done >= rail.siteMax) break
      if (to >= built) continue
      pushFenceRail(positions, colors, posts[from]!, posts[to]!, rail.y, rail.color)
      done++
    }
  }

  // 还没上架的两根横杆：平放在插好的最后一根桩边，脚下一块石头压着
  const last = posts[built - 1]!
  for (let index = 0; index < 2; index++) {
    const offset = (index - 0.5) * 0.05
    pushBeam(
      positions,
      colors,
      [last.x + 0.17 + offset, BASE_Y * 0.7, last.z + 0.05 + offset],
      [last.x + 0.03 + offset, BASE_Y + 0.07, last.z - 0.03 + offset],
      0.011,
      index % 2 === 0 ? PALETTE.wood : PALETTE.woodLight,
      8,
      PALETTE.endGrain,
    )
  }
  pushPebble(positions, colors, last.x + 0.21, last.z + 0.08, 0.045, 0.04, PALETTE.stone, PATCH_Y + 0.002)
}
