import { shifted, type BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { pushFencePostAt, pushFenceRails } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushLogStackRow, pushPlankStackLayer, pushStump } from '@src/game/models/parts/lumberWood'
import { pushCanvasRoll, pushTentFrame } from '@src/game/models/parts/tentModel'
import {
  finishBuildSkeleton, pushScaffoldPlank, pushScaffoldTrestle, shadowGeometryOf,
  skeletonBoneFactory, tentCanvasBoneFactory,
} from './buildSkeletonKit'
import { buildFoundationStages } from './foundationModel'
import { FENCE_TONE } from './lumberCampStyle'
import {
  SAWMILL_SHADOW as S, STUMP_SHADOWS, pushLogSignFlag, pushLogSignLog, pushLogSignPost,
  pushLooseLog, pushPlankTies, pushSawBlade, pushSawBoard, pushSawDust, pushSawTableBase,
} from './sawmillModel'
import {
  FENCE, LOG_STACK, PLANK_STACK, ROLL_ANGLE, ROLL_SPOT, SAWMILL_TENT, SCAFFOLD, STUMPS, TENT, TREES,
} from './sawmillStyle'

const POST_COUNT = FENCE.sections.reduce((total, section) => total + section.posts, 0)
const TIMELINE = {
  layout: { kind: 'grow', at: 0, span: 0.06, until: 0.86 },
  pad: { kind: 'grow', at: 0.02, span: 0.08, until: 0.86 },
  // 土堆与方木占用锯台、板堆的落脚处。
  kit: { kind: 'fall', at: 0.08, span: 0.07, drop: 0.25, tilt: 0.1, until: 0.3 },
  stump: { kind: 'grow', at: 0.095, span: 0.04 },
  frame: { kind: 'grow', at: 0.18, span: 0.11, reveal: 'above' },
  post: { kind: 'grow', at: 0.21, span: 0.05 },
  sawTable: { kind: 'grow', at: 0.3, span: 0.08 },
  signPost: { kind: 'grow', at: 0.32, span: 0.08 },
  rails: { kind: 'fall', at: 0.41, span: 0.05, drop: 0.2, tilt: 0.12 },
  sawBlade: { kind: 'fall', at: 0.444, span: 0.056, drop: 0.23, tilt: 0.12 },
  signLog: { kind: 'fall', at: 0.47, span: 0.045, drop: 0.16, tilt: 0.1 },
  stackRow: { kind: 'fall', at: 0.49, span: 0.045, drop: 0.22, tilt: 0.08 },
  sawBoard: { kind: 'fall', at: 0.503, span: 0.04, drop: 0.12, settle: 0.15 },
  plank: { kind: 'fall', at: 0.535, span: 0.032, drop: 0.105, settle: 0.12 },
  ties: { kind: 'grow', at: 0.644, span: 0.04 },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.885 },
  scaffoldPlank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.87 },
  tent: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT, reveal: 'below' },
  dust: { kind: 'grow', at: 0.86, span: 0.03 },
  looseLog: { kind: 'fall', at: 0.885, span: 0.045, drop: 0.16, tilt: 0.12 },
  signFlag: { kind: 'fall', at: 0.905, span: 0.04, drop: 0.1, tilt: 0.2 },
  tree: { kind: 'grow', at: 0.915, span: 0.05 },
} as const satisfies Record<string, BuildEnter>

const bone = skeletonBoneFactory('sawmill-build')
const tentBone = tentCanvasBoneFactory('sawmill-build')

