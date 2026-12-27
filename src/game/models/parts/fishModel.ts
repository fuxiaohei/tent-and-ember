/**
 * 一条鱼：纺锤形的身子（鼻尖 → 头 → 最宽处 → 尾柄）+ 背鳍 + 分叉的尾鳍。
 * 身子是六棱的：从上面看是个细长的椭圆，不再是一个菱形片。
 * 默认平摊着；`vertical` 时头朝下、尾巴挂在绳上。渔场与熏鱼坊共用。
 */
import { PALETTE } from '@src/game/models/kit/palette'
import { tri, quadSide } from '@src/game/models/kit/light'
import type { Vec3 } from '@src/game/models/kit/geometry'

const C = PALETTE

/** 一条鱼摆在哪：`y` 是身子中线的高度 */
export interface FishSpot {
  readonly x: number
  readonly z: number
  readonly y: number
  readonly yaw: number
  readonly length: number
  readonly width: number
  readonly tone?: 0 | 1
  readonly vertical?: boolean
}

export function pushFish(
  positions: number[],
  colors: number[],
  spot: FishSpot,
): void {
  const dx = Math.cos(spot.yaw)
  const dz = Math.sin(spot.yaw)
  const dir: Vec3 = spot.vertical ? [0, -1, 0] : [dx, 0, dz]
  const side: Vec3 = spot.vertical ? [dx, 0, dz] : [dz, 0, -dx]
  const up: Vec3 = spot.vertical ? [-dz, 0, dx] : [0, 1, 0]
  const half = spot.width / 2
  const thick = spot.width * 0.5
  const at = (along: number, off: number, lift: number): Vec3 => [
    spot.x + dir[0] * along + side[0] * off + up[0] * lift,
    spot.y + dir[1] * along + side[1] * off + up[1] * lift,
    spot.z + dir[2] * along + side[2] * off + up[2] * lift,
  ]
  const L = spot.length
  const sides = 6
  const ring = (along: number, widthScale: number, thickScale: number): Vec3[] =>
    Array.from({ length: sides }, (_, index) => {
      const angle = (index / sides) * Math.PI * 2
      return at(along, Math.cos(angle) * half * widthScale, Math.sin(angle) * thick * thickScale)
    })
  const body = spot.tone === 1 ? C.fishDark : C.fish
  const hintAt = (index: number): Vec3 => {
    const angle = (index / sides) * Math.PI * 2
    return [
      side[0] * Math.cos(angle) + up[0] * Math.sin(angle),
      side[1] * Math.cos(angle) + up[1] * Math.sin(angle),
      side[2] * Math.cos(angle) + up[2] * Math.sin(angle),
    ]
  }

  const nose = at(L * 0.5, 0, 0)
  const head = ring(L * 0.32, 0.62, 0.68)
  const wide = ring(L * 0.04, 1, 1)
  const rear = ring(-L * 0.26, 0.46, 0.5)
  const stem = at(-L * 0.4, 0, 0)

  for (let index = 0; index < sides; index++) {
    const next = (index + 1) % sides
    // 鼻尖 → 头
    tri(positions, colors, nose, head[index]!, head[next]!, body, 1, dir)
    // 头 → 最宽 → 尾柄
    quadSide(positions, colors, head[index]!, head[next]!, wide[next]!, wide[index]!, body, 1, hintAt(index))
    quadSide(positions, colors, wide[index]!, wide[next]!, rear[next]!, rear[index]!, body, 0.94, hintAt(index))
    tri(positions, colors, rear[index]!, stem, rear[next]!, body, 0.9, [-dir[0], -dir[1], -dir[2]])
  }

  // 尾鳍：分叉的两片，顺着身子所在的平面铺开
  const tailLeft = at(-L * 0.66, half * 1.1, 0)
  const tailRight = at(-L * 0.66, -half * 1.1, 0)
  const notch = at(-L * 0.5, 0, 0)
  tri(positions, colors, stem, tailLeft, notch, C.fishDark, 1, up)
  tri(positions, colors, stem, notch, tailRight, C.fishDark, 1, up)

  // 背鳍：最宽处背后立一片小三角
  const finFront = at(L * 0.12, 0, thick * 0.92)
  const finBack = at(-L * 0.12, 0, thick * 0.9)
  const finTop = at(-L * 0.02, 0, thick + L * 0.12)
  tri(positions, colors, finFront, finTop, finBack, C.fishDark, 1, up)
}
