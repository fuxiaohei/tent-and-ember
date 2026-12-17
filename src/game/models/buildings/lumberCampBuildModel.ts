/**
 * 伐木场的施工动画：从地基到建成的施工骨架（素材页「伐木场施工」样张用）。
 *
 * 按真实施工分五拍（时间窗在 `TIMELINE`）：
 *   ① 场地（放线桩与绳 → 夯土场坪 → 定位石、土堆、木料、绳圈落放；边上的树桩长出来）
 *   ② 立架（帐篷骨架 → 栏桩一根根插 → 锯木架两组 X 架立起来）
 *   ③ 上件（栏横杆落上桩顶 → 原木抬上架子、框锯搭上、板堆一层层码、原木垛一排排码 → 帆布卷与踏架送到）
 *   ④ 铺布（布从帆布卷的落点铺开 → 揭开线往上升，布沿骨架撑起来）
 *   ⑤ 落成（踏架拆走、工地清场 → 泥地斑、锯末与木屑铺上 → 石头、斧头、劈柴、刚锯下的一截落位 → 种下三棵松）
 *
 * 建完停一拍，按进场倒序逐件退场，拆完正好接下一轮放线。
 * 揭开线（`BuildEnter.reveal`）与素材页同一机制：帆布在线下才画、骨架在线上才画。
 *
 * 位置、比例、配色与建成态同一份（`lumberCampStyle.ts`），件的画法在各自的模型文件里 ——
 * 这里只排顺序与时间窗；姿态插值在 `core/buildMotion.ts`，挂节点在 `render/assetScene.ts`。
 */
import type { BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { BASE_Y, GLOW_Y, PALETTE } from '@src/game/models/kit/palette'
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
  LUMBER_SHADOW,
  pushAxe,
  pushChips,
  pushCutLog,
  pushFenceRag,
  pushLumberRock,
  pushLumberStackRow,
  pushLumberStump,
  pushSawmillDust,
  pushSplitWood,
  pushYardDirt,
} from '@src/game/models/buildings/lumberCampModel'
import {
  FENCE,
  GROUND,
  LOG_STACK,
  LUMBER_TENT,
  ROCKS,
  SAWMILL,
  STUMPS,
  TENT,
  TREES,
} from '@src/game/models/buildings/lumberCampStyle'
import {
  SAWMILL_FRAME_COUNT,
  SAWMILL_PLANK_LAYERS,
  pushFrameSaw,
  pushPlankLayer,
  pushSawbuckFrame,
  pushSawmillLog,
} from '@src/game/models/parts/sawmillModel'
import {
  pushCanvasRoll,
  pushTent,
  pushTentFrame,
  pushTentGlow,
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
/** 圆栏的桩数：插桩与拆场按这个顺序排队 */
const POST_COUNT = FENCE.sections.reduce((total, section) => total + section.posts, 0)

/** 错帧：栏桩 / 树桩 / 泥地斑 / 板层 / 原木垛排 / 石头 / 松树各隔多久 */
const POST_STAGGER = 0.009
const SAWBUCK_STAGGER = 0.025
const STUMP_STAGGER = 0.006
const PLANK_STAGGER = 0.007
const STACK_STAGGER = 0.012
const DIRT_STAGGER = 0.006
const ROCK_STAGGER = 0.006
const TREE_STAGGER = 0.007
/** 栏桩进场与退场的错帧 */
const POST_AT = 0.215
const POST_SPAN = 0.05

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
  stump: { kind: 'grow', at: 0.095, span: 0.04 },
  // ② 立架
  frame: { kind: 'grow', at: 0.18, span: 0.11, reveal: 'above' },
  sawbuck: { kind: 'grow', at: 0.31, span: 0.075 },
  // ③ 上件
  railsLeft: { kind: 'fall', at: 0.44, span: 0.05, drop: 0.2, tilt: 0.12 },
  railsRight: { kind: 'fall', at: 0.46, span: 0.05, drop: 0.2, tilt: 0.12 },
  sawmillLog: { kind: 'fall', at: 0.46, span: 0.045, drop: 0.22, tilt: 0.08 },
  frameSaw: { kind: 'fall', at: 0.485, span: 0.045, drop: 0.18, tilt: 0.12 },
  plank: { kind: 'fall', at: 0.51, span: 0.04, drop: 0.12, tilt: 0.05 },
  stackRow: { kind: 'fall', at: 0.56, span: 0.045, drop: 0.22, tilt: 0.08 },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.87 },
  scaffoldPlank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  // ④ 铺布
  tent: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT, reveal: 'below' },
  // ⑤ 落成
  dirt: { kind: 'pop', at: 0.88, span: 0.035 },
  dust: { kind: 'pop', at: 0.895, span: 0.035 },
  chips: { kind: 'fall', at: 0.905, span: 0.04, drop: 0.07 },
  rock: { kind: 'fall', at: 0.89, span: 0.04, drop: 0.12 },
  fenceRag: { kind: 'fall', at: 0.91, span: 0.04, drop: 0.1, tilt: 0.2 },
  axe: { kind: 'fall', at: 0.915, span: 0.04, drop: 0.16, tilt: 0.3 },
  splitWood: { kind: 'fall', at: 0.925, span: 0.04, drop: 0.15, tilt: 0.1 },
  cutLog: { kind: 'fall', at: 0.935, span: 0.04, drop: 0.14, tilt: 0.12 },
  tree: { kind: 'grow', at: 0.93, span: 0.05 },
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

