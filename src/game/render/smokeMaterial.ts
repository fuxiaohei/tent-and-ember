/**
 * 一串烟的材质与运行态：形状在几何里（`models/parts/smokeModel.ts`），
 * 升腾 / 摆动 / 大小包络都在 shader 里按时间走 —— CPU 每帧只推「浓淡」一根 uniform。
 * 停 / 放（生产暂停）把浓淡爬向 0 / 1，烟自己淡出或从火上重新冒。
 *
 * 每串烟一份材质：浓淡是各自的 uniform，暂停的那串不影响别串。
 * 时间走 `SceneClock`（暂停冻住、倍速跟着快）。
 */
import {
  DoubleSide,
  Mesh,
  MeshBasicNodeMaterial,
  type BufferGeometry,
} from 'three/webgpu'
import { attribute, float, fract, positionLocal, sin, uniform, vec3 } from 'three/tsl'
import type { SmokeColumn } from '@src/game/models/types'
import {
  createSceneTint,
  type SceneClock,
  type SceneTint,
} from '@src/game/render/treeMaterial'

type FloatNode = ReturnType<typeof uniform<'float'>>

/** 一轮多少秒、升多高 */
export const SMOKE_RISE_SECONDS = 5.6
export const SMOKE_RISE_HEIGHT = 1.05
/** 停 / 放的淡入淡出速度（浓淡每秒爬多少） */
export const SMOKE_FADE = 2
/** 一团烟冒头到最大的包络段：t 走完这段就定住，然后随 (1 − t) 散掉 */
export const SMOKE_GROW = 0.18

/** 一串烟的运行态：`stepSmoke` 每帧推浓淡，其余都在 shader 里 */
export interface MountedSmoke {
  readonly mesh: Mesh
  readonly material: MeshBasicNodeMaterial
  /** 浓淡 0~1 的 uniform（每串一份） */
  readonly level: FloatNode
  /** 0~1 当前浓淡：停止时自己淡出到 0，播放时爬回 1 */
  strength: number
}

/** 一串烟的材质：逐顶点 `smokeT` 相位做升腾 / 摆动 / 旋转 / 大小包络；`tint` 是昼夜色调 */
export function createSmokeMaterial(
  time: SceneClock,
  level: FloatNode,
  tint: SceneTint = createSceneTint(),
): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    dithering: true,
    // 烟是半透明体积：双面分两遍只改三角形叠放顺序，单遍省一次 draw
    forceSinglePass: true,
  })
  const smokeT = attribute('smokeT', 'float')
  // 一团一轮：t 从 0 冒头到 1 散掉，团与团相位错开接成一条不断的烟
  const t = fract(time.div(SMOKE_RISE_SECONDS).add(smokeT))
  // 大小包络：冒头变大、到顶前散掉；t=0 与 t=1 都归 0，烟不会突兀出现 / 消失
  const env = t.div(SMOKE_GROW).min(float(1)).mul(float(1).sub(t)).mul(level)
  // 升得越高摆得越开：一条微弯的烟路；团与团各自的相位错开
  const sway = sin(t.mul(2.8).add(smokeT.mul(8.5))).mul(t).mul(0.12)
  // 团自转：相位错开 + 慢转
  const spin = smokeT.mul(6.5).add(time.mul(0.3))
  const cos = spin.cos()
  const sinX = spin.sin()
  const px = positionLocal.x.mul(cos).sub(positionLocal.z.mul(sinX))
  const pz = positionLocal.x.mul(sinX).add(positionLocal.z.mul(cos))
  material.positionNode = vec3(px, positionLocal.y, pz)
    .mul(env)
    .add(vec3(sway, t.mul(SMOKE_RISE_HEIGHT), sway.mul(0.6)))
  material.colorNode = attribute('color', 'vec3').mul(tint)
  material.opacityNode = level
  return material
}

/** 挂一串烟：一份几何一个 mesh，材质与浓淡 uniform 是这串自己的 */
export function mountSmoke(
  column: SmokeColumn,
  time: SceneClock,
  tint: SceneTint = createSceneTint(),
  track: <T extends BufferGeometry>(geometry: T) => T = (geometry) => geometry,
): MountedSmoke {
  const level = uniform(1)
  const material = createSmokeMaterial(time, level, tint)
  const mesh = new Mesh(track(column.geometry), material)
  mesh.position.set(column.at.x, column.at.y, column.at.z)
  // 顶点在 shader 里抬到火根上方一米多：按原始包围球裁剪会把整串烟裁掉
  mesh.frustumCulled = false
  return { mesh, material, level, strength: 1 }
}

const clamp01 = (value: number): number => Math.min(Math.max(value, 0), 1)

/** 烟的停 / 放：浓淡每帧爬一档（播放朝 1、停止朝 0），到 0 就整串收起来 */
export function stepSmoke(smoke: MountedSmoke, realSeconds: number, playing: boolean): void {
  smoke.strength = clamp01(smoke.strength + (playing ? 1 : -1) * realSeconds * SMOKE_FADE)
  smoke.level.value = smoke.strength
  smoke.mesh.visible = smoke.strength > 0.02
}
