import { expect, it } from 'vitest'
import { buildParcelLand, parcelGeometry } from '@src/game/core/hex/parcels'
import { DEFAULT_MAP_SIZE } from '@src/game/core/hex/mapSize'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import { largestComponent, localKey, neighbors } from '@src/game/core/hex/coords'

it('第二块地合成后连通、长得出湖且黏土贴在湖边（补丁闭运算孤格不拦地形）', () => {
  const seed = 7
  const direction = 'ccw' as const
  const geometry = parcelGeometry(seed, direction, DEFAULT_MAP_SIZE)
  const land = buildParcelLand({
    seed,
    direction,
    size: DEFAULT_MAP_SIZE,
    owned: [geometry.order[0]!, geometry.order[1]!],
    terrain: 'standard',
  })
  const secondId = geometry.order[1]!
  const secondCells = new Set<number>(geometry.bases[secondId]!)
  for (const key of geometry.patchSteps[0] ?? []) secondCells.add(key)
  const frame = geometry.frame
  const clay = (land.props.deposits ?? []).filter(
    (deposit) =>
      deposit.kind === 'clay' &&
      secondCells.has(localKey(frame, deposit.col, deposit.row)),
  )
  expect({
    connected: largestComponent(secondCells, frame).size === secondCells.size,
    lakes: land.terrain.tiles.some(
      (tile) =>
        secondCells.has(localKey(frame, tile.col, tile.row)) &&
        isWaterTerrain(tile.terrain),
    ),
    clayHas: clay.length > 0,
    clayNearLake: clay.some((deposit) =>
      neighbors(deposit.col, deposit.row).some((near) =>
        isWaterTerrain(land.terrain.terrainAt(near.col, near.row)),
      ),
    ),
  }).toEqual({ connected: true, lakes: true, clayHas: true, clayNearLake: true })
})
