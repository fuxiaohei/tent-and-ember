/**
 * 木围栏：沿折线拉的一条栏。
 * 桩插在转折点与每段中间，转折桩两段共用、高一点（标出转折）；
 * 首尾重合的整圈折线在接缝角只立一根桩，横杆最后绕回收口桩。
 */
import type { Color } from 'three/webgpu'
import { pushBeam, pushCone } from '@src/game/models/kit/primitives'
import { BASE_Y, PALETTE } from '@src/game/models/kit/palette'
import { wobble } from '@src/game/models/kit/geometry'

/** 折线栏的落位：转折点、每段几根桩 */
export interface FenceLineShape {
  readonly points: readonly { readonly x: number; readonly z: number }[]
  /** 每段的桩数（含两头的转折桩） */
  readonly posts: number
  readonly height: number
}

/** 段式栏的一段弧：起与止（度，0 = +x、90 = +z），段内几根桩 */
export interface FenceSection {
  readonly from: number
  readonly to: number
  readonly posts: number
}

/** 段式栏的整圈：半径 / 桩高 + 分段 */
export interface FenceShape {
  readonly radius: number
  readonly height: number
  readonly sections: readonly FenceSection[]
}

/**
 * 围栏的色调：缺省是木栏；石栏只换色与略加粗一档，几何还是同一套桩 + 两道横杆。
 */
export interface FenceTone {
  readonly post: Color
  readonly postAlt: Color
  readonly cap: Color
  readonly railTop: Color
  readonly railBottom: Color
  readonly end: Color
  /** 桩 / 杆的粗细倍率 */
  readonly girth?: number
}

/** 木栏的缺省色调 */
export const WOOD_FENCE: FenceTone = {
  post: PALETTE.wood,
  postAlt: PALETTE.woodLight,
  cap: PALETTE.woodLight,
  railTop: PALETTE.woodLight,
  railBottom: PALETTE.wood,
  end: PALETTE.endGrain,
}

/** 围栏上的一根桩：位置与高度 */
interface FencePost {
  readonly x: number
  readonly z: number
  readonly height: number
}

/** 首尾重合的折线是整圈 */
function isLoop(points: FenceLineShape['points']): boolean {
  const first = points[0]
  const last = points[points.length - 1]
  return (
    points.length > 2 &&
    first !== undefined &&
    last !== undefined &&
    Math.abs(first.x - last.x) < 1e-9 &&
    Math.abs(first.z - last.z) < 1e-9
  )
}

/** 桩位表：转折桩两段共用、高一点；整圈的收尾点就是起点，接缝角只留一根桩 */
function fenceLinePosts(line: FenceLineShape): FencePost[] {
  const posts: FencePost[] = []
  const postAt = (point: { readonly x: number; readonly z: number }, end: boolean): FencePost => ({
    x: point.x,
    z: point.z,
    height: line.height + (wobble(posts.length, 3) - 0.5) * 0.024 + (end ? 0.05 : 0),
  })
  const last = line.points.length - 2
  for (let segment = 0; segment <= last; segment++) {
    const from = line.points[segment]!
    const to = line.points[segment + 1]!
    if (segment === 0) posts.push(postAt(from, true))
    for (let step = 1; step < line.posts - 1; step++) {
      const t = step / (line.posts - 1)
      posts.push(postAt({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t }, false))
    }
    if (!(segment === last && isLoop(line.points))) posts.push(postAt(to, true))
  }
  return posts
}

/** 一根削过的矮桩：不是工厂出来的直杆，是一根削圆了头、歪歪插进土里的桩 */
function pushFencePost(
  positions: number[],
  colors: number[],
  post: FencePost,
  index: number,
  tone: FenceTone = WOOD_FENCE,
): void {
  const girth = tone.girth ?? 1
  const lean = (wobble(index, 9) - 0.5) * 0.02
  pushBeam(
    positions,
    colors,
    [post.x, BASE_Y * 0.6, post.z],
    [post.x + lean, post.height + BASE_Y, post.z - lean],
    0.016 * girth,
    index % 2 === 0 ? tone.post : tone.postAlt,
    6,
    tone.end,
  )
  // 桩顶削成一个小圆头
  pushCone(
    positions,
    colors,
    post.x + lean,
    post.z - lean,
    0.019 * girth,
    post.height + BASE_Y - 0.002,
    0.022,
    6,
    tone.cap,
  )
}

/** 围栏的两道横杆 */
const FENCE_RAILS = [
  { y: 0.125, top: true },
  { y: 0.058, top: false },
] as const

/** 两根桩之间的一道横杆 */
function pushFenceRail(
  positions: number[],
  colors: number[],
  from: FencePost,
  to: FencePost,
  y: number,
  color: Color,
  girth = 1,
): void {
  pushBeam(
    positions,
    colors,
    [from.x, BASE_Y + y, from.z],
    [to.x, BASE_Y + y, to.z],
    0.011 * girth,
    color,
    6,
  )
}

/**
 * 沿折线拉的一条栏：桩插在转折点与每段中间，横杆逐跨连成整条、跨过转折桩不留空；
 * 整圈的收口跨连回第一根桩。
 */
export function pushFenceLine(
  positions: number[],
  colors: number[],
  line: FenceLineShape,
): void {
  const posts = fenceLinePosts(line)
  for (const [index, post] of posts.entries()) pushFencePost(positions, colors, post, index)
  const spans = isLoop(line.points) ? posts.length : posts.length - 1
  for (let index = 0; index < spans; index++) {
    const from = posts[index]!
    const to = posts[(index + 1) % posts.length]!
    for (const rail of FENCE_RAILS) {
      pushFenceRail(
        positions,
        colors,
        from,
        to,
        rail.y,
        rail.top ? WOOD_FENCE.railTop : WOOD_FENCE.railBottom,
      )
    }
  }
}

/** 段式栏的桩位按段摊平：每段头尾那两根桩高一点，标出栏到哪儿为止 */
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

/** 段内相邻两根桩之间才拉杆：段交界那道空着（那就是开口） */
function fenceRailPairs(shape: FenceShape): readonly (readonly [number, number])[] {
  const pairs: (readonly [number, number])[] = []
  let start = 0
  for (const section of shape.sections) {
    for (let step = 0; step < section.posts - 1; step++) pairs.push([start + step, start + step + 1])
    start += section.posts
  }
  return pairs
}

/** 段式栏：桩 + 两道横杆，色从色调取（建筑院落用） */
export function pushFence(
  positions: number[],
  colors: number[],
  shape: FenceShape,
  tone: FenceTone = WOOD_FENCE,
): void {
  const girth = tone.girth ?? 1
  const posts = fencePosts(shape)
  for (const [index, post] of posts.entries()) pushFencePost(positions, colors, post, index, tone)
  for (const [from, to] of fenceRailPairs(shape)) {
    for (const rail of FENCE_RAILS) {
      pushFenceRail(
        positions,
        colors,
        posts[from]!,
        posts[to]!,
        rail.y,
        rail.top ? tone.railTop : tone.railBottom,
        girth,
      )
    }
  }
}