/** 建一座伐木场的施工骨架：骨按施工顺序排，位置都以格心为原点 */
export function buildLumberCampBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []
  const boneOf = skeletonBoneFactory('lumber-camp-build')
  const shadowGeometry = (name: string, spots: readonly ShadowSpot[]) =>
    shadowGeometryOf(`lumber-camp-build-${name}-shadow`, spots)

  // ① 场地：先放线，再夯场坪与基槽，最后落定位石、土堆、木料与绳圈；边上的树桩留着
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
  for (let index = 0; index < STUMPS.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.stump, index * STUMP_STAGGER),
        `stump-${index}`,
        (positions, colors) => pushLumberStump(positions, colors, index),
        [],
      ),
    )
  }

  // ② 立架：帐篷骨架长起来；栏桩一根根插；锯木架两组 X 架先后立起
  bones.push(
    boneOf(
      TIMELINE.frame,
      'frame',
      (positions, colors) => pushTentFrame(positions, colors, TENT),
      [LUMBER_SHADOW.tent],
    ),
  )
  for (let index = 0; index < POST_COUNT; index++) {
    bones.push(
      boneOf(
        { kind: 'grow', at: POST_AT + index * POST_STAGGER, span: POST_SPAN },
        `fence-post-${index}`,
        (positions, colors) => pushFencePostAt(positions, colors, FENCE, index),
        [],
      ),
    )
  }
  for (let index = 0; index < SAWMILL_FRAME_COUNT; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.sawbuck, index * SAWBUCK_STAGGER),
        `sawbuck-${index}`,
        (positions, colors) => pushSawbuckFrame(positions, colors, SAWMILL, index),
        index === 0 ? LUMBER_SHADOW.sawmill : [],
      ),
    )
  }

  // ③ 上件：横杆落上桩顶，原木抬上架子、框锯搭上、板堆一层层码、原木垛一排排码；帆布卷与踏架送到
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
  bones.push(
    boneOf(
      TIMELINE.sawmillLog,
      'sawmill-log',
      (positions, colors) => pushSawmillLog(positions, colors, SAWMILL),
      [],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.frameSaw,
      'frame-saw',
      (positions, colors) => pushFrameSaw(positions, colors, SAWMILL),
      [],
    ),
  )
  for (let layer = 0; layer < SAWMILL_PLANK_LAYERS; layer++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.plank, layer * PLANK_STAGGER),
        `plank-${layer}`,
        (positions, colors) => pushPlankLayer(positions, colors, SAWMILL, layer),
        [],
      ),
    )
  }
  for (let row = 0; row < LOG_STACK.rows.length; row++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.stackRow, row * STACK_STAGGER),
        `log-stack-${row}`,
        (positions, colors) => pushLumberStackRow(positions, colors, row),
        row === 0 ? [LUMBER_SHADOW.logStack] : [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, ROLL_ANGLE, LUMBER_TENT),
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
    const sway = pushTent(positions, colors, TENT, 'work1', LUMBER_TENT)
    const glowPositions: number[] = []
    const glowColors: number[] = []
    pushTentGlow(glowPositions, glowColors, TENT, sway, { floorY: GLOW_Y })
    bones.push({
      kind: 'parts',
      parts: {
        body: buildingGeometryOf(
          positions,
          colors,
          'lumber-camp-build-tent',
          tentSwayRanges(sway, TENT),
        ),
        shadow: shadowGeometry('tent', [LUMBER_SHADOW.tent]),
        doorGlow: buildingGeometryOf(glowPositions, glowColors, 'lumber-camp-build-door-glow'),
      },
      enter: TIMELINE.tent,
    })
  }

  // ⑤ 落成：清场后铺上院里的泥地斑、锯末与木屑；石头、赤陶布、斧头、劈柴、刚锯下的一截落位；种下三棵松
  for (let index = 0; index < GROUND.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.dirt, index * DIRT_STAGGER),
        `dirt-${index}`,
        (positions, colors) => pushYardDirt(positions, colors, index),
        [],
      ),
    )
  }
  bones.push(boneOf(TIMELINE.dust, 'sawdust', pushSawmillDust, []))
  bones.push(boneOf(TIMELINE.chips, 'chips', pushChips, []))
  for (let index = 0; index < ROCKS.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.rock, index * ROCK_STAGGER),
        `rock-${index}`,
        (positions, colors) => pushLumberRock(positions, colors, index),
        [],
      ),
    )
  }
  bones.push(boneOf(TIMELINE.fenceRag, 'fence-rag', pushFenceRag, []))
  const axeStump = STUMPS[1]!
  bones.push(
    boneOf(
      TIMELINE.axe,
      'axe',
      (positions, colors) => pushAxe(positions, colors, axeStump.x, axeStump.z, BASE_Y + axeStump.height),
      [],
    ),
  )
  bones.push(boneOf(TIMELINE.splitWood, 'split-wood', pushSplitWood, []))
  bones.push(boneOf(TIMELINE.cutLog, 'cut-log', pushCutLog, []))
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
