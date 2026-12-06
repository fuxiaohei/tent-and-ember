import { describe, expect, it } from 'vitest'
import { type Mesh, Scene } from 'three/webgpu'
import { uniform } from 'three/tsl'
import type { CropId, CropStage } from '@src/game/core/hex/specimens'
import type { FarmFieldView } from '@src/game/core/farm'
import { FIELDS } from '@src/game/models/fields/registry'
import { createFieldLayer } from '@src/game/render/sceneFields'
import { createSceneTint } from '@src/game/render/treeMaterial'

function fieldAt(col: number, crop: CropId = 'berry', stage: CropStage = 'ripe'): FarmFieldView {
  const coord = { col, row: 0 }
  return {
    coord,
    home: coord,
    crop,
    stage,
    progress: 1,
    yield: 30,
    collected: 0,
    remaining: 30,
    harvesting: false,
  }
}

describe('田层', () => {
  it('两块同茬田合成一块本体 + 一块影子，拆光后收干净', () => {
    const scene = new Scene()
    const layer = createFieldLayer({
      scene,
      sceneTime: uniform(0),
      sceneTint: createSceneTint(),
    })
    expect(layer.setFields([fieldAt(0), fieldAt(2)])).toBe(true)
    expect(scene.children.map((child) => child.name)).toEqual(['field-body', 'field-shadow'])
    const single = FIELDS['berry-field']('ripe')
    const body = scene.getObjectByName('field-body') as Mesh
    expect(body.geometry.getAttribute('position').count).toBe(
      single.body.getAttribute('position').count * 2,
    )

    layer.setFields([])
    expect(scene.children).toHaveLength(0)
    expect(layer.hasFields()).toBe(false)
  })

  it('换茬重建同一批 mesh，加一块田顶点跟着涨', () => {
    const scene = new Scene()
    const layer = createFieldLayer({
      scene,
      sceneTime: uniform(0),
      sceneTint: createSceneTint(),
    })
    layer.setFields([fieldAt(0)])
    const body = scene.getObjectByName('field-body') as Mesh
    const one = body.geometry.getAttribute('position').count

    layer.setFields([fieldAt(0, 'berry', 'sown')])
    expect(scene.children).toHaveLength(2)
    expect(scene.getObjectByName('field-body')).toBe(body)
    const sown = body.geometry.getAttribute('position').count
    expect(sown).not.toBe(one)

    layer.setFields([fieldAt(0, 'berry', 'sown'), fieldAt(2, 'berry', 'sown')])
    expect(scene.children).toHaveLength(2)
    expect(body.geometry.getAttribute('position').count).toBe(sown * 2)
  })
})
