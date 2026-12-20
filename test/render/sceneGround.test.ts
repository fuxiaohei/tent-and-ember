import { expect, it } from 'vitest'
import { Mesh, Scene } from 'three/webgpu'
import { uniform } from 'three/tsl'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { MapShape } from '@src/game/core/hex/mapShape'
import type { TileMap } from '@src/game/core/hex/tiles'
import { createGroundLayer } from '@src/game/render/sceneGround'
import { createSceneReveal } from '@src/game/render/reveal'
import { createSceneTint, createSeasonBlend } from '@src/game/render/treeMaterial'

it('显形路径下湖面排在地表素材（-1）之前渲染，水面细节才不被平色湖面盖掉', () => {
  const scene = new Scene()
  const tiles: TileMap = {
    get: (coord) => ({ inside: true, terrain: coord.col === 1 ? 'lake' : 'grass' }),
    withoutElement: () => tiles,
    withElement: () => tiles,
  }
  const landCells: TileCoord[] = [{ col: 0, row: 0 }]
  const waterCells: TileCoord[] = [{ col: 1, row: 0 }]
  const layer = createGroundLayer({
    scene,
    grid: { seed: 7 } as MapShape,
    tiles,
    landCells,
    waterCells,
    seasonBlend: createSeasonBlend(),
    sceneTint: createSceneTint(),
    sceneTime: uniform(0),
    reveal: createSceneReveal(() => -1),
  })
  const lake = scene.children.find(
    (child): child is Mesh =>
      child instanceof Mesh && child.geometry.getAttribute('shimmerPhase') !== undefined,
  )
  expect(lake?.renderOrder).toBeLessThan(-1)
  layer.dispose()
})
