/**
 * 羊圈这一层的材质：围栏与羊本体走顶点色 × 昼夜色调，羊脚下是贴地软影。
 */
import { DoubleSide, MeshBasicNodeMaterial } from 'three/webgpu'
import { attribute } from 'three/tsl'
import { BUILDING_SHADOW_COLOR, BUILDING_SHADOW_OPACITY } from '@src/game/models/kit/palette'
import { createShadowMaterial } from '@src/game/render/shadow'
import type { SceneTint } from '@src/game/render/treeMaterial'

/** 围栏 / 羊本体：顶点色乘昼夜色调 */
export function createSheepBodyMaterial(tint: SceneTint): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ side: DoubleSide })
  material.colorNode = attribute('color', 'vec3').mul(tint)
  return material
}

/** 贴地软影 */
export function createSheepShadowMaterial(): MeshBasicNodeMaterial {
  return createShadowMaterial(BUILDING_SHADOW_COLOR, BUILDING_SHADOW_OPACITY)
}
