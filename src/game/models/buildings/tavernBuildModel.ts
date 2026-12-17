/**
 * 酒馆的施工动画：从地基到建成的施工骨架（素材页「酒馆施工」样张用）。
 *
 * 按真实施工分五拍（时间窗在 `TIMELINE`）：
 *   ① 场地（放线桩与绳 → 夯土场坪与基槽 → 定位石、土堆、木料、绳圈落放；
 *      桌凳、酒桶、酒坛与招牌脚下五片泥地错开踩出）
 *   ② 立架（主帐骨架 → 六根栏桩一根根插 → 招牌杆立桩 → 桌腿与横撑立起来）
 *   ③ 上件（两段栏横杆落上桩顶 → 桌面板与两条长凳落下 → 立桶带出酒嘴、横倒的酒桶、
 *      两只酒坛落位 → A 字酒牌架起 → 碎石一块块落位 → 帆布卷与施工踏架送到）
 *   ④ 铺布（奶白帆布从卷布落点铺开 → 揭开线往上升，布沿骨架撑起来）
 *   ⑤ 落成（踏架拆走、地基清场 → 桶底招牌挂上臂下 → 桌上酒局与两只木杯摆开 →
 *      三棵松错开种下）
 *
 * 建完停一拍，按进场倒序逐件退场，拆完正好接下一轮放线。
 * 揭开线（`BuildEnter.reveal`）与素材页同一机制：帆布在线下才画、骨架在线上才画。
 *
 * 位置、比例、配色与建成态同一份（`tavernStyle.ts`），件的画法在 `tavernModel.ts` ——
 * 这里只排顺序与时间窗；姿态插值在 `core/buildMotion.ts`，挂节点在 `render/assetScene.ts`。
 */
import { shifted, type BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { BASE_Y } from '@src/game/models/kit/palette'
import { pushBarrel } from '@src/game/models/kit/primitives'
import { pushFencePostAt, pushFenceRails } from '@src/game/models/kit/fence'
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
import {
  TAVERN_PATCHES,
  TAVERN_SHADOW,
  pushAFrameBrace,
  pushAFramePanel,
  pushMug,
  pushSignBoardHanging,
  pushSignPost,
  pushTableBench,
  pushTableFrame,
  pushTableTop,
  pushTableware,
  pushTapSpout,
  pushTavernPatch,
  pushTavernPebble,
  pushWineJar,
} from '@src/game/models/buildings/tavernModel'
import {
  A_FRAME,
  BARREL,
  BARREL_LYING,
  FENCE,
  JAR,
  JAR_SMALL,
  PEBBLES,
  SIGN,
  TABLE,
  TAP_MUG,
  TENT,
  TREES,
} from '@src/game/models/buildings/tavernStyle'
import {
  pushCanvasRoll,
  pushTentFrame,
  tentRadius,
} from '@src/game/models/parts/tentModel'
import { TENT_FABRIC } from '@src/game/models/parts/tentPalette'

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
/** 泥地斑 / 长凳 / 酒坛 / 酒牌板 / 碎石 / 松树的错帧 */
const POST_STAGGER = 0.01
const PATCH_STAGGER = 0.006
const BENCH_STAGGER = 0.012
const JAR_STAGGER = 0.012
const PANEL_STAGGER = 0.012
const PEBBLE_STAGGER = 0.005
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
  post: { kind: 'grow', at: 0.21, span: 0.05 },
  signPost: { kind: 'grow', at: 0.3, span: 0.07 },
  tableFrame: { kind: 'grow', at: 0.33, span: 0.06 },
  // ③ 上件
  railsLeft: { kind: 'fall', at: 0.43, span: 0.05, drop: 0.2, tilt: 0.12 },
  railsRight: { kind: 'fall', at: 0.45, span: 0.05, drop: 0.2, tilt: 0.12 },
  tableTop: { kind: 'fall', at: 0.47, span: 0.05, drop: 0.15, tilt: 0.1 },
  bench: { kind: 'fall', at: 0.5, span: 0.045, drop: 0.12 },
  barrel: { kind: 'fall', at: 0.53, span: 0.05, drop: 0.2 },
  barrelLying: { kind: 'fall', at: 0.555, span: 0.05, drop: 0.18, tilt: 0.2 },
  jar: { kind: 'fall', at: 0.575, span: 0.045, drop: 0.15 },
  aframePanel: { kind: 'fall', at: 0.6, span: 0.045, drop: 0.15 },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  pebble: { kind: 'fall', at: 0.615, span: 0.035, drop: 0.08 },
  aframeBrace: { kind: 'fall', at: 0.63, span: 0.04, drop: 0.1 },
  scaffold: { kind: 'fall', at: 0.635, span: 0.045, drop: 0.3, until: 0.87 },
  scaffoldPlank: { kind: 'fall', at: 0.65, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  // ④ 铺布
  tent: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT, reveal: 'below' },
  // ⑤ 落成
  signBoard: { kind: 'fall', at: 0.885, span: 0.05, drop: 0.18, tilt: 0.12 },
  tableware: { kind: 'fall', at: 0.905, span: 0.04, drop: 0.08, settle: 0 },
  tapMug: { kind: 'fall', at: 0.925, span: 0.035, drop: 0.06, settle: 0 },
  lyingMug: { kind: 'fall', at: 0.935, span: 0.035, drop: 0.06, settle: 0 },
  tree: { kind: 'grow', at: 0.95, span: 0.05 },
} as const satisfies Record<string, BuildEnter>

