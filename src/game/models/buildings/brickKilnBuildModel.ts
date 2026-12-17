/**
 * 砖窑的施工动画：从地基到建成的施工骨架（素材页「砖窑施工」样张用）。
 *
 * 按真实施工分五拍（时间窗在 `TIMELINE`）：
 *   ① 场地（放线桩与绳 → 夯土场坪与基槽 → 定位石、土堆、木料、绳圈落放；
 *      家当脚下六片泥地错开踩出）
 *   ② 立架（窑身长起来 → 帐篷骨架 → 八根栏桩一根根插 → 穹顶落上窑顶）
 *   ③ 上件（两道砖缝箍带错开落下 → 两段栏横杆落上桩顶 → 窑口砌立砖、烟道口收口 →
 *      砖坯一行行摊开、砖垛的砖一块块码 → 柴堆码上、泥堆与水桶落位 →
 *      帆布卷与施工踏架送到帐篷脚边）
 *   ④ 铺布（砖红裙边的帆布从卷布落点铺开 → 揭开线往上升，布沿骨架撑起来）
 *   ⑤ 落成（踏架拆走、地基清场 → 膛里点火：余烬、火苗与膛口光池一起起来 →
 *      三棵松错开种下）
 *
 * 建完停一拍，按进场倒序逐件退场，拆完正好接下一轮放线。
 * 揭开线（`BuildEnter.reveal`）与素材页同一机制：帆布在线下才画、骨架在线上才画。
 *
 * 位置、比例、配色与建成态同一份（`brickKilnStyle.ts`），件的画法在各自的模型文件里 ——
 * 这里只排顺序与时间窗；姿态插值在 `core/buildMotion.ts`，挂节点在 `render/assetScene.ts`。
 */
import { shifted, type BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { pushFencePostAt, pushFenceRails } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import {
  pushScaffoldPlank,
  pushScaffoldTrestle,
  skeletonBoneFactory,
  shadowGeometryOf,
  tentCanvasBoneFactory,
  withUntil,
  type ShadowSpot,
} from '@src/game/models/buildings/buildSkeletonKit'
import { buildFoundationStages } from '@src/game/models/buildings/foundationModel'
import { flameGeometryOf, pushFlame } from '@src/game/models/parts/fire'
import {
  BRICK_KILN_SHADOW,
  STACK_BRICKS,
  brickKilnFlameAt,
  pushBrickKilnGlow,
  pushBrickKilnGroundPatch,
  pushKilnBand,
  pushKilnDome,
  pushKilnDrum,
  pushKilnEmbers,
  pushKilnFlue,
  pushKilnMouth,
  pushLogsBase,
  pushLogsTop,
  pushMudHeap,
  pushRawRow,
  pushStackBrick,
  pushWaterBarrel,
} from '@src/game/models/buildings/brickKilnModel'
import {
  BRICK_KILN_TENT,
  FENCE,
  RAW_ROWS,
  STACKS,
  TENT,
  TREES,
} from '@src/game/models/buildings/brickKilnStyle'
import {
  pushCanvasRoll,
  pushTentFrame,
  tentRadius,
} from '@src/game/models/parts/tentModel'

/** 帆布卷搁在帐篷脚边的角度（弧度）：与工地态同一处 */
const ROLL_ANGLE = 0.35
/** 帆布卷的落点：铺开的布就从这儿往帐篷的位置展开 */
const ROLL_SPOT = {
  x: TENT.x + Math.cos(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
  z: TENT.z + Math.sin(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
}
/** 施工踏架（马凳 + 跳板）搁在帐篷前：铺布时垫脚，布撑完拆走 */
const SCAFFOLD = { x: TENT.x - 0.12, z: TENT.z + 0.34 } as const
/** 栏桩数：插桩与拆场按这个顺序排队 */
const POST_COUNT = FENCE.sections.reduce((total, section) => total + section.posts, 0)
/** 第二垛砖在 `STACK_BRICKS` 里的起手序号：各垛头一块压自己的影子 */
const STACK_SPLIT = STACKS[0]!.courses * 3
/** 错帧：泥地斑 / 栏桩 / 箍带 / 砖坯行 / 砖垛的砖 / 松树各隔多久 */
const PATCH_STAGGER = 0.006
const POST_STAGGER = 0.01
const BAND_STAGGER = 0.012
const ROW_STAGGER = 0.01
const BRICK_STAGGER = 0.0035
const TREE_STAGGER = 0.007

/** 拆场：按进场倒序逐件收回，全部落在 `1 + TEAR_DOWN` 内 */
const TEAR_FIRST = 1.012
const TEAR_LAST = 1.128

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
  drum: { kind: 'grow', at: 0.18, span: 0.12 },
  post: { kind: 'grow', at: 0.21, span: 0.05 },
  dome: { kind: 'fall', at: 0.31, span: 0.07, drop: 0.18, tilt: 0.06 },
  // ③ 上件
  band: { kind: 'fall', at: 0.44, span: 0.045, drop: 0.12, tilt: 0.08 },
  railsLeft: { kind: 'fall', at: 0.455, span: 0.05, drop: 0.2, tilt: 0.12 },
  railsRight: { kind: 'fall', at: 0.475, span: 0.05, drop: 0.2, tilt: 0.12 },
  mouth: { kind: 'fall', at: 0.5, span: 0.045, drop: 0.12, tilt: 0.08 },
  flue: { kind: 'fall', at: 0.52, span: 0.04, drop: 0.12 },
  rawRow: { kind: 'fall', at: 0.53, span: 0.045, drop: 0.1, tilt: 0.05 },
  stackBrick: { kind: 'fall', at: 0.55, span: 0.035, drop: 0.12 },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  logsBase: { kind: 'fall', at: 0.615, span: 0.04, drop: 0.15, tilt: 0.12 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.87 },
  logsTop: { kind: 'fall', at: 0.63, span: 0.04, drop: 0.15, tilt: 0.12 },
  scaffoldPlank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  mud: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.12 },
  barrel: { kind: 'fall', at: 0.66, span: 0.04, drop: 0.12 },
  // ④ 铺布
  tent: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT, reveal: 'below' },
  // ⑤ 落成
  fire: { kind: 'pop', at: 0.885, span: 0.05 },
  tree: { kind: 'grow', at: 0.91, span: 0.05 },
} as const satisfies Record<string, BuildEnter>

