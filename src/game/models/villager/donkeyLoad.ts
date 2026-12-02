/**
 * 驮驴背上的货：鞍毯 + 三档货搭配 + 绳捆，领队那头再插一面琥珀黄小旗。
 *
 * 画在 **body 骨头局部坐标**（背顶 y ≈ 0.12），随驴身一起挂在 body 骨头上；
 * 抽哪档货在 `donkeyModel.ts` 的 `donkeyRecipe`。
 */
import type { Vec3 } from '@src/game/models/kit/geometry'
import { tri } from '@src/game/models/kit/light'
import { PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushSlab } from '@src/game/models/kit/primitives'

/** 三档货：木箱 + 红布包 / 铺盖卷 + 木箱 / 木桶 + 侧挂麻袋 */
export type DonkeyLoad = 'crate' | 'bedroll' | 'barrel'

export const DONKEY_LOADS: readonly DonkeyLoad[] = ['crate', 'bedroll', 'barrel']

/** 绳捆：两道横跨驮子的绳，垂到两侧才像捆住了 */
function pushLoadRopes(positions: number[], colors: number[], top: number): void {
  for (const z of [-0.17, 0.02]) {
    pushBeam(positions, colors, [-0.19, top, z], [0.19, top, z], 0.011, PALETTE.rope, 5)
    pushBeam(positions, colors, [-0.19, top - 0.07, z], [-0.19, top, z], 0.011, PALETTE.rope, 5)
    pushBeam(positions, colors, [0.19, top - 0.07, z], [0.19, top, z], 0.011, PALETTE.rope, 5)
  }
}
/** 一只木箱：箱身 + 提亮的箱盖 + 一道深色捆带（沿用推车货箱的画法） */
function pushCrate(
  positions: number[],
  colors: number[],
  center: Vec3,
  size: readonly [number, number, number],
): void {
  pushSlab(positions, colors, center, size, 0, PALETTE.wood)
  pushSlab(
    positions,
    colors,
    [center[0], center[1] + size[1] / 2 + 0.003, center[2]],
    [size[0] + 0.01, 0.008, size[2] + 0.01],
    0,
    PALETTE.woodLight,
  )
  pushSlab(positions, colors, center, [size[0] * 0.2, size[1] * 1.02, size[2] * 1.03], 0, PALETTE.bark)
}

/** 一挂侧袋：袋身 + 一条扎口带 */
function pushSideSack(positions: number[], colors: number[], side: number, z: number): void {
  pushSlab(positions, colors, [side * 0.172, 0.044, z], [0.055, 0.14, 0.18], 0, PALETTE.canvas)
  pushSlab(positions, colors, [side * 0.172, 0.117, z], [0.075, 0.012, 0.1], 0, PALETTE.bark)
}

/** 背上的货：底下一床鞍毯，毯上按搭配码货，最后上绳捆 */
export function pushLoad(positions: number[], colors: number[], load: DonkeyLoad): void {
  pushSlab(positions, colors, [0, 0.117, -0.02], [0.3, 0.018, 0.42], 0, PALETTE.canvasDeep)
  if (load === 'crate') {
    pushCrate(positions, colors, [0, 0.214, -0.1], [0.25, 0.17, 0.24])
    // 红布包：鼓起的包袱 + 脑袋大的结扣
    pushSlab(positions, colors, [0, 0.204, 0.14], [0.22, 0.15, 0.17], 0, PALETTE.fruit)
    pushSlab(positions, colors, [0, 0.289, 0.14], [0.075, 0.05, 0.065], 0, PALETTE.fruitDark)
    pushLoadRopes(positions, colors, 0.314)
    return
  }
  if (load === 'bedroll') {
    // 铺盖卷：横卷在外的铺盖，端面露浅色卷心
    pushBeam(
      positions,
      colors,
      [-0.15, 0.254, -0.14],
      [0.15, 0.254, -0.14],
      0.08,
      PALETTE.canvasShade,
      10,
      PALETTE.endGrain,
    )
    pushBeam(positions, colors, [-0.055, 0.254, -0.14], [0.055, 0.254, -0.14], 0.084, PALETTE.rope, 10)
    pushCrate(positions, colors, [0, 0.209, 0.13], [0.23, 0.16, 0.2])
    pushLoadRopes(positions, colors, 0.309)
    return
  }
  // barrel：木桶横放 + 两侧挂麻袋
  pushBeam(
    positions,
    colors,
    [-0.15, 0.229, -0.06],
    [0.15, 0.229, -0.06],
    0.088,
    PALETTE.wood,
    10,
    PALETTE.endGrain,
  )
  for (const x of [-0.09, 0.09]) {
    pushBeam(positions, colors, [x - 0.012, 0.229, -0.06], [x + 0.012, 0.229, -0.06], 0.093, PALETTE.woodDark, 10)
  }
  pushSideSack(positions, colors, -1, 0.12)
  pushSideSack(positions, colors, 1, 0.12)
  pushLoadRopes(positions, colors, 0.324)
}

/**
 * 领队货里插的小旗：杆 + 两面成直角的三角旗面（四个机位都看得见面）。
 * 旗面用琥珀黄 `pennant`，不与默认旗红同源。
 */
export function pushPennant(positions: number[], colors: number[]): void {
  pushBeam(positions, colors, [0.115, 0.269, -0.16], [0.115, 0.449, -0.16], 0.011, PALETTE.woodDark, 5)
  const top: Vec3 = [0.115, 0.444, -0.16]
  tri(positions, colors, top, [0.255, 0.399, -0.16], [0.115, 0.354, -0.16], PALETTE.pennant, 1, [0, 0.25, 1])
  tri(positions, colors, top, [0.115, 0.399, -0.015], [0.115, 0.354, -0.16], PALETTE.pennant, 1, [1, 0.25, 0])
}
