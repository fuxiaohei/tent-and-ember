import type { BuildBone } from '@src/game/models/types'
import { finishBuildSkeleton } from './buildSkeletonKit'
import { tradeYardBones } from './tradeYard'
import { pushOreBasket } from './ironYard'
import {
  MINE_SHADOW as S, pushBucket, pushCable, pushChip, pushHeadBeam, pushLeg, pushPick, pushPulley,
  pushShaftCurb, pushShaftFloor, pushVein,
} from './ironMineModel'
import { BASKET, CABLE, CHIPS, YARD } from './ironMineStyle'

export function buildIronMineBuildSkeleton(): readonly BuildBone[] {
  const { bones, bone } = tradeYardBones(YARD, S.tent)
  const lift = { kind: 'lift', at: 0.861, span: 0.129 } as const
  bones.push(
    bone({ kind: 'pop', at: 0.296, span: 0.055 }, 'shaft', pushShaftFloor, [S.shaft]),
    bone({ kind: 'grow', at: 0.305, span: 0.116 }, 'vein', pushVein, [S.vein]),
    bone({ kind: 'fall', at: 0.495, span: 0.062, drop: 0.18, tilt: 0.06 }, 'beam', pushHeadBeam, []),
    bone({ kind: 'fall', at: 0.561, span: 0.045, drop: 0.089, settle: 0 }, 'pulley', pushPulley, []),
    bone({ kind: 'fall', at: 0.531, span: 0.076, drop: 0.192, tilt: 0.21 }, 'pick', pushPick, []),
    bone({ ...lift, cable: CABLE }, 'cable', pushCable, []),
    bone(lift, 'bucket', pushBucket, []),
    bone({ kind: 'fall', at: 0.872, span: 0.066, drop: 0.2, tilt: 0.09 }, 'basket',
      (p, c) => pushOreBasket(p, c, BASKET), [S.basket]),
  )
  for (const [i, side] of [-1, 1].entries()) {
    bones.push(
      bone({ kind: 'fall', at: 0.351 + i * 0.021, span: 0.042, drop: 0.115 }, `curb-${i}`,
        (p, c) => pushShaftCurb(p, c, side), []),
      bone({ kind: 'grow', at: 0.414 + i * 0.017, span: 0.064 }, `leg-${i}`, (p, c) => pushLeg(p, c, side), []),
    )
  }
  CHIPS.forEach((_, i) => bones.push(bone({ kind: 'fall', at: 0.897 + i * 0.006, span: 0.036, drop: 0.08 },
    `chip-${i}`, (p, c) => pushChip(p, c, i), [])))
  return finishBuildSkeleton(bones)
}
