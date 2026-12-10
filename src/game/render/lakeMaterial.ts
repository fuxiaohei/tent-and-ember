/**
 * 湖面材质：底色 + 深浅翻色 + 波光。
 *
 * 只改颜色，不动几何 —— 整片湖仍是一个 draw call。
 * 两层世界坐标噪声决定亮斑的位置与形状，逐格相位 / 频率的脉冲决定「什么时候闪」，
 * 大部分时间 glint ≈ 0，只有一小片湖在闪。
 *
 * 时间 uniform 与树摆共用（`SceneClock`）：倍速一起加快，暂停时一起冻住。
 */
import {
  DoubleSide,
  MeshBasicNodeMaterial,
  Vector3,
} from 'three/webgpu'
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
import type { SeasonKind } from '@src/game/core/season'
import { LAKE_FLIP_END, LAKE_FLIP_START } from '@src/game/render/lakeShimmer'
import { lakePairSum } from '@src/game/render/terrainPalette'
import type { SceneClock, SceneTint, SeasonBlend } from '@src/game/render/treeMaterial'
import type { RevealAlpha } from '@src/game/render/reveal'

/** 两档浅水色之和：换季时从季初那一对淡到季末那一对 */
export type LakePairSum = ReturnType<typeof uniform<'vec3'>>

export function createLakePairSum(season: SeasonKind = 'spring'): LakePairSum {
  return uniform(new Vector3(...lakePairSum(season)))
}

/** 冰封程度：0 = 水（有波光与翻色）、1 = 冰（整片定住）；换季时淡过去 */
export type LakeFrozen = ReturnType<typeof uniform<'float'>>

/**
 * 湖面材质。两档浅水色相加（`lakePairSum`）：一格底色的「另一档」正好是
 * `pairSum − 底色`，顶点色用同一份线性 RGB，翻色只换到另一档，不会整体偏色；
 * 冬天冰面另有一对冰色，换季时 `color` / `colorNext` 与这一对一起按 `blend` 淡；
 * `frozen` 到 1 时波光与翻色都停（冰面不再闪）；`tint` 是昼夜色调。
 */
export function createLakeMaterial(
  time: SceneClock,
  seed: number,
  blend: SeasonBlend,
  pairFrom: LakePairSum,
  pairTo: LakePairSum,
  frozen: LakeFrozen,
  tint: SceneTint,
  /** 逐格显形的淡入：给了就透明度走它 */
  revealAlpha?: RevealAlpha,
): MeshBasicNodeMaterial {
  // 不设 vertexColors：三元组会把 colorNode 里的 color 再乘一次，整片湖会发黑。
  const material = new MeshBasicNodeMaterial({ side: DoubleSide })
  if (revealAlpha !== undefined) {
    material.opacityNode = revealAlpha
    material.transparent = true
    material.depthWrite = false
    material.forceSinglePass = true
  }
  const phase = attribute('shimmerPhase', 'float')
  const rate = attribute('shimmerRate', 'float')
  const flipPhase = attribute('flipPhase', 'float')
  const flipRate = attribute('flipRate', 'float')
  const pairSum = mix(pairFrom, pairTo, blend)
  /** 水面程度：冰封时归零，波光与翻色一起停 */
  const waterness = float(1).sub(frozen)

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
      .mul(waterness)

    // 深浅翻色：很慢的脉冲，波峰那一小段才整格换到另一档。
    // 深水的频率是 0（构建属性时就写成 0），`step` 这一项把它们的翻色整个关掉。
    const flipWave = sin(time.mul(flipRate).add(flipPhase)).mul(0.5).add(0.5)
    const flipped = smoothstep(LAKE_FLIP_START, LAKE_FLIP_END, flipWave)
      .mul(step(0.001, flipRate))
      .mul(waterness)

    // 冰面薄雪：静止的雪斑 + 细雪点，冻上才显出来（不跟时间走）
    const frost = smoothstep(
      0.56,
      0.78,
      mx_noise_float(positionWorld.mul(3.4)).mul(0.5).add(0.5),
    )
    const speck = smoothstep(
      0.74,
      0.9,
      mx_noise_float(positionWorld.mul(12.5)).mul(0.5).add(0.5),
    )
    const snow = frost.mul(0.08).add(speck.mul(0.12)).mul(frozen)

    const base = mix(attribute('color', 'vec3'), attribute('colorNext', 'vec3'), blend)
    const swapped = pairSum.sub(base)

    return mix(base, swapped, flipped)
      .add(vec3(0.55, 0.9, 1).mul(glintSpot))
      .add(vec3(0.96, 0.99, 1).mul(snow))
      .mul(tint)
  })()
  return material
}
