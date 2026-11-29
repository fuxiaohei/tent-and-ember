/**
 * 风摆材质：只改顶点位置、不重建几何 —— 旗面与帐篷门帘共用这一份实现。
 *
 * 每个顶点的柔度（`flagFlex`）由几何烘进去：固定端 0 不动、自由端 1 摆最大。
 * 旗面沿杆长烘、门帘卷整条给 1，见 `campModel.ts` / `tentModel.ts`。
 * 一个波从固定端往自由端走（相位里减掉柔度），布面才有「猎猎」的推进感；
 * 垂直于布面的位移交给 z，顺带在 y 上叠一点起伏，边角不会死平。
 *
 * 与树摆共用同一个场景时钟：暂停时一起冻住，倍率加速时一起变快。
 */
import { DoubleSide, MeshBasicNodeMaterial } from 'three/webgpu'
import { attribute, float, positionLocal, sin, vec3 } from 'three/tsl'
import { createSceneTint, type SceneClock, type SceneTint } from '@src/game/render/treeMaterial'

/** 一套风的脾气：快慢、波长、摆幅 */
export interface WindShape {
  /** 波速（弧度 / 秒） */
  readonly rate: number
  /** 沿柔度方向的波数：越大越像一条软带子 */
  readonly waves: number
  /** 自由端最大侧摆（世界单位） */
  readonly sway: number
  /** 上下起伏（世界单位） */
  readonly ripple: number
  /** 沿几何 x 的相位差：布面上一道波走过去，而不是整块平移 */
  readonly drift: number
}

/** 旗：细长、吃大风，旗尖能摆出实打实的一道弯 */
export const FLAG_WIND: WindShape = { rate: 3.4, waves: 5.2, sway: 0.07, ripple: 0.018, drift: 0 }
/** 门帘与帐篷布：幅度都压在「呼吸」一档 —— 帆布是刚性几何，走大了就从腰带里穿出去 */
export const CANVAS_WIND: WindShape = { rate: 1.6, waves: 2.4, sway: 0.009, ripple: 0.003, drift: 0 }
/**
 * 作物：叶片比帆布轻，摆得明显一档；`drift` 让波顺着格子的 x 滚过去，
 * 一格田里几丛的节奏就错开，不会整片一起点头。
 */
export const CROP_WIND: WindShape = { rate: 2.1, waves: 1.8, sway: 0.022, ripple: 0.009, drift: 1.1 }

export function createSwayMaterial(
  time: SceneClock,
  wind: WindShape = FLAG_WIND,
  tint: SceneTint = createSceneTint(),
): MeshBasicNodeMaterial {
  // 同 treeMaterial：vertexColors 会和下面的 colorNode 相乘，布面会暗成两倍
  const material = new MeshBasicNodeMaterial({ side: DoubleSide })
  material.colorNode = attribute('color', 'vec3').mul(tint)
  const flex = attribute('flagFlex', 'float')
  const wave = time
    .mul(wind.rate)
    .sub(flex.mul(wind.waves))
    .add(positionLocal.x.mul(wind.drift))
  const flutter = sin(wave).mul(flex).mul(wind.sway)
  const ripple = sin(wave.mul(0.62)).mul(flex).mul(wind.ripple)
  material.positionNode = positionLocal.add(vec3(float(0), ripple, flutter))
  return material
}
