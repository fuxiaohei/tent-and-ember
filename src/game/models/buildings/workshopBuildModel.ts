/**
 * 工坊的施工动画：从地基到建成的施工骨架（素材页「工坊施工」样张用）。
 *
 * 按真实施工分五拍（时间窗在 `TIMELINE`）：
 *   ① 场地（放线桩与绳 → 夯土场坪与基槽 → 定位石、土堆、木料、绳圈落放；
 *      家当脚下六片土错开踩出，伐过的树墩长出来）
 *   ② 立架（主帐骨架 → 八根栏桩一根根插 → 砧墩长起来 → 工具架立杆挑梁）
 *   ③ 上件（两段栏横杆落上桩顶 → 灶台、后墙、两帮一块块砌上 → 铁砧抬上砧墩 →
 *      工作台落位 → 矿石筐落位 → 帆布卷与施工踏架送到）
 *   ④ 铺布（砖红裙边的帆布从卷布落点铺开 → 揭开线往上升，布沿骨架撑起来）
 *   ⑤ 落成（踏架拆走、地基清场 → 台上搁工具、架上挂工具 → 烧红坯料搁上砧、搁锤 →
 *      灶里装料点火 → 三棵松错开种下）
 *
 * 建完停一拍，按进场倒序逐件退场，拆完正好接下一轮放线。
 * 揭开线（`BuildEnter.reveal`）与素材页同一机制：帆布在线下才画、骨架在线上才画。
 *
 * 位置、比例、配色与建成态同一份（`workshopStyle.ts`），件的画法在各自的模型文件里 ——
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
import { pushStump } from '@src/game/models/buildings/greatCampModel'
import { flameGeometryOf } from '@src/game/models/parts/fire'
import {
  BENCH_TOOL_COUNT,
  GROUND_PATCHES,
  RACK_TOOL_COUNT,
  WORKSHOP_SHADOW,
  pushAnvilBase,
  pushAnvilHammer,
  pushAnvilIron,
  pushForgeBack,
  pushForgeBase,
  pushForgeBillet,
  pushForgeCoal,
  pushForgeWalls,
  pushOreBasket,
  pushToolRackFrame,
  pushToolRackTool,
  pushWorkbenchFrame,
  pushWorkbenchTool,
  pushWorkshopFlame,
  pushWorkshopGlow,
  pushWorkshopGroundPatch,
  workshopFlameAt,
} from '@src/game/models/buildings/workshopModel'
import {
  ANVIL,
  FENCE,
  STUMP,
  TENT,
  TREES,
  WORKSHOP_TENT,
} from '@src/game/models/buildings/workshopStyle'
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
/** 泥地斑 / 栏桩 / 台上工具 / 架上工具 / 松树的错帧 */
const PATCH_STAGGER = 0.006
const POST_STAGGER = 0.01
const TOOL_STAGGER = 0.01
const TREE_STAGGER = 0.005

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
  stump: { kind: 'grow', at: 0.13, span: 0.05 },
  // ② 立架
  frame: { kind: 'grow', at: 0.18, span: 0.11, reveal: 'above' },
  post: { kind: 'grow', at: 0.21, span: 0.05 },
  anvilStump: { kind: 'grow', at: 0.29, span: 0.07 },
  rack: { kind: 'grow', at: 0.31, span: 0.09 },
  // ③ 上件
  railsLeft: { kind: 'fall', at: 0.44, span: 0.05, drop: 0.2, tilt: 0.12 },
  railsRight: { kind: 'fall', at: 0.46, span: 0.05, drop: 0.2, tilt: 0.12 },
  forgeBase: { kind: 'fall', at: 0.475, span: 0.045, drop: 0.12, tilt: 0.04 },
  forgeBack: { kind: 'fall', at: 0.495, span: 0.045, drop: 0.12, tilt: 0.04 },
  forgeWalls: { kind: 'fall', at: 0.515, span: 0.045, drop: 0.12, tilt: 0.04 },
  anvil: { kind: 'fall', at: 0.54, span: 0.05, drop: 0.18, tilt: 0.05 },
  bench: { kind: 'fall', at: 0.565, span: 0.05, drop: 0.2, tilt: 0.1 },
  basket: { kind: 'fall', at: 0.595, span: 0.045, drop: 0.2 },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.87 },
  scaffoldPlank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  // ④ 铺布
  tent: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT, reveal: 'below' },
  // ⑤ 落成
  benchTool: { kind: 'fall', at: 0.875, span: 0.035, drop: 0.1 },
  rackTool: { kind: 'fall', at: 0.895, span: 0.035, drop: 0.12 },
  anvilIron: { kind: 'fall', at: 0.925, span: 0.03, drop: 0.08 },
  hammer: { kind: 'fall', at: 0.935, span: 0.03, drop: 0.1, tilt: 0.25 },
  fire: { kind: 'pop', at: 0.945, span: 0.04 },
  tree: { kind: 'grow', at: 0.948, span: 0.04 },
} as const satisfies Record<string, BuildEnter>

