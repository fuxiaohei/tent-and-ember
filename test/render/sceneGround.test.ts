import { expect, it } from 'vitest'
import { Mesh, Scene } from 'three/webgpu'
import { uniform } from 'three/tsl'
import { HEX_FILL_VERTICES } from '@src/game/core/hex/grid'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { MapShape } from '@src/game/core/hex/mapShape'
import type { TileMap } from '@src/game/core/hex/tiles'
import { createGroundLayer } from '@src/game/render/sceneGround'
import { createSceneTint, createSeasonBlend } from '@src/game/render/treeMaterial'

it('每格一条填色且整格同色；湖面另建带波光 / 翻色的几何，没有水格不建湖面', () => {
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
  })
  const dry = createGroundLayer({
    scene: new Scene(),
    grid: { seed: 7 } as MapShape,
    tiles,
    landCells,
    waterCells: [],
    seasonBlend: createSeasonBlend(),
    sceneTint: createSceneTint(),
    sceneTime: uniform(0),
  })
  const lake = scene.children.find(
    (child): child is Mesh =>
      child instanceof Mesh && child.geometry.getAttribute('shimmerPhase') !== undefined,
  )
  const fill = Array.from(layer.fillColorAttribute.array)
  expect({
    fillVertices: layer.fillColorAttribute.count,
    cellSameColor: fill.every((value, index) => value === fill[index % 3]),
    lakeVertices: lake?.geometry.getAttribute('position').count,
    lakePulses:
      lake !== undefined &&
      lake.geometry.getAttribute('shimmerRate') !== undefined &&
      lake.geometry.getAttribute('flipPhase') !== undefined,
    dryLake: dry.lakeGeometry,
  }).toEqual({
    fillVertices: HEX_FILL_VERTICES,
    cellSameColor: true,
    lakeVertices: HEX_FILL_VERTICES,
    lakePulses: true,
    dryLake: null,
  })
  layer.dispose()
  dry.dispose()
})
