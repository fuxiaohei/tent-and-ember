/**
 * 模型的数学词汇与几何出口：点、角、确定性抖动，以及把顶点数组包成几何。
 */
import { BufferGeometry, Float32BufferAttribute } from 'three/webgpu'

export type Vec3 = readonly [number, number, number]

export const TAU = Math.PI * 2

/** 相邻格心的 x 间距：一格对边宽 `sqrt(3)`，双格建筑的附属格按它挪一格 */
export const TILE_STEP_X = Math.sqrt(3)

export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]

export const normalize = (v: Vec3): Vec3 => {
  const length = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / length, v[1] / length, v[2] / length]
}

/**
 * 局部坐标 → 世界坐标（绕 y 轴转 yaw）。
 * 每件主体都在自己的局部坐标里画，最后转到它占的那块地上。
 */
export function localFrame(
  x: number,
  z: number,
  yaw: number,
): (lx: number, lz: number) => [number, number] {
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  return (lx: number, lz: number): [number, number] => [
    x + lx * cos - lz * sin,
    z + lx * sin + lz * cos,
  ]
}

/** 极坐标上的一点（以格心为原点）：环上的构件都从这儿取点，省得每处再写一遍 cos/sin */
export function polarPoint(cx: number, cz: number, radius: number, angle: number, y: number): Vec3 {
  return [cx + Math.cos(angle) * radius, y, cz + Math.sin(angle) * radius]
}

/** 一枚确定性抖动的随机数（几何要可复现，不用 Math.random） */
export function wobble(index: number, seed: number): number {
  const value = Math.sin(index * 12.9898 + seed * 78.233) * 43758.5453
  return value - Math.floor(value)
}

/** 吃风的那几段顶点：柔度 0 钉死、1 摆最开；给函数就按顶点高度现算 */
export interface SwayRange {
  readonly start: number
  readonly end: number
  readonly flex: number | ((y: number) => number)
}

/**
 * 把顶点数组包成几何。`sway` 是吃风的那几段顶点，给了才写 `flagFlex` 属性 ——
 * 其余顶点柔度 0，钉死在原地。没给就是纯静态几何（阴影、火焰这些不摆）；
 * 传空数组则写一串 0：建造态还没挂布，但要跟建成态共用同一份风摆材质。
 */
export function buildingGeometryOf(
  positions: number[],
  colors: number[],
  name: string,
  sway?: readonly SwayRange[],
): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  if (colors.length > 0) {
    // 光池带逐顶点透明度，颜色是四元组；其余几何仍是三元组
    const itemSize = colors.length / (positions.length / 3)
    geometry.setAttribute('color', new Float32BufferAttribute(colors, itemSize))
  }
  if (sway) {
    const flex = new Float32Array(positions.length / 3)
    for (const range of sway) {
      if (typeof range.flex === 'number') {
        flex.fill(range.flex, range.start, range.end)
        continue
      }
      for (let index = range.start; index < range.end; index++) {
        flex[index] = range.flex(positions[index * 3 + 1]!)
      }
    }
    geometry.setAttribute('flagFlex', new Float32BufferAttribute(flex, 1))
  }
  geometry.name = name
  return geometry
}