/** 建一座工坊的施工骨架：骨按施工顺序排，位置都以格心为原点 */
export function buildWorkshopBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []
  const boneOf = skeletonBoneFactory('workshop-build')
  const shadowGeometry = (name: string, spots: readonly ShadowSpot[]) =>
    shadowGeometryOf(`workshop-build-${name}-shadow`, spots)
  const tentBone = tentCanvasBoneFactory('workshop-build')

  // ① 场地：先放线，再夯场坪与基槽，最后落定位石、土堆、木料与绳圈；家当脚下六片土错开踩出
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
        (positions, colors) => pushWorkshopGroundPatch(positions, colors, index),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.stump,
      'stump',
      (positions, colors) => pushStump(positions, colors, STUMP),
      [WORKSHOP_SHADOW.stump],
    ),
  )

  // ② 立架：主帐骨架长起来（揭开线上方）；八根栏桩一根根插；砧墩长起来；工具架立杆挑梁
  bones.push(
    boneOf(
      TIMELINE.frame,
      'frame',
      (positions, colors) => pushTentFrame(positions, colors, TENT),
      [WORKSHOP_SHADOW.tent],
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
      TIMELINE.anvilStump,
      'anvil-stump',
      (positions, colors) => pushStump(positions, colors, { x: ANVIL.x, z: ANVIL.z }),
      [WORKSHOP_SHADOW.anvil],
    ),
  )
  bones.push(boneOf(TIMELINE.rack, 'rack-frame', pushToolRackFrame, [WORKSHOP_SHADOW.rack]))

  // ③ 上件：横杆落上桩顶；灶台、后墙、两帮一块块砌上；铁砧抬上砧墩；工作台与矿石筐落位；帆布卷与踏架送到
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
  bones.push(boneOf(TIMELINE.forgeBase, 'forge-base', pushForgeBase, [WORKSHOP_SHADOW.forge]))
  bones.push(boneOf(TIMELINE.forgeBack, 'forge-back', pushForgeBack, []))
  bones.push(boneOf(TIMELINE.forgeWalls, 'forge-walls', pushForgeWalls, []))
  bones.push(boneOf(TIMELINE.anvil, 'anvil', pushAnvilBase, []))
  bones.push(boneOf(TIMELINE.bench, 'bench', pushWorkbenchFrame, [WORKSHOP_SHADOW.bench]))
  bones.push(
    boneOf(
      TIMELINE.basket,
      'basket',
      (positions, colors) => pushOreBasket(positions, colors),
      [WORKSHOP_SHADOW.basket],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, ROLL_ANGLE, WORKSHOP_TENT),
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
    tentBone(TIMELINE.tent, 'tent', TENT, 'work4', WORKSHOP_TENT, [WORKSHOP_SHADOW.tent]),
  )

  // ⑤ 落成：台上搁工具、架上挂工具；烧红坯料搁上砧、搁锤；灶里装料点火；三棵松错开种下
  for (let index = 0; index < BENCH_TOOL_COUNT; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.benchTool, index * TOOL_STAGGER),
        `bench-tool-${index}`,
        (positions, colors) => pushWorkbenchTool(positions, colors, index),
        [],
      ),
    )
  }
  for (let index = 0; index < RACK_TOOL_COUNT; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.rackTool, index * TOOL_STAGGER),
        `rack-tool-${index}`,
        (positions, colors) => pushToolRackTool(positions, colors, index),
        [],
      ),
    )
  }
  bones.push(boneOf(TIMELINE.anvilIron, 'anvil-iron', pushAnvilIron, []))
  bones.push(boneOf(TIMELINE.hammer, 'anvil-hammer', pushAnvilHammer, []))
  {
    // 装料点火：煤与烧红的坯料进膛，火苗与灶口光池一起亮起来
    const positions: number[] = []
    const colors: number[] = []
    pushForgeCoal(positions, colors)
    pushForgeBillet(positions, colors)
    const flamePositions: number[] = []
    const flameHeights: number[] = []
    const flameCores: number[] = []
    pushWorkshopFlame(flamePositions, flameHeights, flameCores)
    const glowPositions: number[] = []
    const glowColors: number[] = []
    pushWorkshopGlow(glowPositions, glowColors)
    bones.push({
      kind: 'parts',
      parts: {
        body: buildingGeometryOf(positions, colors, 'workshop-build-fire', []),
        shadow: shadowGeometry('fire', []),
        flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'workshop-build-flame'),
        flameAt: workshopFlameAt(),
        glow: buildingGeometryOf(glowPositions, glowColors, 'workshop-build-glow'),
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
