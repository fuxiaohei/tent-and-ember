/**
 * 种植园的施工动画：从地基到建成的施工骨架（素材页「种植园施工」样张用）。
 *
 * 按真实施工分五拍（时间窗在 `TIMELINE`）：
 *   ① 场地（放线桩与绳 → 夯土场坪与基槽 → 定位石、土堆、木料、绳圈落放；
 *      育苗架、水槽、藤筐与晾架脚下四片泥地错开踩出）
 *   ② 立架（主帐骨架 → 八根栏桩一根根插 → 育苗架立腿铺板 → 晾架两根立柱长起来）
 *   ③ 上件（两段栏横杆落上桩顶 → 六只苗盘错开摆上两层板、空盘摞落位 →
 *      水槽抬到位、晾架上梁 → 两只藤筐落位、果串挂上梁下 → 帆布卷与施工踏架送到）
 *   ④ 铺布（淡果红裙边的帆布从卷布落点铺开 → 揭开线往上升，布沿骨架撑起来）
 *   ⑤ 落成（踏架拆走、地基清场 → 筐边摊开几颗红果 → 三棵松错开种下）
 *
 * 建完停一拍，按进场倒序逐件退场，拆完正好接下一轮放线。
 * 揭开线（`BuildEnter.reveal`）与素材页同一机制：帆布在线下才画、骨架在线上才画。
 *
 * 位置、比例、配色与建成态同一份（`plantationStyle.ts`），件的画法在 `plantationModel.ts` ——
 * 这里只排顺序与时间窗；姿态插值在 `core/buildMotion.ts`，挂节点在 `render/assetScene.ts`。
 */
import { shifted, type BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { buildingGeometryOf, type SwayRange } from '@src/game/models/kit/geometry'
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
  PLANTATION_PATCHES,
  PLANTATION_SHADOW,
  pushBasketAt,
  pushDryingRackBeam,
  pushDryingRackBunches,
  pushDryingRackPosts,
  pushFruitAt,
  pushPlantationPatch,
  pushSeedlingBenchFrame,
  pushSeedlingTray,
  pushSeedlingTrayStack,
  pushTrough,
} from '@src/game/models/buildings/plantationModel'
import {
  BASKETS,
  FENCE,
  FRUIT_PILE,
  PLANTATION_TENT,
  TENT,
  TREES,
  TRAYS,
} from '@src/game/models/buildings/plantationStyle'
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
/** 苗盘 / 泥地斑 / 藤筐 / 红果 / 松树的错帧 */
const POST_STAGGER = 0.01
const PATCH_STAGGER = 0.006
const TRAY_STAGGER = 0.008
const BASKET_STAGGER = 0.012
const FRUIT_STAGGER = 0.006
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
  bench: { kind: 'grow', at: 0.3, span: 0.07 },
  rackPosts: { kind: 'grow', at: 0.34, span: 0.06 },
  // ③ 上件
  railsLeft: { kind: 'fall', at: 0.43, span: 0.05, drop: 0.2, tilt: 0.12 },
  railsRight: { kind: 'fall', at: 0.45, span: 0.05, drop: 0.2, tilt: 0.12 },
  tray: { kind: 'fall', at: 0.48, span: 0.04, drop: 0.12, settle: 0 },
  trayStack: { kind: 'fall', at: 0.56, span: 0.04, drop: 0.12 },
  trough: { kind: 'fall', at: 0.575, span: 0.05, drop: 0.18, tilt: 0.1 },
  rackBeam: { kind: 'fall', at: 0.59, span: 0.05, drop: 0.2, tilt: 0.12 },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  basket: { kind: 'fall', at: 0.615, span: 0.045, drop: 0.2 },
  rackBunches: { kind: 'fall', at: 0.635, span: 0.045, drop: 0.12, settle: 0 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.87 },
  scaffoldPlank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  // ④ 铺布
  tent: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT, reveal: 'below' },
  // ⑤ 落成
  fruit: { kind: 'fall', at: 0.885, span: 0.035, drop: 0.06, settle: 0 },
  tree: { kind: 'grow', at: 0.91, span: 0.05 },
} as const satisfies Record<string, BuildEnter>

