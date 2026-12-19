/**
 * 织坊的施工动画：从地基到建成的施工骨架（素材页「织坊施工」样张用）。
 *
 * 五拍工序：
 *   ① 场地（放线桩与绳 → 夯土场坪与基槽 → 定位石、土堆、木料与绳圈落放；
 *      织机、案台、线筐与晒布绳脚下四片泥地错开踩出）
 *   ② 立架（干活棚骨架 → 三面栏桩一根根插 → 织机木架立起、案台立腿、晒布绳插柱）
 *   ③ 上件（三段横杆落上桩顶 → 经线与幅布挂上织机 → 案台面与三摞布落位 →
 *      线筐落位、三幅布挂上晒布绳 → 帆布卷与施工踏架送到）
 *   ④ 铺布（亚麻色帆布从卷布落点铺开 → 揭开线往上升，布沿骨架撑起来）
 *   ⑤ 落成（踏架与卷布清走 → 三棵松错开种下）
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
  LOOM_ROLL_ANGLE,
  LOOM_SHADOW,
  pushClothBolt,
  pushClothLineCloth,
  pushClothLineFrame,
  pushClothTableFrame,
  pushClothTableTop,
  pushLoomFrame,
  pushLoomPatch,
  pushLoomWeave,
  pushYarnBasket,
} from '@src/game/models/buildings/loomModel'
import {
  CLOTH_BOLTS,
  CLOTH_LINE,
  FENCE,
  LOOM_PATCHES,
  LOOM_TENT,
  TENT,
  TREES,
} from '@src/game/models/buildings/loomStyle'
import { pushCanvasRoll, pushTentFrame, tentRadius } from '@src/game/models/parts/tentModel'

const ROLL_SPOT = {
  x: TENT.x + Math.cos(LOOM_ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
  z: TENT.z + Math.sin(LOOM_ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
}
const SCAFFOLD = { x: TENT.x - 0.18, z: TENT.z + 0.38 } as const
const POST_COUNT = FENCE.sections.reduce((total, section) => total + section.posts, 0)

const POST_STAGGER = 0.006
const PATCH_STAGGER = 0.006
const BOLT_STAGGER = 0.014
const CLOTH_STAGGER = 0.014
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
  loomFrame: { kind: 'grow', at: 0.24, span: 0.07 },
  tableFrame: { kind: 'grow', at: 0.28, span: 0.06 },
  // ③ 上件
  rails: { kind: 'fall', at: 0.36, span: 0.05, drop: 0.2, tilt: 0.12 },
  loomWeave: { kind: 'fall', at: 0.42, span: 0.05, drop: 0.16, tilt: 0.08 },
  tableTop: { kind: 'fall', at: 0.44, span: 0.045, drop: 0.15, tilt: 0.1 },
  bolt: { kind: 'fall', at: 0.47, span: 0.04, drop: 0.12, tilt: 0.06 },
  yarnBasket: { kind: 'fall', at: 0.5, span: 0.045, drop: 0.18 },
  clothLineFrame: { kind: 'grow', at: 0.52, span: 0.06 },
  cloth: { kind: 'fall', at: 0.54, span: 0.045, drop: 0.12, settle: 0 },
  roll: { kind: 'fall', at: 0.58, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.59, span: 0.045, drop: 0.3, until: 0.87 },
  scaffoldPlank: { kind: 'fall', at: 0.605, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  // ④ 铺布
  tent: { kind: 'unfurl', at: 0.63, span: 0.18, from: ROLL_SPOT, reveal: 'below' },
  // ⑤ 落成
  tree: { kind: 'grow', at: 0.92, span: 0.05 },
} as const satisfies Record<string, BuildEnter>

/** 建一座织坊的施工骨架：骨按施工顺序排，位置都以格心为原点 */
export function buildLoomBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []
  const boneOf = skeletonBoneFactory('loom-build')
  const shadowGeometry = (name: string, spots: readonly ShadowSpot[]) =>
    shadowGeometryOf(`loom-build-${name}-shadow`, spots)
  const tentBone = tentCanvasBoneFactory('loom-build')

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
  for (let index = 0; index < LOOM_PATCHES.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.patch, index * PATCH_STAGGER),
        `patch-${index}`,
        (positions, colors) => pushLoomPatch(positions, colors, index),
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
      [LOOM_SHADOW.tent],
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
  bones.push(boneOf(TIMELINE.loomFrame, 'loom-frame', pushLoomFrame, [LOOM_SHADOW.loom]))
  bones.push(boneOf(TIMELINE.tableFrame, 'table-frame', pushClothTableFrame, [LOOM_SHADOW.table]))

  // ③ 上件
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
  bones.push(boneOf(TIMELINE.loomWeave, 'loom-weave', pushLoomWeave, []))
  bones.push(boneOf(TIMELINE.tableTop, 'table-top', pushClothTableTop, []))
  for (let index = 0; index < CLOTH_BOLTS.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.bolt, index * BOLT_STAGGER),
        `cloth-bolt-${index}`,
        (positions, colors) => pushClothBolt(positions, colors, index),
        [],
      ),
    )
  }
  bones.push(boneOf(TIMELINE.yarnBasket, 'yarn-basket', pushYarnBasket, [LOOM_SHADOW.basket]))
  bones.push(
    boneOf(TIMELINE.clothLineFrame, 'cloth-line-frame', pushClothLineFrame, [LOOM_SHADOW.line]),
  )
  for (let index = 0; index < CLOTH_LINE.cloths.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.cloth, index * CLOTH_STAGGER),
        `cloth-${index}`,
        (positions, colors) => pushClothLineCloth(positions, colors, index),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, LOOM_ROLL_ANGLE, LOOM_TENT),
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
    tentBone(TIMELINE.tent, 'tent', TENT, 'work4', LOOM_TENT, [LOOM_SHADOW.tent]),
  )

  // ⑤ 落成
  for (let index = 0; index < TREES.length; index++) {
    bones.push({
      kind: 'trees',
      trees: [TREES[index]!],
      enter: shifted(TIMELINE.tree, index * TREE_STAGGER),
    })
  }

  return finishBuildSkeleton(bones)
}
