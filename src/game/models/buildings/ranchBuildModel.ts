/**
 * 牧场的施工动画：从地基到建成的施工骨架（素材页「牧场施工」样张用）。
 *
 * 五拍工序：
 *   ① 场地（放线桩与绳 → 夯土场坪与基槽 → 定位石、土堆、木料与绳圈落放；
 *      草垛、剪毛台、水槽与羊毛捆脚下四片泥地错开踩出）
 *   ② 立架（剪毛棚骨架 → 两段栏桩一根根插 → 剪毛台立腿）
 *   ③ 上件（两段横杆落上桩顶 → 剪毛台面与工具、水槽落位 → 三层草垛一层层码上 →
 *      三捆羊毛落位 → 帆布卷与施工踏架送到）
 *   ④ 铺布（麦秆色帆布从卷布落点铺开 → 揭开线往上升，布沿骨架撑起来）
 *   ⑤ 落成（踏架与卷布清走 → 场内小石子、草簇落位 → 三棵松错开种下）
 *
 * 建完停一拍，按进场倒序逐件退场，拆完正好接下一轮放线。
 */
import { shifted, type BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { pushFencePostAt, pushFenceRails } from '@src/game/models/kit/fence'
import {
  finishBuildSkeleton,
  pushScaffoldPlank,
  pushScaffoldTrestle,
  skeletonBoneFactory,
  shadowGeometryOf,
  tentCanvasBoneFactory,
  type ShadowSpot,
} from '@src/game/models/buildings/buildSkeletonKit'
import { buildFoundationStages } from '@src/game/models/buildings/foundationModel'
import {
  RANCH_PATCHES,
  RANCH_ROLL_ANGLE,
  RANCH_SHADOW,
  pushHayLayer,
  pushHayTuft,
  pushRanchPatch,
  pushRanchPebble,
  pushRanchTrough,
  pushShearingBenchFrame,
  pushShearingBenchTop,
  pushShearingTools,
  pushWoolBale,
} from '@src/game/models/buildings/ranchModel'
import {
  FENCE,
  HAY_LAYERS,
  HAY_TUFTS,
  RANCH_TENT,
  TENT,
  TREES,
  WOOL_BALES,
} from '@src/game/models/buildings/ranchStyle'
import { pushCanvasRoll, pushTentFrame, tentRadius } from '@src/game/models/parts/tentModel'

const ROLL_SPOT = {
  x: TENT.x + Math.cos(RANCH_ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
  z: TENT.z + Math.sin(RANCH_ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
}
const SCAFFOLD = { x: TENT.x - 0.18, z: TENT.z + 0.38 } as const
const POST_COUNT = FENCE.sections.reduce((total, section) => total + section.posts, 0)

const POST_STAGGER = 0.006
const PATCH_STAGGER = 0.006
const HAY_STAGGER = 0.012
const BALE_STAGGER = 0.014
const TUFT_STAGGER = 0.008
const TREE_STAGGER = 0.007

const TIMELINE = {
  // ① 场地
  layout: { kind: 'grow', at: 0, span: 0.06, until: 0.86 },
  pad: { kind: 'grow', at: 0.02, span: 0.08, until: 0.86 },
  kit: { kind: 'fall', at: 0.08, span: 0.07, drop: 0.25, tilt: 0.1, until: 0.86 },
  patch: { kind: 'pop', at: 0.095, span: 0.035 },
  // ② 立架
  frame: { kind: 'grow', at: 0.17, span: 0.11, reveal: 'above' },
  post: { kind: 'grow', at: 0.19, span: 0.05 },
  benchFrame: { kind: 'grow', at: 0.24, span: 0.06 },
  // ③ 上件
  trough: { kind: 'fall', at: 0.29, span: 0.05, drop: 0.18, tilt: 0.1 },
  benchTop: { kind: 'fall', at: 0.31, span: 0.045, drop: 0.15, tilt: 0.1 },
  benchTools: { kind: 'fall', at: 0.35, span: 0.04, drop: 0.08, settle: 0 },
  rails: { kind: 'fall', at: 0.37, span: 0.05, drop: 0.2, tilt: 0.12 },
  hay: { kind: 'fall', at: 0.44, span: 0.045, drop: 0.16, tilt: 0.08 },
  bale: { kind: 'fall', at: 0.49, span: 0.045, drop: 0.15, tilt: 0.1 },
  roll: { kind: 'fall', at: 0.54, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.55, span: 0.045, drop: 0.3, until: 0.87 },
  scaffoldPlank: { kind: 'fall', at: 0.565, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  // ④ 铺布
  tent: { kind: 'unfurl', at: 0.59, span: 0.18, from: ROLL_SPOT, reveal: 'below' },
  // ⑤ 落成
  pebble: { kind: 'pop', at: 0.79, span: 0.035 },
  tuft: { kind: 'grow', at: 0.8, span: 0.04 },
  tree: { kind: 'grow', at: 0.92, span: 0.05 },
} as const satisfies Record<string, BuildEnter>

/** 建一座牧场的施工骨架：骨按施工顺序排，位置都以格心为原点 */
export function buildRanchBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []
  const boneOf = skeletonBoneFactory('ranch-build')
  const shadowGeometry = (name: string, spots: readonly ShadowSpot[]) =>
    shadowGeometryOf(`ranch-build-${name}-shadow`, spots)
  const tentBone = tentCanvasBoneFactory('ranch-build')

  // ① 场地
  const foundation = buildFoundationStages()
  bones.push({
    kind: 'parts',
    parts: { body: foundation.layout, shadow: shadowGeometry('layout', []) },
    enter: TIMELINE.layout,
  })
  bones.push({
    kind: 'parts',
    parts: { body: foundation.pad, shadow: shadowGeometry('pad', []) },
    enter: TIMELINE.pad,
  })
  bones.push({
    kind: 'parts',
    parts: { body: foundation.kit, shadow: foundation.shadow },
    enter: TIMELINE.kit,
  })
  for (let index = 0; index < RANCH_PATCHES.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.patch, index * PATCH_STAGGER),
        `patch-${index}`,
        (positions, colors) => pushRanchPatch(positions, colors, index),
        [],
      ),
    )
  }

  // ② 立架
  bones.push(
    boneOf(
      TIMELINE.frame,
      'frame',
      (positions, colors) => pushTentFrame(positions, colors, TENT),
      [RANCH_SHADOW.tent],
    ),
  )
  for (let index = 0; index < POST_COUNT; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.post, index * POST_STAGGER),
        `fence-post-${index}`,
        (positions, colors) => pushFencePostAt(positions, colors, FENCE, index),
        [],
      ),
    )
  }
  bones.push(
    boneOf(TIMELINE.benchFrame, 'bench-frame', pushShearingBenchFrame, [RANCH_SHADOW.bench]),
  )

  // ③ 上件
  bones.push(boneOf(TIMELINE.trough, 'trough', pushRanchTrough, [RANCH_SHADOW.trough]))
  bones.push(boneOf(TIMELINE.benchTop, 'bench-top', pushShearingBenchTop, []))
  bones.push(boneOf(TIMELINE.benchTools, 'bench-tools', pushShearingTools, []))
  for (const [index, section] of FENCE.sections.entries()) {
    bones.push(
      boneOf(
        shifted(TIMELINE.rails, index * 0.014),
        `rails-${index}`,
        (positions, colors) =>
          pushFenceRails(positions, colors, { ...FENCE, sections: [section] }),
        [],
      ),
    )
  }
  for (let index = 0; index < HAY_LAYERS.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.hay, index * HAY_STAGGER),
        `hay-${index}`,
        (positions, colors) => pushHayLayer(positions, colors, index),
        index === 0 ? [RANCH_SHADOW.haystack] : [],
      ),
    )
  }
  for (let index = 0; index < WOOL_BALES.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.bale, index * BALE_STAGGER),
        `wool-bale-${index}`,
        (positions, colors) => pushWoolBale(positions, colors, index),
        [RANCH_SHADOW.bales[index]!],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, RANCH_ROLL_ANGLE, RANCH_TENT),
      [{ ...ROLL_SPOT, radius: 0.16 }],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.scaffold,
      'scaffold',
      (positions, colors) => pushScaffoldTrestle(positions, colors, SCAFFOLD),
      [{ x: SCAFFOLD.x, z: SCAFFOLD.z, radius: 0.22 }],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.scaffoldPlank,
      'scaffold-plank',
      (positions, colors) =>
        pushScaffoldPlank(positions, colors, SCAFFOLD, { x: SCAFFOLD.x + 0.12, z: SCAFFOLD.z - 0.18 }),
      [],
    ),
  )

  // ④ 铺布
  bones.push(
    tentBone(TIMELINE.tent, 'tent', TENT, 'work3', RANCH_TENT, [RANCH_SHADOW.tent]),
  )

  // ⑤ 落成
  bones.push(boneOf(TIMELINE.pebble, 'pebble', pushRanchPebble, []))
  for (let index = 0; index < HAY_TUFTS.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.tuft, index * TUFT_STAGGER),
        `tuft-${index}`,
        (positions, colors) => pushHayTuft(positions, colors, index),
        [],
      ),
    )
  }
  for (let index = 0; index < TREES.length; index++) {
    bones.push({
      kind: 'trees',
      trees: [TREES[index]!],
      enter: shifted(TIMELINE.tree, index * TREE_STAGGER),
    })
  }

  return finishBuildSkeleton(bones)
}
