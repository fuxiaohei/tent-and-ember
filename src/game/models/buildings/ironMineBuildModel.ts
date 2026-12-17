/**
 * 采矿场的施工动画：从地基到建成的施工骨架（素材页「采矿场施工」样张用）。
 *
 * 按真实施工分五拍（时间窗在 `TIMELINE`）：
 *   ① 场地（放线桩与绳 → 夯土场坪与基槽 → 定位石、土堆、木料、绳圈落放；
 *      矿垛、木矿架与藤筐脚下三片土错开踩出）
 *   ② 立架（主帐骨架 → 八根栏桩一根根插 → 木矿架的斜腿与顶梁长起来）
 *   ③ 上件（两段栏横杆落上桩顶 → 铁矿石一块块码成垛 → 吊绳与矿桶挂上矿架 → 鹤嘴锄斜靠上 →
 *      藤筐落位 → 帆布卷与施工踏架送到）
 *   ④ 铺布（铜金属腰带的帆布从卷布落点铺开 → 揭开线往上升，布沿骨架撑起来）
 *   ⑤ 落成（踏架拆走、地基清场 → 矿渣一粒粒撒开 → 三棵松错开种下）
 *
 * 建完停一拍，按进场倒序逐件退场，拆完正好接下一轮放线。
 * 揭开线（`BuildEnter.reveal`）与素材页同一机制：帆布在线下才画、骨架在线上才画。
 *
 * 位置、比例、配色与建成态同一份（`ironMineStyle.ts`），件的画法在各自的模型文件里 ——
 * 这里只排顺序与时间窗；姿态插值在 `core/buildMotion.ts`，挂节点在 `render/assetScene.ts`。
 */
import { shifted, type BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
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
  GROUND_PATCHES,
  IRON_MINE_SHADOW,
  pushGantryFrame,
  pushGantryHoist,
  pushIronMineGroundPatch,
  pushOreBasket,
  pushOreLump,
  pushPick,
} from '@src/game/models/buildings/ironMineModel'
import {
  BASKET,
  CRUMBS,
  FENCE,
  IRON_MINE_TENT,
  ORE_LUMPS,
  TENT,
  TREES,
} from '@src/game/models/buildings/ironMineStyle'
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
/** 施工踏架（马凳 + 跳板）搁在帐篷左前：铺布时垫脚，布撑完拆走 */
const SCAFFOLD = { x: TENT.x - 0.19, z: TENT.z + 0.39 } as const
/** 栏桩数：插桩与拆场按这个顺序排队 */
const POST_COUNT = FENCE.sections.reduce((total, section) => total + section.posts, 0)
/** 泥地斑 / 栏桩 / 矿石 / 矿渣 / 松树的错帧 */
const PATCH_STAGGER = 0.006
const POST_STAGGER = 0.01
const LUMP_STAGGER = 0.006
const CRUMB_STAGGER = 0.004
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
  gantry: { kind: 'grow', at: 0.3, span: 0.09 },
  // ③ 上件
  railsLeft: { kind: 'fall', at: 0.43, span: 0.05, drop: 0.2, tilt: 0.12 },
  railsRight: { kind: 'fall', at: 0.45, span: 0.05, drop: 0.2, tilt: 0.12 },
  lump: { kind: 'fall', at: 0.47, span: 0.04, drop: 0.12, tilt: 0.05 },
  hoist: { kind: 'fall', at: 0.53, span: 0.05, drop: 0.22, tilt: 0.08, settle: 0 },
  pick: { kind: 'fall', at: 0.55, span: 0.04, drop: 0.08, tilt: 0.25 },
  basket: { kind: 'fall', at: 0.595, span: 0.045, drop: 0.2 },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.87 },
  scaffoldPlank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  // ④ 铺布
  tent: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT, reveal: 'below' },
  // ⑤ 落成
  crumb: { kind: 'fall', at: 0.895, span: 0.035, drop: 0.08 },
  tree: { kind: 'grow', at: 0.91, span: 0.05 },
} as const satisfies Record<string, BuildEnter>

/** 建一座采矿场的施工骨架：骨按施工顺序排，位置都以格心为原点 */
export function buildIronMineBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []
  const boneOf = skeletonBoneFactory('iron-mine-build')
  const shadowGeometry = (name: string, spots: readonly ShadowSpot[]) =>
    shadowGeometryOf(`iron-mine-build-${name}-shadow`, spots)
  const tentBone = tentCanvasBoneFactory('iron-mine-build')

  // ① 场地：先放线，再夯场坪与基槽，最后落定位石、土堆、木料与绳圈；家当脚下三片土错开踩出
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
  for (let index = 0; index < GROUND_PATCHES.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.patch, index * PATCH_STAGGER),
        `patch-${index}`,
        (positions, colors) => pushIronMineGroundPatch(positions, colors, index),
        [],
      ),
    )
  }

  // ② 立架：主帐骨架长起来（揭开线上方）；八根栏桩从左右两侧一根根插；木矿架梁腿长起来
  bones.push(
    boneOf(
      TIMELINE.frame,
      'frame',
      (positions, colors) => pushTentFrame(positions, colors, TENT),
      [IRON_MINE_SHADOW.tent],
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
  bones.push(boneOf(TIMELINE.gantry, 'gantry-frame', pushGantryFrame, [IRON_MINE_SHADOW.gantry]))

  // ③ 上件：横杆落上桩顶；矿石一块块码成垛；吊桶挂上矿架；鹤嘴锄与藤筐落位；帆布卷与踏架送到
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
  for (let index = 0; index < ORE_LUMPS.length; index++) {
    const lump = ORE_LUMPS[index]!
    bones.push(
      boneOf(
        shifted(TIMELINE.lump, index * LUMP_STAGGER),
        `lump-${index}`,
        (positions, colors) => pushOreLump(positions, colors, lump),
        index === 0 ? [IRON_MINE_SHADOW.pile] : [],
      ),
    )
  }
  bones.push(boneOf(TIMELINE.hoist, 'gantry-hoist', pushGantryHoist, []))
  bones.push(boneOf(TIMELINE.pick, 'pick', pushPick, []))
  bones.push(
    boneOf(
      TIMELINE.basket,
      'basket',
      (positions, colors) => pushOreBasket(positions, colors, BASKET),
      [IRON_MINE_SHADOW.basket],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, ROLL_ANGLE, IRON_MINE_TENT),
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
      (positions, colors) => pushScaffoldPlank(positions, colors, SCAFFOLD, { x: SCAFFOLD.x + 0.12, z: SCAFFOLD.z - 0.18 }),
      [],
    ),
  )

  // ④ 铺布：帆布卷摊开到帐篷脚下，再沿揭开线撑上骨架（骨架在线上让位）
  bones.push(
    tentBone(TIMELINE.tent, 'tent', TENT, 'work3', IRON_MINE_TENT, [IRON_MINE_SHADOW.tent]),
  )

  // ⑤ 落成：矿渣一粒粒撒开；三棵松错开种下
  for (let index = 0; index < CRUMBS.length; index++) {
    const crumb = CRUMBS[index]!
    bones.push(
      boneOf(
        shifted(TIMELINE.crumb, index * CRUMB_STAGGER),
        `crumb-${index}`,
        (positions, colors) => pushOreLump(positions, colors, crumb),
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
