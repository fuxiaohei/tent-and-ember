import { expect, it } from 'vitest'
import { Mesh, Scene, type Float32BufferAttribute } from 'three/webgpu'
import { uniform } from 'three/tsl'
import { tileKey, type TileCoord } from '@src/game/core/hex/coords'
import type { MapShape } from '@src/game/core/hex/mapShape'
import type { TileMap } from '@src/game/core/hex/tiles'
import { createTerrainLayer } from '@src/game/render/sceneTerrain'
import { createSceneTint, createSeasonBlend } from '@src/game/render/treeMaterial'

it('换季淡变中途重建带：当前 / 换之后两份色都按各自季节补，不把目标季冲回旧季', () => {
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
    landCells: cells,
    seasonBlend: createSeasonBlend(),
    sceneTint: createSceneTint(),
    sceneTime: uniform(0),
  })
  layer.recolorNow('spring', 0)
  layer.recolorNext('autumn')

  const surfaces = (): Mesh[] =>
    scene.children.filter(
      (child): child is Mesh => child instanceof Mesh && child.geometry.getAttribute('colorNext') !== undefined,
    )
  const colorsOf = (name: 'color' | 'colorNext'): number[] =>
    surfaces().flatMap((mesh) =>
      Array.from((mesh.geometry.getAttribute(name) as Float32BufferAttribute).array as Float32Array),
    )
  const nowBefore = colorsOf('color')
  const nextBefore = colorsOf('colorNext')

  layer.setBlocked(new Set([tileKey(cells[0]!)]))

  expect({ now: colorsOf('color'), next: colorsOf('colorNext') }).toEqual({
    now: nowBefore,
    next: nextBefore,
  })
  layer.dispose()
})
