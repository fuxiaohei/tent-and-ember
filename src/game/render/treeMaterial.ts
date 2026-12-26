/**
 * 树冠风摆材质：只改顶点位置，不重建几何 —— 整片林子仍是一个 draw call。
 *
 * 每个顶点的柔度（`swayFlex`）由 `treeModel` 按高度烘进几何：
 * 树根 0 不动，树冠 1 摆最大。X / Z 两个方向用不同频率（Z 慢一点、相位差 1.7），
 * 摇起来才不会像钟摆。
 *
 * 地图与素材页共用这一份，时间 uniform 与色调用各自场景喂（暂停时一起冻住）。
 */
import { Color, DoubleSide, MeshBasicNodeMaterial } from 'three/webgpu'
import { attribute, float, mix, positionLocal, sin, uniform, vec3 } from 'three/tsl'
import type { RevealAlpha } from '@src/game/render/reveal'

/** 场景动画时钟：树摆与湖面波光共用同一个 uniform，暂停时一起停 */
export type SceneClock = ReturnType<typeof uniform<'float'>>

/** 场景色调：白天的白、夜里的冷蓝，乘在顶点色上（素材页的昼夜切换用） */
export type SceneTint = ReturnType<typeof uniform<'color'>>

export function createSceneTint(): SceneTint {
  return uniform(new Color(1, 1, 1))
}

/** 换季过渡：0 = 换之前的顶点色，1 = 换之后的；由场景按现实秒推 */
export type SeasonBlend = ReturnType<typeof uniform<'float'>>

export function createSeasonBlend(): SeasonBlend {
  return uniform(0)
}

/**
 * 树的材质。
 *
 * 顶点色由 `colorNode` 自己读：不设 `vertexColors`，否则三元组会把颜色再乘一次，
 * 整片林子发黑。换季时 `color` / `colorNext` 两份按 `blend` 混，不用重建几何。
 */
export function createTreeMaterial(
  time: SceneClock,
  tint: SceneTint = createSceneTint(),
  blend: SeasonBlend = createSeasonBlend(),
  /** 逐格显形的淡入：给了就透明度走它 */
  revealAlpha?: RevealAlpha,
): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ side: DoubleSide })
  if (revealAlpha !== undefined) {
    material.opacityNode = revealAlpha
    material.transparent = true
    material.depthWrite = false
    // 双面透明默认正反两趟；单趟就够（树的面片正反都看得见，不靠两趟排深度）
    material.forceSinglePass = true
  }
  material.colorNode = mix(
    attribute('color', 'vec3'),
    attribute('colorNext', 'vec3'),
    blend,
  ).mul(tint)
  const flex = attribute('swayFlex', 'float')
  const phase = attribute('swayPhase', 'float')
  const amp = attribute('swayAmp', 'float')
  const rate = attribute('swayRate', 'float')
  const wave = time.mul(rate).add(phase)
  const swayX = sin(wave).mul(amp).mul(flex)
  const swayZ = sin(wave.mul(0.73).add(1.7)).mul(amp.mul(0.55)).mul(flex)
  material.positionNode = positionLocal.add(vec3(swayX, float(0), swayZ))
  return material
}