/** 一件带吃风区间的骨：晾架果串这类会摆的件，本体自带柔度 */
function swayBone(
  enter: BuildEnter,
  name: string,
  push: (positions: number[], colors: number[]) => SwayRange[],
  shadows: readonly ShadowSpot[],
): BuildBone {
  const positions: number[] = []
  const colors: number[] = []
  const sway = push(positions, colors)
  return {
    kind: 'parts',
    parts: {
      body: buildingGeometryOf(positions, colors, `plantation-build-${name}`, sway),
      shadow: shadowGeometryOf(`plantation-build-${name}-shadow`, shadows),
    },
    enter,
  }
}

/** 建一座种植园的施工骨架：骨按施工顺序排，位置都以格心为原点 */
export function buildPlantationBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []
  const boneOf = skeletonBoneFactory('plantation-build')
  const shadowGeometry = (name: string, spots: readonly ShadowSpot[]) =>
    shadowGeometryOf(`plantation-build-${name}-shadow`, spots)
  const tentBone = tentCanvasBoneFactory('plantation-build')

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
  for (let index = 0; index < PLANTATION_PATCHES.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.patch, index * PATCH_STAGGER),
        `patch-${index}`,
        (positions, colors) => pushPlantationPatch(positions, colors, index),
        [],
      ),
    )
  }

  // ② 立架：主帐骨架长起来；八根栏桩从左右两侧一根根插；育苗架立腿铺板；晾架两根立柱
  bones.push(
    boneOf(
      TIMELINE.frame,
      'frame',
      (positions, colors) => pushTentFrame(positions, colors, TENT),
      [PLANTATION_SHADOW.tent],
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
    boneOf(TIMELINE.bench, 'bench-frame', pushSeedlingBenchFrame, [PLANTATION_SHADOW.bench]),
  )
  bones.push(
    boneOf(TIMELINE.rackPosts, 'rack-posts', pushDryingRackPosts, [PLANTATION_SHADOW.rack]),
  )

  // ③ 上件：横杆落上桩顶；苗盘与空盘摞、水槽、晾架梁与果串、藤筐错开落位；帆布卷与踏架送到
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
  for (let level = 0; level < TRAYS.length; level++) {
    for (let index = 0; index < (TRAYS[level]?.length ?? 0); index++) {
      const order = level * (TRAYS[0]?.length ?? 0) + index
      bones.push(
        boneOf(
          shifted(TIMELINE.tray, order * TRAY_STAGGER),
          `tray-${level}-${index}`,
          (positions, colors) => pushSeedlingTray(positions, colors, level, index),
          [],
        ),
      )
    }
  }
  bones.push(boneOf(TIMELINE.trayStack, 'tray-stack', pushSeedlingTrayStack, []))
  bones.push(boneOf(TIMELINE.trough, 'trough', pushTrough, [PLANTATION_SHADOW.trough]))
  bones.push(boneOf(TIMELINE.rackBeam, 'rack-beam', pushDryingRackBeam, []))
  bones.push(
    boneOf(
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, ROLL_ANGLE, PLANTATION_TENT),
      [{ ...ROLL_SPOT, radius: 0.16 }],
    ),
  )
  for (let index = 0; index < BASKETS.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.basket, index * BASKET_STAGGER),
        `basket-${index}`,
        // 与 `pushBaskets` 逐只调用同一份画法：种子按筐在表里的序号
        (positions, colors) => pushBasketAt(positions, colors, BASKETS[index]!, index),
        index === 0 ? [PLANTATION_SHADOW.baskets] : [],
      ),
    )
  }
  bones.push(swayBone(TIMELINE.rackBunches, 'rack-bunches', pushDryingRackBunches, []))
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
    tentBone(TIMELINE.tent, 'tent', TENT, 'work5', PLANTATION_TENT, [PLANTATION_SHADOW.tent]),
  )

  // ⑤ 落成：筐边摊开红果；三棵松错开种下
  for (let index = 0; index < FRUIT_PILE.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.fruit, index * FRUIT_STAGGER),
        `fruit-${index}`,
        (positions, colors) => pushFruitAt(positions, colors, index),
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
