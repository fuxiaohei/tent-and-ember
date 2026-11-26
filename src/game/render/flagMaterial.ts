/**
 * 旗面飘动材质：参数交给 `swayMaterial.ts`，这里只是旗子那一档风。
 *
 * 每个顶点的柔韧度（`flagFlex`）由 `campModel` 沿旗长烘进几何：贴杆处 0 不动、
 * 旗尖 1 摆最大。几何以旗杆为原点，换旗子样式只换几何，旗面仍是一个 draw call。
 */
import type { MeshBasicNodeMaterial } from 'three/webgpu'
import { createSceneTint, type SceneClock, type SceneTint } from '@src/game/render/treeMaterial'
import { FLAG_WIND, createSwayMaterial } from '@src/game/render/swayMaterial'

export function createFlagMaterial(
  time: SceneClock,
  tint: SceneTint = createSceneTint(),
): MeshBasicNodeMaterial {
  return createSwayMaterial(time, FLAG_WIND, tint)
}
