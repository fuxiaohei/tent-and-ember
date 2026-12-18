/**
 * 地形素材的表面材质：换季淡变 + 昼夜色调，水面顶点（`waterMix` 1）多一层漂移的波光。
 *
 * 素材页样张与游戏地表层共用这一份；波光是世界坐标的两层噪声，跨格连续不拼缝。
 * 噪声尺度按一格大小定：整图口径的波光斑在小样张上会糊成大白斑。
 * `frozen` 是冰封程度（0 = 水、1 = 冰）：冻上波光就停，与湖面（`lakeMaterial`）同一条口径。
 */
import { DoubleSide, MeshBasicNodeMaterial, type Node } from 'three/webgpu'
import {
  attribute,
  float,
  mix,
  mx_noise_float,
  positionWorld,
  smoothstep,
  vec3,
} from 'three/tsl'
import type { SceneClock, SceneTint, SeasonBlend } from '@src/game/render/treeMaterial'

export function createTerrainSurfaceMaterial(
  time: SceneClock,
  tint: SceneTint,
  blend: SeasonBlend,
  frozen: Node<'float'> = float(0),
): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ side: DoubleSide })
  const drift = vec3(time.mul(0.12), time.mul(0.07), float(0))
  const coarse = mx_noise_float(positionWorld.mul(5.5).add(drift)).mul(0.5).add(0.5)
  const detail = mx_noise_float(
    positionWorld.mul(12).add(drift.mul(-1.3)).add(vec3(11.2, 4.7, 0)),
  )
    .mul(0.5)
    .add(0.5)
  const glint = smoothstep(0.48, 0.68, coarse)
    .mul(smoothstep(0.52, 0.78, detail))
    .mul(0.28)
    .mul(float(1).sub(frozen))
    .mul(attribute('waterMix', 'float'))
  material.colorNode = mix(
    attribute('color', 'vec3'),
    attribute('colorNext', 'vec3'),
    blend,
  )
    .add(vec3(0.55, 0.9, 1).mul(glint))
    .mul(tint)
  return material
}
