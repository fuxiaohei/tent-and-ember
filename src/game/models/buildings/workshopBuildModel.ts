import type { BuildBone } from '@src/game/models/types'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { finishBuildSkeleton, shadowGeometryOf } from './buildSkeletonKit'
import { tradeYardBones } from './tradeYard'
import { pushOreBasket } from './ironYard'
import {
  WORKSHOP_SHADOW as S, forgeFire, pushAnvil, pushBenchLeg, pushBenchTop, pushBillet, pushCoals,
  pushForgeBack, pushHammer, pushHearth, pushHood, pushHotBars, pushIngot, pushJamb, pushRail, pushStump, pushTool,
} from './workshopModel'
import { BASKET, TOOLS, YARD } from './workshopStyle'

export function buildWorkshopBuildSkeleton(): readonly BuildBone[] {
  const { bones, bone } = tradeYardBones(YARD, S.tent)
  bones.push(
    bone({ kind: 'fall', at: 0.304, span: 0.06, drop: 0.14 }, 'hearth', pushHearth, [S.forge]),
    bone({ kind: 'grow', at: 0.324, span: 0.059 }, 'stump', pushStump, [S.anvil]),
    bone({ kind: 'grow', at: 0.369, span: 0.064 }, 'back', pushForgeBack, []),
    bone({ kind: 'fall', at: 0.438, span: 0.052, drop: 0.18 }, 'bench', pushBenchTop, []),
    bone({ kind: 'fall', at: 0.493, span: 0.051, drop: 0.16 }, 'rail', pushRail, []),
    bone({ kind: 'fall', at: 0.517, span: 0.043, drop: 0.074 }, 'coals', pushCoals, []),
    bone({ kind: 'fall', at: 0.561, span: 0.073, drop: 0.21 }, 'hood', pushHood, []),
    bone({ kind: 'fall', at: 0.57, span: 0.069, drop: 0.24, tilt: 0.11 }, 'anvil', pushAnvil, []),
    bone({ kind: 'fall', at: 0.662, span: 0.063, drop: 0.163, tilt: 0.08 }, 'basket',
      (p, c) => pushOreBasket(p, c, BASKET), [S.basket]),
    bone({ kind: 'fall', at: 0.9, span: 0.035, drop: 0.095, settle: 0 }, 'billet', pushBillet, []),
    bone({ kind: 'fall', at: 0.938, span: 0.061, drop: 0.169, tilt: 0.29, settle: 0 }, 'hammer', pushHammer, []),
  )
  for (const [i, side] of [-1, 1].entries()) {
    bones.push(
      bone({ kind: 'grow', at: 0.339 + i * 0.024, span: 0.07 }, `bench-leg-${i}`,
        (p, c) => pushBenchLeg(p, c, side), i === 0 ? [S.bench] : []),
      bone({ kind: 'fall', at: 0.435 + i * 0.027, span: 0.05, drop: 0.13 }, `jamb-${i}`, (p, c) => pushJamb(p, c, side), []),
    )
  }
  for (let i = 0; i < 3; i++) {
    bones.push(bone({ kind: 'fall', at: 0.717 + i * 0.032, span: 0.047, drop: 0.106 },
      `ingot-${i}`, (p, c) => pushIngot(p, c, i), []))
  }
  const p: number[] = [], c: number[] = []
  pushHotBars(p, c)
  bones.push({ kind: 'parts', enter: { kind: 'pop', at: 0.86, span: 0.046 }, parts: {
    body: buildingGeometryOf(p, c, 'workshop-build-bars', []),
    shadow: shadowGeometryOf('workshop-build-bars-shadow', []), ...forgeFire('workshop-build'),
  } })
  TOOLS.forEach((tool, i) => bones.push(bone({ kind: 'fall', at: 0.898 + i * 0.03, span: 0.041, drop: 0.107, settle: 0 },
    `tool-${tool}`, (p, c) => pushTool(p, c, i), [])))
  return finishBuildSkeleton(bones)
}
