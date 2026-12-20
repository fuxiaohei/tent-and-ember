import { shifted, type BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { pushFencePostAt, pushFenceRails } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { canvasRollSpot, pushCanvasRoll, pushTentFrame } from '@src/game/models/parts/tentModel'
import {
  finishBuildSkeleton, pushScaffoldPlank, pushScaffoldTrestle, skeletonBoneFactory, shadowGeometryOf, tentCanvasBoneFactory,
} from './buildSkeletonKit'
import { buildFoundationStages } from './foundationModel'
import { pushDoorMat } from './campDetails'
import {
  HEARTH_STONE_COUNT, RESIDENCE_SHADOW as S, pushBench, pushClotheslineCloths, pushClotheslineFrame,
  pushHearth, pushHearthDirt, pushHearthLogs, pushHearthStone, pushWaterBarrel, residenceFire,
} from './residenceModel'
import {
  CHILD_FABRIC, FENCE, FENCE_TONE, RESIDENCE_TENT, ROLL_ANGLE_MAIN, ROLL_ANGLE_SMALL, SMALL_TENT, TENT, TREES,
} from './residenceStyle'

const MAIN_ROLL = canvasRollSpot(TENT, ROLL_ANGLE_MAIN)
const SMALL_ROLL = canvasRollSpot(SMALL_TENT, ROLL_ANGLE_SMALL)
const SCAFFOLD = { x: TENT.x + 0.1, z: TENT.z - 0.47 }
const POST_COUNT = FENCE.sections.reduce((total, section) => total + section.posts, 0)
const LIGHT_AT = 0.91
const TIMELINE = {
  layout: { kind: 'grow', at: 0, span: 0.06, until: 0.86 },
  pad: { kind: 'grow', at: 0.02, span: 0.08, until: 0.86 },
  kit: { kind: 'fall', at: 0.08, span: 0.07, drop: 0.25, tilt: 0.1, until: 0.46 },
  frameMain: { kind: 'grow', at: 0.18, span: 0.11, reveal: 'above' },
  post: { kind: 'grow', at: 0.21, span: 0.05 },
  frameSmall: { kind: 'grow', at: 0.28, span: 0.08, reveal: 'above' },
  clothesline: { kind: 'grow', at: 0.32, span: 0.08 },
  rails: { kind: 'fall', at: 0.43, span: 0.05, drop: 0.2, tilt: 0.12 },
  hearthDirt: { kind: 'pop', at: 0.47, span: 0.04, until: LIGHT_AT },
  hearthStone: { kind: 'fall', at: 0.48, span: 0.04, drop: 0.12, until: LIGHT_AT },
  barrel: { kind: 'fall', at: 0.5, span: 0.045, drop: 0.15, tilt: 0.06 },
  bench: { kind: 'fall', at: 0.52, span: 0.045, drop: 0.15, tilt: 0.12 },
  cloths: { kind: 'fall', at: 0.53, span: 0.04, drop: 0.08, tilt: 0.08 },
  hearthLogs: { kind: 'fall', at: 0.55, span: 0.045, drop: 0.15, until: LIGHT_AT },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.87 },
  scaffoldPlank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  tentMain: { kind: 'unfurl', at: 0.68, span: 0.17, from: MAIN_ROLL, reveal: 'below' },
  tentSmall: { kind: 'unfurl', at: 0.68, span: 0.17, from: SMALL_ROLL, reveal: 'below' },
  mat: { kind: 'pop', at: 0.875, span: 0.04 },
  tree: { kind: 'grow', at: 0.9, span: 0.05 },
  fire: { kind: 'pop', at: LIGHT_AT, span: 0.05 },
} as const satisfies Record<string, BuildEnter>

const bone = skeletonBoneFactory('residence-build')
const tentBone = tentCanvasBoneFactory('residence-build')

