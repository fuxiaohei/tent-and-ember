/**
 * 建筑的材质与挂件。
 *
 * 材质参数只写这一处，展示格建一次 `createBuildingMaterials(time, tint)`：
 *
 *   - **本体**吃风（`createSwayMaterial`：帐篷门帘会晃，其余顶点柔度 0）
 *   - **阴影**是贴地软阴影
 *   - **门洞暖光 / 光池 / 火苗**是节点材质（`fireMaterial.ts`）：明灭在 shader 里走，
 *     夜色与火焰色是这里的两根 uniform（`nightness` / `flameTint`），场景改它们就行
 *   - **光晕**是贴片（`Sprite`）：静态，透明度按夜色两档（`FIRE_HALO`）
 *
 * 火苗不再每帧动 transform（摇曳在 shader 里），每帧只剩烟的浓淡爬升。
 */
import {
  AdditiveBlending,
  CanvasTexture,
  Mesh,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  type BufferGeometry,
  type Group,
  type Material,
  type MeshBasicNodeMaterial,
  type Object3D,
} from 'three/webgpu'
import { BUILDING_SHADOW_COLOR, BUILDING_SHADOW_OPACITY } from '@src/game/models/kit/palette'
import type { BuildingParts, FinishedBuilding } from '@src/game/models/types'
import {
  createDoorGlowMaterial,
  createFireNight,
  createFlameMaterial,
  createPoolMaterial,
  type FireNight,
} from '@src/game/render/fireMaterial'
import { createShadowMaterial } from '@src/game/render/shadow'
import { mountSmoke, type MountedSmoke } from '@src/game/render/smokeMaterial'
import { CANVAS_WIND, createSwayMaterial } from '@src/game/render/swayMaterial'
import {
  createSceneTint,
  type SceneClock,
  type SceneTint,
} from '@src/game/render/treeMaterial'

/**
 * 光晕的两档透明度：静态贴片（不呼吸），两档都取旧版明灭的中值 —— 整体亮度跟旧版持平。
 */
export const FIRE_HALO = { day: 0.4, night: 0.57 } as const

/**
 * 外层光晕（假 bloom）：更大更淡的一圈，白天几乎不可见、夜里才读得出。
 * 尺寸是内层的倍率，透明度按内层的成数走。
 */
export const HALO_OUTER = { size: 2.2, dim: 0.35 } as const

/** 火堆那团光晕的直径（世界单位）：贴片永远朝着相机，多大的俯角都是一团光 */
export const FIRE_HALO_SIZE = 0.8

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

/** 光晕材质：加色、不写深度（各场景建一份，各自释放贴图）；`dim` 是外层的成数 */
export function createFireHaloMaterial(dim = 1): SpriteMaterial {
  return new SpriteMaterial({
    map: createFireHaloTexture(),
    transparent: true,
    opacity: FIRE_HALO.day * dim,
    depthWrite: false,
    blending: AdditiveBlending,
  })
}

/** 一座建筑的几份材质：每个场景各建一套，`clock` 是本场景的那个时间 uniform */
export interface BuildingMaterials {
  readonly body: Material
  readonly shadow: MeshBasicNodeMaterial
  readonly doorGlow: Material
  readonly flame: Material
  readonly pool: Material
  /** 光晕内 / 外两层（假 bloom）：静态贴片，透明度由场景按夜色写 */
  readonly halo: SpriteMaterial
  readonly haloOuter: SpriteMaterial
  /** 夜色 0~1：光池、门洞暖光与光晕一起跟 */
  readonly nightness: FireNight
  /** 火焰昼 / 夜色：白天纯白、夜里暖白 */
  readonly flameTint: SceneTint
  /** 昼夜色调：本体、烟等处与全场一起压暗 */
  readonly tint: SceneTint
  /** 这套材质共用的场景时钟（挂烟时给烟的材质用同一个） */
  readonly clock: SceneClock
}

/** 建筑与村民共用的柔和投影：同一档颜色 / 透明度 */
export function createBuildingShadowMaterial(): MeshBasicNodeMaterial {
  return createShadowMaterial(BUILDING_SHADOW_COLOR, BUILDING_SHADOW_OPACITY)
}

export function createBuildingMaterials(
  time: SceneClock,
  tint: SceneTint = createSceneTint(),
): BuildingMaterials {
  const nightness = createFireNight()
  const flameTint = createSceneTint()
  return {
    // 本体也吃风：帐篷门帘卷在风里轻晃，其余顶点柔度 0、纹丝不动
    body: createSwayMaterial(time, CANVAS_WIND, tint),
    shadow: createBuildingShadowMaterial(),
    doorGlow: createDoorGlowMaterial(time, nightness),
    flame: createFlameMaterial(time, flameTint),
    pool: createPoolMaterial(time, nightness),
    halo: createFireHaloMaterial(),
    haloOuter: createFireHaloMaterial(HALO_OUTER.dim),
    nightness,
    flameTint,
    tint,
    clock: time,
  }
}