/** 建一座酒馆的施工骨架：骨按施工顺序排，位置都以格心为原点 */
export function buildTavernBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []
  const boneOf = skeletonBoneFactory('tavern-build')
  const shadowGeometry = (name: string, spots: readonly ShadowSpot[]) =>
    shadowGeometryOf(`tavern-build-${name}-shadow`, spots)
  const tentBone = tentCanvasBoneFactory('tavern-build')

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
  for (let index = 0; index < TAVERN_PATCHES.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.patch, index * PATCH_STAGGER),
        `patch-${index}`,
        (positions, colors) => pushTavernPatch(positions, colors, index),
        [],
      ),
    )
  }

  // ② 立架：主帐骨架长起来；六根栏桩一根根插；招牌杆立桩；桌腿与横撑立起来
  bones.push(
    boneOf(
      TIMELINE.frame,
      'frame',
      (positions, colors) => pushTentFrame(positions, colors, TENT),
      [TAVERN_SHADOW.tent],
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
  bones.push(boneOf(TIMELINE.signPost, 'sign-post', (positions, colors) => pushSignPost(positions, colors, SIGN), [TAVERN_SHADOW.sign]))
  bones.push(boneOf(TIMELINE.tableFrame, 'table-frame', (positions, colors) => pushTableFrame(positions, colors, TABLE), [TAVERN_SHADOW.table]))

  // ③ 上件：横杆落上桩顶；桌面板与长凳、酒桶与酒坛、酒牌与碎石错开落位；帆布卷与踏架送到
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
  bones.push(boneOf(TIMELINE.tableTop, 'table-top', (positions, colors) => pushTableTop(positions, colors, TABLE), []))
  for (const side of [-1, 1] as const) {
    bones.push(
      boneOf(
        shifted(TIMELINE.bench, (side > 0 ? 1 : 0) * BENCH_STAGGER),
        `bench-${side > 0 ? 'right' : 'left'}`,
        (positions, colors) => pushTableBench(positions, colors, TABLE, side),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.barrel,
      'barrel',
      (positions, colors) => {
        pushBarrel(positions, colors, BARREL)
        pushTapSpout(positions, colors)
      },
      [TAVERN_SHADOW.barrel],
    ),
  )
  bones.push(
    boneOf(TIMELINE.barrelLying, 'barrel-lying', (positions, colors) => pushBarrel(positions, colors, BARREL_LYING), [TAVERN_SHADOW.lying]),
  )
  for (const [index, spot] of [JAR, JAR_SMALL].entries()) {
    bones.push(
      boneOf(
        shifted(TIMELINE.jar, index * JAR_STAGGER),
        `jar-${index}`,
        (positions, colors) => pushWineJar(positions, colors, spot, index === 0 ? 1 : 0.62),
        index === 0 ? [TAVERN_SHADOW.jar] : [],
      ),
    )
  }
  for (const side of [-1, 1] as const) {
    bones.push(
      boneOf(
        shifted(TIMELINE.aframePanel, (side > 0 ? 1 : 0) * PANEL_STAGGER),
        `aframe-panel-${side > 0 ? 'right' : 'left'}`,
        (positions, colors) => pushAFramePanel(positions, colors, A_FRAME, side),
        side < 0 ? [TAVERN_SHADOW.aframe] : [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, ROLL_ANGLE, TENT_FABRIC),
      [{ ...ROLL_SPOT, radius: 0.16 }],
    ),
  )
  for (let index = 0; index < PEBBLES.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.pebble, index * PEBBLE_STAGGER),
        `pebble-${index}`,
        (positions, colors) => pushTavernPebble(positions, colors, index),
        [],
      ),
    )
  }
  bones.push(boneOf(TIMELINE.aframeBrace, 'aframe-brace', (positions, colors) => pushAFrameBrace(positions, colors, A_FRAME), []))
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
      (positions, colors) => pushScaffoldPlank(positions, colors, SCAFFOLD, { x: SCAFFOLD.x + 0.12, z: SCAFFOLD.z - 0.18 }),
      [],
    ),
  )

  // ④ 铺布：帆布卷摊开到帐篷脚下，再沿揭开线撑上骨架（骨架在线上让位）
  bones.push(tentBone(TIMELINE.tent, 'tent', TENT, 'living', TENT_FABRIC, [TAVERN_SHADOW.tent]))

  // ⑤ 落成：桶底招牌挂上臂下；桌上酒局与两只木杯摆开；三棵松错开种下
  bones.push(
    boneOf(
      TIMELINE.signBoard,
      'sign-board',
      (positions, colors) => pushSignBoardHanging(positions, colors, SIGN),
      [],
    ),
  )
  bones.push(boneOf(TIMELINE.tableware, 'tableware', (positions, colors) => pushTableware(positions, colors, TABLE), []))
  bones.push(
    boneOf(
      TIMELINE.tapMug,
      'tap-mug',
      (positions, colors) => pushMug(positions, colors, TAP_MUG.x, TAP_MUG.z, BASE_Y, 2.6),
      [],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.lyingMug,
      'lying-mug',
      (positions, colors) => pushMug(positions, colors, BARREL_LYING.x, BARREL_LYING.z, BASE_Y + 2 * BARREL_LYING.radius, 1.4),
      [],
    ),
  )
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
