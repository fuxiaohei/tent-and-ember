import { shifted, type BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { fenceLinePosts, pushFenceLinePost, pushFenceLineRails } from '@src/game/models/kit/fence'
import { pushCanvasRoll, pushTentFrame } from '@src/game/models/parts/tentModel'
import {
  finishBuildSkeleton, oldPresentEnter, pushScaffoldPlank, pushScaffoldTrestle, pushTimberKit,
  skeletonBoneFactory, STATIC_ENTER, tentCanvasBoneFactory,
} from './buildSkeletonKit'
import { QUARRY_SHADOW, pushChip, pushHewnBlock, pushQuarryYard } from './quarryModel'
import { FENCE_TONE, QUARRY_TENT, ROLL_ANGLE, ROLL_SPOT, SCAFFOLD, TENT, TREES } from './quarryStyle'
import { ANNEX_X, BLOCKS, CABLE, DEBRIS, PIT_TREES, STONE_YARD_TENT, YARD_GROUND } from './stoneYardStyle'
import { YARD_FENCE } from './timberCampStyle'
import { buildStoneYardFoundation } from './stoneYardSiteModel'
import {
  LEG_SHADOWS, RIM_ANGLES, YARD_SHADOW as S, pushCable, pushGantryBeam, pushGantryLeg, pushLoad, pushPitLayer,
  pushPitRim, pushPulley, pushRamp, pushSignalPost, pushSplitBase, pushSplitHammer, pushSplitWedges, pushYardPatch, yardFlag,
} from './stoneYardModel'

const KIT = { x: ANNEX_X - 0.577, z: 0.004, yaw: 0.18 }
const RESTORE_AT = 1.116
const TIMELINE = {
  layout: { kind: 'grow', at: 0.04, span: 0.06, until: 0.88 },
  kit: { kind: 'fall', at: 0.07, span: 0.06, drop: 0.25, tilt: 0.1, until: 0.48 },
  dirt: { kind: 'pop', at: 0.09, span: 0.035 },
  post: { kind: 'grow', at: 0.2, span: 0.05 },
  pit: { kind: 'pop', at: 0.258, span: 0.046 },
  split: { kind: 'grow', at: 0.31, span: 0.08 },
  leg: { kind: 'grow', at: 0.34, span: 0.08 },
  rails: { kind: 'fall', at: 0.44, span: 0.05, drop: 0.2, tilt: 0.12 },
  rim: { kind: 'fall', at: 0.42, span: 0.04, drop: 0.1 },
  beam: { kind: 'fall', at: 0.465, span: 0.064, drop: 0.28, tilt: 0.12 },
  ramp: { kind: 'fall', at: 0.496, span: 0.045, drop: 0.15, tilt: 0.15 },
  block: { kind: 'fall', at: 0.49, span: 0.04, drop: 0.12, tilt: 0.05 },
  hammer: { kind: 'fall', at: 0.54, span: 0.04, drop: 0.08, tilt: 0.2 },
  wedges: { kind: 'fall', at: 0.55, span: 0.04, drop: 0.06, tilt: 0.1 },
  pulley: { kind: 'pop', at: 0.558, span: 0.054 },
  pole: { kind: 'fall', at: 0.59, span: 0.06, drop: 0.15 },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.87 },
  plank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  frame: { kind: 'grow', at: 0.68, span: 0.08, reveal: 'above' },
  tent: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT, reveal: 'below' },
  load: { kind: 'lift', at: 0.864, span: 0.13 },
  debris: { kind: 'fall', at: 0.88, span: 0.035, drop: 0.06 },
  flag: { kind: 'lift', at: 0.918, span: 0.076 },
  tree: { kind: 'grow', at: 0.91, span: 0.05 },
} as const satisfies Record<string, BuildEnter>

