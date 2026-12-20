import { shifted, type BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { pushFencePostAt, pushFenceRails } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushFlagpoleBase, pushFlagpoleCap } from '@src/game/models/parts/flagModel'
import { pushCanvasRoll, pushTentFrame } from '@src/game/models/parts/tentModel'
import {
  finishBuildSkeleton, pushScaffoldPlank, pushScaffoldTrestle, shadowGeometryOf,
  skeletonBoneFactory, tentCanvasBoneFactory,
} from './buildSkeletonKit'
import { buildFoundationStages } from './foundationModel'
import { pushFireDirt, pushFireplace, pushFireplaceLogs, pushFireStone } from './campModel'
import {
  MARKET_SHADOW as S, BASKET_SHADOWS, buildMarketFlag, marketFire, pushMarketBasket, pushMarketCrate,
  pushStallFrame, pushStallFruit, pushStallGround, pushStallRoof,
} from './marketModel'
import {
  BASKETS, FENCE, FENCE_TONE, FIRE, MARKET_TENT, ROLL_ANGLE, ROLL_SPOT, SCAFFOLD, SIGNPOLE, STALL, TENT, TREES,
} from './marketStyle'

const POST_COUNT = FENCE.sections.reduce((total, section) => total + section.posts, 0)
const LIGHT_AT = 0.91
const TIMELINE = {
  layout: { kind: 'grow', at: 0, span: 0.06, until: 0.86 },
  pad: { kind: 'grow', at: 0.02, span: 0.08, until: 0.86 },
  kit: { kind: 'fall', at: 0.08, span: 0.07, drop: 0.25, tilt: 0.1, until: 0.3 },
  stallGround: { kind: 'pop', at: 0.09, span: 0.035 },
  frame: { kind: 'grow', at: 0.18, span: 0.11, reveal: 'above' },
  post: { kind: 'grow', at: 0.21, span: 0.05 },
  stallFrame: { kind: 'grow', at: 0.3, span: 0.09 },
  signBase: { kind: 'grow', at: 0.32, span: 0.08 },
  rails: { kind: 'fall', at: 0.42, span: 0.05, drop: 0.2, tilt: 0.12 },
  stallRoof: { kind: 'fall', at: 0.45, span: 0.06, drop: 0.18, tilt: 0.08, settle: 0.22 },
  fireDirt: { kind: 'pop', at: 0.48, span: 0.04, until: LIGHT_AT },
  fruit: { kind: 'fall', at: 0.51, span: 0.04, drop: 0.065, settle: 0.24 },
  fireStone: { kind: 'fall', at: 0.5, span: 0.04, drop: 0.12 },
  crate: { kind: 'fall', at: 0.52, span: 0.045, drop: 0.18, tilt: 0.08 },
  basket: { kind: 'fall', at: 0.57, span: 0.04, drop: 0.12, tilt: 0.05 },
  fireLogs: { kind: 'fall', at: 0.58, span: 0.045, drop: 0.15, until: LIGHT_AT },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.885 },
  scaffoldPlank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.87 },
  tent: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT, reveal: 'below' },
  cap: { kind: 'fall', at: 0.88, span: 0.04, drop: 0.2 },
  flag: { kind: 'lift', at: 0.9, span: 0.05 },
  fire: { kind: 'pop', at: LIGHT_AT, span: 0.05 },
  tree: { kind: 'grow', at: 0.9, span: 0.05 },
} as const satisfies Record<string, BuildEnter>

const bone = skeletonBoneFactory('market-build')
const tentBone = tentCanvasBoneFactory('market-build')

