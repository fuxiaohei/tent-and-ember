/**
 * 村民手上的家伙：随动作给一件，挂在右手（`foreArmR`）上，跟着手臂一起动。
 *
 * 坐标以肘关节为原点、沿小臂朝下画（手臂垂着时家伙自然朝下，抬手就跟着抬起来）；
 * 顶点色走与身体同一套假光照，不另开材质。
 */
import type { BufferGeometry } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushSlab } from '@src/game/models/kit/primitives'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import type { VillagerAction } from '@src/game/models/villager/villagerStyle'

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
