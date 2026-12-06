import { describe, expect, it } from 'vitest'
import { Scene } from 'three/webgpu'
import { uniform } from 'three/tsl'
import type { RockPlacement } from '@src/game/core/hex/rocks'
import { createPropLayer } from '@src/game/render/sceneProps'
import { createSceneTint, createSeasonBlend } from '@src/game/render/treeMaterial'
import type { TreeItem } from '@src/game/models/types'

function treeAt(x: number): TreeItem {
  return {
    x,
    z: 0,
    scale: 1,
    yaw: 0,
    tone: 0,
    variant: 0,
    bendX: 0,
    bendZ: 0,
    swayPhase: 0,
    swayAmp: 0.02,
    swayRate: 1,
  }
}

function rockAt(x: number): RockPlacement {
  return {
    col: 0,
    row: 0,
    x,
    z: 0,
    scale: 0.5,
    yaw: 0,
    colorIndex: 0,
    variant: 0,
    stone: 200,
  }
}

describe('树石层', () => {
  it('院树画成一批、拆掉后场景与换季名单都收干净', () => {
    const scene = new Scene()
    const layer = createPropLayer({
      scene,
      props: { trees: [], rocks: [] },
      sceneTime: uniform(0),
      sceneTint: createSceneTint(),
      seasonBlend: createSeasonBlend(),
      season: () => 'spring',
    })

    const yard = layer.drawYardTrees([treeAt(0), treeAt(2)])
    expect(scene.children).toHaveLength(2)
    expect(layer.treeBatches).toHaveLength(1)

    layer.dropYardTrees(yard)
    expect(scene.children).toHaveLength(0)
    expect(layer.treeBatches).toHaveLength(0)
  })

  it('世界石头换一批时移除旧 Mesh 并重建，不抛错', () => {
    const scene = new Scene()
    const layer = createPropLayer({
      scene,
      props: { trees: [], rocks: [] },
      sceneTime: uniform(0),
      sceneTint: createSceneTint(),
      seasonBlend: createSeasonBlend(),
      season: () => 'spring',
    })

    layer.setRocks([rockAt(0)])
    // 采完一格再换一份：旧的 Mesh 要先从场景摘掉，再按新表重画
    layer.setRocks([rockAt(0.2)])
    expect(scene.children).toHaveLength(2)

    layer.setRocks([])
    expect(scene.children).toHaveLength(0)
  })
})
