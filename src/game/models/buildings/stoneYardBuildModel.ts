/**
 * 石料场（采石场升级）的扩建动画：从建好的采石场扩成两格石料场的施工骨架
 * （素材页「石料场扩建」样张用）。
 *
 * 起手就是建成的采石场 —— 主格的帐篷、木栏、石垛、岩块、碎石与树全部保留，升级按真实工序分五拍：
 *   ① 放线备料（新院沿栏线插放线桩拉绳 → 修栏与搭跳板的木料送到 → 院里踩实的泥地斑铺开）
 *   ② 立架（院栏桩沿折线一根根插 → 石坑三圈工作面逐层下挖 → 劈石台的案石立起）
 *   ③ 上件（院栏横杆落下 → 坑沿围石与坑壁台阶一块块落 → 跳板搭上 → 方石逐块码成石垛 →
 *      劈石台上搁锤、打楔、摆开薄石 → 主帐的帆布卷与踏架送到）
 *   ④ 铺布（旧灰白主帐在换布起手时退场 → 新主帐骨架立起，深一档灰的帆布从卷布落点铺开、
 *      沿揭开线撑上骨架）
 *   ⑤ 落成（踏架与放线木料清场 → 院里的石渣撒开 → 两棵院树按长势种下）
 *
 * 建完停一拍，拆场把新院与换上的主帐帆布按进场**倒序**收回；最后旧灰白主帐原地长回来
 * —— 循环闭合回到起手的采石场。
 * 揭开线（`BuildEnter.reveal`）与素材页同一机制：帆布在线下才画、骨架在线上才画。
 *
 * 位置、比例、配色与建成态同一份（`stoneYardStyle.ts` / `quarryStyle.ts`），
 * 件的画法在各自的模型文件里 —— 这里只排顺序与时间窗。
 */
