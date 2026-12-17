/**
 * 采石场的施工动画：从地基到建成的施工骨架（素材页「采石场施工」样张用）。
 *
 * 按真实施工分五拍（时间窗在 `TIMELINE`）：
 *   ① 场地（放线桩与绳 → 夯土场坪与基槽 → 定位石、土堆、木料、绳圈落放；
 *      石垛、岩块与碎石脚下先踩出三片泥地）
 *   ② 立架（主帐骨架 → 两段栏桩一根根插 → 待劈的大岩块落位）
 *   ③ 上件（两段栏横杆落上桩顶 → 方石一块块码成石垛、两块单石滚到栏边 →
 *      撬棍斜靠石垛、石板落位 → 帆布卷与施工踏架送到）
 *   ④ 铺布（石头灰裙边的帆布从卷布落点铺开 → 揭开线往上升，布沿骨架撑起来）
 *   ⑤ 落成（踏架拆走、地基清场 → 岩缝打楔、搁锤、崩出石屑 → 碎石与三片薄石片堆好 →
 *      三棵松错开种下）
 *
 * 建完停一拍，按进场倒序逐件退场，拆完正好接下一轮放线。
 * 揭开线（`BuildEnter.reveal`）与素材页同一机制：帆布在线下才画、骨架在线上才画。
 *
 * 位置、比例、配色与建成态同一份（`quarryStyle.ts`），件的画法在各自的模型文件里 ——
 * 这里只排顺序与时间窗；姿态插值在 `core/buildMotion.ts`，挂节点在 `render/assetScene.ts`。
 */