/** 建一座砖窑的施工骨架：骨按施工顺序排，位置都以格心为原点 */
export function buildBrickKilnBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []
  const boneOf = skeletonBoneFactory('brick-kiln-build')
  const shadowGeometry = (name: string, spots: readonly ShadowSpot[]) =>
    shadowGeometryOf(`brick-kiln-build-${name}-shadow`, spots)
  const tentBone = tentCanvasBoneFactory('brick-kiln-build')

  // ① 场地：先放线，再夯场坪与基槽，最后落定位石、土堆、木料与绳圈；家当脚下先踩出泥地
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
  for (let index = 0; index < 6; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.patch, index * PATCH_STAGGER),
        `patch-${index}`,
        (positions, colors) => pushBrickKilnGroundPatch(positions, colors, index),
        [],
      ),
    )
  }

  // ② 立架：窑身长起来；帐篷骨架长起来；八根栏桩一根根插；穹顶落上窑顶
  bones.push(
    boneOf(
      TIMELINE.drum,
      'kiln-drum',
      pushKilnDrum,
      [BRICK_KILN_SHADOW.kiln],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.frame,
      'frame',
      (positions, colors) => pushTentFrame(positions, colors, TENT),
      [BRICK_KILN_SHADOW.tent],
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
  bones.push(boneOf(TIMELINE.dome, 'kiln-dome', pushKilnDome, []))

  // ③ 上件：箍带、横杆落上；窑口与烟道口收口；砖坯摊开、砖垛码起来；柴、泥、水桶落位；
  //    帆布卷与踏架送到
  for (const tier of [0, 1] as const) {
    bones.push(
      boneOf(
        shifted(TIMELINE.band, tier * BAND_STAGGER),
        `kiln-band-${tier}`,
        (positions, colors) => pushKilnBand(positions, colors, tier),
        [],
      ),
    )
  }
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
  bones.push(boneOf(TIMELINE.mouth, 'kiln-mouth', pushKilnMouth, []))
  bones.push(boneOf(TIMELINE.flue, 'kiln-flue', pushKilnFlue, []))
  for (let row = 0; row < RAW_ROWS.length; row++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.rawRow, row * ROW_STAGGER),
        `raw-row-${row}`,
        (positions, colors) => pushRawRow(positions, colors, row),
        [],
      ),
    )
  }
  for (const piece of STACK_BRICKS) {
    bones.push(
      boneOf(
        shifted(TIMELINE.stackBrick, piece.index * BRICK_STAGGER),
        `stack-brick-${piece.index}`,
        (positions, colors) => pushStackBrick(positions, colors, piece),
        piece.index === 0
          ? [BRICK_KILN_SHADOW.stack0]
          : piece.index === STACK_SPLIT
            ? [BRICK_KILN_SHADOW.stack1]
            : [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.logsBase,
      'logs-base',
      pushLogsBase,
      [BRICK_KILN_SHADOW.logs],
    ),
  )
  bones.push(boneOf(TIMELINE.logsTop, 'logs-top', pushLogsTop, []))
  bones.push(boneOf(TIMELINE.mud, 'mud', pushMudHeap, [BRICK_KILN_SHADOW.mud]))
  bones.push(boneOf(TIMELINE.barrel, 'barrel', pushWaterBarrel, [BRICK_KILN_SHADOW.barrel]))
  bones.push(
    boneOf(
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, ROLL_ANGLE, BRICK_KILN_TENT),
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

  // ④ 铺布：帆布卷摊开到帐篷脚下，再沿揭开线撑上骨架（骨架在线上让位）
  bones.push(
    tentBone(TIMELINE.tent, 'tent', TENT, 'work3', BRICK_KILN_TENT, [BRICK_KILN_SHADOW.tent]),
  )

  // ⑤ 落成：膛里点火（余烬、火苗与膛口光池一起起来）；三棵松错开种下
  {
    const positions: number[] = []
    const colors: number[] = []
    pushKilnEmbers(positions, colors)
    const flamePositions: number[] = []
    const flameHeights: number[] = []
    const flameCores: number[] = []
    pushFlame(flamePositions, flameHeights, flameCores)
    const glowPositions: number[] = []
    const glowColors: number[] = []
    pushBrickKilnGlow(glowPositions, glowColors)
    bones.push({
      kind: 'parts',
      parts: {
        body: buildingGeometryOf(positions, colors, 'brick-kiln-build-fire', []),
        shadow: shadowGeometry('fire', []),
        flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'brick-kiln-build-flame'),
        flameAt: brickKilnFlameAt(),
        glow: buildingGeometryOf(glowPositions, glowColors, 'brick-kiln-build-glow'),
      },
      enter: TIMELINE.fire,
    })
  }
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
