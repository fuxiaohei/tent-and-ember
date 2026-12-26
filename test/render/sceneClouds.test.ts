import { describe, expect, it } from 'vitest'
import { Scene } from 'three/webgpu'
import { tileAt, tileCenter } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { insideLookup, shapeMap } from '@src/game/core/hex/mapShape'
import { createCloudLayer, cloudPlacements } from '@src/game/render/sceneClouds'
import { createSceneTint } from '@src/game/render/treeMaterial'

describe('地图外的云海', () => {
  it('云团中心只落在地图外的格上：贴边的云靠尺寸漫进边缘，不压住格心', () => {
    const grid = shapeMap(GRID_FRAME, 7)
    const inside = insideLookup(grid)
    const placements = cloudPlacements(grid)
    expect(placements.length).toBeGreaterThan(100)
    expect(placements.every((cloud) => {
      const at = tileAt(cloud.x, cloud.z)
      return !inside(at.col, at.row)
    })).toBe(true)
  })

  it('同种子同一片云，换种子换一套摆位', () => {
    const first = cloudPlacements(shapeMap(GRID_FRAME, 7))
    const again = cloudPlacements(shapeMap(GRID_FRAME, 7))
    const other = cloudPlacements(shapeMap(GRID_FRAME, 8))
    expect(again).toEqual(first)
    expect(other).not.toEqual(first)
  })

  it('云底盖住的点判真、岛心判假：雾吃掉岸边的树石', () => {
    const grid = shapeMap(GRID_FRAME, 7)
    const layer = createCloudLayer({ scene: new Scene(), grid, sceneTint: createSceneTint() })
    const placements = cloudPlacements(grid)
    expect(placements.some((cloud) => layer.hides(cloud.x, cloud.z))).toBe(true)
    // 岛心：离每一朵云都比它的云底远
    const center = grid.cells[Math.floor(grid.cells.length / 2)]!
    const at = tileCenter(center.col, center.row)
    expect(layer.hides(at.x, at.z)).toBe(false)
    layer.dispose()
  })
})
