/**
 * 世界里的田：一格一床作物，按茬口挂 `models/fields/registry.ts` 的几何。
 *
 * 田只随世界状态换茬，不自己长；风摆在 `sceneTime` 这根轴上，暂停就冻住。
 * 几何按田自己种的作物挑（莓果 / 玉米两套）。
 */
import {
  type BufferGeometry,
  Group,
  Mesh,
  type Scene,
} from 'three/webgpu'
import type { CropId, CropStage } from '@src/game/core/hex/specimens'
import type { FarmFieldView } from '@src/game/core/farm'
import { tileCenter, tileKey } from '@src/game/core/hex/coords'
import { FIELD_OF_CROP, FIELDS } from '@src/game/models/fields/registry'
import { createBuildingShadowMaterial } from '@src/game/render/buildingMount'
import { CROP_WIND, createSwayMaterial } from '@src/game/render/swayMaterial'
import type { SceneClock, SceneTint } from '@src/game/render/treeMaterial'

export interface FieldLayer {
  /** 按格 diff：新田挂上、茬口变了重建、没了的拆掉；返回有没有变 */
  setFields(fields: readonly FarmFieldView[]): boolean
  /** 现在有没有田：有就要让场景时间轴继续走 */
  hasFields(): boolean
  dispose(): void
}

interface FieldMount {
  readonly group: Group
  readonly body: BufferGeometry
  readonly shadow: BufferGeometry
  readonly crop: CropId
  readonly stage: CropStage
}

export interface FieldLayerDeps {
  readonly scene: Scene
  readonly sceneTime: SceneClock
  readonly sceneTint: SceneTint
}

export function createFieldLayer(deps: FieldLayerDeps): FieldLayer {
  const { scene, sceneTime, sceneTint } = deps
  const bodyMaterial = createSwayMaterial(sceneTime, CROP_WIND, sceneTint)
  const shadowMaterial = createBuildingShadowMaterial()
  const mounts = new Map<string, FieldMount>()
  let shown: readonly FarmFieldView[] = []

  const drop = (key: string): void => {
    const mount = mounts.get(key)
    if (mount === undefined) return
    scene.remove(mount.group)
    mount.body.dispose()
    mount.shadow.dispose()
    mounts.delete(key)
  }

  const mount = (field: FarmFieldView): FieldMount => {
    const parts = FIELDS[FIELD_OF_CROP[field.crop]](field.stage)
    const group = new Group()
    group.add(new Mesh(parts.body, bodyMaterial))
    group.add(new Mesh(parts.shadow, shadowMaterial))
    const center = tileCenter(field.coord.col, field.coord.row)
    group.position.set(center.x, 0, center.z)
    scene.add(group)
    return { group, body: parts.body, shadow: parts.shadow, crop: field.crop, stage: field.stage }
  }

  return {
    setFields(fields): boolean {
      if (fields === shown) return false
      shown = fields
      const wanted = new Map(fields.map((field) => [tileKey(field.coord), field]))
      let changed = false
      for (const key of mounts.keys()) {
        if (!wanted.has(key)) {
          drop(key)
          changed = true
        }
      }
      for (const [key, field] of wanted) {
        const current = mounts.get(key)
        if (current?.stage === field.stage && current?.crop === field.crop) continue
        if (current !== undefined) drop(key)
        mounts.set(key, mount(field))
        changed = true
      }
      return changed
    },
    hasFields: () => mounts.size > 0,
    dispose(): void {
      for (const key of [...mounts.keys()]) drop(key)
      bodyMaterial.dispose()
      shadowMaterial.dispose()
    },
  }
}
