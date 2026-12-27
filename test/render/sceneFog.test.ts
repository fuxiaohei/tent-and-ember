import { describe, expect, it } from 'vitest'
import { Mesh, MeshBasicMaterial, Scene } from 'three/webgpu'
import { decodeLocalKey, tileCenter } from '@src/game/core/hex/coords'
import { MAX_FRAME, MAX_TIER, ringCells } from '@src/game/core/hex/expand'
import { createFogLayer, FOG_OPEN_SECONDS, type FogLayer } from '@src/game/render/sceneFog'
import { createSceneTint } from '@src/game/render/treeMaterial'

const fogOf = (tier: number): { scene: Scene; layer: FogLayer } => {
  const scene = new Scene()
  const layer = createFogLayer({ scene, seed: 7, tier, sceneTint: createSceneTint() })
  return { scene, layer }
}

/** 雾底的一个点：最外环的格心挨个找 */
const foggedSpot = (layer: FogLayer): { readonly x: number; readonly z: number } => {
  for (const key of ringCells(MAX_TIER)) {
    const { col, row } = decodeLocalKey(MAX_FRAME, key)
    const at = tileCenter(col, row)
    if (layer.hides(at.x, at.z)) return at
  }
  throw new Error('雾底找不到点')
}

describe('雾层', () => {
  it('只建 tier+1..MAX_TIER 的环：起始档两环、越往后越少、最大档无雾', () => {
    const ringCount = (tier: number): number => {
      const { layer } = fogOf(tier)
      const count = layer.materials.length
      layer.dispose()
      return count
    }
    const tiers = [0, 1, 2]
    expect(tiers.map(ringCount)).toEqual(tiers.map((tier) => MAX_TIER - tier))
  })

  it('未开环雾底判真、openRing 后判假；非法档号是 no-op', () => {
    const { layer } = fogOf(MAX_TIER - 1)
    const spot = foggedSpot(layer)
    const before = layer.hides(spot.x, spot.z)
    layer.openRing(0)
    layer.openRing(MAX_TIER + 1)
    const afterBadTier = layer.hides(spot.x, spot.z)
    layer.openRing(MAX_TIER)
    const after = layer.hides(spot.x, spot.z)
    expect({ before, afterBadTier, after }).toEqual({
      before: true,
      afterBadTier: true,
      after: false,
    })
    layer.dispose()
  })

  it('波动走场景秒：暂停 0 秒不动、不重绘，倍速成比例', () => {
    const paused = fogOf(MAX_TIER - 1)
    paused.layer.advance(0, 0)
    const start = (paused.scene.children[0] as Mesh).position.y
    const pausedActive = paused.layer.advance(0, 0.5)
    const pausedY = (paused.scene.children[0] as Mesh).position.y

    const fast = fogOf(MAX_TIER - 1)
    const slow = fogOf(MAX_TIER - 1)
    fast.layer.advance(2, 2)
    slow.layer.advance(1, 1)
    slow.layer.advance(1, 1)
    const fastActive = fast.layer.advance(0, 0)
    expect({
      pausedMoved: pausedY !== start,
      pausedActive,
      sameClock: (fast.scene.children[0] as Mesh).position.y === (slow.scene.children[0] as Mesh).position.y,
      stillBobbing: fastActive,
    }).toEqual({
      pausedMoved: false,
      pausedActive: false,
      sameClock: true,
      stillBobbing: false,
    })
    for (const { layer } of [paused, fast, slow]) layer.dispose()
  })

  it('开环扩散按现实秒走完：淡出帧要重绘，散尽后不再要求', () => {
    const { scene, layer } = fogOf(MAX_TIER - 1)
    const mesh = scene.children[0] as Mesh
    layer.openRing(MAX_TIER)
    const midActive = layer.advance(0, FOG_OPEN_SECONDS / 2)
    const halfOpacity = (mesh.material as MeshBasicMaterial).opacity
    const finishActive = layer.advance(0, FOG_OPEN_SECONDS / 2)
    const settledActive = layer.advance(0, FOG_OPEN_SECONDS)
    expect({
      midActive,
      halfFaded: halfOpacity > 0 && halfOpacity < 1,
      finishActive,
      settledActive,
      gone: mesh.visible,
    }).toEqual({
      midActive: true,
      halfFaded: true,
      finishActive: true,
      settledActive: false,
      gone: false,
    })
    layer.dispose()
  })
})
