import { describe, expect, it } from 'vitest'
import { outsideTile } from './buildSkeletonCheck'
import { buildQuarryBuildSkeleton } from '@src/game/models/buildings/quarryBuildModel'
import { buildQuarryGeometry } from '@src/game/models/buildings/quarryModel'
import { buildQuarrySiteGeometry } from '@src/game/models/buildings/quarrySiteModel'

const parts = buildQuarryBuildSkeleton().filter(bone => bone.kind === 'parts')

describe('采石场施工', () => {
  it('成品、工地与每个施工件连同阴影均收在单格内切圆内', () => {
    expect(outsideTile([buildQuarryGeometry().parts, buildQuarrySiteGeometry(), ...parts.map(bone => bone.parts)])).toEqual([])
  })
})
