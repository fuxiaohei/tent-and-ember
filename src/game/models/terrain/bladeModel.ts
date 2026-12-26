/**
 * 草叶 / 花头的单件几何与实例打包：一份小几何 × N 个实例，替代逐根烘进大几何。
 *
 * 单件只画一次形状（草叶、花瓣 + 花心），明暗烘进顶点色；
 * 每根的位置 / 朝向 / 高宽走 `instanceMatrix`，倒幅 / 风摆 / 颜色走实例属性：
 * - `bladeMix`   单件逐顶点：x = 吃风柔度（也是弯的进度），y = 颜色渐变（0 = 根 / 花瓣，1 = 尖 / 花心）
 * - `bladeLean`  实例：尖端倒幅（世界 xz，弯由材质按柔度平方给）
 * - `bladeWind`  实例：相位 / 摆幅 / 频率（与树摆同一套通道）
 * - `bladeColorA/B` + `bladeColorANext/BNext` 实例：根 / 尖（花瓣 / 花心）的当前色与「换之后」
 * 顶点缓冲 7 个（单件 3 + 矩阵 1 + 倒幅风摆 1 + 两份实例色 2），在 WebGPU 的 8 槽限内。
 * 只产出几何与实例数组，材质在 `render/bladeMaterial.ts`。
 */
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three/webgpu'
import { TAU, type Vec3 } from '@src/game/models/kit/geometry'
import { tri } from '@src/game/models/kit/light'

/** 一根草叶（也当花茎用）的实例参数：颜色已混好雪盖 */
export interface BladeInstance {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly yaw: number
  /** 全宽（单件左右各 0.5） */
  readonly width: number
  readonly height: number
  /** 尖端倒幅（世界单位，沿 `yaw` 方向倒） */
  readonly lean: number
  readonly phase: number
  readonly amp: number
  readonly rate: number
  readonly root: Color
  readonly tip: Color
}

/** 一朵花头的实例参数：`petal` 是花瓣色、`core` 是花心色 */
export interface HeadInstance {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly yaw: number
  /** 花头缩放（1 = 单件原大） */
  readonly size: number
  readonly phase: number
  readonly amp: number
  readonly rate: number
  readonly petal: Color
  readonly core: Color
}

/** 一批实例：单件几何 + 实例矩阵数据 + 当前 / 换之后两份实例色 */
export interface TerrainInstances {
  readonly geometry: BufferGeometry
  readonly count: number
  /** 16 × 实例数，交给 `InstancedMesh.instanceMatrix` */
  readonly matrices: Float32Array
  /** 当前显示的实例色（A/B 交错）；`colorsNext` 是「换之后」，换季淡变按这两份走 */
  readonly colorsNow: InstancedInterleavedBuffer
  readonly colorsNext: InstancedInterleavedBuffer
}

/** 单件顶点：位置 + 明暗 + 混色 / 柔度两元组，一份小缓冲画 N 遍 */
interface UnitVertex {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly shade: Vec3
  readonly flex: number
  readonly blend: number
}

function unitGeometry(
  vertices: readonly UnitVertex[],
  triangles: readonly (readonly [number, number, number])[],
): BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const mix: number[] = []
  for (const [a, b, c] of triangles) {
    for (const index of [a, b, c]) {
      const vertex = vertices[index]!
      positions.push(vertex.x, vertex.y, vertex.z)
      colors.push(vertex.shade[0], vertex.shade[1], vertex.shade[2])
      mix.push(vertex.flex, vertex.blend)
    }
  }
  return new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('color', new Float32BufferAttribute(colors, 3))
    .setAttribute('bladeMix', new Float32BufferAttribute(mix, 2))
}

/** 单件的假光照：白底过一遍 `tri`，剩下的明暗 / 冷暖就是顶点色 */
function shadeOf(a: Vec3, b: Vec3, c: Vec3, bias: number, hint: Vec3): Vec3 {
  const positions: number[] = []
  const colors: number[] = []
  tri(positions, colors, a, b, c, new Color(1, 1, 1), bias, hint)
  // 三角形三个顶点同色，取第一份
  return [colors[0]!, colors[1]!, colors[2]!] as Vec3
}

/**
 * 根部收窄、中段展开、尖端收成一点。叶宽沿局部 z 轴，沿局部 +x 弯。
 */
export function buildBladeGeometry(): BufferGeometry {
  const root: Vec3 = [0.69, 0.73, 0.71]
  const mid: Vec3 = [0.88, 0.94, 0.88]
  const tip: Vec3 = [1.08, 1.08, 1]
  return unitGeometry(
    [
      { x: 0, y: 0, z: -0.32, shade: root, flex: 0, blend: 0 },
      { x: 0, y: 0, z: 0.32, shade: root, flex: 0, blend: 0 },
      { x: 0, y: 0.44, z: 0.5, shade: mid, flex: 0.44, blend: 0.26 },
      { x: 0, y: 0.44, z: -0.5, shade: mid, flex: 0.44, blend: 0.26 },
      { x: 0, y: 1, z: 0, shade: tip, flex: 1, blend: 1 },
    ],
    [
      [0, 1, 2],
      [0, 2, 3],
      [3, 2, 4],
    ],
  )
}

