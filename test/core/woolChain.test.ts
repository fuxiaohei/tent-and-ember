import { describe, expect, it } from 'vitest'
import { BUILD_SPECS } from '@src/game/core/balance'
import { BUILD_MENU, placeBlock } from '@src/game/core/construction'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { stepLoom, stepRanch, LOOM_RECIPE } from '@src/game/core/woolChain'
import type { TileMap } from '@src/game/core/hex/tiles'
import type { LoomWork, RanchWork } from '@src/game/world/schema'

const rich = { ...EMPTY_RESOURCES, plank: 500, stone: 500, tools: 500, brick: 500, wool: 500 }

/** 假地图：(5,5) 六邻含一格牧野；(20,20) 周围全草甸无牧野 */
const tiles: TileMap = {
  get: (coord) => ({
    inside: true,
    terrain: coord.col === 6 && coord.row === 5 ? 'meadow' : 'grass',
  }),
  withoutElement: () => tiles,
  withElement: () => tiles,
}

describe('羊毛链', () => {
  it('牧场门禁：六邻含牧野才可落，否则 no-meadow；织坊无邻接限制', () => {
    expect({
      ranchByMeadow: placeBlock('ranch', { col: 5, row: 5 }, tiles, [], rich),
      ranchAway: placeBlock('ranch', { col: 20, row: 20 }, tiles, [], rich),
      loomAway: placeBlock('loom', { col: 20, row: 20 }, tiles, [], rich),
    }).toEqual({ ranchByMeadow: null, ranchAway: 'no-meadow', loomAway: null })
  })

  it('规格：牧场采集页 3 工、织坊生产页 2 工，造价与口径一致；4 羊毛一布', () => {
    expect({
      ranchTab: BUILD_MENU.gathering.includes('ranch'),
      loomTab: BUILD_MENU.production.includes('loom'),
      ranchJobs: BUILD_SPECS.ranch.jobs,
      loomJobs: BUILD_SPECS.loom.jobs,
      ranchCost: BUILD_SPECS.ranch.cost,
      loomCost: BUILD_SPECS.loom.cost,
      woolPerCloth: LOOM_RECIPE.inputs.wool,
    }).toEqual({
      ranchTab: true,
      loomTab: true,
      ranchJobs: 3,
      loomJobs: 2,
      ranchCost: { plank: 100, stone: 60, tools: 10 },
      loomCost: { plank: 100, brick: 100, tools: 20 },
      woolPerCloth: 4,
    })
  })

  it('stepRanch：攒满出毛、仓容夹取、停着不补产', () => {
    const work: RanchWork = { coord: { col: 0, row: 0 }, progress: 0, lastAt: 0 }
    const span = 10 * 24 * 3600
    const full = stepRanch(work, span, 1, 100)
    const capped = stepRanch(work, span, 1, 3)
    const paused = stepRanch(full.work, span, 1, 100)
    expect({
      produces: full.wool > 0 && full.wool <= 100,
      capped: capped.wool,
      cappedProgress: capped.work.progress,
      noRetro: paused.wool,
    }).toEqual({ produces: true, capped: 3, cappedProgress: 0, noRetro: 0 })
  })

  it('stepLoom：4 羊毛一布、羊毛不足停等不丢料、仓容夹取', () => {
    const work: LoomWork = { coord: { col: 0, row: 0 }, progress: 0, lastAt: 0 }
    const span = 10 * 24 * 3600
    const enough = stepLoom(work, span, 1, 8, 100)
    const short = stepLoom(work, span, 1, 3, 100)
    const capped = stepLoom(work, span, 1, 100, 1)
    expect({
      cloth: enough.cloth,
      woolUsed: enough.woolUsed,
      shortCloth: short.cloth,
      shortWool: short.woolUsed,
      shortProgress: short.work.progress,
      capped: capped.cloth,
    }).toEqual({
      cloth: 2,
      woolUsed: 8,
      shortCloth: 0,
      shortWool: 0,
      shortProgress: 0,
      capped: 1,
    })
  })
})