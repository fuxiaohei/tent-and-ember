import { shifted, type BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import {
  fenceLinePosts, pushFence, pushFenceLinePost, pushFenceLineRails, pushFencePostAt, pushFenceRails,
} from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { canvasRollSpot, pushCanvasRoll, pushTentFrame } from '@src/game/models/parts/tentModel'
import {
  finishBuildSkeleton, oldPresentEnter, pushPlanStakes, pushTimberKit, skeletonBoneFactory,
  shadowGeometryOf, STATIC_ENTER, tentCanvasBoneFactory,
} from './buildSkeletonKit'
import { STONE_FENCE } from './greatCampStyle'
import { pushStump } from './greatCampModel'
import { RESIDENCE_SHADOW as MAIN, pushResidenceYard, residenceFire } from './residenceModel'
import {
  CHILD_FABRIC, FENCE, FENCE_TONE, RESIDENCE_TENT, SMALL_TENT as MAIN_SMALL_TENT, TENT, TREES,
} from './residenceStyle'
import {
  ANNEX_TREES, ANNEX_X, MID_TENT, ROLL_ANGLE_MID, ROLL_ANGLE_SMALL, SMALL_TENT,
  STONE_RESIDENCE_TENT, STUMP, YARD_GROUND,
} from './stoneResidenceStyle'
import {
  STONE_RESIDENCE_SHADOW as S, pushCornerBench, pushDryingRack, pushPlotCrops, pushPlotFrame,
  pushPlotSoil, pushQuilts, pushStoneResidenceGroundPatch, pushWaterJar,
} from './stoneResidenceModel'
import { YARD_FENCE } from './timberCampStyle'

const MID_ROLL = canvasRollSpot(MID_TENT, ROLL_ANGLE_MID)
const SMALL_ROLL = canvasRollSpot(SMALL_TENT, ROLL_ANGLE_SMALL)
const KIT_SPOT = { x: ANNEX_X - 0.638, z: -0.115, yaw: 0.2 }
const MAIN_POST_COUNT = FENCE.sections.reduce((total, section) => total + section.posts, 0)
const RESTORE_AT = 1.116
const TIMELINE = {
  layout: { kind: 'grow', at: 0.04, span: 0.06, until: 0.88 },
  kit: { kind: 'fall', at: 0.07, span: 0.06, drop: 0.25, tilt: 0.1, until: 0.59 },
  dirt: { kind: 'pop', at: 0.09, span: 0.035 },
  mainPost: { kind: 'grow', at: 0.2, span: 0.05 },
  annexPost: { kind: 'grow', at: 0.27, span: 0.05 },
  frameMid: { kind: 'grow', at: 0.32, span: 0.08, reveal: 'above' },
  frameSmall: { kind: 'grow', at: 0.34, span: 0.08, reveal: 'above' },
  railsMain: { kind: 'fall', at: 0.43, span: 0.05, drop: 0.2, tilt: 0.12 },
  annexRails: { kind: 'fall', at: 0.47, span: 0.05, drop: 0.2, tilt: 0.12 },
  plotFrame: { kind: 'fall', at: 0.48, span: 0.05, drop: 0.1, tilt: 0.05 },
  plotSoil: { kind: 'fall', at: 0.5, span: 0.04, drop: 0.06 },
  rack: { kind: 'fall', at: 0.51, span: 0.045, drop: 0.18, tilt: 0.12 },
  waterJar: { kind: 'fall', at: 0.54, span: 0.045, drop: 0.12, tilt: 0.05 },
  stump: { kind: 'fall', at: 0.56, span: 0.04, drop: 0.12, tilt: 0.08 },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  tentMid: { kind: 'unfurl', at: 0.68, span: 0.17, from: MID_ROLL, reveal: 'below' },
  tentSmall: { kind: 'unfurl', at: 0.68, span: 0.17, from: SMALL_ROLL, reveal: 'below' },
  cornerBench: { kind: 'fall', at: 0.79, span: 0.055, drop: 0.15, tilt: 0.1 },
  quilts: { kind: 'fall', at: 0.81, span: 0.06, drop: 0.13, tilt: 0.07 },
  crops: { kind: 'grow', at: 0.885, span: 0.07 },
  tree: { kind: 'grow', at: 0.9, span: 0.05 },
  restore: { kind: 'grow', at: RESTORE_AT, span: 0.015 },
} as const satisfies Record<string, BuildEnter>

const bone = skeletonBoneFactory('stone-residence-build')
const tentBone = tentCanvasBoneFactory('stone-residence-build')

/** 居所的两顶帐篷、晾衣绳和火塘不参与新院的揭开线。 */
export function buildStoneResidenceBuildSkeleton(): readonly BuildBone[] {
  const p: number[] = [], c: number[] = []
  const ranges = pushResidenceYard(p, c)
  const bones: BuildBone[] = [
    { kind: 'parts', enter: STATIC_ENTER, parts: {
      body: buildingGeometryOf(p, c, 'stone-residence-build-main-yard', ranges),
      shadow: shadowGeometryOf('stone-residence-build-main-yard-shadow', [MAIN.lineFrom, MAIN.lineTo, MAIN.barrel, MAIN.bench, MAIN.hearth]),
      ...residenceFire('stone-residence-build-main'),
    } },
    tentBone(STATIC_ENTER, 'main-tent', TENT, 'family', RESIDENCE_TENT, [MAIN.tent]),
    tentBone(STATIC_ENTER, 'main-tent-small', MAIN_SMALL_TENT, 'mini', CHILD_FABRIC, [MAIN.smallTent]),
    { kind: 'trees', trees: TREES, enter: STATIC_ENTER },
  ]
  bones.push(bone(TIMELINE.layout, 'layout', (p, c) => pushPlanStakes(p, c, [YARD_FENCE]), []))
  bones.push(bone(TIMELINE.kit, 'kit', (p, c) => pushTimberKit(p, c, KIT_SPOT, 'small'), [{ ...KIT_SPOT, radius: 0.28 }]))
  YARD_GROUND.forEach((_, i) => bones.push(bone(shifted(TIMELINE.dirt, i * 0.006), `dirt-${i}`,
    (p, c) => pushStoneResidenceGroundPatch(p, c, i), [])))

  for (let i = 0; i < MAIN_POST_COUNT; i++) {
    const enter = shifted(TIMELINE.mainPost, i * 0.009)
    bones.push(bone(oldPresentEnter(enter.at), `wood-post-${i}`, (p, c) => pushFencePostAt(p, c, FENCE, i, FENCE_TONE), []))
    bones.push(bone(enter, `main-post-${i}`, (p, c) => pushFencePostAt(p, c, FENCE, i, STONE_FENCE), []))
  }
  FENCE.sections.forEach((section, i) => {
    const enter = shifted(TIMELINE.railsMain, i * 0.02)
    const fence = { ...FENCE, sections: [section] }
    bones.push(bone(oldPresentEnter(enter.at), `wood-rails-${i}`, (p, c) => pushFenceRails(p, c, fence, FENCE_TONE), []))
    bones.push(bone(enter, `main-rails-${i}`, (p, c) => pushFenceRails(p, c, fence, STONE_FENCE), []))
  })
  fenceLinePosts(YARD_FENCE).forEach((_, i) => bones.push(bone(shifted(TIMELINE.annexPost, i * 0.008), `yard-post-${i}`,
    (p, c) => pushFenceLinePost(p, c, YARD_FENCE, i, STONE_FENCE), [])))
  bones.push(bone(TIMELINE.frameMid, 'mid-frame', (p, c) => pushTentFrame(p, c, MID_TENT), [S.mid]))
  bones.push(bone(TIMELINE.frameSmall, 'annex-small-frame', (p, c) => pushTentFrame(p, c, SMALL_TENT), [S.small]))
  bones.push(bone(TIMELINE.annexRails, 'yard-rails', (p, c) => pushFenceLineRails(p, c, YARD_FENCE, STONE_FENCE), []))
  bones.push(bone(TIMELINE.plotFrame, 'plot-frame', pushPlotFrame, [S.plot]))
  bones.push(bone(TIMELINE.plotSoil, 'plot-soil', pushPlotSoil, []))
  bones.push(bone(TIMELINE.rack, 'drying-rack', pushDryingRack, [S.rackLeft, S.rackRight]))
  bones.push(bone(TIMELINE.waterJar, 'water-jar', pushWaterJar, [S.jar]))
  bones.push(bone(TIMELINE.stump, 'stump', (p, c) => pushStump(p, c, STUMP), [S.stump]))
  bones.push(bone(TIMELINE.roll, 'roll-mid', (p, c) => pushCanvasRoll(p, c, MID_TENT, ROLL_ANGLE_MID, STONE_RESIDENCE_TENT), [{ ...MID_ROLL, radius: 0.16 }]))
  bones.push(bone(shifted(TIMELINE.roll, 0.01), 'roll-annex-small', (p, c) => pushCanvasRoll(p, c, SMALL_TENT, ROLL_ANGLE_SMALL, RESIDENCE_TENT, SMALL_TENT.radius * 0.4), [{ ...SMALL_ROLL, radius: 0.13 }]))
  bones.push(tentBone(TIMELINE.tentMid, 'mid-tent', MID_TENT, 'family', STONE_RESIDENCE_TENT, [S.mid]))
  bones.push(tentBone(TIMELINE.tentSmall, 'annex-small-tent', SMALL_TENT, 'mini', RESIDENCE_TENT, [S.small]))
  bones.push(bone(TIMELINE.cornerBench, 'corner-bench', pushCornerBench, [S.bench]))
  const cloths: number[] = [], dyes: number[] = []
  const quilts = pushQuilts(cloths, dyes)
  bones.push({ kind: 'parts', enter: TIMELINE.quilts, parts: {
    body: buildingGeometryOf(cloths, dyes, 'stone-residence-build-quilts', quilts),
    shadow: shadowGeometryOf('stone-residence-build-quilts-shadow', []),
  } })
  bones.push(bone(TIMELINE.crops, 'plot-crops', pushPlotCrops, []))
  ANNEX_TREES.forEach((tree, i) => bones.push({ kind: 'trees', trees: [tree], enter: shifted(TIMELINE.tree, i * 0.012) }))
  bones.push(bone(TIMELINE.restore, 'old-fence-back', (p, c) => pushFence(p, c, FENCE, FENCE_TONE), []))
  return finishBuildSkeleton(bones, RESTORE_AT - 0.004)
}