export function buildSawmillBuildSkeleton(): readonly BuildBone[] {
  const foundation = buildFoundationStages()
  const bones: BuildBone[] = [
    { kind: 'parts', parts: { body: foundation.layout, shadow: shadowGeometryOf('sawmill-build-layout-shadow', []) }, enter: TIMELINE.layout },
    { kind: 'parts', parts: { body: foundation.pad, shadow: shadowGeometryOf('sawmill-build-pad-shadow', []) }, enter: TIMELINE.pad },
    { kind: 'parts', parts: { body: foundation.kit, shadow: foundation.shadow }, enter: TIMELINE.kit },
  ]
  STUMPS.forEach((stump, i) => {
    bones.push(bone(shifted(TIMELINE.stump, i * 0.006), `stump-${i}`,
      (p, c) => pushStump(p, c, stump.x, stump.z, stump.radius, stump.height), [STUMP_SHADOWS[i]!]))
  })
  bones.push(bone(TIMELINE.frame, 'frame', (p, c) => pushTentFrame(p, c, TENT), [S.tent]))
  for (let i = 0; i < POST_COUNT; i++) {
    bones.push(bone(shifted(TIMELINE.post, i * 0.01), `fence-post-${i}`,
      (p, c) => pushFencePostAt(p, c, FENCE, i, FENCE_TONE), []))
  }
  bones.push(bone(TIMELINE.sawTable, 'saw-table', pushSawTableBase, [S.table]))
  bones.push(bone(TIMELINE.signPost, 'sign-post', pushLogSignPost, [S.sign]))
  FENCE.sections.forEach((section, i) => {
    bones.push(bone(shifted(TIMELINE.rails, i * 0.02), `rails-${i}`,
      (p, c) => pushFenceRails(p, c, { ...FENCE, sections: [section] }, FENCE_TONE), []))
  })
  bones.push(bone(TIMELINE.sawBlade, 'saw-blade', pushSawBlade, []))
  bones.push(bone(TIMELINE.sawBoard, 'saw-board', pushSawBoard, []))
  bones.push(bone(TIMELINE.signLog, 'sign-log', pushLogSignLog, []))
  LOG_STACK.rows.forEach((_, row) => {
    bones.push(bone(shifted(TIMELINE.stackRow, row * 0.023), `log-stack-${row}`,
      (p, c) => pushLogStackRow(p, c, LOG_STACK, row), row === 0 ? [S.logStack] : []))
  })
  for (let i = 0; i < PLANK_STACK.layers; i++) {
    bones.push(bone(shifted(TIMELINE.plank, i * 0.009), `plank-${i}`,
      (p, c) => pushPlankStackLayer(p, c, PLANK_STACK, i), i === 0 ? [S.plankStack] : []))
  }
  bones.push(bone(TIMELINE.ties, 'ties', pushPlankTies, []))
  bones.push(bone(TIMELINE.roll, 'roll', (p, c) => pushCanvasRoll(p, c, TENT, ROLL_ANGLE, SAWMILL_TENT),
    [{ ...ROLL_SPOT, radius: 0.16 }]))
  bones.push(bone(TIMELINE.scaffold, 'scaffold', (p, c) => pushScaffoldTrestle(p, c, SCAFFOLD),
    [{ ...SCAFFOLD, radius: 0.22 }]))
  bones.push(bone(TIMELINE.scaffoldPlank, 'scaffold-plank', (p, c) =>
    pushScaffoldPlank(p, c, SCAFFOLD, { x: TENT.x + 0.21, z: TENT.z - 0.05 }), []))
  bones.push(tentBone(TIMELINE.tent, 'tent', TENT, 'forester', SAWMILL_TENT, [S.tent]))
  bones.push(bone(TIMELINE.dust, 'sawdust', pushSawDust, []))
  bones.push(bone(TIMELINE.looseLog, 'loose-log', pushLooseLog, [S.looseLog]))
  const p: number[] = [], c: number[] = []
  const flag = pushLogSignFlag(p, c)
  bones.push({ kind: 'parts', enter: TIMELINE.signFlag, parts: {
    body: buildingGeometryOf(p, c, 'sawmill-build-sign-flag', [flag]),
    shadow: shadowGeometryOf('sawmill-build-sign-flag-shadow', []),
  } })
  TREES.forEach((tree, i) => bones.push({ kind: 'trees', trees: [tree], enter: shifted(TIMELINE.tree, i * 0.012) }))
  return finishBuildSkeleton(bones)
}
