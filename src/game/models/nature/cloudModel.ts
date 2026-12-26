/**
 * 云团：地图外的低多边形积云。
 *
 * 一朵 = 中间一枚压扁的二十面体气泡 + 周围一圈小泡；
 * 颜色自下而上由冷灰走向亮白，明暗走同一束假光照。
 * 不吃换季与雪盖；昼夜跟着材质色走（场景统一乘色调）。
 */
import { Color } from 'three/webgpu'
import { mulberry32 } from '@src/game/core/random'
import { normalize, type Vec3 } from '@src/game/models/kit/geometry'
import { makeShading } from '@src/game/models/kit/light'
import { ICOSAHEDRON } from '@src/game/models/kit/primitives'

/** 云的白：顶亮白、底偏冷灰 */
const CLOUD_TOP = new Color('#ffffff')
const CLOUD_BOTTOM = new Color('#c8d3e2')
/** 云比石头软：环境光给足、直射收着，折面才不像石头 */
const { tri } = makeShading(0.8, 0.26)
/** 气泡压扁比例：云是摊开的，不是球 */
const FLATTEN = 0.52

export interface CloudPlacement {
  readonly x: number
  readonly z: number
  /** 一朵云的尺寸（世界单位） */
  readonly scale: number
  readonly seed: number
}

/** 一朵云的气泡数：中间一枚 + 周围几枚 */
const PUFF_MIN = 4
const PUFF_SPREAD = 3
/** 周围气泡离花心多远（相对团块尺寸） */
const RING_REACH = 0.62

interface Puff {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly radius: number
  readonly seed: number
}

/** 一枚气泡：压扁的二十面体，角与棱中点一起抖，颜色按所在高度取顶 / 底之间 */
function pushPuff(
  positions: number[],
  colors: number[],
  puff: Puff,
  height: number,
): void {
  const rng = mulberry32(puff.seed)
  const jitter = ICOSAHEDRON.vertices.map(() => 0.88 + rng() * 0.22)
  const place = (index: number): Vec3 => {
    const v = ICOSAHEDRON.vertices[index]!
    const k = jitter[index]!
    return [
      puff.x + v[0] * puff.radius * k,
      puff.y + v[1] * puff.radius * k * FLATTEN,
      puff.z + v[2] * puff.radius * k,
    ]
  }
  const tint = new Color().copy(CLOUD_BOTTOM).lerp(CLOUD_TOP, height)
  for (const [a, b, c] of ICOSAHEDRON.faces) {
    const pa = place(a)
    const pb = place(b)
    const pc = place(c)
    // 法线朝外：三顶点绕序不一致时靠 hint 摆正
    const hint = normalize([
      (pa[0] + pb[0] + pc[0]) / 3 - puff.x,
      (pa[1] + pb[1] + pc[1]) / 3 - puff.y,
      (pa[2] + pb[2] + pc[2]) / 3 - puff.z,
    ])
    tri(positions, colors, pa, pb, pc, tint, 1, hint)
  }
}

/** 一朵低多边形云：气泡堆出来的团块，越高越白 */
export function pushCloud(positions: number[], colors: number[], cloud: CloudPlacement): void {
  const rng = mulberry32(cloud.seed)
  const puffs = PUFF_MIN + Math.floor(rng() * PUFF_SPREAD)
  for (let index = 0; index < puffs; index++) {
    const center = index === 0
    const angle = rng() * Math.PI * 2
    const reach = center ? 0 : (0.35 + rng() * 0.65) * RING_REACH * cloud.scale
    const y = center ? cloud.scale * 0.34 : cloud.scale * (0.14 + rng() * 0.22)
    pushPuff(
      positions,
      colors,
      {
        x: cloud.x + Math.cos(angle) * reach,
        y,
        z: cloud.z + Math.sin(angle) * reach,
        radius: cloud.scale * (center ? 0.5 : 0.3 + rng() * 0.22),
        seed: Math.floor(rng() * 0x7fffffff),
      },
      Math.min(1, 0.35 + y / cloud.scale),
    )
  }
}
