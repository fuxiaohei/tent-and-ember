/**
 * 草叶 / 花头的实例材质：单件几何画 N 遍，弯、摆与颜色都在 shader 里按实例属性走。
 *
 * 每根的倒幅（`bladeLean`）按柔度平方弯出弧线，风摆与树冠同一套通道
 * （相位 / 摆幅 / 频率逐实例）；颜色是根 / 尖（花瓣 / 花心）两档按
 * `bladeMix.y` 渐变，换季走「当前 / 换之后」两份实例色按 `blend` 淡。
 * 明暗烘在单件顶点色里，昼夜色调照旧乘 `tint`。
 */
import { DoubleSide, MeshBasicNodeMaterial, type Node } from 'three/webgpu'
import { attribute, float, mix, positionLocal, sin, vec3 } from 'three/tsl'
import type { SceneClock, SceneTint, SeasonBlend } from '@src/game/render/treeMaterial'

export function createBladeMaterial(
  time: SceneClock,
  tint: SceneTint,
  blend: SeasonBlend,
  /** LOD 生长：0 = 贴地不见，1 = 原高（不给就固定全高） */
  grow?: Node<'float'>,
): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ side: DoubleSide })
  // 单件逐顶点：x = 吃风柔度（也是弯的进度），y = 根→尖 / 花瓣→花心的颜色渐变
  const bladeMix = attribute('bladeMix', 'vec2')
  const lean = attribute('bladeLean', 'vec2')
  const wind = attribute('bladeWind', 'vec3')
  const wave = time.mul(wind.z).add(wind.x)
  const bend = vec3(lean.x, float(0), lean.y).mul(bladeMix.x.mul(bladeMix.x))
  const swayX = sin(wave).mul(wind.y).mul(bladeMix.x)
  const swayZ = sin(wave.mul(0.73).add(1.7)).mul(wind.y.mul(0.55)).mul(bladeMix.x)
  // instanceMatrix 已把位置转到世界（弯、摆都走世界轴，与树摆一致）
  const offset = bend.add(vec3(swayX, float(0), swayZ))
  material.positionNode =
    grow === undefined
      ? positionLocal.add(offset)
      : positionLocal.mul(vec3(1, grow, 1)).add(offset.mul(grow))
  material.colorNode = mix(
    mix(attribute('bladeColorA', 'vec3'), attribute('bladeColorANext', 'vec3'), blend),
    mix(attribute('bladeColorB', 'vec3'), attribute('bladeColorBNext', 'vec3'), blend),
    bladeMix.y,
  )
    .mul(attribute('color', 'vec3'))
    .mul(tint)
  return material
}
