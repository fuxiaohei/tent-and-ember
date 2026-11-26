/**
 * 树冠风摆材质：只改顶点位置，不重建几何 —— 整片林子仍是一个 draw call。
 *
 * 每个顶点的柔度（`swayFlex`）由 `treeModel` 按高度烘进几何：
 * 树根 0 不动，树冠 1 摆最大。X / Z 两个方向用不同频率（Z 慢一点、相位差 1.7），
 * 摇起来才不会像钟摆。
 *
 * 地图与素材页共用这一份，时间 uniform 由各自场景喂（暂停时一起冻住）。
 */
import { Color, DoubleSide, MeshBasicNodeMaterial } from 'three/webgpu'
import { attribute, float, mix, positionLocal, sin, uniform, vec3 } from 'three/tsl'

/** 场景动画时钟：树摆与湖面波光共用同一个 uniform，暂停时一起停 */
export type SceneClock = ReturnType<typeof uniform<'float'>>
/** 场景色调：白天是纯白、夜里压成冷蓝；乘在顶点色上，一份几何看两种天色 */
export type SceneTint = ReturnType<typeof uniform<'color'>>
/** 换季过渡进度（0 = 上一季、1 = 这一季）：两套顶点色按它混 */
export type SeasonBlend = ReturnType<typeof uniform<'float'>>

/** 不传色调时的默认值（白天） */
export function createSceneTint(): SceneTint {
  return uniform(new Color('#ffffff'))
}

/**
 * 树的材质。
 *
 * 几何上给两套顶点色：`color`（上一季）与 `colorNext`（这一季），
 * 换季时把 `seasonBlend` 从 0 推到 1 —— 3 小时里整片林子慢慢变色，不用每帧重建几何。
 * 不换季的时候两套色相同，混出来就是原色。
 */
export function createTreeMaterial(
  time: SceneClock,
  tint: SceneTint = createSceneTint(),
  seasonBlend: SeasonBlend = uniform(0),
): MeshBasicNodeMaterial {
  // 不要设 vertexColors：三元组会把 colorNode 再乘一次顶点色（颜色被平方，整片林子发黑）。
  // 顶点色由下面的 colorNode 自己读，和地形那层同一个做法。
  const material = new MeshBasicNodeMaterial({ side: DoubleSide })
  const colorNow = attribute('color', 'vec3')
  const colorNext = attribute('colorNext', 'vec3')
  material.colorNode = mix(colorNow, colorNext, seasonBlend).mul(tint)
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
