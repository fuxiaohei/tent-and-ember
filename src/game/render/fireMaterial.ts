/**
 * 火的发光材质：火焰 / 地面光池 / 门洞暖光 / 光晕（抄 tiny-town 的 `fireMaterial.ts` 与
 * `buildingMount.ts` 的光晕件）。火一直点着，夜里更亮 —— 夜色是一根 `FireNight`
 * uniform（0~1），场景改它一个数，火焰色、光池强度、门洞暖光与光晕透明度一起跟。
 *
 * 明灭与渐变都在 shader（TSL）里按时间走，CPU 不逐帧改 transform：
 * 明灭是两个频率叠起来的一段式子（看不出循环），相位按世界位置取。
 * 时间走 `SceneClock`（暂停冻住、倍速跟着快），不用 TSL 内置 `time` 节点（那是真实时间）。
 */
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  DoubleSide,
  MeshBasicNodeMaterial,
  SRGBColorSpace,
  SpriteMaterial,
  type Node,
} from 'three/webgpu'
import {
  attribute,
  color,
  float,
  mix,
  positionLocal,
  positionWorld,
  sin,
  uniform,
  vec3,
} from 'three/tsl'
import type { SceneClock } from '@src/game/render/treeMaterial'

type FloatNode = Node<'float'>

/** 夜色 0~1 的 uniform：白天 0、夜里 1，昼夜之间连续过渡 */
export type FireNight = ReturnType<typeof uniform<'float'>>

export function createFireNight(): FireNight {
  return uniform(0)
}

/**
 * 火焰渐变：根部白黄 → 尖部橙红；火舌（`flameCore`）整体亮一档。
 */
export const FLAME_COLORS = {
  root: new Color('#ffdc96'),
  tip: new Color('#f2622a'),
  coreRoot: new Color('#fff3c8'),
  coreTip: new Color('#ffb648'),
} as const

/** 火焰的昼夜色：白天纯白（不改渐变）、夜里暖白 —— 火是光源，不吃全场夜色压暗 */
export const DAY_FLAME = new Color('#ffffff')
export const FIRE_FLAME_TINT = new Color('#fff0d8')

/** 光池的强度：白天 / 夜里两档（光晕的透明度是 `FIRE_HALO`） */
export const FIRE_GLOW = {
  day: { pool: 0.55 },
  night: { pool: 0.7 },
} as const

/** 光池的明灭摆幅：白天大、夜里小 */
export const FIRE_GLOW_SWING = { day: 0.3, night: 0.2 } as const

/** 门洞暖光：夜里才点，明灭摆幅一点点 */
export const DOOR_GLOW = { night: 0.52, swing: 0.1 } as const

/** 火苗的摇曳与呼吸：幅度（世界单位 / 比例）与频率（rad/s） */
export const FLAME_MOTION = {
  /** 明灭：慢波调相位、快波出跳动 */
  flickerSlow: 2.3,
  flickerFast: 6.4,
  /** 尖部摇曳：根不动、尖最活 */
  swayRateX: 3.1,
  swayRateZ: 2.6,
  swayAmpX: 0.045,
  swayAmpZ: 0.035,
  /** 整体呼吸：高度与粗细各一档 */
  breatheY: 0.16,
  breatheXz: 0.1,
  /** 亮处的呼吸幅度 */
  glowSwing: 0.22,
} as const

/** 明灭的相位：按世界位置取，两堆火不一起跳 */
function firePhase(): FloatNode {
  return positionWorld.x.mul(2.9).add(positionWorld.z.mul(4.3))
}

/** 明灭 0~1：相位按火的位置分开 */
function fireFlicker(time: FloatNode, phase: FloatNode): FloatNode {
  const slow = sin(time.mul(FLAME_MOTION.flickerSlow).add(1.7).add(phase))
  return sin(time.mul(FLAME_MOTION.flickerFast).add(phase).add(slow.mul(1.4)))
    .mul(0.5)
    .add(0.5)
}

/**
 * 火焰：形状在 `positionNode`（整体呼吸 + 尖部摇两道，位移按 `flameH` 加权），
 * 颜色在 `colorNode`（根 → 尖渐变 × 昼夜色 × 明灭呼吸）。不写深度，内焰才透得出来。
 * 呼吸绕 `flameBase` 缩放：缩放跳动都从火苗根部起。
 */
