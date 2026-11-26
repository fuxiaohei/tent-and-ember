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
  SpriteMaterial,
} from 'three/webgpu'
import { BUILDING_SHADOW_COLOR, BUILDING_SHADOW_OPACITY } from '@src/game/render/buildingStyle'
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

export function createBuildingMaterials(
  time: SceneClock,
  tint: SceneTint = createSceneTint(),
): BuildingMaterials {
  return {
    // 本体也吃风：帐篷门帘卷在风里轻晃，其余顶点柔度 0、纹丝不动
    body: createSwayMaterial(time, CANVAS_WIND, tint),
    shadow: createShadowMaterial(BUILDING_SHADOW_COLOR, BUILDING_SHADOW_OPACITY),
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

/** 一份建筑几何里能挂的件（后四样只有带火的建筑才有） */
export interface BuildingParts {
  readonly body: BufferGeometry
  readonly shadow: BufferGeometry
  readonly doorGlow?: BufferGeometry
  /** 火苗：几何在原点，靠 `flameAt` 挪到火种上 */
  readonly flame?: BufferGeometry
  readonly flameAt?: { readonly x: number; readonly y: number; readonly z: number }
  /** 地面光池：几何已经是世界坐标，不用挪 */
  readonly glow?: BufferGeometry
}

export interface BuildingMountOptions {
  /** 建好的几何登记到哪（换阶段 / 拆工地时统一释放） */
  readonly track?: <T extends BufferGeometry>(geometry: T) => T
}

/** 把一份建筑几何挂进 group：本体、阴影、门洞暖光、火苗、光池 */
export function mountBuildingParts(
  group: Group,
  parts: BuildingParts,
  materials: BuildingMaterials,
  options: BuildingMountOptions = {},
): void {
  const track = options.track ?? (<T extends BufferGeometry>(geometry: T): T => geometry)
  group.add(new Mesh(track(parts.body), materials.body))
  group.add(new Mesh(track(parts.shadow), materials.shadow))
  if (parts.doorGlow) group.add(new Mesh(track(parts.doorGlow), materials.doorGlow))
  if (parts.flame && parts.flameAt) {
    const flame = new Mesh(track(parts.flame), materials.flame)
    flame.position.set(parts.flameAt.x, parts.flameAt.y, parts.flameAt.z)
    group.add(flame)
  }
  if (parts.glow) group.add(new Mesh(track(parts.glow), materials.pool))
}