export function buildStoneYardBuildSkeleton(): readonly BuildBone[] {
  const t = TIMELINE
  const bone = skeletonBoneFactory('stone-yard-build')
  const tent = tentCanvasBoneFactory('stone-yard-build')
  const oldTent = (enter: BuildEnter, name: string) => tent(enter, name, TENT, 'quarry', QUARRY_TENT, [QUARRY_SHADOW.tent])
  const bones: BuildBone[] = [
    bone(STATIC_ENTER, 'main-quarry', pushQuarryYard, [QUARRY_SHADOW.stack, QUARRY_SHADOW.boulder, QUARRY_SHADOW.cart]),
    oldTent(oldPresentEnter(t.tent.at), 'old-tent'),
    { kind: 'trees', trees: TREES, enter: STATIC_ENTER },
    { kind: 'parts', parts: buildStoneYardFoundation(), enter: t.layout },
    bone(t.kit, 'kit', (p, c) => pushTimberKit(p, c, KIT, 'small'), [{ ...KIT, radius: 0.28 }]),
  ]
  YARD_GROUND.forEach((_, i) => bones.push(bone(shifted(t.dirt, i * 0.006), `dirt-${i}`, (p, c) => pushYardPatch(p, c, i), [])))
  fenceLinePosts(YARD_FENCE).forEach((_, i) => bones.push(bone(shifted(t.post, i * 0.009), `post-${i}`,
    (p, c) => pushFenceLinePost(p, c, YARD_FENCE, i, FENCE_TONE), [])))
  for (let i = 0; i < 3; i++) {
    bones.push(bone(shifted(t.pit, i * 0.021), `pit-${i}`, (p, c) => pushPitLayer(p, c, i), []))
  }
  LEG_SHADOWS.forEach((spot, i) => bones.push(bone(shifted(t.leg, i * 0.038), `leg-${i}`,
    (p, c) => pushGantryLeg(p, c, i === 0 ? -1 : 1), [spot])))
  RIM_ANGLES.forEach((_, i) => bones.push(bone(shifted(t.rim, i * 0.006), `rim-${i}`, (p, c) => pushPitRim(p, c, i), [])))
  BLOCKS.forEach((block, i) => bones.push(bone(shifted(t.block, i * 0.009), `block-${i}`,
    (p, c) => pushHewnBlock(p, c, block, i), i === 0 ? [S.stack] : [])))
  bones.push(
    bone(t.split, 'split', pushSplitBase, [S.split]),
    bone(t.rails, 'rails', (p, c) => pushFenceLineRails(p, c, YARD_FENCE, FENCE_TONE), []),
    bone(t.beam, 'beam', pushGantryBeam, []), bone(t.ramp, 'ramp', pushRamp, [S.ramp]),
    bone(t.hammer, 'hammer', pushSplitHammer, []), bone(t.wedges, 'wedges', pushSplitWedges, []),
    bone(t.pulley, 'pulley', pushPulley, []), bone(t.pole, 'pole', pushSignalPost, []),
    bone(t.roll, 'roll', (p, c) => pushCanvasRoll(p, c, TENT, ROLL_ANGLE, STONE_YARD_TENT), [{ ...ROLL_SPOT, radius: 0.16 }]),
    bone(t.scaffold, 'scaffold', (p, c) => pushScaffoldTrestle(p, c, SCAFFOLD), [{ ...SCAFFOLD, radius: 0.22 }]),
    bone(t.plank, 'plank', (p, c) => pushScaffoldPlank(p, c, SCAFFOLD, { x: TENT.x + 0.21, z: TENT.z }), []),
    bone(t.frame, 'frame', (p, c) => pushTentFrame(p, c, TENT), []),
    tent(t.tent, 'main-tent', TENT, 'quarry', STONE_YARD_TENT, [QUARRY_SHADOW.tent]),
    bone({ ...t.load, cable: CABLE }, 'cable', pushCable, []), bone(t.load, 'load', pushLoad, []),
    { kind: 'flag', flag: yardFlag(), enter: t.flag },
    oldTent({ kind: 'grow', at: RESTORE_AT, span: 0.015 }, 'old-tent-back'),
  )
  DEBRIS.forEach((chip, i) => bones.push(bone(shifted(t.debris, i * 0.004), `chip-${i}`, (p, c) => pushChip(p, c, chip, i), [])))
  PIT_TREES.forEach((tree, i) => bones.push({ kind: 'trees', trees: [tree], enter: shifted(t.tree, i * 0.012) }))
  return finishBuildSkeleton(bones, RESTORE_AT - 0.004)
}
