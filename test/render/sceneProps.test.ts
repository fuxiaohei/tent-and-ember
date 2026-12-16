import { describe, expect, it } from 'vitest'
import { Mesh, MeshBasicMaterial, Scene } from 'three/webgpu'
import { uniform } from 'three/tsl'
import type { DepositPlacement } from '@src/game/core/hex/deposits'
import type { RockPlacement } from '@src/game/core/hex/rocks'
import { createPropLayer } from '@src/game/render/sceneProps'
import { createSceneReveal } from '@src/game/render/reveal'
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

function clayAt(coord: number): DepositPlacement {
  return {
    kind: 'clay',
    col: coord,
    row: 0,
    x: 0,
    z: 0,
    scale: 0.4,
    yaw: 0,
    variant: 1,
    amount: 100,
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
  it('显形时石矿先写深度、树后排，黏土不盖住前方的树冠', () => {
    const scene = new Scene()
    const layer = createPropLayer({
      scene,
      props: { trees: [], rocks: [] },
      sceneTime: uniform(0),
      sceneTint: createSceneTint(),
      seasonBlend: createSeasonBlend(),
      season: () => 'spring',
      snow: () => ({ seed: 7, year: 1, level: 0 }),
      reveal: createSceneReveal(() => -1),
    })
    layer.setTrees([treeAt(0)])
    layer.setRocks([rockAt(0)])
    layer.setDeposits([clayAt(4)])
    const [tree, , rock, , clay] = scene.children as Mesh[]
    const materialOf = (mesh: Mesh) => mesh.material as MeshBasicMaterial
    expect({
      rockTransparent: materialOf(rock!).transparent,
      rockWritesDepth: materialOf(rock!).depthWrite,
      rockBeforeTree: rock!.renderOrder < tree!.renderOrder,
      clayBeforeTree: clay!.renderOrder < tree!.renderOrder,
      treeLeavesDepthToRock: materialOf(tree!).depthWrite === false,
    }).toEqual({
      rockTransparent: true,
      rockWritesDepth: true,
      rockBeforeTree: true,
      clayBeforeTree: true,
      treeLeavesDepthToRock: true,
    })
    layer.dispose()
  })

  it('院树画成一批、拆掉后场景与换季名单都收干净', () => {
    const scene = new Scene()
    const layer = createPropLayer({
      scene,
      props: { trees: [], rocks: [] },
      sceneTime: uniform(0),
      sceneTint: createSceneTint(),
      seasonBlend: createSeasonBlend(),
      season: () => 'spring',
      snow: () => ({ seed: 7, year: 1, level: 0 }),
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
      snow: () => ({ seed: 7, year: 1, level: 0 }),
    })

    layer.setRocks([rockAt(0)])
    // 采完一格再换一份：旧的 Mesh 要先从场景摘掉，再按新表重画
    layer.setRocks([rockAt(0.2)])
    expect(scene.children).toHaveLength(2)

    layer.setRocks([])
    expect(scene.children).toHaveLength(0)
  })

  it('雪量变了重上色：树顶盖雪、幼林豁免，布局与 draw call 不变', () => {
    const scene = new Scene()
    let snow = { seed: 7, year: 1, level: 0 }
    const layer = createPropLayer({
      scene,
      props: { trees: [], rocks: [] },
      sceneTime: uniform(0),
      sceneTint: createSceneTint(),
      seasonBlend: createSeasonBlend(),
      season: () => 'spring',
      snow: () => snow,
    })
    const yard = layer.drawYardTrees([treeAt(0), { ...treeAt(2), young: true }])
    const bare = Array.from(yard.batch.colors.array)
    snow = { seed: 7, year: 1, level: 1 }
    layer.recolorSnow()
    const covered = Array.from(yard.batch.colors.array)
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
