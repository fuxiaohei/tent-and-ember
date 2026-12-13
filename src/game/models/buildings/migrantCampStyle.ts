/**
 * 迁移者营地的布局：小一号的家常帐篷、一段矮木栏、火堆上吊着一口锅、
 * 一根指路的路标桩、一堆打卷的行囊 —— 家当都收拾成卷，歇一晚就走。
 *
 * 与基础营地同一套摆法（`campStyle.ts`）：木栏贴着格边（半径 0.78）、物件差量
 * 贴近格子轴，四个方位角看过去都分得开。差在细节：
 * 帐篷用家常档（两道腰带）小一号、木栏只剩左后一段且矮一档（临时挡风，不是圈地）、
 * 图腾柱换成路标桩、柴堆换成行囊堆、旗杆旗面都矮一档。
 *
 * 数值只写一份；共用构件的画法（火塘、吊锅、行囊、路标桩、营地阴影）
 * 在 `migrantCampModel.ts` 里，共用的图元在 `kit/`。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import type { FenceShape } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/** 帐篷：家常档（两道腰带 + 一道花边），比营地那顶小一号；门朝 +z */
export const TENT: TentShape = {
  x: -0.02,
  z: -0.26,
  radius: 0.32,
  height: 0.8,
  sides: 12,
  poles: 6,
}
/**
 * 木栏：只剩左后一段，四根带帽的桩 + 两道横杆，比营地矮一档 ——
 * 临时挡风的半边栏，正面与右面都敞着（0° 是 +x、90° 是 +z）。
 */
export const FENCE = {
  radius: 0.78,
  height: 0.16,
  sections: [{ from: 125, to: 215, posts: 4 }],
} satisfies FenceShape
/** 火堆：正前偏右，进门先看见它 —— 火上吊着锅（画法见 `migrantCampModel.ts`） */
export const FIRE = { x: 0.1, z: 0.5, baseY: 0.06 } as const
/** 旗杆：左前，比营地矮一档、旗短一档 —— 标的是「这儿有人」，不是家的旗 */
export const FLAGPOLE = { x: -0.46, z: 0.36, height: 0.98, length: 0.34, yaw: 0.78 } as const
/**
 * 路标桩：正右，一根往左微斜的木桩、两块指向两边的指路板、脚下压一圈石头。
 * 迁移者不留地界记号，只留下「往哪走」。`height` 是地面到桩顶。
 */
export const SIGNPOST = { x: 0.52, z: -0.14, height: 0.62, yaw: -0.35 } as const
/** 行囊堆：右前，两卷铺盖 + 一只背囊 + 一根倚着的行杖 —— 全副家当都打成了卷 */
export const BUNDLES = { x: 0.54, z: 0.44, yaw: 0.5 } as const
/**
 * 栏内两棵幼树：躲在帐篷后方两侧，不给正门添堵。比营地少一棵 ——
 * 这里只是路过歇脚，树是山上本来长着的。
 */
export const SAPLINGS: readonly TreeItem[] = [
  {
    x: -0.56,
    z: -0.52,
    scale: 0.44,
    yaw: 0.8,
    tone: 1,
    variant: 1,
    bendX: 0.03,
    bendZ: -0.02,
    swayPhase: 0.6,
    swayAmp: 0.045,
    swayRate: 2.4,
  },
  {
    x: 0.46,
    z: -0.58,
    scale: 0.36,
    yaw: 2.4,
    tone: 1,
    variant: 0,
    bendX: -0.02,
    bendZ: 0.04,
    swayPhase: 2.1,
    swayAmp: 0.038,
    swayRate: 2.8,
  },
]

/**
 * 营地的配色：风尘亚麻 + 赭黄腰带 + 麻绳 —— 比营地那顶（象牙白 + 深赤红）灰一档、素一档，
 * 路上颠簸过的颜色；跳色也是晒褪的赭黄与灰绿，不亮眼。
 */
export const MIGRANT_TENT: TentFabric = tentFabricOf({
  canvas: new Color('#e8ddc0'),
  canvasShade: new Color('#d5c7a4'),
  canvasDeep: new Color('#b6a67e'),
  trim: new Color('#f2e9d0'),
  band: new Color('#c9853c'),
  rope: PALETTE.rope,
  accent: [new Color('#d9b271'), new Color('#bcc0a6')],
})