export function buildResidenceBuildSkeleton(): readonly BuildBone[] {
  const foundation = buildFoundationStages()
  const bones: BuildBone[] = [
    { kind: 'parts', parts: { body: foundation.layout, shadow: shadowGeometryOf('residence-build-layout-shadow', []) }, enter: TIMELINE.layout },
    { kind: 'parts', parts: { body: foundation.pad, shadow: shadowGeometryOf('residence-build-pad-shadow', []) }, enter: TIMELINE.pad },
    { kind: 'parts', parts: { body: foundation.kit, shadow: foundation.shadow }, enter: TIMELINE.kit },
  ]
  bones.push(bone(TIMELINE.frameMain, 'frame-main', (p, c) => pushTentFrame(p, c, TENT), [S.tent]))
  for (let i = 0; i < POST_COUNT; i++) {
    bones.push(bone(shifted(TIMELINE.post, i * 0.009), `fence-post-${i}`,
      (p, c) => pushFencePostAt(p, c, FENCE, i, FENCE_TONE), []))
  }
  bones.push(bone(TIMELINE.frameSmall, 'frame-small', (p, c) => pushTentFrame(p, c, SMALL_TENT), [S.smallTent]))
  bones.push(bone(TIMELINE.clothesline, 'clothesline-frame', pushClotheslineFrame, [S.lineFrom, S.lineTo]))
  FENCE.sections.forEach((section, i) => {
    bones.push(bone(shifted(TIMELINE.rails, i * 0.02), `rails-${i}`,
      (p, c) => pushFenceRails(p, c, { ...FENCE, sections: [section] }, FENCE_TONE), []))
  })
  bones.push(bone(TIMELINE.hearthDirt, 'hearth-dirt', pushHearthDirt, [S.hearth]))
  for (let i = 0; i < HEARTH_STONE_COUNT; i++) {
    bones.push(bone(shifted(TIMELINE.hearthStone, i * 0.008), `hearth-stone-${i}`, (p, c) => pushHearthStone(p, c, i), []))
  }
  bones.push(bone(TIMELINE.barrel, 'water-barrel', pushWaterBarrel, [S.barrel]))
  bones.push(bone(TIMELINE.bench, 'bench', pushBench, [S.bench]))
  const cloths: number[] = [], dyes: number[] = []
  const ranges = pushClotheslineCloths(cloths, dyes)
  bones.push({ kind: 'parts', enter: TIMELINE.cloths, parts: {
    body: buildingGeometryOf(cloths, dyes, 'residence-build-clothesline-cloths', ranges),
    shadow: shadowGeometryOf('residence-build-clothesline-cloths-shadow', []),
  } })
  bones.push(bone(TIMELINE.hearthLogs, 'hearth-logs', pushHearthLogs, []))
  bones.push(bone(TIMELINE.roll, 'roll-main', (p, c) => pushCanvasRoll(p, c, TENT, ROLL_ANGLE_MAIN, RESIDENCE_TENT), [{ ...MAIN_ROLL, radius: 0.16 }]))
  bones.push(bone(shifted(TIMELINE.roll, 0.01), 'roll-small', (p, c) => pushCanvasRoll(p, c, SMALL_TENT, ROLL_ANGLE_SMALL, CHILD_FABRIC, SMALL_TENT.radius * 0.4), [{ ...SMALL_ROLL, radius: 0.13 }]))
  bones.push(bone(TIMELINE.scaffold, 'scaffold', (p, c) => pushScaffoldTrestle(p, c, SCAFFOLD), [{ ...SCAFFOLD, radius: 0.22 }]))
  bones.push(bone(TIMELINE.scaffoldPlank, 'scaffold-plank', (p, c) =>
    pushScaffoldPlank(p, c, SCAFFOLD, { x: TENT.x + 0.02, z: TENT.z - 0.2 }), []))
  bones.push(tentBone(TIMELINE.tentMain, 'tent-main', TENT, 'family', RESIDENCE_TENT, [S.tent]))
  bones.push(tentBone(TIMELINE.tentSmall, 'tent-small', SMALL_TENT, 'mini', CHILD_FABRIC, [S.smallTent]))
  bones.push(bone(TIMELINE.mat, 'mat', (p, c) => pushDoorMat(p, c, TENT), []))

  const p: number[] = [], c: number[] = []
  pushHearth(p, c)
  bones.push({ kind: 'parts', enter: TIMELINE.fire, parts: {
    body: buildingGeometryOf(p, c, 'residence-build-fire', []),
    shadow: shadowGeometryOf('residence-build-fire-shadow', [S.hearth]),
    ...residenceFire('residence-build'),
  } })
  TREES.forEach((tree, i) => bones.push({ kind: 'trees', trees: [tree], enter: shifted(TIMELINE.tree, i * 0.01) }))
  return finishBuildSkeleton(bones)
}
