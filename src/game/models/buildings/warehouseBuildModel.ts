import { shifted, type BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { pushFencePostAt, pushFenceRails } from '@src/game/models/kit/fence'
import { pushCanvasRoll, pushTentFrame } from '@src/game/models/parts/tentModel'
import {
  finishBuildSkeleton, pushScaffoldPlank, pushScaffoldTrestle, shadowGeometryOf,
  skeletonBoneFactory, tentCanvasBoneFactory,
} from './buildSkeletonKit'
import { buildFoundationStages } from './foundationModel'
import {
  WAREHOUSE_SHADOW as S, goodsShadow, pushCargoCable, pushCargoCrate, pushCargoHoistArm,
  pushCargoHoistLoad, pushCargoHoistPost, pushLoadingPath, pushPallet, pushSack, pushWarehouseBarrel,
} from './warehouseModel'
import {
  BARRELS, CRATES, FENCE, FENCE_TONE, KNOT_Y, PULLEY_Y, ROLL_ANGLE, ROLL_SPOT, SACKS,
  SCAFFOLD, TENT, TREES, WAREHOUSE_TENT,
} from './warehouseStyle'

const POST_COUNT = FENCE.sections.reduce((total, section) => total + section.posts, 0)
const TIMELINE = {
  layout: { kind: 'grow', at: 0, span: 0.06, until: 0.86 },
  pad: { kind: 'grow', at: 0.02, span: 0.08, until: 0.86 },
  kit: { kind: 'fall', at: 0.08, span: 0.07, drop: 0.25, tilt: 0.1, until: 0.435 },
  frame: { kind: 'grow', at: 0.18, span: 0.11, reveal: 'above' },
  post: { kind: 'grow', at: 0.21, span: 0.05 },
  hoist: { kind: 'grow', at: 0.285, span: 0.095 },
  arm: { kind: 'fall', at: 0.38, span: 0.06, drop: 0.21, tilt: 0.13, settle: 0.15 },
  rails: { kind: 'fall', at: 0.41, span: 0.05, drop: 0.2, tilt: 0.12 },
  pallet: { kind: 'fall', at: 0.435, span: 0.045, drop: 0.12, tilt: 0.05 },
  crate: { kind: 'fall', at: 0.48, span: 0.046, drop: 0.19, tilt: 0.08, settle: 0.32 },
  barrel: { kind: 'fall', at: 0.515, span: 0.045, drop: 0.15, tilt: 0.08 },
  sack: { kind: 'fall', at: 0.555, span: 0.043, drop: 0.13, tilt: 0.05 },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.885 },
  scaffoldPlank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.87 },
  tent: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT, reveal: 'below' },
  path: { kind: 'grow', at: 0.86, span: 0.036 },
  hoistLoad: { kind: 'lift', at: 0.888, span: 0.108 },
  tree: { kind: 'grow', at: 0.899, span: 0.05 },
} as const satisfies Record<string, BuildEnter>

const bone = skeletonBoneFactory('warehouse-build')
const tentBone = tentCanvasBoneFactory('warehouse-build')

export function buildWarehouseBuildSkeleton(): readonly BuildBone[] {
  const foundation = buildFoundationStages()
  const bones: BuildBone[] = [
    { kind: 'parts', parts: { body: foundation.layout, shadow: shadowGeometryOf('warehouse-build-layout-shadow', []) }, enter: TIMELINE.layout },
    { kind: 'parts', parts: { body: foundation.pad, shadow: shadowGeometryOf('warehouse-build-pad-shadow', []) }, enter: TIMELINE.pad },
    { kind: 'parts', parts: { body: foundation.kit, shadow: foundation.shadow }, enter: TIMELINE.kit },
    bone(TIMELINE.frame, 'frame', (p, c) => pushTentFrame(p, c, TENT), [S.tent]),
  ]
  for (let i = 0; i < POST_COUNT; i++) {
    bones.push(bone(shifted(TIMELINE.post, i * 0.01), `fence-post-${i}`,
      (p, c) => pushFencePostAt(p, c, FENCE, i, FENCE_TONE), []))
  }
  bones.push(bone(TIMELINE.hoist, 'hoist-post', pushCargoHoistPost, [S.hoist]))
  bones.push(bone(TIMELINE.arm, 'hoist-arm', pushCargoHoistArm, []))
  FENCE.sections.forEach((section, i) => {
    bones.push(bone(shifted(TIMELINE.rails, i * 0.02), `rails-${i}`,
      (p, c) => pushFenceRails(p, c, { ...FENCE, sections: [section] }, FENCE_TONE), []))
  })
  bones.push(bone(TIMELINE.pallet, 'pallet', pushPallet, [S.pallet]))
  CRATES.forEach((crate, i) => bones.push(bone(shifted(TIMELINE.crate, i * 0.03), `crate-${i}`,
    (p, c) => pushCargoCrate(p, c, crate), [])))
  BARRELS.forEach((barrel, i) => bones.push(bone(shifted(TIMELINE.barrel, i * 0.017), `barrel-${i}`,
    (p, c) => pushWarehouseBarrel(p, c, barrel), [goodsShadow(barrel)])))
  SACKS.forEach((sack, i) => bones.push(bone(shifted(TIMELINE.sack, i * 0.018), `sack-${i}`,
    (p, c) => pushSack(p, c, sack), [goodsShadow(sack)])))
  bones.push(bone(TIMELINE.roll, 'roll', (p, c) => pushCanvasRoll(p, c, TENT, ROLL_ANGLE, WAREHOUSE_TENT),
    [{ ...ROLL_SPOT, radius: 0.16 }]))
  bones.push(bone(TIMELINE.scaffold, 'scaffold', (p, c) => pushScaffoldTrestle(p, c, SCAFFOLD),
    [{ ...SCAFFOLD, radius: 0.22 }]))
  bones.push(bone(TIMELINE.scaffoldPlank, 'scaffold-plank', (p, c) =>
    pushScaffoldPlank(p, c, SCAFFOLD, { x: TENT.x + 0.22, z: TENT.z - 0.05 }), []))
  bones.push(tentBone(TIMELINE.tent, 'tent', TENT, 'work2', WAREHOUSE_TENT, [S.tent]))
  bones.push(bone(TIMELINE.path, 'path', pushLoadingPath, []))
  bones.push(bone({ ...TIMELINE.hoistLoad, cable: { top: PULLEY_Y, bottom: KNOT_Y } }, 'cable', pushCargoCable, []))
  bones.push(bone(TIMELINE.hoistLoad, 'hoist-load', pushCargoHoistLoad, []))
  TREES.forEach((tree, i) => bones.push({ kind: 'trees', trees: [tree], enter: shifted(TIMELINE.tree, i * 0.016) }))
  return finishBuildSkeleton(bones)
}