import type { BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { BASE_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushCone, pushLog } from '@src/game/models/kit/primitives'
import { fenceLinePosts, pushFenceLinePost, pushFenceLineRails } from '@src/game/models/kit/fence'
import { buildingGeometryOf, localFrame } from '@src/game/models/kit/geometry'
import {
  skeletonBoneFactory,
  shadowGeometryOf,
  type ShadowSpot,
} from '@src/game/models/buildings/buildSkeletonKit'
import {
  QUARRY_SHADOW,
  pushQuarryGlow,
  pushQuarryYard,
} from '@src/game/models/buildings/quarryModel'
import {
  QUARRY_TENT,
  TENT,
  TREES as QUARRY_TREES,
} from '@src/game/models/buildings/quarryStyle'
import {
  ANNEX_X,
  DEBRIS,
  LEDGES,
  PIT_RIM,
  PIT_TREES,
  STACK,
  STONE_YARD_TENT,
  YARD_GROUND,
} from '@src/game/models/buildings/stoneYardStyle'
import { YARD_FENCE } from '@src/game/models/buildings/timberCampStyle'
import {
  STONE_YARD_SHADOW,
  pushPitLayer,
  pushPitLedge,
  pushPitRimStone,
  pushRamp,
  pushSplitBase,
  pushSplitHammer,
  pushSplitSlabs,
  pushSplitWedges,
  pushStoneYardBlock,
  pushYardDebris,
  pushYardGroundPatch,
} from '@src/game/models/buildings/stoneYardModel'
import {
  pushCanvasRoll,
  pushTent,
  pushTentFrame,
  tentRadius,
  tentSwayRanges,
} from '@src/game/models/parts/tentModel'
import type { TentFabric } from '@src/game/models/parts/tentPalette'

const C = PALETTE

/** 起手就在、扩建全程不动的件：窗开在 0、零时长落定 */
const STATIC: BuildEnter = { kind: 'grow', at: 0, span: 0 }
/** 起手就有、开工后换走的旧件：零时长落定，到 `until` 硬切退场 */
const OLD_PRESENT = (until: number): BuildEnter => ({ kind: 'grow', at: 0, span: 0, until })

/** 帆布卷搁在帐篷脚边的角度（弧度）：与采石场施工同一处 */
const ROLL_ANGLE = 0.35
/** 帆布卷的落点：铺开的布就从这儿往帐篷的位置展开 */
const ROLL_SPOT = {
  x: TENT.x + Math.cos(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
  z: TENT.z + Math.sin(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
}
/** 施工踏架（马凳 + 跳板）搁在帐篷左前：换布时垫脚，布撑完拆走 */
const SCAFFOLD = { x: TENT.x - 0.19, z: TENT.z + 0.39 } as const
/** 修栏与搭跳板的木料码在院子入口内侧：开工送到，落成前清走 */
const KIT_SPOT = { x: ANNEX_X - 0.56, z: -0.02, yaw: 0.25 } as const
/** 新院栏桩总数：插桩与拆场按这个顺序排队 */
const YARD_POST_TOTAL = fenceLinePosts(YARD_FENCE).length

/** 错帧：栏桩 / 泥地斑 / 石坑圈层 / 围石 / 台阶 / 方石 / 石渣 / 院树各隔多久 */
const POST_STAGGER = 0.009
const DIRT_STAGGER = 0.006
const PIT_LAYER_STAGGER = 0.015
const RIM_STAGGER = 0.006
const LEDGE_STAGGER = 0.012
const BLOCK_STAGGER = 0.007
const DEBRIS_STAGGER = 0.004
const TREE_STAGGER = 0.012
const RIM_SPAN = 0.04
const DEBRIS_SPAN = 0.035

/** 拆场：新院与换上的主帐按进场倒序收回；旧灰白主帐在最后长回来 */
const TEAR_FIRST = 1.012
const TEAR_LAST = 1.112
const RESTORE_AT = 1.116
const RESTORE_SPAN = 0.015

const boneOf = skeletonBoneFactory('stone-yard-build')
const shadowGeometry = (name: string, spots: readonly ShadowSpot[]) =>
  shadowGeometryOf(`stone-yard-build-${name}-shadow`, spots)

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
 * 工地件的 `until` 落在清场拍；拆场段（1 之后）的 `until` 在最后统一按进场倒序分配。
 */
const TIMELINE = {
  // ① 放线备料
  layout: { kind: 'grow', at: 0.04, span: 0.06, until: 0.88 },
  kit: { kind: 'fall', at: 0.07, span: 0.06, drop: 0.25, tilt: 0.1, until: 0.9 },
  dirt: { kind: 'pop', at: 0.09, span: 0.035 },
  // ② 立架
  post: { kind: 'grow', at: 0.2, span: 0.05 },
  pitLayer: { kind: 'pop', at: 0.29, span: 0.05 },
  splitBase: { kind: 'grow', at: 0.31, span: 0.08 },
  // ③ 上件
  rails: { kind: 'fall', at: 0.44, span: 0.05, drop: 0.2, tilt: 0.12 },
  rimStone: { kind: 'fall', at: 0.445, span: RIM_SPAN, drop: 0.1 },
  ledge: { kind: 'fall', at: 0.455, span: 0.04, drop: 0.08 },
  ramp: { kind: 'fall', at: 0.46, span: 0.045, drop: 0.15, tilt: 0.15 },
  block: { kind: 'fall', at: 0.49, span: 0.04, drop: 0.12, tilt: 0.05 },
  splitHammer: { kind: 'fall', at: 0.54, span: 0.04, drop: 0.08, tilt: 0.2 },
  splitWedges: { kind: 'fall', at: 0.55, span: 0.04, drop: 0.06, tilt: 0.1 },
  splitSlabs: { kind: 'fall', at: 0.56, span: 0.04, drop: 0.07, tilt: 0.1 },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.87 },
  scaffoldPlank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  // ④ 铺布：主帐原位换深一档的灰布（旧帐在换布起手时退场）
  frame: { kind: 'grow', at: 0.68, span: 0.08, reveal: 'above' },
  tent: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT, reveal: 'below' },
  // ⑤ 落成
  debris: { kind: 'fall', at: 0.88, span: DEBRIS_SPAN, drop: 0.06 },
  tree: { kind: 'grow', at: 0.91, span: 0.05 },
} as const satisfies Record<string, BuildEnter>

/** 放线：新院栏线转折点各插一根小木桩、桩间拉一道细绳 */
function pushLayoutStakes(positions: number[], colors: number[]): void {
  for (const [index, peg] of YARD_FENCE.points.entries()) {
    pushBeam(
      positions,
      colors,
      [peg.x, BASE_Y * 0.5, peg.z],
      [peg.x, BASE_Y + 0.14, peg.z],
      0.012,
      index % 2 === 0 ? C.wood : C.woodLight,
      5,
      C.endGrain,
    )
    pushCone(positions, colors, peg.x, peg.z, 0.014, BASE_Y + 0.135, 0.018, 5, C.endGrain)
  }
  for (let index = 0; index < YARD_FENCE.points.length - 1; index++) {
    const from = YARD_FENCE.points[index]!
    const to = YARD_FENCE.points[index + 1]!
    pushBeam(
      positions,
      colors,
      [from.x, BASE_Y + 0.1, from.z],
      [to.x, BASE_Y + 0.1, to.z],
      0.005,
      C.rope,
      4,
    )
  }
}

/** 修栏与搭跳板的木料：三根原木码成两层，搁在院子入口内侧 */
function pushTimberStack(positions: number[], colors: number[]): void {
  const at = localFrame(KIT_SPOT.x, KIT_SPOT.z, KIT_SPOT.yaw)
  for (const [across, lift] of [
    [-0.045, 0],
    [0.045, 0],
    [0, 0.048],
  ] as const) {
    const [fromX, fromZ] = at(-0.18, across)
    const [toX, toZ] = at(0.18, across)
    pushLog(
      positions,
      colors,
      [fromX, BASE_Y + 0.026 + lift, fromZ],
      [toX, BASE_Y + 0.026 + lift, toZ],
      0.026,
      7,
      across === 0 ? C.bark : C.woodLight,
      false,
    )
  }
}

/** 施工踏架的马凳：两条 A 字腿顶一根横杠 —— 换布时垫脚，布撑完拆走 */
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

/** 主帐的整顶帆布骨：本体（吃风区间）、脚下软阴影与门洞暖光 */
function tentPartsBone(enter: BuildEnter, name: string, fabric: TentFabric): BuildBone {
  const positions: number[] = []
  const colors: number[] = []
  const sway = pushTent(positions, colors, TENT, 'work3', fabric)
  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushQuarryGlow(glowPositions, glowColors, sway)
  return {
    kind: 'parts',
    parts: {
      body: buildingGeometryOf(
        positions,
        colors,
        `stone-yard-build-${name}`,
        tentSwayRanges(sway, TENT),
      ),
      shadow: shadowGeometry(name, [QUARRY_SHADOW.tent]),
      doorGlow: buildingGeometryOf(glowPositions, glowColors, `stone-yard-build-${name}-door-glow`),
    },
    enter,
  }
}

/** 建石料场的扩建骨架：骨按扩建顺序排，位置都以主格格心为原点（新院在 ANNEX_X） */
export function buildStoneYardBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []

  // —— 起手就有的建成采石场：主格除帐篷外的家当、旧灰白主帐、三棵主格松树，全程不动 ——
  bones.push(
    boneOf(STATIC, 'main-quarry', pushQuarryYard, [
      QUARRY_SHADOW.stack,
      QUARRY_SHADOW.boulder,
      QUARRY_SHADOW.rubble,
    ]),
  )
  bones.push(tentPartsBone(OLD_PRESENT(TIMELINE.tent.at), 'old-tent', QUARRY_TENT))
  bones.push({ kind: 'trees', trees: QUARRY_TREES, enter: STATIC })

  // ① 放线备料：新院沿栏线放线桩拉绳、木料送到，院里的泥地斑一块块铺开
  bones.push(boneOf(TIMELINE.layout, 'layout', pushLayoutStakes, []))
  bones.push(boneOf(TIMELINE.kit, 'kit', pushTimberStack, [{ ...KIT_SPOT, radius: 0.28 }]))
  for (let index = 0; index < YARD_GROUND.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.dirt, index * DIRT_STAGGER),
        `dirt-${index}`,
        (positions, colors) => pushYardGroundPatch(positions, colors, index),
        [],
      ),
    )
  }

  // ② 立架：院栏桩沿折线一根根插；石坑三圈工作面逐层下挖；劈石台的案石立起
  for (let index = 0; index < YARD_POST_TOTAL; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.post, index * POST_STAGGER),
        `yard-post-${index}`,
        (positions, colors) => pushFenceLinePost(positions, colors, YARD_FENCE, index),
        [],
      ),
    )
  }
  for (let layer = 0; layer < 3; layer++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.pitLayer, layer * PIT_LAYER_STAGGER),
        `pit-layer-${layer}`,
        (positions, colors) => pushPitLayer(positions, colors, layer),
        [],
      ),
    )
  }
  bones.push(
    boneOf(TIMELINE.splitBase, 'split-base', pushSplitBase, [STONE_YARD_SHADOW.split]),
  )

  // ③ 上件：横杆落上桩顶；坑沿围石与坑壁台阶落位、跳板搭上；方石一块块码成石垛；
  // 劈石台搁锤、打楔、摆开薄石；帆布卷与踏架送到
  bones.push(
    boneOf(
      TIMELINE.rails,
      'yard-rails',
      (positions, colors) => pushFenceLineRails(positions, colors, YARD_FENCE),
      [],
    ),
  )
  for (let index = 0; index < PIT_RIM.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.rimStone, index * RIM_STAGGER),
        `pit-rim-${index}`,
        (positions, colors) => pushPitRimStone(positions, colors, index),
        [],
      ),
    )
  }
  for (let index = 0; index < LEDGES.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.ledge, index * LEDGE_STAGGER),
        `pit-ledge-${index}`,
        (positions, colors) => pushPitLedge(positions, colors, index),
        [],
      ),
    )
  }
  bones.push(boneOf(TIMELINE.ramp, 'ramp', pushRamp, [STONE_YARD_SHADOW.ramp]))
  for (let index = 0; index < STACK.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.block, index * BLOCK_STAGGER),
        `stack-block-${index}`,
        (positions, colors) => pushStoneYardBlock(positions, colors, index),
        index === 0 ? [STONE_YARD_SHADOW.stack] : [],
      ),
    )
  }
  bones.push(boneOf(TIMELINE.splitHammer, 'split-hammer', pushSplitHammer, []))
  bones.push(boneOf(TIMELINE.splitWedges, 'split-wedges', pushSplitWedges, []))
  bones.push(boneOf(TIMELINE.splitSlabs, 'split-slabs', pushSplitSlabs, []))
  bones.push(
    boneOf(
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, ROLL_ANGLE, STONE_YARD_TENT),
      [{ ...ROLL_SPOT, radius: 0.16 }],
    ),
  )
  bones.push(
    boneOf(TIMELINE.scaffold, 'scaffold', pushScaffoldTrestle, [
      { x: SCAFFOLD.x, z: SCAFFOLD.z, radius: 0.22 },
    ]),
  )
  bones.push(boneOf(TIMELINE.scaffoldPlank, 'scaffold-plank', pushScaffoldPlank, []))

  // ④ 铺布：旧帐退场；新主帐骨架立起，深色帆布从卷布落点铺开、沿揭开线撑上骨架
  bones.push(
    boneOf(
      TIMELINE.frame,
      'frame',
      (positions, colors) => pushTentFrame(positions, colors, TENT),
      [],
    ),
  )
  bones.push(tentPartsBone(TIMELINE.tent, 'main-tent', STONE_YARD_TENT))

  // ⑤ 落成：院里的石渣撒开；两棵院树按长势种下
  for (let index = 0; index < DEBRIS.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.debris, index * DEBRIS_STAGGER),
        `debris-${index}`,
        (positions, colors) => pushYardDebris(positions, colors, index),
        [],
      ),
    )
  }
  for (let index = 0; index < PIT_TREES.length; index++) {
    bones.push({
      kind: 'trees',
      trees: [PIT_TREES[index]!],
      enter: shifted(TIMELINE.tree, index * TREE_STAGGER),
    })
  }

  // —— 拆场收尾：旧灰白主帐原地长回来，循环闭合回到起手的采石场 ——
  const restore: BuildEnter = { kind: 'grow', at: RESTORE_AT, span: RESTORE_SPAN }
  bones.push(tentPartsBone(restore, 'old-tent-back', QUARRY_TENT))

  // —— 骨按进场时刻排序（同刻保持先后）；新院与换上的主帐按进场倒序统一分配退场窗 ——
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
