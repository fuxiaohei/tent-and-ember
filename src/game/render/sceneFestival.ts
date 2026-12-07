/**
 * 节庆中心：礼物塔、灯串与烟花架的装饰摊场（模型在 `models/buildings/festivalCenterModel`），
 * 盛办再放烟花；简办只有摊场与围火。摆位按 `setFestival` 的现值画，读档落在当晚照常。
 */
import { Group, Vector3, type Scene } from 'three/webgpu'
import { BUILDINGS } from '@src/game/models/buildings/registry'
import { createBuildingMaterials, mountFinishedBuilding } from '@src/game/render/buildingMount'
import { createFlagMaterial } from '@src/game/render/flagMaterial'
import type { SceneClock, SceneTint } from '@src/game/render/treeMaterial'
import { createEffectsLayer, type EffectsLayer } from './confetti'

/** 烟花：几秒一发、从摊场上方多高炸开，只有盛办 */
const FIREWORK_EVERY = 2
const FIREWORK_HEIGHT = 2.6
/** 出现动画：开席时从地里长出来用多久（现实秒） */
const APPEAR_SECONDS = 1.2

export interface FestivalDecor {
  /** 开席 / 散场：`grand` 决定放不放烟花 */
  setFestival(at: { readonly x: number; readonly z: number } | null, grand: boolean): void
  /** 夜色 0~1：灯光的加色透明度跟它走（与建筑工地那套同源） */
  setNightness(nightness: number): void
  /** 推进动画（现实秒）：返回还有没有在动 */
  advance(realSeconds: number): boolean
  dispose(): void
}

export function createFestivalDecor(
  scene: Scene,
  sceneTime: SceneClock,
  sceneTint: SceneTint,
  /** 现在一个世界单位占多少 CSS 像素：烟花粒径按它换算 */
  pixelsPerUnit: () => number,
): FestivalDecor {
  const effects: EffectsLayer = createEffectsLayer(scene, pixelsPerUnit)
  const materials = createBuildingMaterials(sceneTime, sceneTint)
  const flagMaterial = createFlagMaterial(sceneTime, sceneTint)
  const building = BUILDINGS['festival-center'].finished()
  const group = new Group()
  group.visible = false
  mountFinishedBuilding(group, building, materials, flagMaterial)
  scene.add(group)

  let center: { x: number; z: number } | null = null
  let grand = false
  let fireworkTimer = 0
  /** 出现动画进度 0~1：摊场从地里长出来，1 = 站定 */
  let appear = 1

  return {
    setFestival(at, isGrand) {
      center = at
      grand = isGrand
      group.visible = at !== null
      if (at !== null) {
        group.position.set(at.x, 0, at.z)
        appear = 0
        group.scale.setScalar(0)
      }
      fireworkTimer = 0
    },
    setNightness(nightness) {
      materials.nightness.value = nightness
    },
    advance(realSeconds) {
      if (center === null) return false
      let growing = false
      if (appear < 1) {
        appear = Math.min(1, appear + realSeconds / APPEAR_SECONDS)
        const t = appear * appear * (3 - 2 * appear)
        group.scale.setScalar(t)
        growing = true
      }
      if (grand) {
        fireworkTimer += realSeconds
        if (fireworkTimer >= FIREWORK_EVERY) {
          fireworkTimer = 0
          effects.burst(new Vector3(center.x, FIREWORK_HEIGHT, center.z), 'firework')
        }
      }
      return growing || effects.advance(realSeconds)
    },
    dispose() {
      effects.dispose()
      scene.remove(group)
      building.parts.body.dispose()
      building.parts.shadow.dispose()
      building.parts.glow?.dispose()
      for (const flag of building.flags) flag.geometry.dispose()
      flagMaterial.dispose()
    },
  }
}
