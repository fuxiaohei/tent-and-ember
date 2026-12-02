/**
 * 建筑的材质、火堆光晕与火焰节奏。
 *
 * 材质参数只写这一处，展示格建一次 `createBuildingMaterials(time, tint)`：
 *
 *   - **本体**吃风（`createSwayMaterial`：帐篷门帘会晃，其余顶点柔度 0）
 *   - **阴影**是贴地软阴影
 *   - **门洞暖光 / 光池**是加色、不写深度：门洞那盏灯白天不点，光池白天只是暖光一撇
 *   - **火苗**不是加色（它自身有顶点色），只关掉深度写入，好让内焰透出来
 *
 * 火焰跳动的相位也在这儿（`campFlicker`）：素材页四格用的是同一份节奏。
 */
import {
  AdditiveBlending,
  type BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  type Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  Sprite,
  SpriteMaterial,
} from 'three/webgpu'
import { BUILDING_SHADOW_COLOR, BUILDING_SHADOW_OPACITY } from '@src/game/models/kit/palette'
import type { BuildingParts, FinishedBuilding } from '@src/game/models/types'
import { createShadowMaterial } from '@src/game/render/shadow'
import { CANVAS_WIND, createSwayMaterial } from '@src/game/render/swayMaterial'
import { createSceneTint, type SceneClock, type SceneTint } from '@src/game/render/treeMaterial'

/** 光池 / 光晕的强度：白天只是暖光一撇，夜里才是主角 */
export const FIRE_GLOW = {
  day: { pool: 0.55, halo: 0.32 },
  night: { pool: 0.7, halo: 0.42 },
} as const

/** 火焰在夜里更亮一点（白天的纯白已经是顶了） */
export const FIRE_FLAME_TINT = new Color('#fff0d8')

/** 火堆那团光晕的直径（世界单位）：贴片永远朝着相机，多大的俯角都是一团光 */
export const FIRE_HALO_SIZE = 0.8

/**
 * 火堆外那团光的贴图：中心亮、向外一圈圈化开的暖色渐变。
 * 光晕是**贴片**（`Sprite`），不是地面几何 —— 它不跟着地形走，只负责「这有一团光」。
 */
function createFireHaloTexture(): CanvasTexture {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  gradient.addColorStop(0, 'rgba(255, 196, 118, 0.9)')
  gradient.addColorStop(0.4, 'rgba(255, 146, 62, 0.34)')
  gradient.addColorStop(1, 'rgba(255, 120, 40, 0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, size, size)
  return new CanvasTexture(canvas)
}

/** 光晕材质：加色、不写深度（各场景建一份，各自释放贴图） */
export function createFireHaloMaterial(): SpriteMaterial {
  return new SpriteMaterial({
    map: createFireHaloTexture(),
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  })
}

/** 火焰跳动的实时相位：两个不同频率叠在一起，看不出循环 */
export function campFlicker(seconds: number): number {
  const slow = Math.sin(seconds * 2.3 + 1.7)
  return 0.5 + 0.5 * Math.sin(seconds * 6.4 + slow * 1.4)
}

/** 一座建筑的几份材质：每个场景各建一套，`time` 是本场景的那个 uniform */
export interface BuildingMaterials {
  readonly body: Material
  readonly shadow: MeshBasicMaterial
  readonly doorGlow: MeshBasicMaterial
  readonly flame: MeshBasicMaterial
  readonly pool: MeshBasicMaterial
}

/**
 * 一串烟的运行态：每帧 `stepSmoke` 推着升腾；停 / 放由 `playing` 管 ——
 * 暂停的建筑（`SiteOnIsland.paused`）烟就淡出到无，重新开工再从火上冒出来。
 */
export interface MountedSmoke {
  readonly puffs: Mesh[]
  /** 烟根（火上）：烟团从这里往上升 */
  readonly at: { readonly x: number; readonly y: number; readonly z: number }
  /** 0~1 当前浓淡：停止时自己淡出到 0，播放时爬回 1 */
  strength: number
}

/** 一串烟的节奏：一轮多少秒、升多高；停 / 放的淡入淡出也在这两档里 */
const SMOKE_RISE_SECONDS = 5.6
const SMOKE_RISE_HEIGHT = 1.05
const SMOKE_FADE = 2

const clamp01 = (value: number): number => Math.min(Math.max(value, 0), 1)

/** 烟的停 / 放与升腾：每帧推进一档；`playing` 为 false 就自己淡出到无 */
export function stepSmoke(
  smoke: MountedSmoke,
  seconds: number,
  realSeconds: number,
  playing: boolean,
): void {
  smoke.strength = clamp01(smoke.strength + (playing ? 1 : -1) * realSeconds * SMOKE_FADE)
  const count = smoke.puffs.length
  for (const [index, puff] of smoke.puffs.entries()) {
    // 一团一轮：冒头就变大、到顶前散掉；团与团相位错开，接成一条不断的烟
    const t = (seconds / SMOKE_RISE_SECONDS + index / count) % 1
    const size = Math.min(t / 0.18, 1) * (1 - t) * smoke.strength
    puff.visible = size > 0.02
    if (!puff.visible) continue
    // 升得越高摆得越开：一条微弯的烟路，不是一根直杆
    const sway = Math.sin(t * 2.8 + index * 1.7) * 0.12 * t
    puff.position.set(
      smoke.at.x + sway,
      smoke.at.y + t * SMOKE_RISE_HEIGHT,
      smoke.at.z + sway * 0.6,
    )
    puff.scale.setScalar(size)
    puff.rotation.y = index * 1.3 + seconds * 0.3
  }
}

/** 建筑与村民共用的柔和投影：同一档颜色 / 透明度 */
export function createBuildingShadowMaterial(): MeshBasicMaterial {
  return createShadowMaterial(BUILDING_SHADOW_COLOR, BUILDING_SHADOW_OPACITY)
}

export function createBuildingMaterials(
  time: SceneClock,
  tint: SceneTint = createSceneTint(),
): BuildingMaterials {
  return {
    // 本体也吃风：帐篷门帘卷在风里轻晃，其余顶点柔度 0、纹丝不动
    body: createSwayMaterial(time, CANVAS_WIND, tint),
    shadow: createBuildingShadowMaterial(),
    // 门洞暖光：白天不点，夜里由展示格把透明度调高
    doorGlow: new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    }),
    // 火焰：不写深度，内焰在外焰之后再画一遍，才透得出一枚亮芯；
    // 顶点色不烘明暗，锥体背面不会翻上来压成一圈红边
    flame: new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    }),
    // 光池是加色的亮斑：不写深度，才不会把火堆前的石头挡成剪影
    pool: new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    }),
  }
}