export function buildMarketBuildSkeleton(): readonly BuildBone[] {
  const foundation = buildFoundationStages()
  const bones: BuildBone[] = [
    { kind: 'parts', parts: { body: foundation.layout, shadow: shadowGeometryOf('market-build-layout-shadow', []) }, enter: TIMELINE.layout },
    { kind: 'parts', parts: { body: foundation.pad, shadow: shadowGeometryOf('market-build-pad-shadow', []) }, enter: TIMELINE.pad },
    { kind: 'parts', parts: { body: foundation.kit, shadow: foundation.shadow }, enter: TIMELINE.kit },
    bone(TIMELINE.stallGround, 'stall-ground', pushStallGround, []),
    bone(TIMELINE.frame, 'frame', (p, c) => pushTentFrame(p, c, TENT), [S.tent]),
  ]
  for (let i = 0; i < POST_COUNT; i++) {
    bones.push(bone(shifted(TIMELINE.post, i * 0.01), `fence-post-${i}`,
      (p, c) => pushFencePostAt(p, c, FENCE, i, FENCE_TONE), []))
  }
  bones.push(bone(TIMELINE.stallFrame, 'stall-frame', pushStallFrame, [S.stall]))
  bones.push(bone(TIMELINE.signBase, 'sign-base', (p, c) => pushFlagpoleBase(p, c, SIGNPOLE), [S.signpole]))
  FENCE.sections.forEach((section, i) => {
    bones.push(bone(shifted(TIMELINE.rails, i * 0.02), `rails-${i}`,
      (p, c) => pushFenceRails(p, c, { ...FENCE, sections: [section] }, FENCE_TONE), []))
  })
  const cloth: number[] = [], dyes: number[] = []
  const roof = pushStallRoof(cloth, dyes)
  bones.push({ kind: 'parts', enter: TIMELINE.stallRoof, parts: {
    body: buildingGeometryOf(cloth, dyes, 'market-build-stall-roof', [roof]),
    shadow: shadowGeometryOf('market-build-stall-roof-shadow', []),
  } })
  for (let i = 0; i < STALL.fruit.length; i++) {
    bones.push(bone(shifted(TIMELINE.fruit, i * 0.02), `fruit-${i}`, (p, c) => pushStallFruit(p, c, i), []))
  }
  bones.push(bone(TIMELINE.fireDirt, 'fire-dirt', (p, c) => pushFireDirt(p, c, FIRE), []))
  for (let i = 0; i < 8; i++) {
    bones.push(bone({ ...shifted(TIMELINE.fireStone, i * 0.008), until: LIGHT_AT }, `fire-stone-${i}`,
      (p, c) => pushFireStone(p, c, FIRE, i), []))
  }
  bones.push(bone(TIMELINE.fireLogs, 'fire-logs', (p, c) => pushFireplaceLogs(p, c, FIRE), []))
  bones.push(bone(TIMELINE.crate, 'crate', pushMarketCrate, [S.crate]))
  BASKETS.forEach((_, i) => bones.push(bone(shifted(TIMELINE.basket, i * 0.02), `basket-${i}`,
    (p, c) => pushMarketBasket(p, c, i), [BASKET_SHADOWS[i]!])))
  bones.push(bone(TIMELINE.roll, 'roll', (p, c) => pushCanvasRoll(p, c, TENT, ROLL_ANGLE, MARKET_TENT),
    [{ ...ROLL_SPOT, radius: 0.16 }]))
  bones.push(bone(TIMELINE.scaffold, 'scaffold', (p, c) => pushScaffoldTrestle(p, c, SCAFFOLD),
    [{ ...SCAFFOLD, radius: 0.22 }]))
  bones.push(bone(TIMELINE.scaffoldPlank, 'scaffold-plank', (p, c) =>
    pushScaffoldPlank(p, c, SCAFFOLD, { x: TENT.x + 0.21, z: TENT.z }), []))
  bones.push(tentBone(TIMELINE.tent, 'tent', TENT, 'family', MARKET_TENT, [S.tent]))
  bones.push(bone(TIMELINE.cap, 'cap', (p, c) => pushFlagpoleCap(p, c, SIGNPOLE), []))
  bones.push({ kind: 'flag', flag: buildMarketFlag(), enter: TIMELINE.flag })
  const p: number[] = [], c: number[] = []
  pushFireplace(p, c, FIRE)
  bones.push({ kind: 'parts', enter: TIMELINE.fire, parts: {
    body: buildingGeometryOf(p, c, 'market-build-fire', []),
    shadow: shadowGeometryOf('market-build-fire-shadow', []),
    ...marketFire('market-build'),
  } })
  TREES.forEach((tree, i) => bones.push({ kind: 'trees', trees: [tree], enter: shifted(TIMELINE.tree, i * 0.012) }))
  return finishBuildSkeleton(bones)
}
