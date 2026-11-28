/**
 * 送货的推车：两个轮子、一块车板、两根把手（伸到村民手边），车板上码三只货箱。
 *
 * 坐标以**村民脚下**为原点、+z 是村民面朝的方向 —— 车在身前，把手正好落在他手里。
 * 车身单独一块几何（不挂骨头），换样张时与身体部件一起释放。
 */
import type { BufferGeometry } from 'three/webgpu'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushSlab } from '@src/game/models/kit/primitives'
import { pushSoftShadow } from '@src/game/models/kit/shadow'

export interface VillagerCart {
  readonly body: BufferGeometry
  /** 贴地的一片影：车身底盘离地一掌高，没这片影会像浮着 */
  readonly shadow: BufferGeometry
}

export function buildVillagerCart(): VillagerCart {
  const positions: number[] = []
  const colors: number[] = []

  // 车轮：轴沿 x，圆面朝两侧（暗轮面 + 浅木轮心 + 一根轴）
  for (const side of [-1, 1] as const) {
    const x = side * 0.19
    pushBeam(
      positions,
      colors,
      [x - 0.03, 0.085, 0.40],
      [x + 0.03, 0.085, 0.40],
      0.085,
      PALETTE.woodDark,
      10,
      PALETTE.woodLight,
    )
    pushBeam(
      positions,
      colors,
      [x - side * 0.045, 0.085, 0.40],
      [x - side * 0.015, 0.085, 0.40],
      0.022,
      PALETTE.wood,
      8,
    )
  }
  pushBeam(positions, colors, [-0.19, 0.085, 0.40], [0.19, 0.085, 0.40], 0.012, PALETTE.woodDark, 6)

  // 车板与三面矮栏：后沿留空给把手和人的手
  pushSlab(positions, colors, [0, 0.175, 0.50], [0.3, 0.028, 0.3], 0, PALETTE.wood)
  for (const side of [-1, 1] as const) {
    pushBeam(
      positions,
      colors,
      [side * 0.145, 0.205, 0.37],
      [side * 0.145, 0.205, 0.63],
      0.01,
      PALETTE.woodLight,
      6,
    )
    // 栏柱：把矮栏和车板连起来，别让栏像浮在板上
    for (const z of [0.39, 0.62]) {
      pushBeam(positions, colors, [side * 0.145, 0.185, z], [side * 0.145, 0.208, z], 0.008, PALETTE.woodDark, 5)
    }
  }
  pushBeam(positions, colors, [-0.145, 0.205, 0.635], [0.145, 0.205, 0.635], 0.01, PALETTE.woodLight, 6)

  // 把手：从村民手里的握把（两手之间）斜插回车板两侧
  for (const side of [-1, 1] as const) {
    pushBeam(
      positions,
      colors,
      [side * 0.1, 0.325, 0.2],
      [side * 0.145, 0.205, 0.375],
      0.011,
      PALETTE.wood,
      6,
    )
    pushBeam(
      positions,
      colors,
      [side * 0.1, 0.33, 0.155],
      [side * 0.1, 0.322, 0.215],
      0.013,
      PALETTE.rope,
      6,
    )
  }

  // 货：三只用不同朝向码起来的箱子，箱盖一圈深色捆带
  const crates: readonly [number, number, number, number, number, number, number][] = [
    [-0.06, 0.255, 0.47, 0.12, 0.12, 0.13, 0.08],
    [0.085, 0.245, 0.55, 0.1, 0.1, 0.11, -0.14],
    [0.0, 0.34, 0.51, 0.11, 0.08, 0.11, 0.22],
  ]
  for (const [x, y, z, sx, sy, sz, yaw] of crates) {
    // 箱身比车板深一档、箱盖提亮：整堆货才从车板上分得出来
    pushSlab(positions, colors, [x, y, z], [sx, sy, sz], yaw, PALETTE.wood)
    pushSlab(positions, colors, [x, y + sy / 2 + 0.003, z], [sx, 0.008, sz], yaw, PALETTE.woodLight)
    pushSlab(positions, colors, [x, y, z], [sx * 0.2, sy * 1.02, sz * 1.03], yaw, PALETTE.bark)
  }
  const shadowPositions: number[] = []
  pushSoftShadow(shadowPositions, [
    { x: 0, z: 0.5, radius: 0.9 },
    { x: 0, z: 0.22, radius: 0.42 },
  ])

  return {
    body: buildingGeometryOf(positions, colors, 'villager-cart'),
    shadow: buildingGeometryOf(shadowPositions, [], 'villager-cart-shadow'),
  }
}