export interface BuildingMountOptions {
  /** 建好的几何登记到哪（换阶段 / 拆工地时统一释放） */
  readonly track?: <T extends BufferGeometry>(geometry: T) => T
  /** 贴地影挂到别的节点：施工骨架把本体抬起 / 倾斜时影子留在地面 */
  readonly shadowHost?: Group
}

/** 一份建筑几何挂完顺手交出的动件 */
export interface MountedParts {
  /** 烟：没烟的建筑是 null，停 / 放交给 `stepSmoke` */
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
  const shadowHost = options.shadowHost ?? group
  shadowHost.add(new Mesh(track(parts.shadow), materials.shadow))
  if (parts.doorGlow) group.add(new Mesh(track(parts.doorGlow), materials.doorGlow))
  if (parts.flame && parts.flameAt) {
    const flame = new Mesh(track(parts.flame), materials.flame)
    flame.position.set(parts.flameAt.x, parts.flameAt.y, parts.flameAt.z)
    group.add(flame)
  }
  if (parts.glow) group.add(new Mesh(track(parts.glow), materials.pool))
  let smoke: MountedSmoke | null = null
  if (parts.smoke) {
    smoke = mountSmoke(parts.smoke, materials.clock, materials.tint, track)
    group.add(smoke.mesh)
  }
  return { smoke }
}

/** 挂上去之后每帧要动的件 */
export interface MountedBuilding {
  /** 烟：没烟的建筑是 null，停 / 放交给 `stepSmoke` */
  readonly smoke: MountedSmoke | null
  /** 建筑件（本体 / 影 / 门洞光 / 火苗 / 光池 / 旗）：完工弹跳播完由工地层摘掉、并入合批 */
  readonly pieces: Object3D[]
}

/** 火苗根部往上多少挂那团光晕 */
const HALO_LIFT = 0.16

/** 火堆上的两圈光晕（假 bloom）：跟火苗同位，内层亮、外层大而淡 */
export function mountFireHalo(
  group: Group,
  parts: BuildingParts,
  materials: BuildingMaterials,
): void {
  if (parts.flameAt === undefined) return
  const at = parts.flameAt
  const halo = new Sprite(materials.halo)
  halo.position.set(at.x, at.y + HALO_LIFT, at.z)
  halo.scale.setScalar(FIRE_HALO_SIZE)
  group.add(halo)
  // 外层更大更淡的一圈（假 bloom）：跟内层同位，尺寸按倍率放大
  const haloOuter = new Sprite(materials.haloOuter)
  haloOuter.position.copy(halo.position)
  haloOuter.scale.setScalar(FIRE_HALO_SIZE * HALO_OUTER.size)
  group.add(haloOuter)
}

/**
 * 建成建筑留在场景里的锚点件：烟与光晕 —— 它们各有自己的材质 / 朝向，合不了批，
 * 建筑件交给 `buildingBatch.ts`。
 */
export function mountFinishedAnchor(
  group: Group,
  building: FinishedBuilding,
  materials: BuildingMaterials,
  options: BuildingMountOptions = {},
): MountedParts {
  const track = options.track ?? (<T extends BufferGeometry>(geometry: T): T => geometry)
  let smoke: MountedSmoke | null = null
  if (building.parts.smoke) {
    smoke = mountSmoke(building.parts.smoke, materials.clock, materials.tint, track)
    group.add(smoke.mesh)
  }
  mountFireHalo(group, building.parts, materials)
  return { smoke }
}

/** 把一座建成的建筑挂进 group：本体 / 阴影 / 暖光 / 火 / 光池 / 旗，并交出要每帧动的件 */
export function mountFinishedBuilding(
  group: Group,
  building: FinishedBuilding,
  materials: BuildingMaterials,
  flagMaterial: Material,
  options: BuildingMountOptions = {},
): MountedBuilding {
  const track = options.track ?? (<T extends BufferGeometry>(geometry: T): T => geometry)
  const before = group.children.length
  const { smoke } = mountBuildingParts(group, building.parts, materials, { track })
  // 烟与光晕是锚点，留在组里；其余这几件等弹跳播完就摘掉并进合批
  const pieces: Object3D[] = group.children
    .slice(before)
    .filter((child) => child !== smoke?.mesh)
  mountFireHalo(group, building.parts, materials)
  for (const flag of building.flags) {
    const mesh = new Mesh(track(flag.geometry), flagMaterial)
    mesh.position.set(flag.anchor.x, 0, flag.anchor.z)
    mesh.rotation.y = flag.yaw
    group.add(mesh)
    pieces.push(mesh)
  }
  return { smoke, pieces }
}
