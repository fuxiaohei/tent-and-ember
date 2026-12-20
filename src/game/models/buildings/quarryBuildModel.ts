import { shifted, type BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { pushFencePostAt, pushFenceRails } from '@src/game/models/kit/fence'
import { pushCanvasRoll, pushTentFrame } from '@src/game/models/parts/tentModel'
import {
  finishBuildSkeleton, pushScaffoldPlank, pushScaffoldTrestle, shadowGeometryOf, skeletonBoneFactory, tentCanvasBoneFactory,
} from './buildSkeletonKit'
import { buildFoundationStages } from './foundationModel'
import {
  CART_ROCKS, QUARRY_SHADOW as S, pushBoulder, pushCartBase, pushCartRock, pushCartSides, pushChip,
  pushHewnBlock, pushPick, pushQuarryPatch, pushWedges,
} from './quarryModel'
import {
  BLOCKS, CHIPS, FENCE, FENCE_TONE, PATCHES, QUARRY_TENT, ROLL_ANGLE, ROLL_SPOT, SCAFFOLD, TENT, TREES,
} from './quarryStyle'

const TIMELINE = {
  layout: { kind: 'grow', at: 0, span: 0.06, until: 0.86 },
  pad: { kind: 'grow', at: 0.02, span: 0.08, until: 0.86 },
  kit: { kind: 'fall', at: 0.08, span: 0.07, drop: 0.25, tilt: 0.1, until: 0.305 },
  patch: { kind: 'pop', at: 0.095, span: 0.035 },
  frame: { kind: 'grow', at: 0.18, span: 0.11, reveal: 'above' },
  post: { kind: 'grow', at: 0.21, span: 0.05 },
  boulder: { kind: 'fall', at: 0.31, span: 0.08, drop: 0.18, tilt: 0.06 },
  rails: { kind: 'fall', at: 0.42, span: 0.05, drop: 0.2, tilt: 0.12 },
  block: { kind: 'fall', at: 0.46, span: 0.04, drop: 0.12, tilt: 0.05 },
  cart: { kind: 'fall', at: 0.54, span: 0.05, drop: 0.13, tilt: 0.12 },
  sides: { kind: 'fall', at: 0.585, span: 0.045, drop: 0.1 },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.87 },
  plank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  tent: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT, reveal: 'below' },
  wedge: { kind: 'fall', at: 0.866, span: 0.04, drop: 0.08, tilt: 0.1 },
  pick: { kind: 'fall', at: 0.885, span: 0.05, drop: 0.2, tilt: 0.25 },
  chip: { kind: 'fall', at: 0.914, span: 0.035, drop: 0.08 },
  load: { kind: 'fall', at: 0.897, span: 0.04, drop: 0.14 },
  tree: { kind: 'grow', at: 0.916, span: 0.054 },
} as const satisfies Record<string, BuildEnter>

export function buildQuarryBuildSkeleton(): readonly BuildBone[] {
  const t = TIMELINE
  const bone = skeletonBoneFactory('quarry-build')
  const tent = tentCanvasBoneFactory('quarry-build')
  const f = buildFoundationStages()
  const bones: BuildBone[] = [
    { kind: 'parts', parts: { body: f.layout, shadow: shadowGeometryOf('quarry-layout-shadow', []) }, enter: t.layout },
    { kind: 'parts', parts: { body: f.pad, shadow: shadowGeometryOf('quarry-pad-shadow', []) }, enter: t.pad },
    { kind: 'parts', parts: { body: f.kit, shadow: f.shadow }, enter: t.kit },
    bone(t.frame, 'frame', (p, c) => pushTentFrame(p, c, TENT), [S.tent]),
    bone(t.boulder, 'boulder', pushBoulder, [S.boulder]),
  ]
  PATCHES.forEach((_, i) => bones.push(bone(shifted(t.patch, i * 0.006), `patch-${i}`,
    (p, c) => pushQuarryPatch(p, c, i), [])))
  const posts = FENCE.sections.reduce((n, section) => n + section.posts, 0)
  for (let i = 0; i < posts; i++) {
    bones.push(bone(shifted(t.post, i * 0.01), `post-${i}`, (p, c) => pushFencePostAt(p, c, FENCE, i, FENCE_TONE), []))
  }
  FENCE.sections.forEach((section, i) => bones.push(bone(shifted(t.rails, i * 0.02), `rails-${i}`,
    (p, c) => pushFenceRails(p, c, { ...FENCE, sections: [section] }, FENCE_TONE), [])))
  BLOCKS.forEach((block, i) => bones.push(bone(shifted(t.block, i * 0.01), `block-${i}`,
    (p, c) => pushHewnBlock(p, c, block, i), i === 0 ? [S.stack] : [])))
  bones.push(
    bone(t.cart, 'cart', pushCartBase, [S.cart]),
    bone(t.sides, 'cart-sides', pushCartSides, []),
    bone(t.roll, 'roll', (p, c) => pushCanvasRoll(p, c, TENT, ROLL_ANGLE, QUARRY_TENT), [{ ...ROLL_SPOT, radius: 0.16 }]),
    bone(t.scaffold, 'scaffold', (p, c) => pushScaffoldTrestle(p, c, SCAFFOLD), [{ ...SCAFFOLD, radius: 0.22 }]),
    bone(t.plank, 'plank', (p, c) => pushScaffoldPlank(p, c, SCAFFOLD, { x: TENT.x + 0.21, z: TENT.z }), []),
    tent(t.tent, 'tent', TENT, 'quarry', QUARRY_TENT, [S.tent]),
    bone(t.wedge, 'wedges', pushWedges, []), bone(t.pick, 'pick', pushPick, []),
  )
  CHIPS.forEach((chip, i) => bones.push(bone(shifted(t.chip, i * 0.004), `chip-${i}`, (p, c) => pushChip(p, c, chip, i), [])))
  CART_ROCKS.forEach((_, i) => bones.push(bone(shifted(t.load, i * 0.016), `load-${i}`, (p, c) => pushCartRock(p, c, i), [])))
  TREES.forEach((tree, i) => bones.push({ kind: 'trees', trees: [tree], enter: shifted(t.tree, i * 0.012) }))
  return finishBuildSkeleton(bones)
}
