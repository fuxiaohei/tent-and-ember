import { describe, expect, it } from 'vitest'
import { Scene } from 'three/webgpu'
import { uniform } from 'three/tsl'
import type { DepositPlacement } from '@src/game/core/hex/deposits'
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

function depositAt(x: number): DepositPlacement {
  return {
    kind: 'clay',
    col: 0,
    row: 0,
    x,
    z: 0,
    scale: 1,
    yaw: 0,
    variant: 0,
    amount: 10,
  }
}

const layerOf = (
  scene: Scene,
  snow: () => { seed: number; year: number; level: number },
) =>
  createPropLayer({
    scene,
    props: { trees: [], rocks: [] },
    sceneTime: uniform(0),
    sceneTint: createSceneTint(),
    seasonBlend: createSeasonBlend(),
    season: () => 'spring',
    snow,
  })

describe('树石层', () => {
  it('世界矿点换一批时移除旧 Mesh 并重建，不抛错', () => {
    const scene = new Scene()
    const layer = layerOf(scene, () => ({ seed: 7, year: 1, level: 0 }))

    layer.setDeposits([depositAt(0)])
    // 换一份：旧的 Mesh 要先从场景摘掉，再按新表重画
    layer.setDeposits([depositAt(0.2)])
    expect(scene.children).toHaveLength(2)

    layer.setDeposits([])
    expect(scene.children).toHaveLength(0)
    layer.dispose()
  })

  it('整片林子换一份时移除旧 Mesh 并重建，换季名单只留现役一批', () => {
    const scene = new Scene()
    const layer = layerOf(scene, () => ({ seed: 7, year: 1, level: 0 }))
    const snapshot = (): { children: number; batches: number } => ({
      children: scene.children.length,
      batches: layer.treeBatches.length,
    })

    layer.setTrees([treeAt(0), treeAt(2)])
    const twoTrees = snapshot()
    layer.setTrees([treeAt(1)])
    const oneTree = snapshot()
    layer.setTrees([])
    expect({ twoTrees, oneTree, empty: snapshot() }).toEqual({
      twoTrees: { children: 2, batches: 1 },
      oneTree: { children: 2, batches: 1 },
      empty: { children: 0, batches: 0 },
    })
    layer.dispose()
  })

  it('世界石头换一批时移除旧 Mesh 并重建，不抛错', () => {
    const scene = new Scene()
    const layer = layerOf(scene, () => ({ seed: 7, year: 1, level: 0 }))

    layer.setRocks([rockAt(0)])
    // 换一份：旧的 Mesh 要先从场景摘掉，再按新表重画
    layer.setRocks([rockAt(0.2)])
    expect(scene.children).toHaveLength(2)

    layer.setRocks([])
    expect(scene.children).toHaveLength(0)
  })

  it('雪量变了重上色：树顶盖雪、幼林豁免，布局与 draw call 不变', () => {
    const scene = new Scene()
    let snow = { seed: 7, year: 1, level: 0 }
    const layer = layerOf(scene, () => snow)
    layer.setTrees([treeAt(0), { ...treeAt(2), young: true }])
    const batch = layer.treeBatches[0]!
    const bare = Array.from(batch.colors.array)
    snow = { seed: 7, year: 1, level: 1 }
    layer.recolorSnow()
    const covered = Array.from(batch.colors.array)
    const half = bare.length / 2
    expect({
      // 成树那段（前半）顶面盖白、幼林那段（后半）一字不差
      grownWhiter: covered.slice(0, half).some((value, index) => value > bare[index]!),
      youngUntouched: covered.slice(half).every((value, index) => value === bare[index + half]!),
      sameLength: covered.length === bare.length,
      children: scene.children.length,
      batches: layer.treeBatches.length,
    }).toEqual({
      grownWhiter: true,
      youngUntouched: true,
      sameLength: true,
      children: 2,
      batches: 1,
    })
  })
})
