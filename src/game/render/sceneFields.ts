/**
 * 世界里的田：一格一床作物，按茬口挂 `models/fields/registry.ts` 的几何。
 *
 * 田只随世界状态换茬，不自己长；风摆在 `sceneTime` 这根轴上，暂停就冻住。
 * 整场田按「本体 / 影子」两道通道各合成一块：田数与 draw call 无关。
 */
import type { BufferGeometry, Scene } from 'three/webgpu'
import type { CropId, CropStage } from '@src/game/core/hex/specimens'
import type { FarmFieldView } from '@src/game/core/farm'
import { tileCenter, tileKey } from '@src/game/core/hex/coords'
import { FIELD_OF_CROP, FIELDS } from '@src/game/models/fields/registry'
import { createBuildingShadowMaterial } from '@src/game/render/buildingMount'
import {
  createMergedChannels,
  placementMatrix,
  placedGeometry,
} from '@src/game/render/mergedMesh'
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
  readonly crop: CropId
  readonly stage: CropStage
  readonly x: number
  readonly z: number
  readonly body: BufferGeometry
  readonly shadow: BufferGeometry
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
  const merged = createMergedChannels(scene)
  const mounts = new Map<string, FieldMount>()
  let shown: readonly FarmFieldView[] = []

  const drop = (key: string): void => {
    const mount = mounts.get(key)
    if (mount === undefined) return
    mount.body.dispose()
    mount.shadow.dispose()
    mounts.delete(key)
  }

  /** 整场田两类几何各合成一块：本体一道、影子一道（一格换茬整场重合成，20 块田约 2ms） */
  const rebuild = (): void => {
    const body: BufferGeometry[] = []
    const shadow: BufferGeometry[] = []
    for (const mount of mounts.values()) {
      const matrix = placementMatrix(mount.x, mount.z, 0)
      body.push(placedGeometry(mount.body, matrix))
      shadow.push(placedGeometry(mount.shadow, matrix))
    }
    merged.rebuild([
      { name: 'field-body', material: bodyMaterial, pieces: body },
      { name: 'field-shadow', material: shadowMaterial, pieces: shadow },
    ])
  }

  const mount = (field: FarmFieldView): FieldMount => {
    const parts = FIELDS[FIELD_OF_CROP[field.crop]](field.stage)
    const center = tileCenter(field.coord.col, field.coord.row)
    return {
      crop: field.crop,
      stage: field.stage,
      x: center.x,
      z: center.z,
      body: parts.body,
      shadow: parts.shadow,
    }
  }

  return {
    setFields(fields): boolean {
      if (fields === shown) return false
      shown = fields
      const wanted = new Map(fields.map((field) => [tileKey(field.coord), field]))
      let changed = false
      for (const key of mounts.keys()) {
        if (wanted.has(key)) continue
        drop(key)
        changed = true
      }
      for (const [key, field] of wanted) {
        const current = mounts.get(key)
        if (current?.stage === field.stage && current?.crop === field.crop) continue
        if (current !== undefined) drop(key)
        mounts.set(key, mount(field))
        changed = true
      }
      if (changed) rebuild()
      return changed
    },
    hasFields: () => mounts.size > 0,
    dispose(): void {
      for (const key of [...mounts.keys()]) drop(key)
      merged.dispose()
      bodyMaterial.dispose()
      shadowMaterial.dispose()
    },
  }
}
