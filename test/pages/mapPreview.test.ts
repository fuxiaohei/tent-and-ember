/**
 * map 展示页全图：四块地一次性全开，每块地都描出边界。
 */
import { describe, expect, it } from 'vitest'
import type { TileCoord } from '@src/game/core/hex/coords'
import { buildPreviewMap } from '@src/pages/map/previewMap'

const SEED = 20261113
const preview = buildPreviewMap({ seed: SEED, terrain: 'standard' })
const parcelOf = (coord: TileCoord): number | undefined => preview.tiles.get(coord)?.parcel

describe('map 展示页全图', () => {
  it('四块地都在；边界描边只连同一块地，每块都有', () => {
    const parcels = [
      ...new Set(
        preview.shape.cells
          .map(parcelOf)
          .filter((parcel): parcel is number => parcel !== undefined),
      ),
    ].sort((a, b) => a - b)
    const bordered = new Set<number>()
    let across = 0
    for (const { from, to } of preview.border) {
      const fromParcel = parcelOf(from)
      const toParcel = parcelOf(to)
      if (fromParcel !== toParcel) across++
      if (fromParcel !== undefined) bordered.add(fromParcel)
    }
    expect({
      parcels,
      bordered: [...bordered].sort((a, b) => a - b),
      across,
      drawn: preview.border.length > 0,
    }).toEqual({
      parcels: [1, 2, 3, 4],
      bordered: [1, 2, 3, 4],
      across: 0,
      drawn: true,
    })
  })
})
