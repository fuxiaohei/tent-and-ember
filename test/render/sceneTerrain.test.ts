import { describe, expect, it } from 'vitest'
import { Mesh, Scene, type Float32BufferAttribute } from 'three/webgpu'
import { uniform } from 'three/tsl'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { MapShape } from '@src/game/core/hex/mapShape'
import type { TileMap } from '@src/game/core/hex/tiles'
import { createTerrainLayer } from '@src/game/render/sceneTerrain'
import { createSceneTint, createSeasonBlend } from '@src/game/render/treeMaterial'

function layerOf(): { scene: Scene; layer: ReturnType<typeof createTerrainLayer> } {
  const cells: TileCoord[] = [
    { col: 0, row: 0 },
    { col: 1, row: 0 },
    { col: 0, row: 1 },
    { col: 1, row: 1 },
  ]
  const tiles: TileMap = {
    get: () => ({ inside: true, terrain: 'grass' }),
    withoutElement: () => tiles,
    withElement: () => tiles,
  }
  const scene = new Scene()
  const layer = createTerrainLayer({
    scene,
    grid: { seed: 7 } as MapShape,
    tiles,
    cells,
    seasonBlend: createSeasonBlend(),
    sceneTint: createSceneTint(),
    sceneTime: uniform(0),
  })
  return { scene, layer }
}

describe('地形素材层', () => {
  it('细节层随镜头缩放淡入淡出：拉远整层收起，拉近再展开', () => {
    const { layer } = layerOf()
    const atStart = layer.visible
    layer.setZoom(1)
    layer.advance(1)
    const zoomedIn = layer.visible
    layer.setZoom(0.5)
    layer.advance(1)
    const zoomedOut = layer.visible
    expect({ atStart, zoomedIn, zoomedOut }).toEqual({
      atStart: false,
      zoomedIn: true,
      zoomedOut: false,
    })
    layer.dispose()
  })

  it('settle(t) 把「前」按 t 往「后」混：中途落在两份之间，t=1 落成「后」', () => {
    const { scene, layer } = layerOf()
    layer.recolorNow('spring', 0)
    layer.recolorNext('autumn')
    /** 地表主体的两份顶点色 */
    const colorsOf = (name: 'color' | 'colorNext'): number[] =>
      scene.children
        .filter(
          (child): child is Mesh =>
            child instanceof Mesh && child.geometry.getAttribute('colorNext') !== undefined,
        )
        .flatMap((mesh) =>
          Array.from(
            (mesh.geometry.getAttribute(name) as Float32BufferAttribute).array as Float32Array,
          ),
        )
    const before = colorsOf('color')
    const next = colorsOf('colorNext')
    layer.settle(0.5)
    const halfway = colorsOf('color')
    layer.settle(1)
    const finished = colorsOf('color')
    const near = (value: number, target: number): boolean => Math.abs(value - target) < 1e-5
    expect({
      halfwayBetween: halfway.every((value, index) => near(value, (before[index]! + next[index]!) / 2)),
      settledToNext: finished.every((value, index) => near(value, next[index]!)),
    }).toEqual({ halfwayBetween: true, settledToNext: true })
    layer.dispose()
  })
})
