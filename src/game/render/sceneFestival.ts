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
/** 出现 / 消失动画：开席从地里长出来、散场缩回去，各用多久（现实秒） */
const APPEAR_SECONDS = 1.2

/** 0~1 的平滑过渡 */
const smoothstep = (t: number): number => t * t * (3 - 2 * t)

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
  /** 摊场进度 0~1：1 = 站定，0 = 整个缩回地里；`leaving` 走缩回那半段 */
  let appear = 1
  let leaving = false

  return {
    setFestival(at, isGrand) {
      if (at === null) {
        // 散场：摊场缩回地里，播完再藏；不一下就没了
        grand = false
        leaving = true
        fireworkTimer = 0
        return
      }
      center = at
      grand = isGrand
      leaving = false
      group.visible = true
      group.position.set(at.x, 0, at.z)
      appear = 0
      group.scale.setScalar(0)
      fireworkTimer = 0
    },
    setNightness(nightness) {
      materials.nightness.value = nightness
    },
    advance(realSeconds) {
      if (center === null) return false
      let animating = false
      if (leaving) {
        appear = Math.max(0, appear - realSeconds / APPEAR_SECONDS)
        group.scale.setScalar(smoothstep(appear))
        if (appear <= 0) {
          group.visible = false
          center = null
        } else {
          animating = true
        }
      } else if (appear < 1) {
        appear = Math.min(1, appear + realSeconds / APPEAR_SECONDS)
        group.scale.setScalar(smoothstep(appear))
        animating = true
      }
      if (grand && center !== null) {
        fireworkTimer += realSeconds
        if (fireworkTimer >= FIREWORK_EVERY) {
          fireworkTimer = 0
          effects.burst(new Vector3(center.x, FIREWORK_HEIGHT, center.z), 'firework')
        }
      }
      // 粒子每帧都要推，不能被动画短路掉
      return effects.advance(realSeconds) || animating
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
