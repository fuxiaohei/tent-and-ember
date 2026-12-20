import type { BuildBone } from '@src/game/models/types'
import { finishBuildSkeleton } from './buildSkeletonKit'
import { tradeYardBones } from './tradeYard'
import { pushRawBrick } from './clayYard'
import { CLAY_PIT_SHADOW as S, pushBasket, pushClayBank, pushClump, pushRackFrame, pushShelf, pushShovel } from './clayPitModel'
import { BASKETS, CLUMPS, RACK, SHELVES, YARD } from './clayPitStyle'

export function buildClayPitBuildSkeleton(): readonly BuildBone[] {
  const { bones, bone } = tradeYardBones(YARD, S.tent)
  bones.push(
    bone({ kind: 'grow', at: 0.302, span: 0.085 }, 'bank', pushClayBank, [S.pile]),
    bone({ kind: 'grow', at: 0.322, span: 0.085 }, 'rack', pushRackFrame, [S.rack]),
    bone({ kind: 'fall', at: 0.54, span: 0.078, drop: 0.23, tilt: 0.17 }, 'shovel', pushShovel, []),
  )
  SHELVES.forEach((level, row) => {
    const at = 0.408 + row * 0.104
    bones.push(bone({ kind: 'fall', at, span: 0.044, drop: 0.09 }, `shelf-${row}`, (p, c) => pushShelf(p, c, level), []))
    for (let i = 0; i < 3; i++) {
      bones.push(bone({ kind: 'fall', at: at + 0.044 + i * 0.015, span: 0.03, drop: 0.084 },
        `raw-${row}-${i}`, (p, c) => pushRawBrick(p, c, RACK, level, i), []))
    }
  })
  BASKETS.forEach((b, i) => bones.push(bone({ kind: 'fall', at: 0.866 + i * 0.037, span: 0.058, drop: 0.17, tilt: 0.1 },
    `basket-${i}`, (p, c) => pushBasket(p, c, b), [S.baskets[i]!])))
  CLUMPS.forEach((_, i) => bones.push(bone({ kind: 'fall', at: i < 5 ? 0.39 + i * 0.016 : 0.918 + (i - 5) * 0.006,
    span: 0.04, drop: 0.08 }, `clump-${i}`, (p, c) => pushClump(p, c, i), [])))
  return finishBuildSkeleton(bones)
}