export function createFlameMaterial(
  time: SceneClock,
  night: FireNight,
): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    dithering: true,
    // 不写深度、三角形顺序无关（颜色不透明），透明双面不必分两遍画
    forceSinglePass: true,
  })
  const height = attribute('flameH', 'float')
  const core = attribute('flameCore', 'float')
  const base = attribute('flameBase', 'vec3')
  const phase = firePhase()
  const breath = fireFlicker(time, phase)
  const swayX = sin(
    time.mul(FLAME_MOTION.swayRateX).add(phase).add(height.mul(2.2)),
  ).mul(height).mul(FLAME_MOTION.swayAmpX)
  const swayZ = sin(
    time.mul(FLAME_MOTION.swayRateZ).add(phase).add(height.mul(1.8)),
  ).mul(height).mul(FLAME_MOTION.swayAmpZ)
  const yScale = breath.sub(0.5).mul(FLAME_MOTION.breatheY).add(1)
  const xzScale = breath.sub(0.5).mul(FLAME_MOTION.breatheXz).add(1)
  material.positionNode = positionLocal
    .sub(base)
    .mul(vec3(xzScale, yScale, xzScale))
    .add(base)
    .add(vec3(swayX, float(0), swayZ))
  const outer = mix(color(FLAME_COLORS.root), color(FLAME_COLORS.tip), height)
  const inner = mix(color(FLAME_COLORS.coreRoot), color(FLAME_COLORS.coreTip), height)
  const glow = breath.sub(0.5).mul(FLAME_MOTION.glowSwing).add(1)
  const tint = mix(color(DAY_FLAME), color(FIRE_FLAME_TINT), night)
  material.colorNode = mix(outer, inner, core).mul(tint).mul(glow)
  return material
}

/**
 * 地面光池：加色、不写深度。顶点色是满亮暖色 + 径向衰减的透明度；
 * 明灭在 shader 里呼吸，基础强度与摆幅按夜色给。
 */
export function createPoolMaterial(time: SceneClock, night: FireNight): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    dithering: true,
    forceSinglePass: true,
  })
  const vertex = attribute('color', 'vec4')
  const flicker = fireFlicker(time, firePhase())
  const base = float(FIRE_GLOW.day.pool).add(
    float(FIRE_GLOW.night.pool - FIRE_GLOW.day.pool).mul(night),
  )
  const swing = flicker.mul(
    float(FIRE_GLOW_SWING.day).sub(float(FIRE_GLOW_SWING.day - FIRE_GLOW_SWING.night).mul(night)),
  )
  material.colorNode = vertex.xyz
  material.opacityNode = vertex.w.mul(base.add(swing))
  return material
}

/**
 * 门洞暖光：加色、不写深度。白天（夜色 0）不点，夜里跟着明灭。
 * 光的颜色在顶点色里（`tentGlow` 的暖黄 × 行亮度）。
 */
export function createDoorGlowMaterial(
  time: SceneClock,
  night: FireNight,
): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    dithering: true,
    forceSinglePass: true,
  })
  const flicker = fireFlicker(time, firePhase())
  material.colorNode = attribute('color', 'vec3')
  material.opacityNode = night.mul(float(DOOR_GLOW.night).add(flicker.mul(DOOR_GLOW.swing)))
  return material
}

/**
 * 光晕的两档透明度：静态贴片（不呼吸），两档都取明灭的中值 —— 整体亮度跟光池持平。
 */
export const FIRE_HALO = { day: 0.4, night: 0.57 } as const

/**
 * 外层光晕（假 bloom）：更大更淡的一圈，白天几乎不可见、夜里才读得出。
 * 尺寸是内层的倍率，透明度按内层的成数走。
 */
export const HALO_OUTER = { size: 2.2, dim: 0.35 } as const

/** 火堆那团光晕的直径（世界单位）：贴片永远朝着相机，多大的俯角都是一团光 */
export const FIRE_HALO_SIZE = 0.8

/** 火苗根部往上多少挂那团光晕 */
export const HALO_LIFT = 0.16

/** 光晕的透明度：内 / 外层共用一条曲线，外层按成数压 */
export function fireHaloOpacity(nightness: number, dim = 1): number {
  return (FIRE_HALO.day + (FIRE_HALO.night - FIRE_HALO.day) * nightness) * dim
}

/**
 * 火堆外那团光的贴图：中心亮、向外一圈圈化开的暖色渐变。
 * 色值按 sRGB 写（`colorSpace` 也设了 sRGB）：渲染时解码成线性，跟画布上看到的一致。
 * 光晕是**贴片**（`Sprite`），不是地面几何 —— 它不跟着地形走，只负责「这有一团光」。
 */
function createFireHaloTexture(): CanvasTexture {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  gradient.addColorStop(0, 'rgba(255, 227, 181, 0.9)')
  gradient.addColorStop(0.4, 'rgba(255, 199, 135, 0.34)')
  gradient.addColorStop(1, 'rgba(255, 183, 110, 0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, size, size)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** 光晕材质：加色、不写深度；`dim` 是外层的成数 */
export function createFireHaloMaterial(dim = 1): SpriteMaterial {
  return new SpriteMaterial({
    map: createFireHaloTexture(),
    transparent: true,
    opacity: FIRE_HALO.day * dim,
    depthWrite: false,
    blending: AdditiveBlending,
  })
}
