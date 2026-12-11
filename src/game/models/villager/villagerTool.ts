/**
 * 村民手上的家伙：随动作给一件，挂在右手（`foreArmR`）上，跟着手臂一起动。
 *
 * 坐标以肘关节为原点、沿小臂朝下画（手臂垂着时家伙自然朝下，抬手就跟着抬起来）；
 * 顶点色走与身体同一套假光照，不另开材质。
 */
import type { BufferGeometry } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import {
  pushBeam,
  pushDisc,
  pushPebble,
  pushRingBand,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { quadSide } from '@src/game/models/kit/light'
import { TAU, buildingGeometryOf, type Vec3 } from '@src/game/models/kit/geometry'
import { CLAY_LUMP_COLORS } from '@src/game/models/nature/depositModel'
import type { VillagerAction } from '@src/game/core/villagerAction'

export function buildVillagerTool(action: VillagerAction): BufferGeometry | null {
  const positions: number[] = []
  const colors: number[] = []
  switch (action) {
    case 'chop': {
      // 斧：木柄 + 斧头 + 一道磨亮的刃
      pushBeam(positions, colors, [0, -0.08, 0.006], [0, -0.2, 0.026], 0.007, PALETTE.wood, 5)
      pushSlab(positions, colors, [0, -0.205, 0.03], [0.014, 0.052, 0.05], 0, PALETTE.stone)
      pushSlab(positions, colors, [0, -0.205, 0.058], [0.009, 0.044, 0.012], 0, PALETTE.stoneCut)
      break
    }
    case 'quarry': {
      // 镐：木柄 + 横过手的一根石镐
      pushBeam(positions, colors, [0, -0.07, 0.012], [0, -0.2, 0.022], 0.008, PALETTE.wood, 5)
      pushBeam(
        positions,
        colors,
        [-0.075, -0.206, 0.022],
        [0.075, -0.206, 0.022],
        0.011,
        PALETTE.stoneDark,
        5,
        PALETTE.stone,
      )
      break
    }
    case 'fish': {
      // 钓竿：竹竿 + 手握的一段缠绳 + 竿梢一颗浮子
      pushBeam(positions, colors, [0, -0.06, 0.012], [0.012, -0.44, 0.024], 0.006, PALETTE.bark, 5)
      pushBeam(positions, colors, [0, -0.06, 0.012], [0, -0.11, 0.015], 0.01, PALETTE.door, 5)
      pushSlab(positions, colors, [0.012, -0.446, 0.024], [0.018, 0.018, 0.018], 0, PALETTE.flag)
      break
    }
    case 'harvest': {
      // 莓篓：下窄上宽的八边小篓，口沿一圈压边、柄收到手心，里面露两粒红果
      const sides = 8
      const top = -0.1
      const bottom = -0.172
      const z = 0.03
      const ring = (radius: number, y: number, index: number): Vec3 => {
        const angle = (index / sides) * TAU
        return [Math.cos(angle) * radius, y, z + Math.sin(angle) * radius]
      }
      for (let index = 0; index < sides; index++) {
        const angle = ((index + 0.5) / sides) * TAU
        quadSide(
          positions,
          colors,
          ring(0.024, bottom, index),
          ring(0.024, bottom, index + 1),
          ring(0.036, top, index + 1),
          ring(0.036, top, index),
          PALETTE.endGrain,
          1,
          [Math.cos(angle), 0.25, Math.sin(angle)],
        )
      }
      pushDisc(positions, colors, 0, z, 0.024, sides, bottom, PALETTE.woodDark, 0.85, 3)
      pushRingBand(positions, colors, 0, z, 0.03, 0.038, top + 0.002, sides, PALETTE.woodDark)
      pushBeam(positions, colors, [-0.036, top, z], [0, -0.078, z], 0.004, PALETTE.rope, 4)
      pushBeam(positions, colors, [0.036, top, z], [0, -0.078, z], 0.004, PALETTE.rope, 4)
      pushPebble(positions, colors, -0.013, z + 0.006, 0.013, 0.011, PALETTE.fruit, top + 0.002)
      pushPebble(positions, colors, 0.012, z - 0.004, 0.012, 0.01, PALETTE.fruitDark, top + 0.002)
      break
    }
    case 'clay': {
      // 铲：木柄 + 一把宽石铲，刃口一档浅色，铲面两块刚撬下来的湿土坷垃
      pushBeam(positions, colors, [0, -0.06, 0.01], [0, -0.185, 0.026], 0.008, PALETTE.wood, 5)
      pushSlab(positions, colors, [0, -0.222, 0.03], [0.07, 0.055, 0.012], 0, PALETTE.stoneDark)
      pushSlab(positions, colors, [0, -0.247, 0.032], [0.072, 0.011, 0.013], 0, PALETTE.stoneCut)
      pushPebble(positions, colors, -0.012, 0.04, 0.012, 0.012, CLAY_LUMP_COLORS[0], -0.238)
      pushPebble(positions, colors, 0.013, 0.038, 0.01, 0.01, CLAY_LUMP_COLORS[1], -0.242)
      break
    }
    case 'build': {
      // 锤：短柄 + 方锤头
      pushBeam(positions, colors, [0, -0.08, 0.004], [0, -0.17, 0.018], 0.007, PALETTE.wood, 5)
      pushSlab(positions, colors, [0, -0.176, 0.02], [0.026, 0.032, 0.05], 0, PALETTE.stoneDark)
      break
    }
    default:
      return null
  }
  return buildingGeometryOf(positions, colors, `villager-tool-${action}`)
}