import type { BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { BASE_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushLog } from '@src/game/models/kit/primitives'
import { pushFencePostAt, pushFenceRails } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import {
  skeletonBoneFactory,
  shadowGeometryOf,
  type ShadowSpot,
} from '@src/game/models/buildings/buildSkeletonKit'
import { buildFoundationStages } from '@src/game/models/buildings/foundationModel'
import {
  QUARRY_SHADOW,
  pushCrowbar,
  pushHewnBlock,
  pushQuarryBoulderChips,
  pushQuarryBoulderHammer,
  pushQuarryBoulderRock,
  pushQuarryBoulderWedges,
  pushQuarryGlow,
  pushQuarryGroundPatch,
  pushQuarrySlab,
  pushRubblePebble,
  pushRubbleSlabs,
} from '@src/game/models/buildings/quarryModel'
import { BLOCKS, FENCE, QUARRY_TENT, RUBBLE, TENT, TREES } from '@src/game/models/buildings/quarryStyle'
import {
  pushCanvasRoll,
  pushTent,
  pushTentFrame,
  tentRadius,
  tentSwayRanges,
} from '@src/game/models/parts/tentModel'

const C = PALETTE

/** 帆布卷搁在帐篷脚边的角度（弧度）：与工地态同一处 */
const ROLL_ANGLE = 0.35
/** 帆布卷的落点：铺开的布就从这儿往帐篷的位置展开 */
const ROLL_SPOT = {
  x: TENT.x + Math.cos(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
  z: TENT.z + Math.sin(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
}
/** 施工踏架（马凳 + 跳板）搁在帐篷左前：铺布时垫脚，布撑完拆走 */
const SCAFFOLD = { x: TENT.x - 0.19, z: TENT.z + 0.39 } as const
/** 栏桩数：插桩与拆场按这个顺序排队 */
const POST_COUNT = FENCE.sections.reduce((total, section) => total + section.posts, 0)
/** 泥地斑 / 方石 / 碎石 / 松树的错帧 */
const POST_STAGGER = 0.01
const PATCH_STAGGER = 0.006
const BLOCK_STAGGER = 0.006
const RUBBLE_STAGGER = 0.004
const TREE_STAGGER = 0.007

/** 拆场：按进场倒序逐件收回，全部落在 `1 + TEAR_DOWN` 内 */
const TEAR_FIRST = 1.012
const TEAR_LAST = 1.128

/** 给错帧排队的骨：在基准时间窗上往后挪 `offset` */
function shifted(enter: BuildEnter, offset: number): BuildEnter {
  return offset === 0 ? enter : { ...enter, at: enter.at + offset }
}

/** 给已经存在、要退场的骨补上拆场时刻 */
function withUntil(bone: BuildBone, until: number): BuildBone {
  const enter = { ...bone.enter, until }
  if (bone.kind === 'parts') return { ...bone, enter }
  if (bone.kind === 'flag') return { ...bone, enter }
  return { ...bone, enter }
}

/**
 * 时间窗（施工进度 0~1，拆场段越过 1）：五拍之间各留 0.02~0.03 空当，一拍一个主意。
 * 带 `*_STAGGER` 的件从这里取基准窗，第 index 件往后错一段；工地件的 `until` 落在清场拍。
 */
const TIMELINE = {
  // ① 场地
  layout: { kind: 'grow', at: 0, span: 0.06, until: 0.86 },
  pad: { kind: 'grow', at: 0.02, span: 0.08, until: 0.86 },
  kit: { kind: 'fall', at: 0.08, span: 0.07, drop: 0.25, tilt: 0.1, until: 0.86 },
  patch: { kind: 'pop', at: 0.095, span: 0.035 },
  // ② 立架
  frame: { kind: 'grow', at: 0.18, span: 0.11, reveal: 'above' },
  post: { kind: 'grow', at: 0.21, span: 0.05 },
  boulder: { kind: 'fall', at: 0.31, span: 0.08, drop: 0.18, tilt: 0.06 },
  // ③ 上件
  railsLeft: { kind: 'fall', at: 0.43, span: 0.05, drop: 0.2, tilt: 0.12 },
  railsRight: { kind: 'fall', at: 0.45, span: 0.05, drop: 0.2, tilt: 0.12 },
  block: { kind: 'fall', at: 0.47, span: 0.04, drop: 0.12, tilt: 0.05 },
  crowbar: { kind: 'fall', at: 0.55, span: 0.04, drop: 0.08, tilt: 0.25 },
  slab: { kind: 'fall', at: 0.565, span: 0.04, drop: 0.1, tilt: 0.2 },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.87 },
  scaffoldPlank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  // ④ 铺布
  tent: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT, reveal: 'below' },
  // ⑤ 落成
  wedge: { kind: 'fall', at: 0.885, span: 0.04, drop: 0.08, tilt: 0.1 },
  hammer: { kind: 'fall', at: 0.895, span: 0.04, drop: 0.1, tilt: 0.25 },
  boulderChips: { kind: 'fall', at: 0.905, span: 0.035, drop: 0.06 },
  rubblePebble: { kind: 'fall', at: 0.895, span: 0.035, drop: 0.08 },
  rubbleSlabs: { kind: 'fall', at: 0.92, span: 0.035, drop: 0.08, tilt: 0.1 },
  tree: { kind: 'grow', at: 0.91, span: 0.05 },
} as const satisfies Record<string, BuildEnter>

/** 施工踏架的马凳：两条 A 字腿顶一根横杠 —— 铺布时垫脚，布撑完拆走 */
function pushScaffoldTrestle(positions: number[], colors: number[]): void {
  const { x, z } = SCAFFOLD
  for (const side of [-1, 1]) {
    pushBeam(
      positions,
      colors,
      [x - 0.06, BASE_Y * 0.6, z + side * 0.15],
      [x, BASE_Y + 0.26, z + side * 0.05],
      0.016,
      side < 0 ? C.wood : C.bark,
      6,
      C.endGrain,
    )
    pushBeam(
      positions,
      colors,
      [x + 0.1, BASE_Y * 0.6, z + side * 0.15],
      [x + 0.03, BASE_Y + 0.26, z + side * 0.05],
      0.016,
      side < 0 ? C.bark : C.wood,
      6,
      C.endGrain,
    )
  }
  pushBeam(
    positions,
    colors,
    [x, BASE_Y + 0.27, z - 0.1],
    [x + 0.03, BASE_Y + 0.27, z + 0.1],
    0.014,
    C.woodLight,
    6,
    C.endGrain,
  )
}

/** 跳板：从马凳顶斜靠到帐篷的裙边上，人踩着够得着布 */
function pushScaffoldPlank(positions: number[], colors: number[]): void {
  pushLog(
    positions,
    colors,
    [SCAFFOLD.x, BASE_Y + 0.28, SCAFFOLD.z],
    [SCAFFOLD.x + 0.12, BASE_Y + 0.44, SCAFFOLD.z - 0.18],
    0.026,
    4,
    C.woodLight,
    false,
  )
}

/** 建一座采石场的施工骨架：骨按施工顺序排，位置都以格心为原点 */
export function buildQuarryBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []
  const boneOf = skeletonBoneFactory('quarry-build')
  const shadowGeometry = (name: string, spots: readonly ShadowSpot[]) =>
    shadowGeometryOf(`quarry-build-${name}-shadow`, spots)

  // ① 场地：先放线，再夯场坪与基槽，最后落定位石、土堆、木料与绳圈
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
  for (let index = 0; index < 3; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.patch, index * PATCH_STAGGER),
        `patch-${index}`,
        (positions, colors) => pushQuarryGroundPatch(positions, colors, index),
        [],
      ),
    )
  }

  // ② 立架：帐篷骨架长起来；八根栏桩从左右两侧一根根插；待劈的大岩块落位
  bones.push(
    boneOf(
      TIMELINE.frame,
      'frame',
      (positions, colors) => pushTentFrame(positions, colors, TENT),
      [QUARRY_SHADOW.tent],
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
    boneOf(
      TIMELINE.boulder,
      'boulder',
      pushQuarryBoulderRock,
      [QUARRY_SHADOW.boulder],
    ),
  )

  // ③ 上件：横杆落上桩顶；方石逐块码成石垛、两块单石滚到栏边；撬棍与石板靠上；帆布卷与踏架送到
  for (const [enter, section, name] of [
    [TIMELINE.railsLeft, FENCE.sections[0]!, 'rails-left'],
    [TIMELINE.railsRight, FENCE.sections[1]!, 'rails-right'],
  ] as const) {
    bones.push(
      boneOf(
        enter,
        name,
        (positions, colors) => pushFenceRails(positions, colors, { ...FENCE, sections: [section] }),
        [],
      ),
    )
  }
  for (let index = 0; index < BLOCKS.length; index++) {
    const block = BLOCKS[index]!
    bones.push(
      boneOf(
        shifted(TIMELINE.block, index * BLOCK_STAGGER),
        `block-${index}`,
        (positions, colors) => pushHewnBlock(positions, colors, block, index),
        index === 0 ? [QUARRY_SHADOW.stack] : [],
      ),
    )
  }
  bones.push(boneOf(TIMELINE.crowbar, 'crowbar', pushCrowbar, []))
  bones.push(boneOf(TIMELINE.slab, 'slab', pushQuarrySlab, []))
  bones.push(
    boneOf(
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, ROLL_ANGLE, QUARRY_TENT),
      [{ ...ROLL_SPOT, radius: 0.16 }],
    ),
  )
  bones.push(
    boneOf(TIMELINE.scaffold, 'scaffold', pushScaffoldTrestle, [
      { x: SCAFFOLD.x, z: SCAFFOLD.z, radius: 0.22 },
    ]),
  )
  bones.push(boneOf(TIMELINE.scaffoldPlank, 'scaffold-plank', pushScaffoldPlank, []))

  // ④ 铺布：帆布卷摊开到帐篷脚下，再沿揭开线撑上骨架（骨架在线上让位）
  {
    const positions: number[] = []
    const colors: number[] = []
    const sway = pushTent(positions, colors, TENT, 'work3', QUARRY_TENT)
    const glowPositions: number[] = []
    const glowColors: number[] = []
    pushQuarryGlow(glowPositions, glowColors, sway)
    bones.push({
      kind: 'parts',
      parts: {
        body: buildingGeometryOf(
          positions,
          colors,
          'quarry-build-tent',
          tentSwayRanges(sway, TENT),
        ),
        shadow: shadowGeometry('tent', [QUARRY_SHADOW.tent]),
        doorGlow: buildingGeometryOf(glowPositions, glowColors, 'quarry-build-door-glow'),
      },
      enter: TIMELINE.tent,
    })
  }

  // ⑤ 落成：打楔搁锤、崩出石屑；碎石逐粒堆好、三片薄石片压上；三棵松错开种下
  bones.push(
    boneOf(
      TIMELINE.wedge,
      'boulder-wedges',
      pushQuarryBoulderWedges,
      [],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.hammer,
      'boulder-hammer',
      pushQuarryBoulderHammer,
      [],
    ),
  )
  bones.push(boneOf(TIMELINE.boulderChips, 'boulder-chips', pushQuarryBoulderChips, []))
  for (let index = 0; index < RUBBLE.length; index++) {
    const spot = RUBBLE[index]!
    bones.push(
      boneOf(
        shifted(TIMELINE.rubblePebble, index * RUBBLE_STAGGER),
        `rubble-${index}`,
        (positions, colors) => pushRubblePebble(positions, colors, spot),
        index === 0 ? [QUARRY_SHADOW.rubble] : [],
      ),
    )
  }
  bones.push(boneOf(TIMELINE.rubbleSlabs, 'rubble-slabs', pushRubbleSlabs, []))
  for (let index = 0; index < TREES.length; index++) {
    bones.push({
      kind: 'trees',
      trees: [TREES[index]!],
      enter: shifted(TIMELINE.tree, index * TREE_STAGGER),
    })
  }

  // 骨按进场时刻排序（同刻保持先后）；退场窗按进场倒序统一分配：建完停一拍，从最后进的件往回拆
  bones.sort((a, b) => a.enter.at - b.enter.at)
  const builtIndices: number[] = []
  bones.forEach((bone, index) => {
    if (bone.enter.at > 0 && bone.enter.at <= 1 && bone.enter.until === undefined) {
      builtIndices.push(index)
    }
  })
  const span = Math.max(1, builtIndices.length - 1)
  builtIndices.forEach((boneIndex, rank) => {
    const until = TEAR_LAST - (rank / span) * (TEAR_LAST - TEAR_FIRST)
    bones[boneIndex] = withUntil(bones[boneIndex]!, until)
  })
  return bones
}
