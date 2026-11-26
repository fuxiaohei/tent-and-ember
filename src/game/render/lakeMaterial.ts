/**
 * 湖面材质：底色 + 深浅翻色 + 波光。
 *
 * 只改颜色，不动几何 —— 整片湖仍是一个 draw call。
 * 两层世界坐标噪声决定亮斑的位置与形状，逐格相位 / 频率的脉冲决定「什么时候闪」，
 * 大部分时间 glint ≈ 0，只有一小片湖在闪。
 *
 * 时间 uniform 与树摆共用（`SceneClock`）：倍速一起加快，暂停时一起冻住。
 */
import { Color, DoubleSide, MeshBasicNodeMaterial, Vector3 } from 'three/webgpu'
import {
  Fn,
  attribute,
  float,
  mix,
  mx_noise_float,
  positionWorld,
  sin,
  smoothstep,
  step,
  uniform,
  vec3,
} from 'three/tsl'
import { LAKE_FLIP_END, LAKE_FLIP_START } from '@src/game/render/lakeShimmer'
import { LAKE_DEEPEN, TERRAIN_COLORS } from '@src/game/render/terrainPalette'
import type { SceneClock } from '@src/game/render/treeMaterial'

/**
 * 两档浅水色相加：一格底色的「另一档」正好是 `pairSum − 底色`。
 * 顶点色用同一份线性 RGB，翻色只换到另一档，不会整体偏色。
 */
function lakePairSum(): Vector3 {
  const shallow = new Color(TERRAIN_COLORS.lake)
  const deepen = new Color(LAKE_DEEPEN)
  return new Vector3(
    shallow.r + deepen.r,
    shallow.g + deepen.g,
    shallow.b + deepen.b,
  )
}

export function createLakeMaterial(time: SceneClock, seed: number): MeshBasicNodeMaterial {
  // 不设 vertexColors：三元组会把 colorNode 里的 color 再乘一次，整片湖会发黑。
  const material = new MeshBasicNodeMaterial({ side: DoubleSide })
  const phase = attribute('shimmerPhase', 'float')
  const rate = attribute('shimmerRate', 'float')
  const flipPhase = attribute('flipPhase', 'float')
  const flipRate = attribute('flipRate', 'float')
  const pairSum = uniform(lakePairSum())

  material.colorNode = Fn(() => {
    // 高光在世界里缓慢漂移：两层噪声的尺度、速度、方向都不同，亮斑才会变形而不是整体平移
    const drift = vec3(time.mul(0.12), time.mul(0.07), float(seed * 0.013))
    const coarse = mx_noise_float(positionWorld.mul(3.1).add(drift)).mul(0.5).add(0.5)
    const detail = mx_noise_float(
      positionWorld.mul(7.4).add(drift.mul(-1.3)).add(vec3(11.2, 4.7, 0)),
    )
      .mul(0.5)
      .add(0.5)
    const patch = smoothstep(0.48, 0.68, coarse)
    const sparkle = smoothstep(0.52, 0.78, detail)
    // 每格一阵一阵地闪：波峰附近才亮，平常用 0 盖住
    const pulse = sin(time.mul(rate).add(phase)).max(0).pow(3)
    const glintSpot = patch
      .mul(sparkle.pow(1.6))
      .mul(0.52)
      .mul(smoothstep(0.15, 0.8, pulse))

    // 深浅翻色：很慢的脉冲，波峰那一小段才整格换到另一档。
    // 深水的频率是 0（构建属性时就写成 0），`step` 这一项把它们的翻色整个关掉。
    const flipWave = sin(time.mul(flipRate).add(flipPhase)).mul(0.5).add(0.5)
    const flipped = smoothstep(LAKE_FLIP_START, LAKE_FLIP_END, flipWave).mul(step(0.001, flipRate))
    const base = attribute('color', 'vec3')
    const swapped = pairSum.sub(base)

    return mix(base, swapped, flipped).add(vec3(0.55, 0.9, 1).mul(glintSpot))
  })()
  return material
}