/**
 * 花头单件：五片微翘的花瓣，围着隆起的金色花心。
 * 花瓣吃 `bladeColorA`、花心吃 `bladeColorB`（混色进度在 `bladeMix.y`）；
 * 整朵柔度 1 —— 花头跟着茎尖一起摆（茎的风参数与它同一份）。
 */
export function buildFlowerHeadGeometry(): BufferGeometry {
  const vertices: UnitVertex[] = []
  const triangles: [number, number, number][] = []
  const point = (angle: number, radius: number, y: number): Vec3 =>
    [Math.cos(angle) * radius, y, Math.sin(angle) * radius]
  const face = (a: Vec3, b: Vec3, c: Vec3, blend = 0): void => {
    const shade = shadeOf(a, b, c, 1.06, [0, 1, 0])
    const base = vertices.length
    for (const [x, y, z] of [a, b, c]) vertices.push({ x, y, z, shade, flex: 1, blend })
    triangles.push([base, base + 1, base + 2])
  }
  for (let index = 0; index < 5; index++) {
    const angle = index * TAU / 5
    const left = point(angle - TAU / 10, 0.016, -0.007)
    const right = point(angle + TAU / 10, 0.016, -0.007)
    const tip = point(angle, 0.05, 0.004)
    face(left, point(angle - 0.4, 0.044, 0.001), tip)
    face(left, tip, right)
    face(right, tip, point(angle + 0.4, 0.044, 0.001))
    face(left, right, [0, 0, 0], 1)
  }
  return unitGeometry(vertices, triangles)
}

/** 一个实例摆下来要写的数据：矩阵、倒幅 / 风摆五件套、A / B 两份色 */
interface InstancePlace {
  readonly position: Vec3
  readonly yaw: number
  readonly scale: Vec3
  readonly leanX: number
  readonly leanZ: number
  readonly phase: number
  readonly amp: number
  readonly rate: number
  readonly colorA: Color
  readonly colorB: Color
}

/** 一批实例的矩阵与颜色：位置 / 朝向 / 缩放进矩阵，倒幅与风摆进交错缓冲 */
function packInstances(unit: BufferGeometry, places: readonly InstancePlace[]): TerrainInstances {
  const geometry = new BufferGeometry()
  for (const name of ['position', 'color', 'bladeMix'] as const) {
    geometry.setAttribute(name, unit.getAttribute(name).clone())
  }
  const count = places.length
  const matrices = new Float32Array(count * 16)
  const motion = new InstancedInterleavedBuffer(new Float32Array(count * 5), 5)
  const colorsNow = new InstancedInterleavedBuffer(new Float32Array(count * 6), 6)
  const colorsNext = new InstancedInterleavedBuffer(new Float32Array(count * 6), 6)
  const axis = new Vector3(0, 1, 0)
  places.forEach((place, index) => {
    new Matrix4()
      .compose(
        new Vector3(...place.position),
        new Quaternion().setFromAxisAngle(axis, place.yaw),
        new Vector3(...place.scale),
      )
      .toArray(matrices, index * 16)
    motion.array.set([place.leanX, place.leanZ, place.phase, place.amp, place.rate], index * 5)
    const rgb = [
      place.colorA.r, place.colorA.g, place.colorA.b,
      place.colorB.r, place.colorB.g, place.colorB.b,
    ]
    colorsNow.array.set(rgb, index * 6)
    // 「换之后」先与当前同色：换季时才填新值，淡变从同色起步
    colorsNext.array.set(rgb, index * 6)
  })
  geometry.setAttribute('bladeLean', new InterleavedBufferAttribute(motion, 2, 0))
  geometry.setAttribute('bladeWind', new InterleavedBufferAttribute(motion, 3, 2))
  geometry.setAttribute('bladeColorA', new InterleavedBufferAttribute(colorsNow, 3, 0))
  geometry.setAttribute('bladeColorB', new InterleavedBufferAttribute(colorsNow, 3, 3))
  geometry.setAttribute('bladeColorANext', new InterleavedBufferAttribute(colorsNext, 3, 0))
  geometry.setAttribute('bladeColorBNext', new InterleavedBufferAttribute(colorsNext, 3, 3))
  return { geometry, count, matrices, colorsNow, colorsNext }
}

/** 一批草叶（含花茎）：同一份单件几何画 N 遍 */
export function packBlades(blades: readonly BladeInstance[]): TerrainInstances {
  return packInstances(
    buildBladeGeometry(),
    blades.map((blade) => ({
      position: [blade.x, blade.y, blade.z] as Vec3,
      yaw: -blade.yaw,
      scale: [1, blade.height, blade.width] as Vec3,
      leanX: Math.cos(blade.yaw) * blade.lean,
      leanZ: Math.sin(blade.yaw) * blade.lean,
      phase: blade.phase,
      amp: blade.amp,
      rate: blade.rate,
      colorA: blade.root,
      colorB: blade.tip,
    })),
  )
}

/** 一批花头：同一份花头几何画 N 遍 */
export function packHeads(heads: readonly HeadInstance[]): TerrainInstances {
  return packInstances(
    buildFlowerHeadGeometry(),
    heads.map((head) => ({
      position: [head.x, head.y, head.z] as Vec3,
      yaw: head.yaw,
      scale: [head.size, head.size, head.size] as Vec3,
      leanX: 0,
      leanZ: 0,
      phase: head.phase,
      amp: head.amp,
      rate: head.rate,
      colorA: head.petal,
      colorB: head.core,
    })),
  )
}