export interface BuildingMountOptions {
  /** 建好的几何登记到哪（换阶段 / 拆工地时统一释放） */
  readonly track?: <T extends BufferGeometry>(geometry: T) => T
}

/** 一份建筑几何挂完顺手交出的动件 */
export interface MountedParts {
  readonly flame: Mesh | null
  readonly smoke: MountedSmoke | null
}

/** 把一份建筑几何挂进 group：本体、阴影、门洞暖光、火苗、光池、烟；交出要每帧动的件 */
export function mountBuildingParts(
  group: Group,
  parts: BuildingParts,
  materials: BuildingMaterials,
  options: BuildingMountOptions = {},
): MountedParts {
  const track = options.track ?? (<T extends BufferGeometry>(geometry: T): T => geometry)
  group.add(new Mesh(track(parts.body), materials.body))
  group.add(new Mesh(track(parts.shadow), materials.shadow))
  if (parts.doorGlow) group.add(new Mesh(track(parts.doorGlow), materials.doorGlow))
  let flame: Mesh | null = null
  if (parts.flame && parts.flameAt) {
    flame = new Mesh(track(parts.flame), materials.flame)
    flame.position.set(parts.flameAt.x, parts.flameAt.y, parts.flameAt.z)
    group.add(flame)
  }
  if (parts.glow) group.add(new Mesh(track(parts.glow), materials.pool))
  let smoke: MountedSmoke | null = null
  if (parts.smoke) {
    const column = parts.smoke
    const puffs = column.puffs.map((puff) => {
      const mesh = new Mesh(track(puff), materials.body)
      mesh.position.set(column.at.x, column.at.y, column.at.z)
      group.add(mesh)
      return mesh
    })
    smoke = { puffs, at: column.at, strength: 1 }
  }
  return { flame, smoke }
}

/** 挂上去之后每帧要动的件 */
export interface MountedBuilding {
  readonly flames: Mesh[]
  readonly halos: { readonly sprite: Sprite; readonly size: number }[]
  /** 烟：没烟的建筑是 null，停 / 放交给 `stepSmoke` */
  readonly smoke: MountedSmoke | null
}

/** 火苗根部往上多少挂那团光晕 */
const HALO_LIFT = 0.16

/** 把一座建成的建筑挂进 group：本体 / 阴影 / 暖光 / 火 / 光池 / 旗，并交出要每帧动的件 */
export function mountFinishedBuilding(
  group: Group,
  building: FinishedBuilding,
  materials: BuildingMaterials,
  flagMaterial: Material,
  haloMaterial: SpriteMaterial,
  options: BuildingMountOptions = {},
): MountedBuilding {
  const track = options.track ?? (<T extends BufferGeometry>(geometry: T): T => geometry)
  const { flame, smoke } = mountBuildingParts(group, building.parts, materials, { track })
  const flames: Mesh[] = flame === null ? [] : [flame]
  const halos: { sprite: Sprite; size: number }[] = []
  if (flame !== null && building.parts.flameAt !== undefined) {
    const at = building.parts.flameAt
    const halo = new Sprite(haloMaterial)
    halo.position.set(at.x, at.y + HALO_LIFT, at.z)
    halo.scale.setScalar(FIRE_HALO_SIZE)
    group.add(halo)
    halos.push({ sprite: halo, size: FIRE_HALO_SIZE })
  }
  for (const flag of building.flags) {
    const mesh = new Mesh(track(flag.geometry), flagMaterial)
    mesh.position.set(flag.anchor.x, 0, flag.anchor.z)
    mesh.rotation.y = flag.yaw
    group.add(mesh)
  }
  return { flames, halos, smoke }
}
